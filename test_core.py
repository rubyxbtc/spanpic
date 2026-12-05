"""Exercise the portable format, command line and loopback viewer."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from http.client import HTTPConnection
from pathlib import Path
from threading import Thread

from spanpic import Trace, _demo, _server, load_traces, read_traces, trace_statistics

MODULE = Path(__file__).resolve().with_name("spanpic.py")
EPOCH = 1700000000000000001


def attr(name, value):
    kind = {
        str: "stringValue",
        int: "intValue",
        float: "doubleValue",
        bool: "boolValue",
    }[type(value)]
    return {"key": name, "value": {kind: str(value) if type(value) is int else value}}


def otel_span(i, start=0, parent=0, trace=1):
    return dict(
        traceId=f"{trace:032x}",
        spanId=f"{i:016x}",
        parentSpanId=f"{parent:016x}",
        name=f"step {i}",
        startTimeUnixNano=str(EPOCH + start),
        endTimeUnixNano=str(EPOCH + start + 1000),
    )


def batch(service, *spans):
    return {
        "resourceSpans": [
            {
                "resource": {"attributes": [attr("service.name", service)]},
                "scopeSpans": [{"spans": list(spans)}],
            }
        ]
    }


def sample(ms):
    return {
        "version": 1,
        "title": "run",
        "spans": [dict(name="task", start=0, parent=None, duration=ms, failed=False)],
    }


class FormatTests(unittest.TestCase):
    def test_concurrent_usage_and_missing_prices(self):
        run = sample(100)
        run["spans"].extend(
            [
                dict(
                    sample(90)["spans"][0],
                    parent=0,
                    usage={"input": 10, "output": 1, "usd": 0.01, "unpriced": 0},
                ),
                dict(sample(100)["spans"][0], start=5, kind="LLM"),
            ]
        )
        stats = trace_statistics(iter([run]))
        self.assertEqual(stats["median_ms"], 105)
        self.assertEqual(stats["max_recorded_usd"], 0.01)
        self.assertEqual(stats["incomplete_cost_runs"], 1)
        with self.assertRaises(ValueError):
            trace_statistics([])

    def test_examples_and_native_fields(self):
        self.assertEqual(load_traces({"traces": _demo()}), _demo())
        t = Trace("Request", service="app")
        with t.span("Generate", kind="llm", source="reply.py:12"):
            first = t.first_token()
            self.assertEqual(first, t.first_token())
            t.usage(12, 1, model="small")
            t.annotate(cache="hit", retry=False, cpu_ms=4, memory_bytes=4000)
        with self.assertRaises(RuntimeError):
            t.first_token()
        payload = t.snapshot()
        payload["spans"][0]["prompt"] = "unused"
        run = load_traces(payload)[0]
        self.assertEqual(run, t.snapshot())
        row = run["spans"][0]
        self.assertEqual(
            (row["service"], row["model"], row["cache"]), ("app", "small", "hit")
        )
        self.assertLessEqual(row["ttft_ms"], row["duration"])

    def test_bad_native_metadata(self):
        for key, value in [
            ("memory_bytes", -1),
            ("retry", "true"),
            ("ttft_ms", float("inf")),
            ("service", {}),
        ]:
            t = sample(2)
            t["spans"][0][key] = value
            with self.assertRaises(ValueError):
                load_traces(t)

    def test_cross_service_and_exact_nanoseconds(self):
        child = otel_span(2, 17, 1)
        child.update(
            status={"code": 2},
            attributes=[
                attr("gen_ai.response.model", "chat"),
                attr("gen_ai.usage.input_tokens", 300),
                attr("gen_ai.usage.output_tokens", 12),
                attr("gen_ai.response.time_to_first_chunk", 0.23),
                attr("spanpic.retry", True),
                attr("gen_ai.input.messages", "not part of the timeline"),
            ],
        )
        payload = batch("inference", child)
        payload["resourceSpans"].extend(
            batch("api", otel_span(1), otel_span(7, trace=2))["resourceSpans"]
        )
        first, second = load_traces(payload)
        row = first["spans"][1]
        self.assertEqual(row["parent"], 0)
        self.assertEqual(row["start"], 0.000017)
        self.assertEqual(row["duration"], 0.001)
        self.assertEqual(row["kind"], "llm")
        self.assertEqual(row["ttft_ms"], 230)
        self.assertTrue(row["retry"] and row["failed"])
        self.assertEqual(
            row["usage"], {"input": 300, "output": 12, "usd": 0, "unpriced": 1}
        )
        self.assertNotIn("not part", json.dumps(first))
        self.assertIn("synchronized", str(first["warnings"]))
        self.assertEqual(second["title"], "step 7")

    def test_ties_missing_parent_and_skew(self):
        run = load_traces(
            batch("api", otel_span(3, 0, 2), otel_span(2, 0, 1), otel_span(1, 30, 4))
        )[0]
        self.assertEqual(
            [r["name"] for r in run["spans"]], ["step 2", "step 3", "step 1"]
        )
        self.assertEqual([r["parent"] for r in run["spans"]], [None, 0, None])
        self.assertEqual(len(run["warnings"]), 2)

    def test_invalid_otlp(self):
        for payload in [
            batch("api", otel_span(1, parent=1)),
            batch("api", otel_span(1), otel_span(1, 2)),
            batch("api", otel_span(0)),
            batch("api", dict(otel_span(1), endTimeUnixNano="0")),
            {"resourceSpans": [{}]},
            [],
        ]:
            with self.assertRaises(ValueError):
                load_traces(payload)


class CommandTests(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.summary = self.root / "summary.md"

    def cli(self, *args, status=0):
        result = subprocess.run(
            [sys.executable, str(MODULE), *args],
            cwd=self.root,
            env={**os.environ, "GITHUB_STEP_SUMMARY": str(self.summary)},
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, status, result.stderr)
        return result.stdout

    def write(self, name, data):
        (self.root / name).write_text(json.dumps(data), encoding="utf-8")

    def test_normalize(self):
        self.write("api.json", batch("api", otel_span(1)))
        self.cli("view", "api.json", "-o", "out.json")
        self.assertEqual(
            read_traces(self.root / "out.json")[0]["spans"][0]["service"], "api"
        )
        self.cli("view", "out.json", "-o", "out.json", "--force", status=2)

    def test_merge_otel_across_files_and_lines(self):
        child = batch("api", otel_span(2, 1, 1))
        other = batch("worker", otel_span(3, 2, 2))
        (self.root / "parts.jsonl").write_text(
            json.dumps(child) + "\n" + json.dumps(other) + "\n", encoding="utf-8"
        )
        self.write("parent.json", batch("web", otel_span(1)))
        self.cli("view", "parts.jsonl", "parent.json", "-o", "combined.json")
        (run,) = read_traces(self.root / "combined.json")
        self.assertEqual([s["parent"] for s in run["spans"]], [None, 0, 1])

    def test_empty_otlp_batch_cannot_hide_behind_valid_input(self):
        self.write("valid.json", batch("api", otel_span(1)))
        self.write("empty.json", batch("api"))
        self.cli("view", "valid.json", "empty.json", "-o", "combined.json", status=2)
        self.assertFalse((self.root / "combined.json").exists())

    def test_check_cost_and_rounding(self):
        self.write("a.json", sample(100))
        after = sample(113)
        row = after["spans"][0]
        row.update(
            failed=True, usage=dict(input=1, output=0, usd=0.1 + 0.2, unpriced=0)
        )
        self.write("b.json", after)
        cmd = (
            "check",
            "--before",
            "a.json",
            "--after",
            "b.json",
            "--max-regression",
            "13",
            "--max-usd",
            "0.3",
        )
        self.cli(*cmd)
        self.cli(*cmd, "--fail-on-error", status=1)
        after["spans"].append(dict(sample(1)["spans"][0], kind="llm"))
        self.write("b.json", after)
        self.cli(*cmd, status=1)

    def test_check_budgets(self):
        self.write("a.json", [sample(90), sample(110)])
        self.write("b.json", list(map(sample, range(101, 121))))
        cmd = ("check", "--before", "a.json", "--after", "b.json", "--json")
        result = json.loads(
            self.cli(
                *cmd, "--max-p95", "119", "--max-regression", "10.5", "--github-summary"
            )
        )
        self.assertEqual(result["after"]["median_ms"], 110.5)
        self.assertEqual(result["after"]["p95_ms"], 119)
        self.assertIn("p95", self.summary.read_text(encoding="utf-8"))
        for option in [
            ("--max-regression", "10"),
            ("--max-p95", "118"),
            ("--max-usd", "1"),
        ]:
            self.assertFalse(json.loads(self.cli(*cmd, *option, status=1))["passed"])
        self.cli(*cmd, "--max-p95", "nan", status=2)

    def test_median_delta_and_zero_baseline(self):
        cmd = ("check", "--before", "a.json", "--after", "b.json")
        self.write("a.json", [sample(ms) for ms in [98, 99, 100, 101, 102]])
        self.write("b.json", [sample(ms) for ms in [145, 149, 150, 151, 155]])
        result = json.loads(self.cli(*cmd, "--json", "--max-regression", "50"))
        self.assertEqual(result["delta_ms"], 50)
        self.assertEqual(result["delta_pct"], 50)
        self.assertEqual(result["before"]["samples"], 5)
        self.assertIn("Total cost is unknown", self.cli(*cmd))
        self.write("a.json", sample(0))
        result = json.loads(
            self.cli(*cmd, "--json", "--max-regression", "50", status=1)
        )
        self.assertEqual(result["delta_ms"], 150)
        self.assertIsNone(result["delta_pct"])
        self.assertIn("zero baseline", self.cli(*cmd))
        self.write("b.json", sample(0))
        self.cli(*cmd, "--max-regression", "0")

    def test_run_respects_an_output_created_during_measurement(self):
        self.cli(
            "run",
            "-o",
            "out.json",
            "--",
            sys.executable,
            "-c",
            "from pathlib import Path; Path('out.json').write_text('keep')",
            status=2,
        )
        self.assertEqual((self.root / "out.json").read_text(), "keep")
        self.cli("run", "--force", "-o", "out.json", "--", sys.executable, "-c", "pass")
        if os.name == "posix":
            self.assertEqual((self.root / "out.json").stat().st_mode & 0o077, 0)

    def test_process_exit_and_no_arguments_in_report(self):
        self.cli(
            "run",
            "-o",
            "out.json",
            "--",
            sys.executable,
            "-c",
            "raise SystemExit(7)",
            "private-argument",
            status=7,
        )
        trace = read_traces(self.root / "out.json")[0]
        self.assertTrue(trace["spans"][0]["failed"])
        self.assertNotIn("private-argument", json.dumps(trace))

    def test_python_function_timing(self):
        (self.root / "job.py").write_text(
            "def inner(): pass\ndef outer(): inner()\nouter()\n", encoding="utf-8"
        )
        self.cli(
            "run",
            "--python-functions",
            "-o",
            "out.json",
            "--",
            sys.executable,
            "job.py",
        )
        rows = read_traces(self.root / "out.json")[0]["spans"]
        self.assertEqual([r["name"] for r in rows], ["Process", "outer", "inner"])
        self.assertEqual(rows[-1]["parent"], 1)
        self.assertEqual(rows[-1]["source"], "job.py:1")

    def test_help(self):
        self.assertIn("perintah", self.cli("--lang", "id", "--help"))
        self.assertIn("SpanPic", self.cli("doctor"))


class LiveTests(unittest.TestCase):
    def setUp(self):
        server = _server(0)
        self.port = server.server_port
        worker = Thread(
            target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True
        )
        worker.start()
        self.addCleanup(server.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(server.shutdown)

    def request(self, path, data=None, status=200, **headers):
        conn = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request(
                "GET" if data is None else "POST",
                path,
                None if data is None else json.dumps(data),
                {"Content-Type": "application/json", **headers},
            )
            response = conn.getresponse()
            self.assertEqual(response.status, status)
            return response.read()
        finally:
            conn.close()

    def test_send_and_merge(self):
        self.assertIn(b'"live": true', self.request("/"))
        trace = Trace("local")
        with trace.span("ready"):
            pass
        trace.send(self.port)
        self.request("/v1/traces", batch("db", otel_span(2, 1, 1)))
        self.request("/v1/traces", batch("api", otel_span(1)))
        data = json.loads(self.request("/runs"))
        self.assertEqual(data["revision"], 3)
        self.assertEqual(data["traces"][0], trace.snapshot())
        self.assertEqual(data["traces"][1]["spans"][1]["parent"], 0)
        self.request("/runs?since=3", status=204)

    def test_bad_batch_does_not_clear_history(self):
        self.request("/runs", sample(1))
        self.request("/runs", [sample(2), {}], 400)
        self.assertEqual(json.loads(self.request("/runs"))["traces"], [sample(1)])
        self.request("/runs", sample(2), 415, **{"Content-Type": "text/plain"})

    def test_conflicting_live_duplicate_is_rejected_atomically(self):
        original = batch("api", otel_span(1))
        self.request("/v1/traces", original)
        self.request("/v1/traces", original)
        previous = self.request("/runs")
        self.request(
            "/v1/traces", batch("api", otel_span(3, trace=2), otel_span(1, 5)), 400
        )
        self.assertEqual(self.request("/runs"), previous)
