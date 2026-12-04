import asyncio
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from spanpic import Trace, _demo, _render


class TraceTests(unittest.TestCase):
    def test_nested_and_snapshot(self):
        t = Trace("job")
        with t.span("outer"), t.span("inner"), self.assertRaises(RuntimeError):
            t.snapshot()
        rows = t.snapshot()["spans"]
        self.assertEqual([r["parent"] for r in rows], [None, 0])
        self.assertEqual(rows[0]["start"], 0)
        self.assertGreaterEqual(
            rows[0]["duration"] + 1e-9, rows[1]["start"] + rows[1]["duration"]
        )
        rows[0]["name"] = "edited"
        self.assertEqual(t.snapshot()["spans"][0]["name"], "outer")

    def test_decorator_and_failure(self):
        t = Trace()

        @t.track("divide")
        def divide(n):
            return 10 / n

        self.assertEqual(divide.__name__, "divide")
        with self.assertRaises(ZeroDivisionError):
            divide(0)
        self.assertEqual(divide(2), 5)
        rows = t.snapshot()["spans"]
        self.assertEqual([r["failed"] for r in rows], [True, False])
        self.assertTrue(all(r["parent"] is None for r in rows))
        self.assertNotIn("division by zero", json.dumps(rows))

    def test_async_siblings(self):
        t = Trace()

        @t.track("fetch")
        async def fetch(i):
            await asyncio.sleep(0)
            with t.span("parse"):
                return i

        async def run():
            with t.span("request"):
                return await asyncio.gather(fetch(1), fetch(2))

        self.assertEqual(asyncio.run(run()), [1, 2])
        rows = t.snapshot()["spans"]
        self.assertEqual([r["parent"] for r in rows], [None, 0, 0, 1, 2])

    def test_cancellation(self):
        t = Trace()

        async def run():
            with t.span("cancelled"):
                raise asyncio.CancelledError()

        with self.assertRaises(asyncio.CancelledError):
            asyncio.run(run())
        self.assertTrue(t.snapshot()["spans"][0]["failed"])

    def test_threads(self):
        t = Trace()

        @t.track("worker")
        def work(i):
            with t.span("part"):
                return i

        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(list(pool.map(work, range(50))), list(range(50)))
        rows = t.snapshot()["spans"]
        self.assertEqual(len(rows), 100)
        for row in rows:
            if row["name"] == "part":
                self.assertEqual(rows[row["parent"]]["name"], "worker")
            else:
                self.assertIsNone(row["parent"])

    def test_exports(self):
        t = Trace("Café")
        with t.span("Read <draft>"):
            pass
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            data = json.loads(t.save(root / "run.json").read_text(encoding="utf-8"))
            self.assertEqual(data, t.snapshot())
            html = t.save(root / "run.html").read_text(encoding="utf-8")
            payload = html.split('id="data">')[1].split("</script>")[0]
            self.assertEqual(json.loads(payload)["traces"], [data])
            self.assertNotIn("Read <draft>", html)
            with self.assertRaises(ValueError):
                t.save(root / "run.txt")

    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            Trace(" ")
        with self.assertRaises(ValueError):
            Trace().snapshot()
        with self.assertRaises(TypeError):
            Trace().track("generator")(lambda: (yield 1))

    def test_demo_matches_source(self):
        path = Path(__file__).with_name("index.html")
        self.assertEqual(path.read_text(encoding="utf-8"), _render(_demo(), demo=True))


if __name__ == "__main__":
    unittest.main()
