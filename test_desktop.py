"""Headless desktop checks. CI also exercises the packaged window."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import spanpic_desktop as desk


class DesktopTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_recent_folders_are_opt_in_and_bounded(self):
        config = self.root / "prefs" / "desktop.json"
        self.assertEqual(desk.preferences(config), {})
        desk.save_preferences(config, "id", True, [str(n) for n in range(13)])
        self.assertEqual(desk.preferences(config)["paths"], [str(n) for n in range(10)])
        desk.save_preferences(config, "en", False, ["private path"])
        self.assertNotIn("private path", config.read_text(encoding="utf-8"))
        self.assertEqual(
            desk.preferences(config), {"lang": "en", "remember": False, "paths": []}
        )

    def test_invalid_preferences_do_not_block_startup(self):
        file = self.root / "desktop.json"
        for value in (
            "bad json",
            "null",
            '{"lang": [], "remember": true, "paths": [2, null]}',
        ):
            file.write_text(value, encoding="utf-8")
            self.assertFalse(desk.preferences(file).get("paths"))

    def test_failed_save_preserves_the_report_and_cleans_up(self):
        path = self.root / "report.html"
        path.write_bytes(b"previous report")
        window = Mock(lang="en", tr=lambda en, id: en)
        tk = Mock()
        tk.filedialog.asksaveasfilename.return_value = str(path)
        with patch.dict("sys.modules", tkinter=tk):
            with patch.object(desk.os, "replace", side_effect=OSError("busy")):
                desk.Desktop.write_page(window, "replacement", "report.html")
            window.error.assert_called_once()
            window.open_url.assert_not_called()
            self.assertEqual(path.read_bytes(), b"previous report")
            self.assertEqual(list(self.root.iterdir()), [path])
            desk.Desktop.write_page(window, "new report · HTML", "report.html")
            self.assertEqual(path.read_text(encoding="utf-8"), "new report · HTML")
            window.open_url.assert_called_once()

    def test_viewer_escapes_embedded_markup_and_keeps_both_runs(self):
        paths = []
        for i in range(2):
            file = self.root / f"input {i}.json"
            run = {
                "version": 1,
                "title": f"sample-{i}</script>",
                "spans": [
                    {
                        "name": "work",
                        "start": 0,
                        "duration": i + 1,
                        "parent": None,
                        "failed": False,
                    }
                ],
            }
            file.write_text(json.dumps(run), encoding="utf-8")
            paths.append(file)
        html = desk.trace_page(paths)
        for i in range(2):
            self.assertIn(f"sample-{i}\\u003c/script>", html)
        self.assertNotIn("sample-0</script>", html)
        self.assertIn("connect-src 'none'", html)

    def test_rejects_empty_and_invalid_traces(self):
        with self.assertRaises(ValueError):
            desk.trace_page([])
        bad = self.root / "bad.json"
        bad.write_text("{}", encoding="utf-8")
        with self.assertRaises(ValueError):
            desk.trace_page([bad])

    def test_workbench_is_local_in_both_languages(self):
        for lang, query in (("id", "id"), ("en", "en-US")):
            url = desk.workbench(lang)
            self.assertTrue(url.startswith("file:"))
            self.assertTrue(url.endswith("workspace.html?lang=" + query))

    def test_review_masks_paths_without_changing_local_report(self):
        (self.root / "private_name.py").write_text("def broken(\n", encoding="utf-8")
        result = desk.scan_project(self.root, lang="id")
        self.assertGreater(len(result["findings"]), 0)
        for fmt in ("ai", "bug", "readme", "markdown", "badge"):
            self.assertNotIn(
                "private_name.py",
                desk.render_report(result, fmt=fmt, lang="id", mask=True),
            )
        self.assertIn(
            "private_name.py", desk.render_report(result, fmt="html", lang="id")
        )

    def test_location(self):
        self.assertEqual(desk.location({"path": "test.py", "line": 17}), "test.py:17")
        self.assertEqual(desk.location({"path": "src", "line": None}), "src")


if __name__ == "__main__":
    unittest.main()
