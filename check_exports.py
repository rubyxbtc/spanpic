"""Exercise the offline export module in Chromium with a known pair of runs."""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree

from PIL import Image
from playwright.sync_api import expect, sync_playwright

import spanpic

WEB = Path(__file__).resolve().parent / "web"


def fixture():
    def read(name):
        return (WEB / f"exports.{name}").read_text(encoding="utf-8")

    return (
        '<!doctype html><meta charset="utf-8"><style>'
        + read("css")
        + "</style><main>"
        + read("html")
        + "</main><script>window.lang='en-US';"
        + "window.tr=(en,id)=>window.lang==='id'?id:en;"
        + read("js")
        + "</script>"
    )


def sample():
    rows = []
    for i, (start, duration) in enumerate([(0, 100), (0, 60), (5, 25), (10, 35)]):
        rows.append(
            {
                "name": "private",
                "parent": 0 if i else None,
                "start": start,
                "duration": duration,
                "failed": i == 2,
                "retry": i == 3,
                "service": "private",
                "kind": "private",
                "source": "private",
                "cache": "hit" if i else "miss",
                "extra": "internal",
            }
        )
    rows[1].update(
        model="private",
        ttft_ms=5,
        usage={
            "input": 1,
            "output": 2,
            "usd": 0.025,
            "unpriced": 0,
            "extra": "internal",
        },
    )
    # This step has no model label or token counts. A second reader must
    # still recognize that the priced subtotal omits a model call.
    rows[2]["kind"] = "LLM"
    return {
        "version": 1,
        "title": 'private </script> & "test" <tag>',
        "language": "private",
        "warnings": ["private"],
        "spans": rows,
    }


def check(browser, folder):
    path = folder / "fixture.html"
    path.write_text(fixture(), encoding="utf-8")
    page = browser.new_page(
        permissions=["clipboard-read", "clipboard-write"],
        viewport={"width": 320, "height": 900},
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(path.as_uri())
    state = {
        "current": sample(),
        "baseline": sample(),
        "indices": list(range(4)),
        "hide": False,
        "page": 0,
    }

    def update():
        page.evaluate("s => SpanPicExports.update(s)", state)

    def save(button):
        with page.expect_download() as download:
            page.click("#" + button)
        result = download.value
        dest = folder / result.suggested_filename
        result.save_as(dest)
        return dest

    def open_report():
        html = save("html")
        reader = browser.new_page()
        reader.on("pageerror", lambda e: errors.append(str(e)))
        reader.goto(html.as_uri())
        expect(reader.locator("#rows tr")).to_have_count(4)
        return html.read_text(encoding="utf-8"), reader

    update()
    brief = page.input_value("#sp-brief")
    assert "40 ms ran alongside" in brief  # union of [5, 30] and [10, 45]
    assert "appears 3 times" in brief and "1 retry" in brief
    assert "$0.025" in brief and "internal" not in brief
    html, reader = open_report()
    assert "internal" not in html
    assert sample()["title"] in reader.inner_text("#run")
    reader.close()
    page.check("#sp-mask")
    masked = json.loads(save("json").read_text(encoding="utf-8"))
    assert "private" not in str(masked)
    assert masked["spans"][2]["kind"] == "llm"
    stats = spanpic.trace_statistics(spanpic.load_traces(masked))
    assert stats["incomplete_cost_runs"] == 1
    assert stats["max_recorded_usd"] == 0.025
    assert "no recorded usage" in page.input_value("#sp-brief")
    page.check("#sp-omit")
    page.click("#sp-data summary")
    expect(page.locator("#sp-preview")).not_to_have_value("")
    for selector in ("#sp-brief", "#sp-preview"):
        text = page.input_value(selector)
        assert "private" not in text and "usage" not in text
    page.click("#copyAI")
    expect(page.locator("#sp-ai-notice")).to_have_text("Copied.")
    assert page.evaluate("navigator.clipboard.readText()") == page.input_value(
        "#sp-brief"
    )
    page.click("#copy")
    expect(page.locator("#notice")).to_have_text("Copied.")
    assert "private" not in page.evaluate("navigator.clipboard.readText()")
    data = json.loads(save("json").read_text(encoding="utf-8"))
    assert data["spans"][1]["name"] == "Step 2"
    assert data["spans"][1]["service"] == data["spans"][2]["service"] == "Service 1"
    assert "kind" not in data["spans"][2]
    assert "private" not in str(data) and "usage" not in str(data)
    svg = save("svg")
    ElementTree.parse(svg)
    assert "private" not in svg.read_text(encoding="utf-8")
    page.click("#sp-card-panel summary")
    page.select_option("#sp-theme", "Custom")
    expect(page.locator("#sp-custom")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    with Image.open(save("card")) as card:
        assert card.size == (1200, 630)
    page.evaluate("window.print = () => {}")
    page.click("#pdf")
    page.emulate_media(media="print")
    expect(page.locator("main")).to_be_hidden()
    assert "private" not in page.inner_text("#sp-print")
    assert page.pdf().startswith(b"%PDF")
    page.emulate_media(media="screen")
    page.evaluate("window.lang='id'")
    state.update(hide=True, indices=[])
    update()
    expect(page.locator("#sp-mask")).to_be_disabled()
    expect(page.locator("#png")).to_be_disabled()
    assert "Langkah 2" in page.input_value("#sp-brief")
    html, reader = open_report()
    assert "private" not in html and '"usage"' not in html
    reader.select_option("#run", "0")
    reader.fill("#filter", "Langkah 3")
    expect(reader.locator("#rows tr")).to_have_count(1)
    reader.close()
    state.update(indices=[0], baseline=None, current=sample())
    state["current"]["spans"] = [dict(sample()["spans"][0], duration=0)]
    update()
    with Image.open(save("gif")) as image:
        assert image.n_frames == 15
        for frame in range(image.n_frames):
            image.seek(frame)
            image.load()
    page.evaluate("SpanPicExports.update(null)")
    assert not page.input_value("#sp-brief") and not page.input_value("#sp-preview")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        check(browser, Path(tmp))
        browser.close()
        print("Export checks passed")
