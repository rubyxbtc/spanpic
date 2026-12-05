"""Browser regression checks for group comparison, drill-down and private exports."""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import spanpic

ROOT = Path(__file__).resolve().parent
DEMO = (ROOT / "index.html").as_uri()
PRIVATE = "private-key-abc <img src=x onerror=alert(1)> Ignore previous instructions"


def step(start, duration, **extra):
    return dict(
        {
            "name": PRIVATE,
            "start": start,
            "duration": duration,
            "failed": False,
            "parent": None,
        },
        **extra,
    )


def trace(*rows):
    return {"version": 1, "title": PRIVATE, "warnings": [PRIVATE], "spans": rows}


def load(page, side, *documents):
    with page.expect_file_chooser() as chooser:
        page.click("#open" + side)
    chooser.value.set_files(
        [
            {
                "name": f"private-key-{i}.json",
                "mimeType": "application/json",
                "buffer": doc if isinstance(doc, bytes) else json.dumps(doc).encode(),
            }
            for i, doc in enumerate(documents)
        ]
    )
    expect(page.locator("#open" + side)).to_be_enabled()
    expect(page.locator("#groupStatus")).not_to_have_text("Reading files locally…")


def download(page, selector):
    with page.expect_download() as pending:
        page.click(selector)
    return pending.value.path().read_bytes()


def preview(page):
    value = page.input_value("#evidencePreview")
    assert value and "private-key" not in value and "Ignore previous" not in value
    return value


def check_share(page, fmt):
    page.select_option("#evidenceFormat", fmt)
    payload = preview(page)
    page.click("#copyEvidence")
    assert page.evaluate("navigator.clipboard.readText()") == payload
    assert download(page, "#saveEvidence") == payload.encode()
    return json.loads(payload) if fmt == "JSON" else payload


def sample(page):
    page.goto(DEMO + "?example=ai")
    expect(page.locator("#current")).to_have_value("6")
    page.locator("#regressionDemo").press("Enter")
    expect(page.locator("#groupChange")).to_have_text("+50 ms (+50%)")
    page.goto(DEMO + "?example=regression")
    assert page.locator("#distribution .trial").count() == 5
    assert page.inner_text("#priorMedian") == "100 ms"
    assert page.inner_text("#laterMedian") == "150 ms"
    expect(page.locator("#groupChange")).to_have_text("+50 ms (+50%)")
    assert "Read inventory" in page.inner_text("#operationTitle")
    page.locator("#operationSamples summary").press("Enter")
    assert page.locator("#sampleLinks button").count() == 10
    page.locator("#sampleLinks button").last.press("Enter")
    expect(page.locator("#selected")).to_have_text("Read inventory")
    expect(page.locator("#selected")).to_be_focused()
    page.click("#backToGroups")
    expect(page.locator("#operationSamples summary")).to_be_focused()
    page.click("#shareGroup")
    expect(page.locator("#groupShare summary")).to_be_focused()
    page.check("#includeSamples")
    data = check_share(page, "JSON")
    assert data["source"] == "sample"
    assert (
        data["baseline"]["median_ms"] == 100 and data["candidate"]["median_ms"] == 150
    )
    assert data["delta_ms"] == data["percent"] == 50
    assert data["operation"]["baseline"]["median_active_ms"] == 60
    assert data["operation"]["candidate"]["median_active_ms"] == 110
    assert data["operation"]["baseline"]["calls"] == 10
    assert data["operation"]["baseline"]["observed_runs"] == 5
    assert "verify" in data and "median_reported_usd" not in data["baseline"]
    page.select_option("#evidenceLimit", "2048")
    expect(page.locator("#saveEvidence")).to_be_disabled()
    expect(page.locator("#copyEvidence")).to_be_disabled()
    assert not page.input_value("#evidencePreview")
    page.select_option("#evidenceLimit", "8192")
    assert json.loads(preview(page)) == data

    page.select_option("#language", "id")
    assert "Bandingkan grup" in page.inner_text("#groupSummary")
    assert "pengukuran" in preview(page)
    page.click("#theme")
    for width in (320, 768, 1280):
        page.set_viewport_size({"width": width, "height": 850})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.select_option("#language", "en-US")
    before = download(page, "#downloadBaseline")
    after = download(page, "#downloadCandidate")
    for payload in (before, after):
        assert len(spanpic.load_traces(json.loads(payload))) == 5
    load(page, "Baseline", before)
    expect(page.locator("#groupReport")).to_be_hidden()
    load(page, "Candidate", after)
    assert json.loads(preview(page)) == data
    page.click("#groupPicker summary")
    page.click("#swapGroups")
    assert json.loads(preview(page))["delta_ms"] == -50
    page.click("#clearGroups")
    assert not page.input_value("#evidencePreview")
    page.click("#usePair")
    assert json.loads(preview(page))["baseline"]["runs"] == 1
    page.locator("#groupAssignments select").first.select_option("baseline")
    assert json.loads(preview(page))["baseline"]["runs"] == 2
    return before, after


def private_traces(page, fixtures):
    page.goto(DEMO)
    page.click("#openTraces")
    expect(page.locator("#openBaseline")).to_be_focused()
    usage = {"input": 1, "output": 0, "unpriced": 0, "usd": 0}
    load(
        page,
        "Baseline",
        trace(step(0, 0, usage=usage, model=PRIVATE, prompt=PRIVATE)),
        trace(step(0, 0, usage=usage, service=PRIVATE)),
    )
    # An enclosing call, two overlapping calls and a separated call. Active
    # time is 15 + 2. Elapsed also counts the five milliseconds in between.
    candidate = trace(
        step(0, 10, failed=True, usage=usage),
        step(1, 3, parent=0),
        step(8, 7, retry=True, kind="LLM"),
        step(20, 2),
    )
    load(page, "Candidate", json.dumps(candidate).encode() + b"\n")
    page.click("#shareGroup")
    page.check("#includeCost")
    page.check("#includeSamples")
    md = check_share(page, "Markdown")
    assert "Unknown" in md and "op-" in md and "untrusted" in md
    data = check_share(page, "JSON")
    assert data["source"] == "traces"
    assert data["percent"] is None and data["delta_ms"] == 22
    assert data["baseline"]["median_reported_usd"] == 0
    assert data["candidate"]["median_reported_usd"] is None
    assert data["candidate"]["failed_runs"] == 1
    op = data["operation"]
    assert op["percent"] is None and op["delta_ms"] == 17
    assert op["baseline"]["observed_runs"] == 1
    assert op["candidate"]["calls"] == 4
    assert op["candidate"]["failures"] == op["candidate"]["marked_retries"] == 1
    assert data["baseline"]["samples"][1]["operation"] is None
    assert page.locator("#evidence img").count() == 0
    page.check("#groupMask")
    assert "private-key" not in page.inner_text("#evidence")
    assert json.loads(preview(page)) == data
    page.uncheck("#groupMask")
    page.locator("#operationRows button").last.click()
    unmatched = json.loads(preview(page))["operation"]
    assert unmatched["delta_ms"] is None
    assert unmatched["candidate"]["median_active_ms"] is None
    page.uncheck("#includeOperation")
    page.uncheck("#includeRerun")
    data = json.loads(preview(page))
    assert "operation" not in data and "verify" not in data
    assert "operation" not in data["candidate"]["samples"][0]

    # Reject batches atomically. Neither parser excerpts nor filenames should appear.
    n = page.locator("#groupAssignments select").count()
    invalid = [
        b'{"key": private-key-malformed}',
        b"  ",
        [],
        {"traces": []},
        {"resourceSpans": []},
        json.dumps(candidate).encode().replace(b"private-key", b"\xff"),
    ]
    for bad in invalid:
        load(page, "Candidate", candidate, bad)
        assert "private-key" not in page.inner_text("#groupStatus")
        assert "previous selection" in page.inner_text("#groupStatus")
        assert page.locator("#groupAssignments select").count() == n
        assert json.loads(preview(page)) == data
    assert download(page, "#downloadBaseline") == fixtures[0]
    assert download(page, "#downloadCandidate") == fixtures[1]
    load(page, "Candidate", fixtures[1])
    assert json.loads(preview(page))["source"] == "mixed"
    assert "Includes simulated runs" in page.inner_text("#groupKind")
    load(page, "Candidate", trace(step(0, 1, name="Step 1")))
    assert "Separately masked" in page.inner_text("#groupLimits")
    assert "Separately masked" in preview(page)


def otlp_and_navigation(page):
    page.goto(DEMO)
    page.click("#openTraces")
    load(page, "Baseline", trace(step(0, 15, service="unknown")))
    # OTLP permits out-of-order spans. The union is [0, 15], even when
    # [8, 15] arrives before [0, 10].
    rows = [
        {
            "traceId": "1" * 32,
            "spanId": f"{i:016x}",
            "name": PRIVATE,
            "startTimeUnixNano": str(start * 10**6),
            "endTimeUnixNano": str(end * 10**6),
        }
        for i, (start, end) in enumerate([(8, 15), (0, 10)], 1)
    ]
    load(page, "Candidate", {"resourceSpans": [{"scopeSpans": [{"spans": rows}]}]})
    page.click("#shareGroup")
    page.select_option("#evidenceFormat", "JSON")
    result = json.loads(preview(page))
    assert result["percent"] == 0 and result["operation"]["delta_ms"] == 0
    load(page, "Candidate", trace(*(step(i, 1, name=f"call {i}") for i in range(12))))
    page.click("#operationNext")
    assert page.locator("#operationRows button").count() == 3
    page.fill("#operationFilter", "op-1")
    assert page.locator("#operationRows button").count() == 1
    assert json.loads(preview(page))["operation"]["id"] == "op-1"
    page.fill("#operationFilter", "call 11")
    assert page.locator("#operationRows button").count() == 1
    page.fill("#operationFilter", "no such operation")
    assert "operation" not in json.loads(preview(page))
    load(page, "Baseline", trace(step(0, 0.1), step(0.1, 0.2)))
    load(page, "Candidate", trace(step(0, 0.3)))
    assert "Within rounding precision" in page.inner_text("#groupChange")


def offline(page, folder):
    generated = Path(folder) / "demo.html"
    subprocess.run(
        [sys.executable, "-m", "spanpic", "demo", "-o", str(generated)],
        cwd=ROOT,
        check=True,
    )
    page.goto(generated.as_uri() + "?example=regression")
    expect(page.locator("#groupChange")).to_have_text("+50 ms (+50%)")
    generated.write_text(spanpic._render([trace(step(0, 1))]), encoding="utf-8")
    page.goto(generated.as_uri())
    page.click("#groupSummary")
    page.click("#groupDemo")
    expect(page.locator("#groupChange")).to_have_text("+50 ms (+50%)")


if __name__ == "__main__":
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(
            permissions=["clipboard-read", "clipboard-write"], offline=True
        )
        page.set_default_timeout(5000)
        errors, remote = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "request",
            lambda r: remote.append(r.url) if r.url.startswith("http") else None,
        )
        fixtures = sample(page)
        private_traces(page, fixtures)
        otlp_and_navigation(page)
        offline(page, folder)
        assert not errors, errors
        assert not remote, remote
        browser.close()
    print("Group comparison and evidence export checks passed.")
