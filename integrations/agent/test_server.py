import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


def sample(duration):
    return {
        "version": 1,
        "title": "private title",
        "spans": [
            {
                "name": "private root",
                "parent": None,
                "start": 0,
                "duration": duration,
                "failed": False,
            },
            {
                "name": "private model",
                "parent": 0,
                "start": 0,
                "duration": duration,
                "failed": False,
                "model": "private label",
                "usage": {"input": 120, "output": 5, "usd": 0, "unpriced": 1},
            },
            {
                "name": "private query",
                "parent": 0,
                "start": 1,
                "duration": 3,
                "failed": True,
            },
            {
                "name": "private query",
                "parent": 0,
                "start": 2,
                "duration": 4,
                "failed": False,
            },
        ],
    }


def request(method, params=None, rid=1):
    return {"jsonrpc": "2.0", "id": rid, "method": method, "params": params or {}}


def call(name, **kwargs):
    return request("tools/call", {"name": name, "arguments": kwargs})


INIT = request(
    "initialize",
    {
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": {"name": "test", "version": "1"},
    },
)


class StdioTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "one.json").write_text(json.dumps(sample(9)), encoding="utf-8")
        (self.root / "two.json").write_text(
            json.dumps({"traces": [sample(10), sample(20)]}), encoding="utf-8"
        )

    def send(self, *messages, show=False):
        cmd = [
            sys.executable,
            str(Path(__file__).with_name("server.py")),
            "--root",
            str(self.root),
        ]
        if show:
            cmd.append("--show-labels")
        text = "".join(
            (m if isinstance(m, str) else json.dumps(m)) + "\n" for m in messages
        )
        result = subprocess.run(
            cmd, input=text, capture_output=True, text=True, timeout=10, check=True
        )
        self.assertEqual(result.stderr, "")
        return [json.loads(line) for line in result.stdout.splitlines()]

    def payload(self, request, **kwargs):
        result = self.send(INIT, request, **kwargs)[-1]["result"]
        self.assertFalse(result["isError"], result)
        return json.loads(result["content"][0]["text"])

    def test_lifecycle(self):
        init, ping, tools = self.send(
            INIT,
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            request("ping", rid="ping"),
            request("tools/list"),
        )
        self.assertEqual(init["result"]["protocolVersion"], "2025-06-18")
        self.assertEqual(ping, {"jsonrpc": "2.0", "id": "ping", "result": {}})
        self.assertEqual(
            {t["name"] for t in tools["result"]["tools"]},
            {"spanpic_summary", "spanpic_compare", "spanpic_review"},
        )

    def test_numeric_summary(self):
        msg = call("spanpic_summary", file="one.json")
        result = self.payload(msg)
        self.assertNotIn("private", str(result))
        self.assertEqual(result["sample"]["longest_leaf_overlap_ms"], 5)
        self.assertEqual(result["all_runs"]["recorded_usage_totals"]["unpriced"], 1)
        self.assertEqual(result["all_runs"]["failed_spans"], 1)
        self.assertEqual(
            self.payload(msg, show=True)["sample"]["longest_leaves_ms"][0]["model"],
            "private label",
        )

    def test_compare(self):
        result = self.payload(
            call("spanpic_compare", before="one.json", after="two.json")
        )
        self.assertEqual(result["median_change_ms"], 6)
        self.assertEqual(result["after"]["elapsed_ms"]["p95_nearest_rank"], 20)
        self.assertEqual(
            self.payload(call("spanpic_summary", file="two.json", run=1))["sample"][
                "longest_leaves_ms"
            ][0]["duration"],
            20,
        )

    def test_compare_tracks_incomplete_runs_and_wall_time(self):
        for filename, times in (
            ("old.json", [98, 99, 100, 101, 102]),
            ("new.json", [145, 149, 150, 151, 155]),
        ):
            runs = [sample(ms) for ms in times]
            for run in runs:
                run["spans"][1]["usage"].update(usd=0.01, unpriced=0)
                run["spans"][2]["kind"] = "llm"
            (self.root / filename).write_text(
                json.dumps({"traces": runs}), encoding="utf8"
            )
        result = self.payload(
            call("spanpic_compare", before="old.json", after="new.json")
        )
        self.assertNotIn("private", str(result))
        self.assertEqual(result["median_change_ms"], 50)
        self.assertEqual(result["median_change_percent"], 50)
        self.assertEqual(result["after"]["elapsed_ms"]["samples"], 5)
        self.assertEqual(result["after"]["elapsed_ms"]["p95_nearest_rank"], 155)
        self.assertEqual(result["after"]["failed_runs"], 5)
        self.assertEqual(result["after"]["incomplete_cost_runs"], 5)
        self.assertAlmostEqual(result["after"]["recorded_usage_totals"]["usd"], 0.05)

    def test_zero_baseline_has_no_relative_change(self):
        zero = sample(0)
        zero["spans"] = zero["spans"][:1]
        (self.root / "zero.json").write_text(json.dumps(zero), encoding="utf8")
        result = self.payload(
            call("spanpic_compare", before="zero.json", after="one.json")
        )
        self.assertEqual(result["median_change_ms"], 9)
        self.assertIsNone(result["median_change_percent"])
        self.assertIsNone(result["before"]["recorded_usage_totals"])

    def test_symlink_is_rejected_and_the_next_query_still_works(self):
        try:
            (self.root / "link.json").symlink_to(self.root / "one.json")
        except (OSError, NotImplementedError):
            self.skipTest("This environment cannot create symlinks")
        _, error, valid = self.send(
            INIT,
            call("spanpic_summary", file="link.json"),
            call("spanpic_summary", file="one.json"),
        )
        self.assertTrue(error["result"]["isError"])
        self.assertNotIn("private", str(error))
        self.assertFalse(valid["result"]["isError"])

    def test_otlp(self):
        span = {
            "name": "private span",
            "traceId": "a" * 32,
            "spanId": "b" * 16,
            "startTimeUnixNano": "1000000",
            "endTimeUnixNano": "3000000",
        }
        otlp = {"resourceSpans": [{"scopeSpans": [{"spans": [span]}]}]}
        (self.root / "otel.json").write_text(json.dumps(otlp), encoding="utf-8")
        result = self.payload(call("spanpic_summary", file="otel.json"))
        self.assertEqual(result["all_runs"]["elapsed_ms"]["median"], 2)
        self.assertIsNone(result["all_runs"]["recorded_usage_totals"])

    def test_scan_rule_names_and_saved_coverage(self):
        rules = ["coverage-gap", "async-foreach", "higher-peak"]
        data = {
            "schema": "spanpic-project/1",
            "kind": "scan",
            "coverage": {"covered": 3, "total": 4, "path": "private/coverage.xml"},
            "findings": [
                {"rule": rule, "severity": "low", "path": "private"} for rule in rules
            ],
        }
        (self.root / "scan.json").write_text(json.dumps(data), encoding="utf8")
        result = self.payload(call("spanpic_review", file="scan.json"))
        self.assertNotIn("private", str(result))
        self.assertEqual(result["saved_coverage"], {"covered": 3, "total": 4})
        self.assertEqual([r["rule"] for r in result["findings"]], rules)

    def test_review(self):
        data = {
            "schema": "spanpic-project/1",
            "kind": "verify",
            "ok": False,
            "delta_ms": -20,
            "delta_pct": -25,
            "before": {"median_ms": 80, "passed": 9, "commit": "secret"},
            "after": {"median_ms": 60, "failed": 1, "peak_bytes": "secret"},
            "findings": [
                {
                    "path": "secret.py",
                    "line": 10,
                    "severity": "high",
                    "rule": "candidate-failed",
                    "title": "secret title",
                    "detail": "secret body",
                }
            ]
            * 20
            + [{"rule": "secret rule", "severity": "secret severity"}],
        }
        (self.root / "review.json").write_text(json.dumps(data), encoding="utf8")
        msg = call("spanpic_review", file="review.json")
        result = self.payload(msg)
        self.assertNotIn("secret", str(result))
        self.assertEqual(result["delta_pct"], -25)
        self.assertEqual(result["delta_ms"], -20)
        self.assertEqual(result["after"], {"median_ms": 60, "failed": 1})
        self.assertEqual(result["findings"][0]["line"], 10)
        self.assertEqual(result["next_offset"], 20)
        extra = self.payload(call("spanpic_review", file="review.json", offset=20))
        self.assertNotIn("secret", str(extra))
        self.assertEqual(extra["findings"][0]["rule"], "other")
        named = self.payload(msg, show=True)
        self.assertEqual(named["findings"][0]["path"], "secret.py")
        self.assertNotIn("secret body", str(named))

    def test_benchmark_and_malformed_review(self):
        data = {
            "format": "spanpic.bench.v1",
            "series": [
                {
                    "commit": "a" * 40,
                    "samples": [{"ms": 10, "exit": 0, "timeout": False}],
                },
                {
                    "commit": "b" * 40,
                    "samples": [{"ms": 20, "exit": 0, "timeout": False}],
                },
            ],
        }
        path = self.root / "bench.json"
        path.write_text(json.dumps(data), encoding="utf8")
        msg = call("spanpic_review", file="bench.json")
        result = self.payload(msg)
        self.assertNotIn("a" * 12, str(result))
        self.assertEqual(result["revisions"][1]["change_percent"], 100)
        self.assertEqual(
            self.payload(msg, show=True)["revisions"][0]["commit"], "a" * 12
        )
        path.write_text(
            '{"schema":"spanpic-project/1","kind":"scan","findings":[null]}',
            encoding="utf8",
        )
        self.assertTrue(self.send(INIT, msg)[-1]["result"]["isError"])

    def test_bad_inputs_and_recovery(self):
        (self.root / "broken.json").write_text("private data", encoding="utf-8")
        responses = self.send(
            INIT,
            "{",
            "x" * 140000,
            request("unknown"),
            call("spanpic_summary", file="broken.json"),
            call("spanpic_summary", file="folder/one.json"),
            call("spanpic_summary", file="one.json", run=True),
            request("ping"),
        )
        self.assertEqual(
            [r["error"]["code"] for r in responses[1:4]], [-32700, -32600, -32601]
        )
        for reply in responses[4:7]:
            self.assertTrue(reply["result"]["isError"])
            self.assertNotIn("private", str(reply))
        self.assertEqual(responses[-1]["result"], {})


if __name__ == "__main__":
    unittest.main()
