import asyncio
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from spanpic import SpanPicMiddleware, Trace, current_trace


class ReportTests(unittest.TestCase):
    def test_usage(self):
        t = Trace()
        with self.assertRaises(RuntimeError):
            t.usage(1, 1)
        with t.span("model"):
            t.usage(1000, 200, input_per_million=1, output_per_million=5)
            t.usage(3, 4)
            for args in [(-1, 0), (1.5, 0), (True, 2)]:
                with self.assertRaises(ValueError):
                    t.usage(*args)
            with self.assertRaises(ValueError):
                t.usage(1, 2, input_per_million=1)
        u = t.snapshot()["spans"][0]["usage"]
        self.assertEqual(u, {"input": 1003, "output": 204, "usd": 0.002, "unpriced": 1})
        u.clear()
        self.assertTrue(t.snapshot()["spans"][0]["usage"])

    def test_limit(self):
        t = Trace()
        for _ in range(50000):
            with t.span("event"):
                pass
        self.assertEqual(len(t.snapshot()["spans"]), 50000)
        with self.assertRaises(ValueError), t.span("extra"):
            pass

    def test_compare(self):
        a, b = Trace("before"), Trace("after")
        for t in (a, b):
            with t.span("task"):
                pass
        with tempfile.TemporaryDirectory() as folder:
            d = Path(folder)
            expected = b.save(d / "pair.html", baseline=a).read_bytes()
            with self.assertRaises(ValueError):
                b.save(d / "bad.json", baseline=a)
            cmd = [
                sys.executable,
                str(Path(__file__).with_name("spanpic.py")),
                "compare",
                a.save(d / "a.json"),
                b.save(d / "b.json"),
                "-o",
                d / "out.html",
            ]
            subprocess.run(cmd, check=True, capture_output=True)
            self.assertEqual((d / "out.html").read_bytes(), expected)
            self.assertNotEqual(
                subprocess.run(cmd, check=False, capture_output=True).returncode, 0
            )
            bad = b.snapshot()
            bad["spans"][0]["parent"] = 0
            (d / "b.json").write_text(json.dumps(bad))
            self.assertNotEqual(
                subprocess.run(
                    cmd + ["--force"], check=False, capture_output=True
                ).returncode,
                0,
            )
            self.assertEqual((d / "out.html").read_bytes(), expected)


class RequestTests(unittest.IsolatedAsyncioTestCase):
    async def test_concurrent(self):
        reports = []

        async def collect(t):
            reports.append(t.snapshot()["spans"])

        async def send(message):
            pass

        async def app(scope, receive, send):
            with current_trace().span(str(scope["status"])):
                await asyncio.sleep(0)
                await send({"type": "http.response.start", "status": scope["status"]})

        middleware = SpanPicMiddleware(app, collect)
        await asyncio.gather(
            *(middleware({"type": "http", "status": n}, None, send) for n in (200, 503))
        )
        self.assertEqual(
            sorted((r[1]["name"], r[1]["parent"], r[0]["failed"]) for r in reports),
            [("200", 0, False), ("503", 0, True)],
        )
        with self.assertRaises(RuntimeError):
            current_trace()

    async def test_errors_and_passthrough(self):
        def broken(t):
            raise ValueError("sink")

        async def app(scope, *args):
            if scope["type"] == "http":
                raise RuntimeError("app")
            return "ok"

        middleware = SpanPicMiddleware(app, broken)
        self.assertEqual(await middleware({"type": "lifespan"}, None, None), "ok")
        with (
            self.assertLogs("spanpic") as logs,
            self.assertRaisesRegex(RuntimeError, "app"),
        ):
            await middleware({"type": "http"}, None, None)
        self.assertNotIn("sink", str(logs.output))
        self.assertNotIn("RuntimeError: app", str(logs.output))
