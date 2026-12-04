"""Optional end-to-end checks. See CONTRIBUTING.md for browser setup."""

import json
import os
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(permissions=["clipboard-read", "clipboard-write"])
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 900})
        for path in ("docs.html", "index.html"):
            page.goto((root / path).as_uri())
            fits()
    assert "34.6%" in page.inner_text("#comparison")
    assert "360 ms overlapped" in page.inner_text("#insight")
    page.click("#theme")
    page.select_option("#current", "2")
    assert page.is_hidden("#comparison")
    assert "estimated USD" in page.inner_text("#insight")
    page.click("#play")
    page.click("#form button[type=submit]")
    page.click("#historyLabel")
    page.click("#remember")
    page.reload()
    if not page.is_visible("#restore"):
        page.click("#historyLabel")
    page.click("#restore")
    assert page.inner_text("#title") == "My experiment"
    page.on("dialog", lambda d: d.accept())
    page.click("#forget")

    def load(data):
        page.set_input_files(
            "#file",
            {
                "name": "run.json",
                "mimeType": "application/json",
                "buffer": json.dumps(data).encode(),
            },
        )

    load({})
    page.wait_for_function(
        "document.querySelector('#notice').textContent.includes('v1')"
    )
    rows = [
        {"name": "private", "parent": None, "start": i, "duration": 1, "failed": False}
        for i in range(1041)
    ]
    load({"title": "private", "version": 1, "spans": rows})
    page.wait_for_function("document.querySelector('#title').textContent==='private'")
    for _ in range(26):
        page.click("#next")
    assert "1041" in page.inner_text("#page")
    page.check("#hide")
    page.click("#copy")
    md = page.evaluate("navigator.clipboard.readText()")
    assert "private" not in md and "Step 1041" in md
    for ext in ("png", "gif", "json"):
        with page.expect_download() as pending:
            page.click("#" + ext)
        file = pending.value.path()
        if ext == "json":
            assert (
                "private" not in file.read_text()
                and len(json.loads(file.read_text())["spans"]) == 1041
            )
        else:
            assert "-27." in pending.value.suggested_filename
            with Image.open(file) as img:
                assert img.n_frames == (15 if ext == "gif" else 1)
                for i in range(img.n_frames):
                    img.seek(i)
                    img.load()
    assert not errors, errors
    browser.close()
    print("Viewer checks passed")
