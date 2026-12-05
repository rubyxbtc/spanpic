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
        check=False,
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


def navigation(page):
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto((ROOT / "lab.html").as_uri() + "?lang=id#home")
    # The public page must not reuse unversioned assets from older releases.
    # The installed workbench uses plain paths and an embedded logo.
    assets = page.locator(
        "script[src], link[rel=stylesheet], link[rel=icon], .wordmark img"
    )
    urls = "nodes => nodes.map(n => new URL(n.src || n.href).search)"
    assert all(query.startswith("?v=") for query in assets.evaluate_all(urls))
    cta = page.locator(".welcome a")
    expect(cta).to_have_attribute("href", "index.html?lang=id&example=regression")
    cta.press("Enter")
    expect(page.locator("#groupChange")).to_have_text("+50 ms (+50%)")
    expect(page.locator("html")).to_have_attribute("lang", "id")
    page.go_back()
    page.locator("#menu").click()
    page.locator('#tools a[href="#review"]').click()
    expect(page.locator("#menu")).to_have_attribute("aria-expanded", "false")
    expect(page.locator("#main")).to_be_focused()
    page.keyboard.press("Control+k")
    page.fill("#query", "kode dan error")
    page.keyboard.press("ArrowDown")
    expect(page.locator('#matches a[href="#code"]')).to_be_focused()
    page.keyboard.press("ArrowUp")
    expect(page.locator("#query")).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.locator("#lab-code")).to_be_visible()
    page.goto((ROOT / "web/workspace.html").as_uri() + "?lang=en-US#home")
    expect(cta).to_have_attribute(
        "href",
        "https://rubyxbtc.github.io/spanpic/index.html?lang=en-US&example=regression",
    )
    expect(cta).to_contain_text("online")
    assert not any(assets.evaluate_all(urls))


def comparisons(page):
    """Exercise local input, failed imports, late reads and both export paths."""
    base = (ROOT / "lab.html").as_uri()
    page.goto(base + "?lang=en-US#history")
    page.check("#keep")
    page.goto(base + "?lang=en-US#review")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.evaluate("""() => Object.defineProperty(navigator, "clipboard", {
        value: {writeText: async text => {window.copied = text}}
    }) && true""")
    secret = "CANARY-private"
    baseline = {
        "schema": "spanpic-project/1",
        "kind": "test",
        "ok": True,
        "command": secret,
        "findings": [],
        "headers": {"Authorization": secret},
        "count": 2,
        "median_ms": 100,
        "p95_ms": 110,
        "samples": [
            {"elapsed_ms": n, "exit_code": 0, "path": secret} for n in [110, 90]
        ],
    }
    candidate = {
        **baseline,
        "median_ms": 150,
        "p95_ms": 150,
        "passed": 0,
        "samples": [dict(s, elapsed_ms=150, passed=0) for s in baseline["samples"]],
    }

    def select(side, report, name=secret):
        page.locator("#pair" + str(side)).set_input_files(
            {
                "name": name + ".json",
                "mimeType": "application/json",
                "buffer": json.dumps(report).encode(),
            }
        )

    result = page.locator("#pairResult")
    error = page.locator("#pairNotice")
    select(0, baseline)
    expect(result).to_contain_text("Open both reports")
    select(1, candidate)
    expect(result).to_contain_text("+50 ms (+50%)")
    expect(result).to_contain_text("Below 20 runs")
    page.click("#pairPreview summary")
    preview = page.locator(".pair-preview").text_content()
    assert "Runs | 2 | 2 | 0" in preview
    assert "Passed, total | — | 0 | —" in preview
    assert "Peak memory | — | — | —" in preview
    assert secret not in result.inner_text()
    assert secret not in page.evaluate("JSON.stringify(localStorage)")
    page.click("#pairCopy")
    assert page.evaluate("window.copied") == preview
    with page.expect_download() as event:
        page.click("#pairSave")
    assert Path(event.value.path()).read_text() == preview
    page.click("#pairSwap")
    expect(result).to_contain_text("-50 ms (-33.333%)")

    zero = dict(baseline, command="other", count=1, median_ms=0, p95_ms=0)
    del zero["samples"]
    select(0, zero)
    expect(result).to_contain_text("Median time +100 ms")
    expect(result).to_contain_text("percentage change is undefined")
    expect(result).to_contain_text("command identifiers differ")
    expect(result).to_contain_text("run counts differ")
    expect(result).to_contain_text("only a summary")
    select(1, zero)
    expect(result).to_contain_text("Median time 0 ms")
    assert "%" not in result.inner_text()

    for invalid in (
        {"count": 0},
        {"count": 1.5},
        {"passed": True},
        {"failed": 1},
        {"skipped": -1},
        {"peak_bytes": 0.5},
        {"p95_ms": None},
        {"median_ms": -1},
        {"cpu_ms": "0"},
        {"findings": [secret]},
        {"samples": []},
        {"samples": [{"elapsed_ms": 0, "exit_code": 1}]},
        {"samples": [{"elapsed_ms": 1e-11, "exit_code": 0}]},
        {"samples": [{"elapsed_ms": 0, "exit_code": 0, "failed": 1}]},
        {"passed": 1, "samples": [{"elapsed_ms": 0, "exit_code": 0, "passed": 2}]},
    ):
        select(1, {**zero, **invalid})
        expect(error).to_be_visible()
        expect(page.locator("#pair1")).to_have_attribute("aria-invalid", "true")
        assert secret not in error.inner_text()
        assert not page.locator("#pairSave").count()

    # A slow, earlier read finishing last must not overwrite the newer file.
    page.evaluate("""() => {
      const read = File.prototype.text;
      File.prototype.text = function() {
        if (this.name !== "slow.json") return read.call(this);
        return new Promise(resolve => {
          window.finishRead = async () => resolve(await read.call(this));
        });
      };
    }""")
    select(1, baseline, "slow")
    expect(result).to_contain_text("Reading report")
    select(1, candidate)
    expect(error).to_be_hidden()
    expect(result).to_contain_text("Median time +150 ms")
    page.evaluate("window.finishRead()")
    expect(result).to_contain_text("Median time +150 ms")
    page.select_option("#language", "id")
    expect(result).to_contain_text("Median acuan nol")
    page.click("#pairClear")
    assert not page.locator("#pairCopy").count()
    page.click("#pairReset")
    expect(result).to_contain_text("simulasi")
    assert not [url for url in requests if not url.startswith("blob:")]


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(offline=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            exercise(page, Path(directory))
            navigation(page)
            comparisons(page)
            assert not errors, errors
        finally:
            browser.close()
    print("Workbench checks passed")
