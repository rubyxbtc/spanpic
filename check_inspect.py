"""Exercise the code inspector, HAR reader and request tester against local data."""

import json
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import ClassVar

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent


class Handler(SimpleHTTPRequestHandler):
    requests: ClassVar[list] = []

    def log_message(self, *args):
        pass

    def do_GET(self):
        if not self.path.startswith("/fixture/"):
            return super().do_GET()
        payload = {
            "items": [{"a/b": {"~value": True}}],
            "raw": "<img src=x onerror=alert(1)>",
        }
        self.respond(200, json.dumps(payload))

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"])).decode()
        self.respond(201, body)

    def respond(self, status, payload):
        self.requests.append((self.command, self.path, self.headers.get("Cookie")))
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(payload.encode())


def upload(page, target, obj):
    page.set_input_files(
        target,
        {
            "name": "test.json",
            "mimeType": "application/json",
            "buffer": json.dumps(obj).encode(),
        },
    )


def responsive(page):
    for width in (320, 390, 768, 1200):
        page.set_viewport_size({"width": width, "height": 820})
        assert page.evaluate("document.documentElement.scrollWidth") <= width


def check_code(p):
    p.click("#ix-sample")
    expect(p.locator("#ix-count")).to_contain_text("3 findings")
    expect(p.locator("#ix-diff")).to_contain_text("+ LIMIT 20")
    responsive(p)
    p.fill("#ix-left", "token='oldsecret'\nread()\n")
    p.fill(
        "#ix-right",
        "token='newsecret'\nTypeError: missing\n<script>alert(1)</script>\n",
    )
    p.click("#ix-analyze")
    expect(p.locator("#ix-count")).to_contain_text("2 findings")
    text = p.input_value("#ix-preview")
    assert "newsecret" not in text and "oldsecret" not in text and "[hidden]" in text
    assert not p.locator("#ix-context script").count()
    p.uncheck("#ix-redact")
    assert "newsecret" in p.input_value("#ix-preview")
    p.check("#ix-redact")
    p.select_option("#ix-task", "bug")
    assert "Steps to reproduce" in p.input_value("#ix-preview")
    p.fill("#ix-preview", "edited")
    p.select_option("#language", "id")
    expect(p.locator("#ix-analyze")).to_have_text("Periksa")
    assert p.input_value("#ix-preview") == "edited"
    p.select_option("#ix-task", "review")
    assert "regresi" in p.input_value("#ix-preview")
    with p.expect_download() as download:
        p.click("#ix-badge")
    assert "temuan 2" in download.value.path().read_text()
    p.uncheck("#ix-pair")
    upload(
        p,
        "#ix-file",
        {
            "schema": "spanpic-project/1",
            "kind": "scan",
            "files": 3,
            "findings": [
                {
                    "path": "app.py",
                    "line": 8,
                    "severity": "high",
                    "title": "<svg/onload=alert(1)>",
                    "detail": "Review the failing line.",
                }
            ],
        },
    )
    expect(p.locator("#ix-right")).to_have_value(re.compile(".*spanpic-project"))
    p.click("#ix-analyze")
    expect(p.locator("#ix-hint")).to_contain_text("Review the failing line")
    assert "app.py" in p.input_value("#ix-preview")
    assert not p.locator("#ix-results svg").count()
    # Exercise both the imported summary and the earlier side of a comparison.
    # Use different layouts so masking cannot depend on a particular line wrap.
    private = {
        "headers": [{"name": "X-Session", "value": "marker-header"}],
        "nested": {
            "credentials": {"custom": ["marker-list"]},
            "name": "Authorization",
            "value": "marker-pair",
            "clientSecret": "marker-client",
        },
    }
    p.fill(
        "#ix-right",
        json.dumps(
            {
                "schema": "spanpic-project/1",
                "kind": "verify",
                "before": dict(private, passed=7),
                "after": {"passed": 6},
                "findings": [
                    {
                        "title": "Check headers",
                        "detail": json.dumps(dict(private, padding="x" * 1500)),
                    }
                ],
            }
        ),
    )
    p.click("#ix-analyze")
    preview = p.input_value("#ix-preview")
    assert "marker-" not in preview and "passed" in preview
    # Capture the browser clipboard call without changing the system clipboard.
    p.evaluate("navigator.clipboard.writeText = async text => { window.copied = text }")
    p.click("#ix-copy")
    assert p.evaluate("window.copied") == preview
    with p.expect_download() as download:
        p.click("#ix-save")
    assert download.value.path().read_text(encoding="utf-8") == preview
    p.check("#ix-pair")
    p.fill("#ix-left", json.dumps(private, indent=2))
    p.fill("#ix-right", json.dumps({"ok": True}))
    p.click("#ix-analyze")
    assert "marker-" not in p.input_value("#ix-preview")
    p.uncheck("#ix-redact")
    assert "marker-pair" in p.input_value("#ix-preview")
    p.check("#ix-redact")
    p.fill("#ix-right", "Log\n" + json.dumps(private) + "\n" + json.dumps(private))
    p.click("#ix-analyze")
    assert "marker-" not in p.input_value("#ix-preview")
    p.fill("#ix-left", "a\nshared\nlast")
    p.fill("#ix-right", "new\nshared\nlast\n")
    p.click("#ix-analyze")
    expect(p.locator("#ix-stats")).to_contain_text("+2")
    with p.expect_download() as download:
        p.click("#ix-diff-save")
    diff = download.value.path().read_text()
    assert "- a" in diff and "+ new" in diff and "shared" in diff
    p.click("#ix-reset")
    expect(p.locator("#ix-results")).to_be_hidden()


def check_har(p):
    p.click("#net-sample")
    expect(p.locator("#net-totals")).to_contain_text("845 ms")
    expect(p.locator("#net-totals")).to_contain_text("445 ms")
    p.select_option("#net-mode", "failed")
    expect(p.locator("#net-rows")).to_contain_text("503")
    responsive(p)
    p.click("#net-reset")
    row = {
        "request": {
            "method": "GET",
            "url": "https://private.test/items?key=secret#fragment",
        },
        "response": {
            "status": 200,
            "bodySize": 100,
            "content": {"mimeType": "text/html", "size": 150},
        },
        "time": 120,
        "startedDateTime": "2026-01-01T00:00:00Z",
    }
    upload(p, "#net-first", {"log": {"entries": [row, row, {}]}})
    expect(p.locator("#net-rows")).to_contain_text("240 ms")
    expect(p.locator("#net-totals")).to_contain_text("120 ms")
    assert "secret" not in p.inner_text("#net-rows")
    assert "private.test" not in p.input_value("#net-preview")
    p.uncheck("#net-mask")
    assert "private.test" in p.input_value(
        "#net-preview"
    ) and "secret" not in p.input_value("#net-preview")
    upload(p, "#net-second", {"log": {"entries": [dict(row, time=285)]}})
    expect(p.locator("#net-rows")).to_contain_text("+45 ms")
    p.select_option("#net-mode", "changed")
    expect(p.locator("#net-rows")).to_contain_text("+45 ms")
    upload(p, "#net-second", {})
    expect(p.locator("#net-error")).to_contain_text("HAR")
    p.click("#net-reset")
    assert not Handler.requests


def check_api(p, origin):
    p.select_option("#language", "en-US")
    p.context.add_cookies([{"url": origin, "name": "session", "value": "local-only"}])
    p.fill("#net-url", origin + "/fixture/sample")
    p.click("#net-checks summary")
    p.fill("#net-pointer", "/items/0/a~1b/~0value")
    p.fill("#net-expected", "true")
    p.click("#net-send")
    expect(p.locator("#net-result")).to_contain_text("Passed")
    assert not p.locator("#net-text img").count()
    p.fill("#net-pointer", "/__proto__")
    p.click("#net-send")
    expect(p.locator("#net-result")).to_contain_text("Failed")
    expect(p.locator("#net-meta")).to_contain_text("missing")
    p.fill("#net-pointer", "")
    p.fill("#net-expected", '{"b":1,"a":2}')
    p.fill("#net-status", "201")
    p.select_option("#net-method", "POST")
    p.fill("#net-body", '{"a":2,"b":1}')
    p.once("dialog", lambda d: d.accept())
    p.click("#net-send")
    expect(p.locator("#net-result")).to_contain_text("Passed")
    assert Handler.requests == [
        (m, "/fixture/sample", None) for m in ["GET", "GET", "POST"]
    ]
    p.fill("#net-url", "file:///example")
    p.click("#net-send")
    expect(p.locator("#net-message")).to_contain_text("HTTP")
    p.click("#net-clear")
    expect(p.locator("#net-response")).to_be_hidden()


if __name__ == "__main__":
    with (
        ThreadingHTTPServer(
            ("127.0.0.1", 0), partial(Handler, directory=str(ROOT))
        ) as server,
        sync_playwright() as pw,
    ):
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page()
        errors = []
        external = []

        def local_only(route):
            if route.request.url.startswith(origin + "/"):
                route.continue_()
            else:
                external.append(route.request.method)
                route.abort()

        page.route("http**", local_only)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(origin + "/lab.html?lang=en-US#code")
        check_code(page)
        page.goto(origin + "/lab.html?lang=id#network")
        check_har(page)
        check_api(page, origin)
        assert not errors, errors
        assert not external, external
        browser.close()
        server.shutdown()
    print("Code, HAR and API checks passed")
