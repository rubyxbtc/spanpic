import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch

import spanpic_bench as bench


def run(ms, exit=0, timeout=False):
    return {"ms": ms, "exit": exit, "timeout": timeout}


def fixture():
    return {
        "format": bench.FORMAT,
        "max_slowdown": 10,
        "series": [
            {"commit": "a" * 40, "samples": [run(10), run(9), run(11)]},
            {"commit": "b" * 40, "samples": [run(11)]},
            {"commit": "c" * 40, "samples": [run(12)]},
        ],
    }


class Reports(unittest.TestCase):
    def test_decimal_budget_and_zero_baseline(self):
        data = fixture()
        for item, ms in zip(data["series"], (0.3, 0.33, 0.3301)):
            item["samples"] = [run(ms)]
        rows = bench.summarize(data)
        self.assertEqual([r["over_budget"] for r in rows], [False, False, True])
        data["series"][0]["samples"] = [run(0)]
        rows = bench.summarize(data)
        self.assertFalse(rows[0]["over_budget"])
        self.assertTrue(rows[1]["over_budget"])
        self.assertIsNone(rows[1]["change_percent"])
        data["series"][0]["samples"] = [run(5e-324)]
        self.assertIsNone(bench.summarize(data)[1]["change_percent"])

    def test_threshold_and_exports(self):
        data = fixture()
        rows = bench.summarize(data)
        self.assertEqual([x["over_budget"] for x in rows], [False, False, True])
        self.assertEqual(rows[0]["p95_ms"], 11)
        self.assertEqual(rows[-1]["change_percent"], 20)
        md = bench.render(data, ".md", False)
        self.assertIn(b"First measured commit over budget `cccccccccccc`", md)
        self.assertIn(b"Waktu per commit", bench.render(data, ".html", True))
        self.assertEqual(json.loads(bench.render(data, ".json", False)), data)
        for badge in (True, False):
            ET.fromstring(bench.render(data, ".svg", False, badge))

    def test_animation(self):
        try:
            from PIL import Image, ImageFont

            ImageFont.load_default(size=15)
        except (ImportError, TypeError):
            self.skipTest("Install Pillow >= 10.1 for optional GIF checks")
        with Image.open(io.BytesIO(bench.render(fixture(), ".gif", False))) as img:
            self.assertGreater(img.n_frames, 2)
            img.seek(img.n_frames - 1)
            self.assertGreater(img.info["duration"], 1000)

    def test_malformed_and_failed(self):
        data = fixture()
        data["series"][0]["samples"].append(run(100, exit=1))
        rows = bench.summarize(data)
        self.assertEqual(rows[0]["failed"], 1)
        self.assertIsNone(rows[-1]["change_percent"])
        self.assertIn(b"failed trials", bench.render(data, ".svg", False, True))
        with self.assertRaises(ValueError):
            bench.render(data, ".svg", False)
        data["series"][0]["samples"] = [run(float("nan"))]
        with self.assertRaises(ValueError):
            bench.render(data, ".html", False)
        data["series"][0]["samples"] = [run(10**350)]
        with self.assertRaises(ValueError):
            bench.summarize(data)
        data = fixture()
        data["series"][0]["commit"] = "<script>alert(1)</script>"
        with self.assertRaises(ValueError):
            bench.render(data, ".html", False)

    def test_watchdog(self):
        result = bench.run_once(
            [sys.executable, "-c", "import time;time.sleep(8)"], Path.cwd(), 0.06
        )
        self.assertTrue(result["timeout"])
        self.assertNotEqual(result["exit"], 0)


@unittest.skipUnless(shutil.which("git"), "Requires git")
class Revisions(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(d.name)
        clean_env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        clean_env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)
        local = patch.dict(os.environ, clean_env, clear=True)
        local.start()
        self.addCleanup(local.stop)
        self.git("init", "-q")
        for n in range(3):
            Path("job.py").write_text(
                f"from pathlib import Path\nPath('scratch').write_text('{n}')\n",
                encoding="utf8",
            )
            self.git("add", "job.py")
            self.git(
                "-c",
                "user.name=Test",
                "-c",
                "user.email=test@example.org",
                "-c",
                "commit.gpgSign=false",
                "commit",
                "-qm",
                str(n),
            )
        Path("job.py").write_text(
            "raise AssertionError('dirty working tree')", encoding="utf8"
        )

    def git(self, *args):
        return subprocess.check_output(["git", *args], text=True).strip()

    def cli(self, *args):
        with (
            contextlib.redirect_stdout(io.StringIO()),
            contextlib.redirect_stderr(io.StringIO()),
        ):
            return bench.main(list(args))

    def test_isolated_history(self):
        original = self.git("status", "--porcelain")
        code = self.cli(
            "bench",
            "HEAD~2",
            "--repeat",
            "2",
            "--history",
            "-o",
            "result.json",
            "--",
            sys.executable,
            "job.py",
        )
        self.assertEqual(code, 0)
        data = json.loads(Path("result.json").read_text())
        self.assertEqual(
            [row["commit"] for row in data["series"]],
            self.git("rev-list", "--reverse", "HEAD").splitlines(),
        )
        self.assertEqual([row["trials"] for row in bench.summarize(data)], [2, 2, 2])
        self.assertEqual(self.cli("bench-report", "result.json", "-o", "review.md"), 0)
        self.assertEqual(self.cli("bench-report", "result.json", "-o", "review.md"), 2)
        Path("review.md").unlink()
        Path("result.json").unlink()
        self.assertEqual(self.git("status", "--porcelain"), original)
        self.assertFalse(Path("scratch").exists())

    def test_explicit_command_and_status(self):
        self.assertEqual(self.cli("bench", "HEAD~1"), 2)
        self.assertEqual(
            self.cli(
                "bench",
                "HEAD~1",
                "--repeat",
                "1",
                "--warmup",
                "0",
                "--",
                sys.executable,
                "-c",
                "raise SystemExit(7)",
            ),
            1,
        )
        self.assertEqual(
            self.cli(
                "bench", "HEAD", "HEAD~1", "--history", "--", sys.executable, "job.py"
            ),
            2,
        )
        self.assertEqual(
            self.cli(
                "bench",
                "--max-slowdown",
                "nan",
                "HEAD~1",
                "--",
                sys.executable,
                "job.py",
            ),
            2,
        )

    @unittest.skipIf(os.name == "nt", "Symlink support varies")
    def test_archive_rejects_links(self):
        Path("ptr").symlink_to("../outside")
        self.git("add", "ptr")
        self.git(
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.org",
            "-c",
            "commit.gpgSign=false",
            "commit",
            "-qm",
            "link",
        )
        self.assertEqual(
            self.cli(
                "bench", "HEAD~1", "--repeat", "1", "--", sys.executable, "job.py"
            ),
            2,
        )


if __name__ == "__main__":
    unittest.main()
