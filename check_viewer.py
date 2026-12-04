"""Optional end-to-end checks. See CONTRIBUTING.md for browser setup."""

import json
import os
from pathlib import Path
from threading import Thread

import spanpic
from PIL import Image
from playwright.sync_api import expect, sync_playwright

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
    expect(page.locator("#importNotice")).to_contain_text("v1")
    rows = [
        {"name": "private", "parent": None, "start": i, "duration": 1, "failed": False}
        for i in range(1041)
    ]
    load({"title": "private", "version": 1, "spans": rows})
    expect(page.locator("#title")).to_have_text("private")
    for _ in range(26):
        page.click("#next")
    assert "1041" in page.inner_text("#page")
    page.check("#hide")
    page.click("#copy")
    expect(page.locator("#notice")).to_have_text("Copied.")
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
    # A child can arrive from another service before its parent, even when
    # their nanosecond timestamps are identical. Keep both the edge and cost.
    page.uncheck("#hide")
    origin = 1_700_000_000_000_000_009

    def resource(service, language, span):
        span.update(traceId="a" * 32, startTimeUnixNano=str(origin))
        return {
            "resource": {
                "attributes": [
                    {"key": "service.name", "value": {"stringValue": service}},
                    {
                        "key": "telemetry.sdk.language",
                        "value": {"stringValue": language},
                    },
                ]
            },
            "scopeSpans": [{"spans": [span]}],
        }

    otlp = {
        "resourceSpans": [
            resource(
                "worker",
                "python",
                {
                    "name": "generate",
                    "spanId": "2" * 16,
                    "parentSpanId": "1" * 16,
                    "endTimeUnixNano": str(origin + 40_125_000),
                    "status": {"code": 2},
                    "attributes": [
                        {
                            "key": "gen_ai.request.model",
                            "value": {"stringValue": "demo-model"},
                        },
                        {
                            "key": "gen_ai.usage.input_tokens",
                            "value": {"intValue": "52"},
                        },
                        {"key": "spanpic.usd", "value": {"doubleValue": 0.025}},
                        {
                            "key": "spanpic.memory_bytes",
                            "value": {"intValue": "1048576"},
                        },
                        {"key": "spanpic.cpu_ms", "value": {"doubleValue": 7}},
                        {"key": "spanpic.retry", "value": {"boolValue": True}},
                    ],
                },
            ),
            resource(
                "api",
                "go",
                {
                    "name": "answer",
                    "spanId": "1" * 16,
                    "endTimeUnixNano": str(origin + 200_000_000),
                },
            ),
        ]
    }
    load(otlp)
    expect(page.locator("#title")).to_have_text("answer")
    expect(page.locator("#source")).to_contain_text("go + python")
    page.click("[data-mode=flame]")
    expect(page.locator(".sp-flame")).to_have_count(2)
    page.click("#zoomIn")
    expect(page.locator("#pan")).to_be_visible()
    page.fill("#pan", "10000")
    expect(page.locator(".sp-flame")).to_have_count(1)
    page.click("#fit")
    page.select_option("#stateFilter", "retry")
    page.fill("#searchSteps", "demo-model")
    page.click("[data-mode=services]")
    edge = page.locator(".sp-edge")
    expect(edge).to_have_count(1)
    for text in ("api", "worker", "40.125 ms"):
        expect(edge).to_contain_text(text)
    page.click("#modelSummary")
    page.fill("#budget", "0.01")
    expect(page.locator("#budgetNote")).to_contain_text("Over budget by $0.015")
    page.click("#resources summary")
    for text in ("1 MiB", "7 ms"):
        expect(page.locator("#resourceInfo")).to_contain_text(text)
    page.check("#hide")
    page.select_option("#language", "id")
    expect(page.locator("#selected")).to_have_text("Langkah 2")
    expect(page.locator("#budgetNote")).to_contain_text("Melebihi anggaran")
    assert "demo-model" not in page.inner_text("#readout")
    page.set_viewport_size({"width": 320, "height": 900})
    fits()
    page.select_option("#language", "en-US")
    page.uncheck("#hide")
    expect(page.locator("#selected")).to_have_text("generate")
    if not page.is_visible("#selectSamples"):
        page.click("#historyLabel")
    page.click("#clearSamples")
    for box in page.locator("#history input").all()[:2]:
        box.check()
    expect(page.locator("#sampleStats")).to_contain_text("Median 860 ms")
    expect(page.locator("#sampleStats")).to_contain_text("p95 1.04 s")

    # Test an actual local collector. New arrivals must keep an older
    # selection intact, even when two runs have identical measurements.
    with spanpic._server(0) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}"
            page.goto(url)
            expect(page.locator("#emptyRuns")).to_be_visible()
            assert page.request.post(url + "/v1/traces", data=otlp).ok
            expect(page.locator("#title")).to_have_text("answer", timeout=10000)
            trace = {"title": "next", "version": 1, "spans": rows[:1]}
            assert page.request.post(url + "/runs", data=trace).ok
            expect(page.locator("#title")).to_have_text("next", timeout=10000)
            page.select_option("#current", "0")
            page.fill("#searchSteps", "generate")
            assert page.request.post(url + "/runs", data=trace).ok
            expect(page.locator("#current option")).to_have_count(3, timeout=10000)
            expect(page.locator("#title")).to_have_text("answer")
            expect(page.locator("#searchSteps")).to_have_value("generate")
            page.click("#pauseLive")
            expect(page.locator("#liveState")).to_have_text("Paused")
        finally:
            server.shutdown()
            worker.join()
    assert not errors, errors
    browser.close()
    print("Viewer checks passed")
