"""Regression tests for project reports, kept independent of optional SDKs."""

import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import spanpic_scan as sp


class ProjectTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def put(self, path, text):
        p = self.root / path
        p.parent.mkdir(exist_ok=True, parents=True)
        p.write_text(text, encoding="utf8")
        return p

    def test_reads_project_without_importing_source_or_exposing_contents(self):
        self.put(
            "app.py",
            'import fastapi\nraise RuntimeError("private-message")\ndef f(cache=[]):\n    for row in rows:\n        client.get(row)\n',
        )
        self.put("tests/test_one.py", "assert True")
        self.put(
            "package.json", '{"dependencies":{"next":"git+https://secret-token@host"}}'
        )
        self.put("requirements.txt", "django>=4\n-r private.txt\n")
        self.put("pyproject.toml", '[project]\ndependencies = ["flask>=3"]\n')
        self.put("go.mod", "module test\nrequire github.com/gin-gonic/gin v1.0.0")
        self.put("queries.sql", "select * from products;")
        self.put(
            "ui.ts",
            "for (const id of ids) { await fetch(id) }\nitems.forEach(async item => save(item))",
        )
        self.put("coverage.xml", '<coverage lines-valid="8" lines-covered="5"/>')
        self.put("node_modules/bad.js", "ignored")
        self.put(".private/secret.py", "broken(")
        data = sp.scan_project(self.root)
        self.assertEqual(data["files"], 9)
        self.assertEqual(data["test_files"], 1)
        self.assertEqual(data["coverage"]["covered"], 5)
        self.assertEqual(
            data["frameworks"], ["Django", "FastAPI", "Flask", "Gin", "Next.js"]
        )
        self.assertNotIn("secret-token", json.dumps(data))
        self.assertNotIn("private-message", json.dumps(data))
        hits = {(f["rule"], f["path"], f["line"]) for f in data["findings"]}
        self.assertIn(("loop-io", "app.py", 5), hits)
        self.assertIn(("shared-default", "app.py", 3), hits)
        self.assertIn(("loop-io", "ui.ts", 1), hits)
        self.assertIn(("async-foreach", "ui.ts", 2), hits)
        self.assertIn(("sql-columns", "queries.sql", 1), hits)

    def test_broken_inputs_and_bounds(self):
        self.put("broken.py", "def a(")
        self.put("package.json", "{")
        self.put("large.py", " " * (sp.MAX_FILE + 1))
        self.put("coverage.xml", "<coverage />")
        data = sp.scan_project(self.root, lang="id")
        self.assertEqual(data["findings"][0]["rule"], "syntax")
        self.assertIn("Parser Python berhenti", sp.render_report(data, lang="id"))
        self.assertEqual(data["skipped"], 3)
        with patch.object(sp, "MAX_FILES", 1):
            self.assertTrue(sp.scan_project(self.root)["truncated"])

    def test_duplicate_and_branch_signal(self):
        code = "def classify(value):\n" + "".join(
            f'    if value == {i}: return "bucket {i}"\n' for i in range(15)
        )
        self.put("one.py", code)
        self.put("two.py", code)
        rules = [f["rule"] for f in sp.scan_project(self.root)["findings"]]
        self.assertIn("duplicate", rules)
        self.assertEqual(rules.count("large-function"), 2)

    @unittest.skipIf(os.name == "nt", "Creating symlinks may require extra privileges")
    def test_skips_links_and_rejects_linked_history(self):
        outside = self.root / ".other"
        self.put(".other/private.py", "broken(")
        (self.root / "link.py").symlink_to(outside / "private.py")
        (self.root / "dir").symlink_to(outside, target_is_directory=True)
        (self.root / ".spanpic").symlink_to(outside, target_is_directory=True)
        self.assertEqual(sp.scan_project(self.root)["files"], 0)
        with self.assertRaises(ValueError):
            sp.history(self.root)
        with self.assertRaises(ValueError):
            sp._store(self.root, {})

    def test_coverage_gaps_and_bug_report(self):
        self.put(
            "coverage.xml",
            '<coverage lines-covered="3" lines-valid="5"><class filename="search.py"><line number="9" hits="0"/><line number="12" hits="0"/></class></coverage>',
        )
        scan = sp.scan_project(self.root)
        self.assertEqual(
            [(f["path"], f["line"]) for f in scan["findings"]], [("search.py", 9)]
        )
        path = self.put("scan.json", json.dumps(scan))
        dest = self.root / "bug.md"
        self.assertEqual(
            sp.main(
                [
                    "report",
                    str(path),
                    "--format",
                    "bug",
                    "--steps",
                    "Empty cache",
                    "--expected",
                    "One retry",
                    "-o",
                    str(dest),
                ]
            ),
            0,
        )
        text = dest.read_text(encoding="utf8")
        self.assertIn("Empty cache", text)
        self.assertIn("One retry", text)
        self.assertIn("Report environment", text)

    def test_mask_rebuilds_report_and_html_is_inert(self):
        data = sp.scan_project(self.root)
        data.update(dependencies=["private-label"], extra="private-label")
        data["findings"] = [
            dict(
                rule="private-label",
                severity="high",
                title="<script>alert(1)</script>",
                detail="private-label",
                path="private-label",
                line=7,
            )
        ]
        for fmt in sp.FORMATS:
            self.assertNotIn("private-label", sp.render_report(data, fmt, mask=True))
        self.assertNotIn("<script>", sp.render_report(data, "html"))
        self.assertIn("file-1:7", sp.render_report(data, "ai", mask=True))
        self.assertIn("1 flagged", sp.render_report(data, "badge"))
        self.assertIn("Cara mengulang", sp.render_report(data, "bug", lang="id"))

    def test_readme_and_scan_comparison(self):
        before = sp.scan_project(self.root)
        self.put("job.py", "def wrong(")
        after = sp.scan_project(self.root)
        result = sp.compare(before, after)
        self.assertFalse(result["ok"])
        self.assertIn("Python parser", sp.render_report(result))
        self.assertNotIn("job.py", sp.render_report(result, "readme"))
        self.assertTrue(sp.compare(after, after)["ok"])
        with self.assertRaises(ValueError):
            sp.compare(before, after, 2)

    def test_repeated_python_command_and_failed_run(self):
        self.put(
            "test_work.py",
            "import unittest\nclass Work(unittest.TestCase):\n    def test_true(self): self.assertTrue(True)\n",
        )
        command = [sys.executable, "-m", "unittest"]
        data = sp.measure(command, self.root, repeat=2)
        self.assertTrue(data["ok"])
        self.assertEqual(data["passed"], 2)
        self.assertEqual(data["failed"], 0)
        self.assertGreater(data["median_ms"], 0)
        self.assertGreaterEqual(data["p95_ms"], data["median_ms"])
        if sys.platform.startswith("linux"):
            self.assertGreater(data["peak_bytes"], 0)
            self.assertGreaterEqual(data["cpu_ms"], 0)
        self.put(
            "test_work.py",
            'import unittest\nclass Work(unittest.TestCase):\n    def test_true(self): self.fail("private-text")\n',
        )
        failed = sp.measure(command, self.root)
        self.assertFalse(failed["ok"])
        self.assertEqual(failed["failed"], 1)
        self.assertEqual(failed["findings"][0]["path"], "test_work.py")
        self.assertEqual(failed["findings"][0]["line"], 3)
        self.assertNotIn("private-text", json.dumps(failed))
        self.assertFalse(sp.compare(data, failed)["ok"])
        self.assertFalse(sp.compare(failed, data, 10)["ok"])

    def test_known_and_unrecognized_counts(self):
        for lines, expected in [
            (
                ["Ran 6 tests in 0.01s", "FAILED (failures=1, errors=2, skipped=1)"],
                (2, 3, 1),
            ),
            (["2 failed, 4 passed, 1 skipped in 0.3s"], (4, 2, 1)),
            (["# pass 7", "# fail 0", "# skipped 1"], (7, 0, 1)),
            (
                [
                    "test result: ok. 2 passed; 0 failed; 1 ignored",
                    "test result: ok. 1 passed; 0 failed; 0 ignored",
                ],
                (3, 0, 1),
            ),
            (["Tests: 2 failed, 1 passed, 3 total"], (1, 2, 0)),
            (["Done"], None),
        ]:
            parser = sp._TestCounts()
            for line in lines:
                parser.feed(line)
            self.assertEqual(parser.counts, expected)

    def test_timing_threshold_and_history(self):
        original = sp.measure([sys.executable, "-c", "pass"], self.root)
        self.assertIsNone(original["passed"])

        def timed(ms):
            sample = dict(original["samples"][0], elapsed_ms=ms)
            return dict(original, samples=[sample], median_ms=ms, p95_ms=ms)

        first = timed(100)
        second = timed(110)
        self.assertTrue(sp.compare(first, second, 10)["ok"])
        second = timed(111)
        result = sp.compare(first, second, 10)
        self.assertFalse(result["ok"])
        self.assertEqual(result["delta_pct"], 11)
        for value in (float("nan"), -1, float("inf")):
            with self.assertRaises(ValueError):
                sp.compare(first, second, value)
        sp._store(self.root, first)
        sp._store(self.root, second)
        self.put(".spanpic/history/broken.json", "{")
        timeline = sp.history(self.root, 10)
        self.assertEqual(len(timeline["entries"]), 2)
        self.assertEqual(timeline["skipped"], 1)
        self.assertEqual(timeline["findings"][0]["rule"], "history-slowdown")

    def test_history_and_verify_agree_at_decimal_limit(self):
        before = {
            "schema": sp.SCHEMA,
            "kind": "test",
            "command": "same-command",
            "ok": True,
            "count": 1,
            "median_ms": 0.03,
            "p95_ms": 0.03,
            "findings": [],
        }
        after = dict(before, median_ms=0.0339, p95_ms=0.0339)
        self.assertTrue(sp.compare(before, after, 13)["ok"])
        for i, report in enumerate((before, after)):
            self.put(f".spanpic/history/{i}.json", json.dumps(report))
        self.assertEqual(sp.history(self.root, 13)["findings"], [])
        self.assertEqual(
            sp.history(self.root, 12)["findings"][0]["rule"], "history-slowdown"
        )

    def test_zero_baseline_and_summary_only_compatibility(self):
        before = {
            "schema": sp.SCHEMA,
            "kind": "test",
            "ok": True,
            "count": 1,
            "median_ms": 0,
            "p95_ms": 0,
            "findings": [],
        }
        self.assertTrue(sp.compare(before, before, 0)["ok"])
        after = dict(before, median_ms=10, p95_ms=10)
        result = sp.compare(before, after, 50)
        self.assertFalse(result["ok"])
        self.assertEqual(result["delta_ms"], 10)
        self.assertIsNone(result["delta_pct"])
        self.assertIn("zero baseline", sp.render_report(result))
        self.assertIn("median awal nol", sp.render_report(result, lang="id", mask=True))

    def test_verify_rejects_inconsistent_measurements(self):
        sample = {"elapsed_ms": 50, "exit_code": 0, "passed": 1, "failed": 0}
        report = {
            "schema": sp.SCHEMA,
            "kind": "test",
            "ok": True,
            "count": 1,
            "samples": [sample],
            "median_ms": 50,
            "p95_ms": 50,
            "passed": 1,
            "failed": 0,
            "findings": [],
        }
        self.assertTrue(sp.compare(report, report)["ok"])
        for change in (
            {"failed": 1},
            {"passed": True},
            {"count": 2},
            {"median_ms": 1},
            {"p95_ms": 49},
            {"peak_bytes": -1},
            {"cpu_ms": float("nan")},
            {"samples": [dict(sample, exit_code=1)]},
            {"samples": [dict(sample, failed=1)]},
            {"samples": [dict(sample, passed=0)]},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                sp.compare(report, dict(report, **change))

    def test_cli_files_cannot_be_overwritten(self):
        dest = self.root / "scan.json"
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(
                sp.main(["scan", str(self.root), "--save", "-o", str(dest)]), 0
            )
            with self.assertRaises(SystemExit) as error:
                sp.main(["scan", str(self.root), "-o", str(dest)])
            self.assertEqual(error.exception.code, 2)
        self.assertEqual(json.loads(dest.read_text())["schema"], sp.SCHEMA)
        self.assertEqual(len(sp.history(self.root)["entries"]), 1)
        out = self.root / "report.html"
        self.assertEqual(sp.main(["report", str(dest), "-o", str(out)]), 0)
        self.assertIn("<table>", out.read_text(encoding="utf8"))
        result = self.root / "result.json"
        self.assertEqual(
            sp.main(
                [
                    "test",
                    "--cwd",
                    str(self.root),
                    "-o",
                    str(result),
                    "--",
                    sys.executable,
                    "-c",
                    "raise SystemExit(5)",
                ]
            ),
            1,
        )
        self.assertEqual(json.loads(result.read_text())["samples"][0]["exit_code"], 5)

    @unittest.skipUnless(shutil.which("git"), "Git not installed")
    def test_git_summary_excludes_contents_and_untracked_files(self):
        def git(*args):
            subprocess.run(
                [
                    "git",
                    "-c",
                    "user.name=Test",
                    "-c",
                    "user.email=test@example.invalid",
                    "-c",
                    "commit.gpgsign=false",
                    *args,
                ],
                cwd=self.root,
                check=True,
                capture_output=True,
            )

        git("init")
        self.put("one.py", "x=1\n")
        git("add", "one.py")
        git("commit", "-m", "one")
        self.put("one.py", 'x="private-text"\n')
        self.put("two.py", "y=1\n")
        report = sp.git_diff(self.root)
        self.assertEqual(report["changes"], [dict(path="one.py", added=1, removed=1)])
        self.assertNotIn("private-text", sp.render_report(report))
        git("commit", "-am", "two")
        self.assertEqual(
            sp.git_diff(self.root, "HEAD~1", "HEAD")["changes"], report["changes"]
        )
        with self.assertRaises(ValueError):
            sp.git_diff(self.root, "--help")


if __name__ == "__main__":
    unittest.main()
