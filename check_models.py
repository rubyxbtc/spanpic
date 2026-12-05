"""Exercise usage imports and model comparisons offline. All model replies are fixtures."""

import json
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

LAB = Path(__file__).with_name("lab.html").resolve().as_uri()


def download_json(page, button, temp):
    with page.expect_download() as event:
        page.click(button)
    path = temp / event.value.suggested_filename
    event.value.save_as(path)
    return json.loads(path.read_text(encoding="utf-8"))


def usage(page, temp):
    page.goto(LAB + "?lang=en-US#usage")
    page.click("#mu-sample")
    page.fill("#mu-budget", "1")
    assert "Remaining" in page.inner_text("#mu-alert")
    page.fill("#mu-budget", "0.2")
    assert "Over budget" in page.inner_text("#mu-alert")
    page.select_option("#mu-group", "month")
    page.fill("#mu-from", "2026-06-01")
    assert page.locator("#mu-body tr").count() == 1
    assert "2026-06" in page.inner_text("#mu-body")
    page.select_option("#language", "id")
    assert "Melebihi" in page.inner_text("#mu-alert")
    page.select_option("#language", "en-US")
    page.click("#mu-clear")
    page.locator("#lab-usage details").first.locator("summary").click()
    page.fill(
        "#mu-paste",
        'project,model,input,output,cached,write,usd\n"a,b",<img>,100,20,20,5,\nmissing',
    )
    page.click("#mu-read")
    assert "skipped" in page.inner_text("#mu-note")
    page.select_option("#mu-group", "model")
    assert "<img>" in page.inner_text("#mu-body")
    assert page.locator("#mu-body img,#mu-chart img").count() == 0
    page.fill("#mu-budget", "1")
    assert "Cannot confirm" in page.inner_text("#mu-alert")
    for name, rate in {"input": 1, "output": 3, "cached": 0, "write": 2}.items():
        page.fill(f'#mu-rates [data-rate="{name}"]', str(rate))
    page.fill("#mu-limit", "100")
    totals = download_json(page, "#mu-export", temp)["totals"]
    assert totals["large"] == 1 and totals["incomplete"] == 0
    assert round(totals["knownUSD"], 8) == 0.000145
    assert "Cannot confirm" in page.inner_text("#mu-alert")
    assert "Remaining" not in page.inner_text("#mu-alert")
    page.fill("#mu-paste", "input,output,usd,partial\n10,4,0.01,true")
    page.click("#mu-read")
    page.fill("#mu-budget", "1")
    assert "Cannot confirm" in page.inner_text("#mu-alert")
    assert download_json(page, "#mu-export", temp)["totals"]["incomplete"] == 1

    def event(n, out):
        counts = {
            "input_tokens": n,
            "output_tokens": out,
            "cached_input_tokens": n // 2,
            "reasoning_output_tokens": 2,
        }
        return {
            "timestamp": "2026-02-01T02:00:00+07:00",
            "type": "event_msg",
            "payload": {"type": "token_count", "info": {"total_token_usage": counts}},
        }

    msg = {
        "type": "assistant",
        "cwd": "/private/shop",
        "message": {
            "id": "same-response",
            "model": "example",
            "content": "do not export this",
            "usage": {
                "input_tokens": 10,
                "cache_read_input_tokens": 4,
                "cache_creation_input_tokens": 6,
                "output_tokens": 2,
            },
        },
    }
    records = [
        {"type": "session_meta", "payload": {"id": "session", "cwd": "/work/shop"}},
        {"type": "turn_context", "payload": {"model": "example"}},
        event(100, 20),
        event(100, 20),
        event(120, 30),
        event(100, 20),
        msg,
        msg,
    ]
    (temp / "logs.jsonl").write_text(
        "\n".join(map(json.dumps, records)), encoding="utf-8"
    )
    trace = {
        "traces": [
            {
                "title": "other",
                "spans": [
                    {"kind": "LLM"},
                    {"ttft_ms": 0},
                    {
                        "model": "another",
                        "usage": {
                            "input": 60,
                            "output": 20,
                            "usd": 0.04,
                            "unpriced": 1,
                        },
                    },
                ],
            }
        ]
    }
    (temp / "trace.json").write_text(json.dumps(trace), encoding="utf-8")
    page.set_input_files("#mu-file", [temp / "logs.jsonl", temp / "trace.json"])
    expect(page.locator("#mu-note")).to_contain_text("repeats")
    result = download_json(page, "#mu-export", temp)
    assert result["importNotes"]["duplicates"] == 2
    assert result["importNotes"]["skipped"] == 2
    assert result["importNotes"]["resets"] == 1
    assert result["totals"]["input"] == 200
    assert result["totals"]["output"] == 52
    assert result["totals"]["incomplete"] == 4
    assert result["totals"]["knownUSD"] == 0.04
    assert "2026-01-31" in page.inner_text("#mu-body")
    assert "do not export" not in json.dumps(result)
    page.select_option("#mu-project", "vshop")
    assert "140" in page.inner_text("#mu-metrics")
    page.click("#mu-clear")
    assert page.is_hidden("#mu-results")


def compare(page, temp):
    page.goto(LAB + "?lang=id#models")
    page.click("#mx-example")
    assert "4 / 4" in page.inner_text("#mx-summary")
    page.fill("#mx-prompt", "a different input")
    assert page.is_disabled("#mx-export")
    page.click("#mx-clear")
    page.fill("#mx-prompt", "Only a JSON object")
    page.click("#mx-a .mx-end summary")
    page.fill('#mx-a [data-key="model"]', "example")
    page.fill('#mx-a [data-key="endpoint"]', "http://remote.invalid/blocked")
    page.click('#mx-a [data-act="send"]')
    assert "HTTPS" in page.inner_text("#mx-a .mx-status")
    page.fill('#mx-a [data-key="endpoint"]', "https://example.invalid/private-path")
    page.fill('#mx-a [data-key="secret"]', "once-only-test-key")
    # Browser confirmation defaults to dismissal. No request until confirmation.
    page.click('#mx-a [data-act="send"]')
    assert page.input_value('#mx-a [data-key="secret"]') == "once-only-test-key"
    page.once("dialog", lambda dialog: dialog.accept())
    page.click('#mx-a [data-act="send"]')
    expect(page.locator("#mx-a textarea")).to_have_value(re.compile("hello"))
    assert page.input_value('#mx-a [data-key="secret"]') == ""
    page.click("#mx-b .mx-end summary")
    page.select_option('#mx-b [data-key="type"]', "ollama")
    page.fill('#mx-b [data-key="model"]', "local-test")
    page.fill('#mx-b [data-key="endpoint"]', "https://example.invalid/ollama")
    page.once("dialog", lambda dialog: dialog.accept())
    page.click('#mx-b [data-act="send"]')
    expect(page.locator("#mx-b textarea")).to_have_value(re.compile("second"))
    page.locator("details:has(#mx-must) > summary").click()
    page.check("#mx-json")
    page.fill("#mx-must", "hello\n<img>")
    page.fill("#mx-avoid", "second")
    page.select_option("#language", "en-US")
    assert "3 / 4" in page.inner_text("#mx-summary")
    assert page.locator(".mx-checks img").count() == 0
    assert page.input_value('#mx-a [data-key="cached"]') == "3"
    assert page.input_value('#mx-b [data-key="output"]') == "2"
    result = download_json(page, "#mx-export", temp)
    assert result["answers"][1]["source"] == "ollama"
    assert "once-only-test-key" not in json.dumps(result)
    assert "private-path" not in json.dumps(result)
    assert "once-only-test-key" not in page.evaluate("JSON.stringify(localStorage)")
    page.fill('#mx-a [data-key="endpoint"]', "https://example.invalid/echo")
    page.fill('#mx-a [data-key="secret"]', "synthetic-echo-marker")
    page.once("dialog", lambda dialog: dialog.accept())
    page.click('#mx-a [data-act="send"]')
    expect(page.locator("#mx-a .mx-status")).to_contain_text("key")
    assert "synthetic-echo-marker" not in page.inner_text("#lab-models")
    assert "hello" in page.input_value('#mx-a [data-key="answer"]')
    result = download_json(page, "#mx-export", temp)
    assert "synthetic-echo-marker" not in json.dumps(result)
    page.click("#mx-clear")
    page.set_input_files("#mx-file", temp / "spanpic-comparison.json")
    expect(page.locator("#mx-prompt")).to_have_value(re.compile("Only"))
    assert "3 / 4" in page.inner_text("#mx-summary")
    assert "private-path" not in page.input_value('#mx-a [data-key="endpoint"]')


def run():
    errors, calls = [], []

    def respond(route):
        request = route.request
        headers = {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST",
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
        }
        if request.method == "OPTIONS":
            route.fulfill(status=204, headers=headers)
            return
        calls.append(
            (request.url, request.post_data_json, request.headers.get("authorization"))
        )
        if request.url.endswith("/echo"):
            data = {
                "choices": [{"message": {"content": request.headers["authorization"]}}]
            }
        elif request.url.endswith("/ollama"):
            data = {
                "message": {"content": "second"},
                "done": True,
                "prompt_eval_count": 5,
                "eval_count": 2,
            }
        else:
            data = {
                "choices": [{"message": {"content": '{"hello":1}'}}],
                "usage": {
                    "prompt_tokens": 10,
                    "completion_tokens": 8,
                    "prompt_tokens_details": {"cached_tokens": 3},
                },
            }
        route.fulfill(headers=headers, json=data)

    with sync_playwright() as pw, TemporaryDirectory() as directory:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(viewport={"width": 360, "height": 800})
        page.set_default_timeout(7000)
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.route("http**", respond)
        usage(page, Path(directory))
        assert not calls
        compare(page, Path(directory))
        assert len(calls) == 3
        assert calls[0][2] == "Bearer once-only-test-key" and calls[1][2] is None
        assert (
            calls[0][1]["messages"]
            == calls[1][1]["messages"]
            == [{"role": "user", "content": "Only a JSON object"}]
        )
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    run()
    print("Usage and model checks passed")
