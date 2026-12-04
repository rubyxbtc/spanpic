"""Exercise the shipped workbench in a browser without network access."""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent


def record(folder, name, success):
    path = folder / name
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "spanpic",
            "test",
            "--repeat",
            "1",
            "-o",
            str(path),
            "--",
            sys.executable,
            "-c",
            f"raise SystemExit({0 if success else 1})",
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert result.returncode == (0 if success else 1), result.stderr
    assert json.loads(path.read_text())["ok"] == success
    return path


def exercise(page, folder):
    base = (ROOT / "lab.html").as_uri()
    page.goto(base + "?lang=id#review")
    expect(page.locator("#pairResult")).to_contain_text("simulasi")
    skip = page.get_by_role("link", name="Langsung ke konten")
    skip.focus()
    page.keyboard.press("Enter")
    expect(page.locator("#main")).to_be_focused()
    expect(page.locator("#lab-review")).to_be_visible()
    assert page.url.endswith("#review")
    expect(page.locator("#query")).to_have_attribute("aria-label", "Cari alat")
    page.locator("#pair0").set_input_files(record(folder, "before.json", True))
    expect(page.locator("#pairResult")).to_contain_text("Buka kedua")
    page.locator("#pair1").set_input_files(record(folder, "after.json", False))
    expect(page.locator("#pairResult")).to_contain_text("gagal")
    page.select_option("#language", "en-US")
    expect(skip).to_have_count(0)
    expect(page.locator("#skip")).to_have_text("Skip to content")
    expect(page.locator("#pairResult")).to_contain_text("failed")
    assert "Simulated comparison" not in page.inner_text("#pairResult")
    page.click("#advanced")
    with page.expect_download() as event:
        page.click("#pairSave")
    assert "Failed" in Path(event.value.path()).read_text()
    page.keyboard.press("Control+k")
    page.fill("#query", "recent work")
    page.press("#query", "Enter")
    expect(page.locator("#keep")).not_to_be_checked()
    page.check("#keep")
    page.click('#tools a[href="#review"]')
    page.locator("#pair1").set_input_files(folder / "after.json")
    page.click('#tools a[href="#history"]')
    expect(page.locator("#lab-history")).to_contain_text("Test comparison")
    page.once("dialog", lambda d: d.accept())
    page.click("#clearRecent")
    expect(page.locator("#lab-history")).to_contain_text("Nothing saved")
    page.click('#tools a[href="#review"]')
    page.locator("#pair1").set_input_files(
        {
            "name": "bad.json",
            "mimeType": "application/json",
            "buffer": b'{"kind":"test"}',
        }
    )
    expect(page.locator("#pairNotice")).to_be_visible()
    assert not page.locator("#pairSave").count()
    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 820})
        for name in (
            "home",
            "code",
            "review",
            "network",
            "usage",
            "models",
            "history",
            "setup",
        ):
            page.goto(base + "?lang=en-US#" + name)
            expect(page.locator("#lab-" + name)).to_be_visible()
            assert "did not load" not in page.inner_text("#pages")
            assert page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            ), (name, width)
    page.goto((ROOT / "web/workspace.html").as_uri() + "?lang=id#code")
    expect(page.locator("#lab-code")).to_be_visible()
    page.click("#theme")
    page.select_option("#language", "en-US")
    expect(page.locator("#heading")).to_have_text("Inspect a change")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(offline=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            exercise(page, Path(directory))
            assert not errors, errors
        finally:
            browser.close()
    print("Workbench checks passed")
