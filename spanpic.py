"""Small, explicit Python timings with a portable HTML report."""

from __future__ import annotations

import argparse
import inspect
import json
import logging
import math
from contextlib import contextmanager
from contextvars import ContextVar
from copy import deepcopy
from functools import wraps
from pathlib import Path
from threading import Lock
from time import perf_counter_ns

__version__ = "0.2.0"
MAX_SPANS = 50_000


def _label(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 160:
        raise ValueError("Use a nonempty label of at most 160 characters")
    return value.strip()


class Trace:
    """Use one instance per request, job or experiment. Times are in milliseconds."""

    def __init__(self, title="Python trace"):
        self.title = _label(title)
        self._current = ContextVar("spanpic_parent", default=None)
        self._lock = Lock()
        self._rows = []
        self._origin = None

    @contextmanager
    def span(self, name):
        """Time a block, preserving exceptions and async task ancestry."""
        name = _label(name)
        with self._lock:
            if len(self._rows) >= MAX_SPANS:
                raise ValueError("Trace is full (50,000 spans). Start a new Trace.")
            start = perf_counter_ns()
            if self._origin is None:
                self._origin = start
            index = len(self._rows)
            parent = self._current.get()
            row = {
                "name": name,
                "parent": parent,
                "start": (start - self._origin) / 1e6,
                "duration": None,
                "failed": False,
            }
            self._rows.append(row)
        token = self._current.set(index)
        failed = True
        try:
            yield
            failed = False
        finally:
            elapsed = (perf_counter_ns() - start) / 1e6
            self._current.reset(token)
            with self._lock:
                row.update(duration=elapsed, failed=failed)

    def track(self, name):
        """Decorate a synchronous function or coroutine."""
        name = _label(name)

        def decorate(fn):
            if inspect.isgeneratorfunction(fn) or inspect.isasyncgenfunction(fn):
                raise TypeError(
                    "For generators, wrap iteration in 'with trace.span(...)'."
                )
            if inspect.iscoroutinefunction(fn):

                @wraps(fn)
                async def timed(*args, **kwargs):
                    with self.span(name):
                        return await fn(*args, **kwargs)
            else:

                @wraps(fn)
                def timed(*args, **kwargs):
                    with self.span(name):
                        return fn(*args, **kwargs)

            return timed

        return decorate

    def usage(
        self,
        input_tokens,
        output_tokens,
        *,
        input_per_million=None,
        output_per_million=None,
    ):
        """Add one provider call to the active step. Prices are optional USD per million tokens."""
        index = self._current.get()
        if index is None:
            raise RuntimeError("Record usage inside a span")
        for n in (input_tokens, output_tokens):
            if type(n) is not int or not 0 <= n <= 10**12:
                raise ValueError(
                    "Token counts must be nonnegative integers up to 10**12"
                )
        priced = input_per_million is not None or output_per_million is not None
        if priced:
            for rate in (input_per_million, output_per_million):
                if (
                    type(rate) not in (int, float)
                    or not 0 <= rate <= 10**9
                    or not math.isfinite(rate)
                ):
                    raise ValueError(
                        "Provide both prices as nonnegative numbers up to 10**9"
                    )
        with self._lock:
            row = self._rows[index]
            if row["duration"] is not None:
                raise RuntimeError("The parent step has already finished")
            usage = row.setdefault(
                "usage", {"input": 0, "output": 0, "usd": 0.0, "unpriced": 0}
            )
            usage["input"] += input_tokens
            usage["output"] += output_tokens
            if priced:
                usage["usd"] += (
                    input_tokens * input_per_million
                    + output_tokens * output_per_million
                ) / 1_000_000
            else:
                usage["unpriced"] += 1

    def snapshot(self):
        """Return an independent, JSON-compatible copy once all spans finish."""
        with self._lock:
            if not self._rows:
                raise ValueError("Record at least one span first")
            if any(r["duration"] is None for r in self._rows):
                raise RuntimeError("Finish all spans before exporting")
            return {
                "version": 1,
                "title": self.title,
                "spans": deepcopy(self._rows),
            }

    def save(self, path="trace.html", *, baseline=None):
        """Write a self-contained .html report or a .json trace."""
        path = Path(path)
        data = self.snapshot()
        if baseline is not None and path.suffix.lower() != ".html":
            raise ValueError("Comparisons need an HTML report")
        if path.suffix.lower() == ".json":
            text = json.dumps(data, indent=2, allow_nan=False) + "\n"
        elif path.suffix.lower() == ".html":
            text = _render([data] if baseline is None else [baseline.snapshot(), data])
        else:
            raise ValueError("Choose an .html or .json file")
        path.write_text(text, encoding="utf-8")
        return path


_request = ContextVar("spanpic_request", default=None)


def current_trace():
    """Get the trace for the current HTTP request."""
    trace = _request.get()
    if trace is None:
        raise RuntimeError("No active SpanPic request")
    return trace


class SpanPicMiddleware:
    """ASGI middleware. The supplied callback receives the completed Trace."""

    def __init__(self, app, on_trace):
        self.app = app
        self.on_trace = on_trace

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        trace = Trace("HTTP request")
        token = _request.set(trace)
        status = None

        async def observe(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            with trace.span("Request"):
                await self.app(scope, receive, observe)
        finally:
            _request.reset(token)
            if status is not None and status >= 500:
                trace._rows[0]["failed"] = True
            try:
                result = self.on_trace(trace)
                if inspect.isawaitable(result):
                    await result
            except Exception:
                logging.getLogger("spanpic").exception(
                    "Could not deliver the request trace"
                )


def _demo():
    def example(title, rows):
        return {
            "version": 1,
            "title": title,
            "spans": [
                {"name": n, "parent": p, "start": s, "duration": d, "failed": f}
                for n, p, s, d, f in rows
            ],
        }

    runs = [
        example(
            "Search · sequential",
            [
                ("Search request", None, 0, 1040, False),
                ("Read preferences", 0, 0, 80, False),
                ("Fetch orders", 0, 80, 510, False),
                ("Fetch inventory", 0, 590, 360, False),
                ("Build response", 0, 950, 90, False),
            ],
        ),
        example(
            "Search · parallel",
            [
                ("Search request", None, 0, 680, False),
                ("Read preferences", 0, 0, 80, False),
                ("Fetch orders", 0, 80, 510, False),
                ("Fetch inventory", 0, 80, 360, False),
                ("Build response", 0, 590, 90, False),
            ],
        ),
        example(
            "AI support assistant",
            [
                ("Answer request", None, 0, 2460, False),
                ("Embed question", 0, 24, 286, False),
                ("Search documents", 0, 332, 508, False),
                ("Load conversation", 0, 334, 256, False),
                ("Rank passages", 0, 851, 198, False),
                ("Generate answer", 0, 1060, 1290, False),
                ("Save reply", 0, 2360, 100, False),
            ],
        ),
        example(
            "Parallel API requests",
            [
                ("Build dashboard", None, 0, 820, False),
                ("Read preferences", 0, 6, 86, False),
                ("Fetch orders", 0, 100, 580, False),
                ("Fetch inventory", 0, 103, 385, False),
                ("Fetch shipping", 0, 107, 213, False),
                ("Render response", 0, 690, 130, False),
            ],
        ),
        example(
            "Retry after a timeout",
            [
                ("Refresh catalog", None, 0, 1830, False),
                ("Read cache", 0, 10, 105, False),
                ("Request products", 0, 130, 1000, True),
                ("Wait before retry", 0, 1130, 200, False),
                ("Retry request", 0, 1330, 360, False),
                ("Update cache", 0, 1700, 130, False),
            ],
        ),
    ]

    runs[2]["spans"][5]["usage"] = {
        "input": 1800,
        "output": 320,
        "usd": 0.00308,
        "unpriced": 0,
    }
    for run in runs:
        run["example"] = True
    return runs


def _render(traces, demo=False):
    payload = json.dumps({"demo": demo, "traces": traces}, allow_nan=False)
    return _PAGE.replace("__SPANPIC_DATA__", payload.replace("<", r"\u003c"))


def _validate(data):
    """Reject malformed comparisons before writing a report."""
    if (
        not isinstance(data, dict)
        or type(data.get("version")) is not int
        or data["version"] != 1
    ):
        raise ValueError("Expected a SpanPic v1 trace")
    _label(data.get("title"))
    rows = data.get("spans")
    if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_SPANS:
        raise ValueError("Expected 1 to 50,000 spans")
    previous = 0
    for i, row in enumerate(rows):
        if not isinstance(row, dict) or type(row.get("failed")) is not bool:
            raise ValueError(f"Invalid step {i + 1}")
        _label(row.get("name"))
        parent = row.get("parent")
        if (
            "parent" not in row
            or parent is not None
            and not (type(parent) is int and 0 <= parent < i)
        ):
            raise ValueError(f"Invalid parent at step {i + 1}")
        for field in ("start", "duration"):
            n = row.get(field)
            if type(n) not in (int, float) or not 0 <= n <= 1e12:
                raise ValueError(f"Invalid {field} at step {i + 1}")
        previous_start, previous = previous, row["start"]
        if previous < previous_start or (i == 0 and previous != 0):
            raise ValueError("Steps must be ordered from time zero")
        if "usage" in row:
            u = row["usage"]
            if (
                not isinstance(u, dict)
                or any(
                    type(u.get(k)) is not int or not 0 <= u[k] < 2**53
                    for k in ("input", "output", "unpriced")
                )
                or type(u.get("usd")) not in (float, int)
                or not 0 <= u["usd"] <= 1.7976931348623157e308
            ):
                raise ValueError(f"Invalid usage at step {i + 1}")


def main():
    parser = argparse.ArgumentParser(
        description="Explore sample timings or compare two SpanPic JSON runs."
    )
    parser.add_argument("command", choices=["demo", "compare"])
    parser.add_argument(
        "files", nargs="*", type=Path, help="Before and after JSON files for compare"
    )
    parser.add_argument("-o", "--output", type=Path, default=None)
    parser.add_argument(
        "--force", action="store_true", help="Replace an existing report"
    )
    args = parser.parse_args()
    demo = args.command == "demo"
    if len(args.files) != (0 if demo else 2):
        parser.error("Use demo with no input files or compare BEFORE.json AFTER.json")
    args.output = args.output or Path(
        "spanpic-demo.html" if demo else "comparison.html"
    )
    if args.output.suffix.lower() != ".html":
        parser.error("Choose an .html output file")
    if args.output.exists() and not args.force:
        parser.error("Output already exists. Choose another path or use --force.")
    try:
        runs = (
            _demo()
            if demo
            else [json.loads(path.read_text(encoding="utf-8")) for path in args.files]
        )
        for run in runs:
            _validate(run)
        args.output.write_text(_render(runs, demo=demo), encoding="utf-8")
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(args.output.resolve())


_PAGE = r"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SpanPic | Compare Python timings</title>
    <meta
      name="description"
      content="Compare two Python runs, find overlapping work and export a timeline for your pull request. Try it in your browser."
    />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'"
    />
    <link rel="icon" href="data:," />
    <style>
      * {
        box-sizing: border-box;
      }
      html {
        color-scheme: light;
        --bg: #f6f7f4;
        --panel: white;
        --soft: #f1f4f1;
        --ink: #14292f;
        --muted: #52646b;
        --line: #d6dfdc;
        --accent: #006d58;
        --focus: #087158;
        --mint: #15987a;
        --blue: #6978cb;
        --red: #bf4052;
        --warm: #c27033;
        --shadow: 0 12px 40px #15352e0a;
      }
      html.dark {
        color-scheme: dark;
        --bg: #101a20;
        --panel: #18262e;
        --soft: #1e3038;
        --ink: #f2f8f5;
        --muted: #b3c5ca;
        --line: #344952;
        --accent: #7ae6bd;
        --mint: #53c9a3;
        --blue: #a49bef;
        --red: #ff8496;
        --warm: #ffb681;
        --focus: #7ae6bd;
      }
      body {
        background: var(--bg);
        color: var(--ink);
        font:
          16px/1.55 system-ui,
          sans-serif;
        margin: 0;
      }
      main,
      header,
      footer {
        width: min(1100px, 92%);
        margin: auto;
      }
      header,
      footer,
      .row,
      .tools,
      .brand,
      nav,
      .actions {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      header,
      footer,
      .row {
        justify-content: space-between;
      }
      header {
        padding: 19px 0;
        border-bottom: 1px solid var(--line);
      }
      footer {
        padding: 22px 0 40px;
        margin-top: 35px;
        border-top: 1px solid var(--line);
        font-size: 14px;
      }
      .brand {
        font-size: 24px;
        font-weight: 750;
        letter-spacing: -1px;
        gap: 9px;
        text-decoration: none;
        color: var(--ink);
      }
      .brand svg {
        width: 37px;
        height: 37px;
      }
      a {
        color: var(--accent);
        text-underline-offset: 4px;
      }
      nav a {
        font-size: 14px;
        font-weight: 600;
        text-decoration: none;
        color: var(--ink);
      }
      nav {
        gap: 20px;
      }
      button,
      .btn,
      select,
      input,
      textarea {
        font: inherit;
        font-size: 14px;
        background: var(--panel);
        color: var(--ink);
        border: 1px solid var(--line);
        padding: 10px 13px;
        border-radius: 9px;
        max-width: 100%;
        min-width: 0;
      }
      button,
      .btn,
      select {
        cursor: pointer;
        font-weight: 600;
        text-decoration: none;
      }
      button:hover,
      .btn:hover,
      select:hover {
        border-color: var(--accent);
      }
      button:disabled {
        opacity: 0.45;
        cursor: default;
      }
      .primary {
        background: #12664f;
        color: white;
        border-color: #12664f;
      }
      .dark .primary {
        background: #7ae6bd;
        color: #102a24;
      }
      :focus-visible {
        outline: 3px solid var(--focus);
        outline-offset: 2px;
      }
      h1,
      h2,
      h3,
      p {
        margin: 0;
      }
      h1 {
        font-size: clamp(35px, 4.9vw, 64px);
        letter-spacing: -0.06em;
        line-height: 1.04;
        margin: 12px 0 17px;
      }
      h2 {
        font-size: clamp(21px, 3vw, 29px);
        line-height: 1.24;
        letter-spacing: -0.035em;
        overflow-wrap: anywhere;
      }
      h3 {
        font-size: 18px;
        letter-spacing: -0.02em;
      }
      .hero {
        display: grid;
        grid-template-columns: 1.3fr 1fr;
        gap: 6%;
        align-items: center;
        padding: 48px 0 40px;
      }
      .hero p {
        max-width: 560px;
        color: var(--muted);
        font-size: 17px;
      }
      .hero .actions {
        margin-top: 21px;
      }
      .eyebrow {
        font:
          700 12px/1.6 ui-monospace,
          monospace;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: var(--accent);
      }
      .muted,
      small,
      footer,
      .hint {
        color: var(--muted);
      }
      small,
      .hint,
      label {
        font-size: 14px;
      }
      .art {
        background: #162b32;
        border-radius: 18px;
        overflow: hidden;
        box-shadow: var(--shadow);
      }
      .art svg {
        display: block;
        width: 100%;
      }
      .grow {
        transform-box: fill-box;
        transform-origin: left;
        animation: draw 1.35s cubic-bezier(0.2, 0.7, 0.3, 1) both;
      }
      .later {
        animation-delay: 0.4s;
      }
      @keyframes draw {
        from {
          transform: scaleX(0);
        }
        to {
          transform: scaleX(1);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .grow {
          animation: none;
        }
      }
      .panel,
      details,
      .card {
        border: 1px solid var(--line);
        background: var(--panel);
        border-radius: 16px;
        box-shadow: var(--shadow);
        margin: 16px 0;
        overflow: hidden;
      }
      .pad,
      details,
      .card {
        padding: 21px 24px;
      }
      .controls {
        display: flex;
        gap: 14px;
        align-items: flex-end;
        flex-wrap: wrap;
      }
      .controls label {
        flex: 1;
        min-width: min(200px, 100%);
      }
      .controls select {
        display: block;
        width: 100%;
        margin-top: 5px;
      }
      .metrics {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        background: var(--soft);
        border-block: 1px solid var(--line);
      }
      .metrics div {
        padding: 16px 23px;
        min-width: 0;
      }
      .metrics strong {
        display: block;
        font-size: clamp(20px, 2.4vw, 31px);
        letter-spacing: -0.04em;
        overflow-wrap: anywhere;
      }
      .metrics div:first-child strong {
        color: var(--accent);
      }
      .chart {
        padding: 16px;
      }
      .axis,
      .step {
        display: grid;
        grid-template-columns: 23% 1fr 105px;
        gap: 14px;
        align-items: center;
        padding: 0 9px;
      }
      .axis,
      .num,
      .mono {
        font:
          13px/1.5 ui-monospace,
          monospace;
        font-variant-numeric: tabular-nums;
      }
      .axis {
        color: var(--muted);
        font-size: 11px;
        margin-bottom: 6px;
      }
      .scale {
        display: flex;
        justify-content: space-between;
      }
      .step {
        width: 100%;
        min-height: 44px;
        text-align: left;
        border: 1px solid transparent;
        font-weight: 500;
      }
      .step[aria-pressed="true"] {
        background: var(--soft);
        border-color: var(--accent);
      }
      .name {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .num {
        text-align: right;
        white-space: nowrap;
      }
      .track {
        position: relative;
        height: 40px;
        background: repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px 25%);
        border-right: 1px solid var(--line);
      }
      .bar {
        position: absolute;
        top: 12px;
        height: 16px;
        border-radius: 4px;
        min-width: 2px;
      }
      .detail {
        background: var(--soft);
        border-top: 1px solid var(--line);
        padding: 18px 24px;
        overflow-wrap: anywhere;
      }
      .detail p {
        font-size: 14px;
        margin-top: 6px;
      }
      .legend {
        display: flex;
        flex-wrap: wrap;
        gap: 14px;
        margin: 13px 10px 3px;
        font-size: 12px;
        color: var(--muted);
      }
      .dot {
        display: inline-block;
        width: 10px;
        height: 10px;
        border-radius: 3px;
        margin-right: 6px;
      }
      #comparison {
        padding: 18px 24px;
        border-bottom: 1px solid var(--line);
      }
      .pair {
        display: grid;
        grid-template-columns: 70px 1fr 104px;
        align-items: center;
        gap: 12px;
        margin-top: 9px;
      }
      .pair i {
        height: 14px;
        border-radius: 3px;
        min-width: 1px;
      }
      .pair strong {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      #insight {
        padding: 16px 24px;
        border-bottom: 1px solid var(--line);
        font-size: 15px;
        overflow-wrap: anywhere;
      }
      #notice {
        color: var(--accent);
        overflow-wrap: anywhere;
        margin: 9px 0;
      }
      #notice:empty {
        margin: 0;
      }
      #report {
        scroll-margin-top: 12px;
      }
      .actions {
        margin: 10px 0;
      }
      input[type="checkbox"] {
        width: 17px;
        height: 17px;
        vertical-align: middle;
        accent-color: var(--accent);
      }
      summary {
        cursor: pointer;
        font-weight: 650;
      }
      details p,
      .card p {
        margin-top: 10px;
      }
      pre {
        overflow: auto;
        background: #14272e;
        color: #e1f9f0;
        padding: 18px;
        border-radius: 10px;
        font:
          14px/1.65 ui-monospace,
          monospace;
      }
      code {
        overflow-wrap: anywhere;
      }
      textarea {
        display: block;
        width: 100%;
        font-family: monospace;
      }
      #editor {
        display: grid;
        gap: 9px;
        margin: 16px 0;
      }
      .edit {
        display: grid;
        grid-template-columns: 2fr 1fr 1fr auto;
        gap: 10px;
        align-items: end;
      }
      .edit input {
        display: block;
        width: 100%;
      }
      #history {
        overflow: auto;
        max-height: 310px;
      }
      table {
        border-collapse: collapse;
        width: 100%;
        text-align: left;
        font-size: 14px;
      }
      td,
      th {
        padding: 10px;
        border-bottom: 1px solid var(--line);
        overflow-wrap: anywhere;
      }
      td:first-child {
        min-width: 130px;
      }
      .cards {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 15px;
        margin-top: 12px;
      }
      .cards .card {
        margin: 0;
      }
      .cards p {
        font-size: 15px;
        color: var(--muted);
      }
      .section {
        margin-top: 40px;
      }
      [hidden] {
        display: none !important;
      }
      @media (max-width: 740px) {
        .hero {
          grid-template-columns: 1fr;
          padding: 27px 0 15px;
          gap: 17px;
        }
        .art {
          display: none;
        }
        header {
          gap: 10px;
        }
        nav {
          gap: 12px;
        }
        .brand {
          font-size: 20px;
        }
        nav a {
          font-size: 13px;
        }
        .pad,
        details,
        .card,
        #comparison,
        .detail,
        #insight {
          padding: 15px;
        }
        .metrics {
          grid-template-columns: 1fr 1fr;
        }
        .metrics div {
          padding: 10px 14px;
        }
        .chart {
          padding: 10px 6px;
        }
        .axis,
        .step {
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 0 6px;
          padding: 4px 6px;
        }
        .axis > span {
          display: none;
        }
        .scale {
          grid-column: 1/-1;
          font-size: 10px;
        }
        .track {
          grid-row: 2;
          grid-column: 1/-1;
          height: 24px;
        }
        .bar {
          top: 5px;
          height: 14px;
        }
        .legend {
          gap: 8px;
        }
        .num {
          font-size: 12px;
        }
        .cards {
          grid-template-columns: 1fr;
        }
        .edit {
          grid-template-columns: 1fr 1fr auto;
        }
        .edit label:first-child {
          grid-column: 1/-1;
        }
        .pair {
          grid-template-columns: 48px 1fr 75px;
          gap: 5px;
          font-size: 14px;
        }
        .controls {
          gap: 9px;
        }
        .actions,
        .tools {
          gap: 8px;
        }
        button,
        .btn {
          padding: 9px 11px;
        }
        .hero p {
          font-size: 16px;
        }
      }
    </style>
  </head>
  <body>
    <header>
      <a class="brand" href="#top"
        ><svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          width="48"
          height="48"
          role="img"
          aria-label="SpanPic"
        >
          <rect width="48" height="48" rx="13" fill="#162b32" />
          <path
            d="M13 13h22M13 24h10M25 35h10"
            stroke="#7ae6bd"
            stroke-width="6"
            stroke-linecap="round"
          />
          <path d="M34 24h1M13 35h1" stroke="#ffb681" stroke-width="6" stroke-linecap="round" />
        </svg>
        SpanPic</a
      >
      <nav>
        <a id="docs" href="https://rubyxbtc.github.io/spanpic/docs.html">Docs</a
        ><a href="https://github.com/rubyxbtc/spanpic" id="star">Star on GitHub</a
        ><button id="theme">Dark mode</button>
      </nav>
    </header>
    <main id="top">
      <section class="hero" id="hero">
        <div>
          <div class="eyebrow">Python timing · v0.2.0</div>
          <h1>Did that change<br />actually save time?</h1>
          <p>
            Put two Python runs side by side. See which calls overlapped, what failed, and how long
            the request took. Send the chart with your pull request.
          </p>
          <div class="actions">
            <a class="btn primary" href="#report">Try the demo</a
            ><button id="install">Copy install command</button
            ><a href="https://github.com/rubyxbtc/spanpic">View source</a>
          </div>
          <div id="installNote" role="status"></div>
        </div>
        <div class="art">
          <svg
            viewBox="0 0 440 236"
            role="img"
            aria-label="Example. Running two independent calls in parallel takes 680 milliseconds instead of 1040."
          >
            <defs>
              <pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="#405860" />
              </pattern>
            </defs>
            <rect width="440" height="236" fill="url(#grid)" />
            <g fill="#f3fff8" font-family="system-ui" font-size="15">
              <text x="26" y="34">Sequential</text>
              <text x="414" y="34" text-anchor="end">1,040 ms</text>
              <text x="26" y="139">Parallel</text>
              <text x="414" y="139" text-anchor="end">680 ms</text>
            </g>
            <g class="grow">
              <rect x="26" y="53" width="29" height="13" rx="4" fill="#9aa8bc" />
              <rect x="57" y="53" width="187" height="13" rx="4" fill="#79e3b5" />
              <rect x="246" y="76" width="132" height="13" rx="4" fill="#ffb681" />
              <rect x="380" y="53" width="34" height="13" rx="4" fill="#b8a7ff" />
            </g>
            <g class="grow later">
              <rect x="26" y="158" width="29" height="13" rx="4" fill="#9aa8bc" />
              <rect x="57" y="158" width="187" height="13" rx="4" fill="#79e3b5" />
              <rect x="57" y="181" width="132" height="13" rx="4" fill="#ffb681" />
              <rect x="246" y="158" width="34" height="13" rx="4" fill="#b8a7ff" />
            </g>
            <path d="M282 151v60M414 151v60M283 202h130" stroke="#94b4af" stroke-dasharray="4 4" />
            <text
              x="348"
              y="191"
              text-anchor="middle"
              font-size="13"
              font-family="system-ui"
              fill="#79e3b5"
            >
              360 ms saved
            </text>
          </svg>
        </div>
      </section>
      <section id="report" class="panel">
        <div class="pad controls">
          <label>Before<select id="before"></select></label
          ><label>Current run<select id="current"></select></label
          ><button id="open">Open JSON</button
          ><input hidden type="file" multiple accept=".json,application/json" id="file" /><button
            id="play"
          >
            Build a run
          </button>
        </div>
        <div class="row pad">
          <div>
            <div class="eyebrow" id="source"></div>
            <h2 id="title"></h2>
          </div>
          <label><input type="checkbox" id="hide" /> Hide names</label>
        </div>
        <div id="comparison"></div>
        <div class="metrics" id="metrics"></div>
        <div id="insight"></div>
        <div class="chart">
          <div class="axis">
            <span>Step</span>
            <div class="scale" id="ticks"></div>
            <span>Duration</span>
          </div>
          <div id="rows"></div>
          <div class="legend" id="legend"></div>
          <div class="row" id="pages">
            <button id="prev">Previous</button><small id="page"></small
            ><button id="next">Next</button>
          </div>
        </div>
        <div class="detail" aria-live="polite">
          <h3 id="selected"></h3>
          <p id="info"></p>
          <p id="usage"></p>
        </div>
        <div class="pad">
          <div class="tools">
            <button class="primary" id="png">Save PNG</button><button id="gif">Save GIF</button
            ><button id="copy">Copy Markdown</button><button id="json">Save JSON</button>
          </div>
          <p id="notice" role="status"></p>
          <small id="exportHint"></small>
        </div>
      </section>
      <details id="builder">
        <summary>Playground · change the timings</summary>
        <p>
          Try starting inventory at 80 ms instead of 590 ms. Move the response earlier too. Times
          are measured from the start of the run. Overlapping steps run together.
        </p>
        <form id="form">
          <p>
            <label
              >Run name <input id="runName" maxlength="160" value="My experiment" required
            /></label>
          </p>
          <div id="editor"></div>
          <div class="actions">
            <button type="button" id="add">Add step</button
            ><button type="submit" class="primary">Add to comparison</button
            ><button type="button" id="reset">Reset example</button>
          </div>
          <p id="formNote" role="status"></p>
        </form>
      </details>
      <details>
        <summary id="historyLabel">Run history</summary>
        <p>
          Choose a run as your baseline or inspect it on its own. This list lives in the current
          tab. Save JSON before closing or refreshing.
        </p>
        <div id="history"></div>
        <button id="clear">Remove imported and custom runs</button>
        <p>
          Keep a copy between visits on this browser, including labels unless Hide names is on.
          Anyone using this browser may be able to read it. For large runs or offline files, use
          JSON.
        </p>
        <div class="actions">
          <button id="remember">Save current locally</button
          ><button id="restore">Load saved runs</button
          ><button id="forget">Delete saved copies</button>
        </div>
        <p id="storageNote" role="status"></p>
      </details>
      <details>
        <summary>How to read these numbers</summary>
        <p>
          Elapsed time includes gaps. A leaf is a step with no recorded children. Peak overlap
          counts simultaneous leaves, including time spent waiting. The longest leaf is a place to
          investigate. Making it faster may have no effect if another call finishes later.
        </p>
        <p>
          Comparison uses total elapsed time. The percentage is relative to the earlier run. Token
          counts come from your code. Dollar amounts use the rates you supply and exclude calls
          without prices.
        </p>
        <p>
          The viewer reads files locally. Hide names replaces titles and labels in exports. Times,
          structure and usage remain visible. The original files keep their labels.
        </p>
      </details>
      <section class="section" id="quickstart">
        <div class="eyebrow">Quick start</div>
        <h2>Time a request in Python</h2>
        <p>
          Use Python 3.10 or newer. Install the tagged release or copy
          <a href="https://github.com/rubyxbtc/spanpic/blob/main/spanpic.py">spanpic.py</a> into
          your project.
        </p>
        <pre id="command">
python -m pip install git+https://github.com/rubyxbtc/spanpic.git@v0.2.0</pre>
        <pre>
from time import sleep
from spanpic import Trace

run = Trace("Search")
with run.span("Read cache"):
    sleep(0.02)
with run.span("Fetch results"):
    sleep(0.08)

run.save("search.html")
run.save("search.json")</pre>
        <p>
          Open search.html directly. Run the same code after a change, save to a second file, then
          open both JSON files above.
        </p>
        <div class="cards">
          <div class="card">
            <h3>API requests</h3>
            <p>
              See whether independent calls wait on one another. Try the FastAPI middleware or the
              asyncio example.
            </p>
          </div>
          <div class="card">
            <h3>Model calls</h3>
            <p>
              Record input and output tokens beside latency. Supply your own prices to estimate cost
              per request.
            </p>
          </div>
          <div class="card">
            <h3>Code review</h3>
            <p>
              Put before and after times in the same image. Copy a Markdown table when reviewers
              need exact numbers.
            </p>
          </div>
        </div>
      </section>
    </main>
    <footer>
      <span>Made by <a href="https://github.com/rubyxbtc">Langit Tahta Widodo</a> · MIT</span
      ><a href="https://github.com/rubyxbtc/spanpic">Star SpanPic on GitHub</a>
    </footer>
    <script type="application/json" id="data">
      __SPANPIC_DATA__
    </script>
    <script>
      "use strict";
      const $ = (id) => document.getElementById(id);
      function el(tag, text) {
        const n = document.createElement(tag);
        if (text !== undefined) n.textContent = text;
        return n;
      }
      const initial = JSON.parse($("data").textContent);
      const pageSize = 40,
        limit = 50000;
      const ms = (v) =>
        v >= 1000
          ? +(v / 1000).toFixed(3) + " s"
          : v > 0 && v < 0.001
            ? "<0.001 ms"
            : +v.toFixed(3) + " ms";
      const money = (v) =>
        "$" + Number(v.toFixed(8)).toLocaleString("en-US", { maximumFractionDigits: 8 });
      const validName = (s) => typeof s === "string" && s.trim() && Array.from(s).length <= 160;
      const validTime = (n) => Number.isFinite(n) && n >= 0 && n <= 1e12;
      function parse(t) {
        if (
          !t ||
          t.version !== 1 ||
          !validName(t.title) ||
          !Array.isArray(t.spans) ||
          !t.spans.length ||
          t.spans.length > limit
        )
          throw Error("Choose a SpanPic v1 JSON file with 1 to 50,000 steps.");
        let total = 0,
          peak = 0,
          active = 0,
          longest = -1,
          failed = 0;
        const usage = { input: 0, output: 0, usd: 0, unpriced: 0, calls: 0 },
          rows = [];
        for (const [i, r] of t.spans.entries()) {
          if (
            !r ||
            !validName(r.name) ||
            typeof r.failed !== "boolean" ||
            !validTime(r.start) ||
            !validTime(r.duration) ||
            !(r.parent === null || (Number.isInteger(r.parent) && r.parent >= 0 && r.parent < i)) ||
            (i === 0 && r.start !== 0) ||
            (i && r.start < rows[i - 1].start)
          )
            throw Error("Check the label, timing and parent of step " + (i + 1) + ".");
          const row = {
            name: r.name,
            parent: r.parent,
            start: r.start,
            duration: r.duration,
            failed: r.failed,
            depth: 0,
            children: 0,
          };
          if (r.parent !== null) {
            const parent = rows[r.parent];
            parent.children++;
            row.depth = parent.depth + 1;
          }
          if (r.usage !== undefined) {
            const u = r.usage;
            if (
              !u ||
              ![u.input, u.output, u.unpriced].every((n) => Number.isSafeInteger(n) && n >= 0) ||
              !Number.isFinite(u.usd) ||
              u.usd < 0
            )
              throw Error("Invalid usage at step " + (i + 1));
            row.usage = { input: u.input, output: u.output, usd: u.usd, unpriced: u.unpriced };
            for (const k of Object.keys(row.usage)) usage[k] += u[k];
            usage.calls++;
          }
          rows.push(row);
          total = Math.max(total, r.start + r.duration);
          failed += Number(r.failed);
        }
        const events = [];
        rows.forEach((r, i) => {
          if (r.children) return;
          if (longest < 0 || r.duration > rows[longest].duration) longest = i;
          if (r.duration > 0) events.push([r.start, 1], [r.start + r.duration, -1]);
        });
        events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        for (const [, delta] of events) {
          active += delta;
          peak = Math.max(peak, active);
        }
        return {
          title: t.title,
          example: t.example === true,
          rows,
          total,
          peak,
          longest,
          failed,
          usage,
        };
      }
      let runs = [],
        active = 0,
        base = -1,
        selected = 0,
        page = 0;
      const hidden = () => $("hide").checked;
      const title = (i) => (hidden() ? "Run " + (i + 1) : runs[i].title);
      const name = (i) => (hidden() ? "Step " + (i + 1) : runs[active].rows[i].name);
      const palette = {
        Parent: "#8595ae",
        Step: "#239878",
        "Longest leaf": "#8274d5",
        Failed: "#d55063",
      };
      const kind = (i) => {
        const r = runs[active].rows[i];
        return r.failed
          ? "Failed"
          : r.children
            ? "Parent"
            : i === runs[active].longest
              ? "Longest leaf"
              : "Step";
      };
      const usageText = (u) =>
        u.input.toLocaleString() +
        " in / " +
        u.output.toLocaleString() +
        " out · " +
        money(u.usd) +
        " priced" +
        (u.unpriced ? " · " + u.unpriced + " unpriced" : "");
      function change(a, b) {
        if (a === b) return "Same elapsed time";
        const diff = Math.abs(a - b);
        return (
          ms(diff) +
          (b < a ? " shorter" : " longer") +
          (a ? " (" + ((100 * diff) / a).toFixed(1) + "%)" : "")
        );
      }
      function source(i) {
        return runs[i].example ? "Example" : "Recorded";
      }
      function choose(i, j) {
        active = i;
        base = i === j ? -1 : j;
        selected = runs[i].longest;
        page = Math.floor(selected / pageSize);
        render();
      }
      function pair(text, value, max, color) {
        const row = el("div");
        row.className = "pair";
        const bar = el("i");
        bar.style.width = (100 * value) / (max || 1) + "%";
        bar.style.background = color;
        row.append(el("span", text), bar, el("strong", ms(value)));
        return row;
      }
      function render() {
        const t = runs[active],
          b = runs[base];
        $("notice").replaceChildren();
        for (const id of ["before", "current"]) {
          const s = $(id);
          s.replaceChildren();
          if (id === "before") s.add(new Option("No comparison", -1));
          runs.forEach((r, i) => {
            const o = new Option(
              (hidden() ? "" : i + 1 + ". ") + title(i) + (r.example ? " (example)" : ""),
              i,
            );
            o.disabled = id === "before" && i === active;
            s.add(o);
          });
          s.value = id === "before" ? base : active;
        }
        $("title").textContent = title(active);
        $("source").textContent = t.example ? "Simulated timings" : "Recorded timings";
        const cmp = $("comparison");
        cmp.hidden = !b;
        cmp.replaceChildren();
        if (b) {
          const max = Math.max(t.total, b.total);
          cmp.append(
            el("h3", change(b.total, t.total)),
            el(
              "small",
              source(base) +
                " · " +
                title(base) +
                " compared with " +
                source(active).toLowerCase() +
                " · " +
                title(active),
            ),
            pair("Before", b.total, max, "var(--warm)"),
            pair("Now", t.total, max, "var(--mint)"),
          );
          if (b.usage.calls || t.usage.calls)
            cmp.append(
              el("p", "Before usage: " + (b.usage.calls ? usageText(b.usage) : "not recorded")),
            );
        }
        $("metrics").replaceChildren(
          ...[
            ["Elapsed", ms(t.total)],
            ["Steps", t.rows.length],
            ["Peak leaf overlap", t.peak],
            ["Failed steps", t.failed],
          ].map(([l, v]) => {
            const n = el("div");
            n.append(el("small", l), el("strong", v));
            return n;
          }),
        );
        const slow = t.rows[t.longest],
          start = slow.start,
          end = start + slow.duration;
        // Merge intersections in start order. Summing durations would count simultaneous calls twice.
        let covered = 0,
          cursor = start;
        for (const [i, r] of t.rows.entries()) {
          if (i === t.longest || r.children) continue;
          const right = Math.min(end, r.start + r.duration);
          covered += Math.max(0, right - Math.max(cursor, r.start));
          cursor = Math.max(cursor, right);
        }
        const insight = $("insight");
        insight.replaceChildren(el("strong", "Worth checking  "));
        insight.append(
          name(t.longest) +
            " took " +
            ms(slow.duration) +
            ", the longest step without recorded children. " +
            (covered > 0
              ? ms(covered) +
                " overlapped other leaf steps. Speeding up one call may leave the request waiting on another."
              : ""),
        );
        if (t.failed)
          insight.append(
            el(
              "p",
              "First failure in start order: " + name(t.rows.findIndex((r) => r.failed)) + ".",
            ),
          );
        if (t.usage.calls)
          insight.append(el("p", "Model usage · " + usageText(t.usage) + " (estimated USD)"));
        $("ticks").replaceChildren(
          ...[0, 0.25, 0.5, 0.75, 1].map((f) => el("span", ms(t.total * f))),
        );
        $("legend").replaceChildren(
          ...Object.entries(palette)
            .filter(([k]) => t.rows.some((_, i) => kind(i) === k))
            .map(([k, c]) => {
              const n = el("span"),
                dot = el("span");
              dot.className = "dot";
              dot.style.background = c;
              n.append(dot, k);
              return n;
            }),
        );
        drawRows();
        historyTable();
      }
      function drawRows() {
        $("notice").replaceChildren();
        const t = runs[active],
          start = page * pageSize,
          stop = Math.min(start + pageSize, t.rows.length);
        const list = $("rows");
        list.replaceChildren();
        for (let i = start; i < stop; i++) {
          const r = t.rows[i],
            b = el("button");
          b.className = "step";
          b.onclick = () => select(i);
          const n = el("span", (r.failed ? "× " : "") + name(i));
          n.className = "name";
          n.style.paddingLeft = Math.min(4, r.depth) * 9 + "px";
          const track = el("span");
          track.className = "track";
          const bar = el("span");
          bar.className = "bar";
          bar.style.left = Math.min(99.5, (100 * r.start) / (t.total || 1)) + "%";
          bar.style.width = (100 * r.duration) / (t.total || 1) + "%";
          bar.style.background = palette[kind(i)];
          track.append(bar);
          const num = el("span", ms(r.duration));
          num.className = "num";
          b.title = name(i) + " · " + kind(i) + " · " + ms(r.duration);
          b.setAttribute("aria-label", b.title);
          b.append(n, track, num);
          list.append(b);
        }
        $("pages").hidden = t.rows.length <= pageSize;
        $("prev").disabled = !page;
        $("next").disabled = stop === t.rows.length;
        $("page").textContent = start + 1 + "–" + stop + " of " + t.rows.length;
        $("exportHint").textContent =
          "PNG and GIF show " +
          (t.rows.length > pageSize ? "steps " + (start + 1) + "–" + stop : "this timeline") +
          ". Markdown includes all current steps. JSON saves the current run. Hide names before sharing sensitive labels.";
        select(selected);
      }
      function select(i) {
        selected = i;
        const t = runs[active],
          r = t.rows[i];
        Array.from($("rows").children).forEach((b, j) =>
          b.setAttribute("aria-pressed", i === page * pageSize + j),
        );
        $("selected").textContent = name(i) + " · " + kind(i);
        $("info").textContent =
          "Start " +
          ms(r.start) +
          " · Finish " +
          ms(r.start + r.duration) +
          " · " +
          (t.total ? (100 * r.duration) / t.total : 0).toFixed(1) +
          "% of elapsed time" +
          (r.parent !== null ? " · Parent: " + name(r.parent) : "");
        $("usage").textContent = r.usage ? "Tokens · " + usageText(r.usage) : "";
      }
      function historyTable() {
        $("historyLabel").textContent = "Run history (" + runs.length + ")";
        const table = el("table"),
          head = el("tr");
        for (const s of ["Run", "Elapsed", "Steps", "Actions"]) head.append(el("th", s));
        table.append(head);
        runs.forEach((t, i) => {
          const row = el("tr"),
            actions = el("td"),
            view = el("button", "View"),
            compare = el("button", "Use as before");
          view.onclick = () => choose(i, -1);
          compare.disabled = i === active;
          compare.onclick = () => choose(active, i);
          actions.append(view, " ", compare);
          row.append(
            el("td", title(i) + " · " + source(i)),
            el("td", ms(t.total)),
            el("td", t.rows.length),
            actions,
          );
          table.append(row);
        });
        $("history").replaceChildren(table);
        $("clear").disabled = runs.length === initial.traces.length;
      }
      $("prev").onclick = () => {
        if (page) {
          page--;
          selected = page * pageSize;
          drawRows();
        }
      };
      $("next").onclick = () => {
        if ((page + 1) * pageSize < runs[active].rows.length) {
          page++;
          selected = page * pageSize;
          drawRows();
        }
      };
      $("before").onchange = (e) => choose(active, +e.target.value);
      $("current").onchange = (e) => {
        const i = +e.target.value;
        choose(i, initial.demo && i < initial.traces.length ? (i === 1 ? 0 : -1) : base);
      };
      $("hide").onchange = render;
      $("clear").onclick = () => {
        if (
          confirm("Remove imported and custom runs from this tab? Save any JSON you need first.")
        ) {
          runs = runs.slice(0, initial.traces.length);
          defaults();
        }
      };
      function addRuns(items) {
        if (runs.length + items.length > 30)
          throw Error("This tab holds 30 runs. Save your work and clear history first.");
        const first = runs.length;
        runs.push(...items);
        choose(runs.length - 1, items.length > 1 ? first : -1);
      }
      $("open").onclick = () => $("file").click();
      $("file").onchange = async (e) => {
        const files = Array.from(e.target.files);
        if (!files.length) return;
        try {
          if (files.length > 30 - runs.length)
            throw Error("Too many files. This tab holds up to 30 runs.");
          const items = [];
          for (const f of files) {
            if (f.size > 64000000) throw Error("Choose a JSON file under 64 MB.");
            items.push(parse(JSON.parse(await f.text())));
          }
          addRuns(items);
          $("notice").textContent =
            "Loaded locally. Check the Before and Current run selectors for comparison order.";
        } catch (err) {
          $("notice").textContent =
            err instanceof SyntaxError ? "Could not read this JSON file." : err.message;
          $("notice").scrollIntoView({ block: "center" });
        } finally {
          e.target.value = "";
        }
      };
      function editRow(name = "", start = 0, duration = 100) {
        const row = el("div");
        row.className = "edit";
        for (const [caption, value] of [
          ["Label", name],
          ["Start (ms)", start],
          ["Duration (ms)", duration],
        ]) {
          const l = el("label", caption),
            input = el("input");
          input.required = true;
          input.value = value;
          if (caption === "Label") input.maxLength = 160;
          else {
            input.type = "number";
            input.min = 0;
            input.max = 1e9;
            input.step = "any";
          }
          l.append(input);
          row.append(l);
        }
        const remove = el("button", "Remove");
        remove.type = "button";
        remove.onclick = () => row.remove();
        row.append(remove);
        $("editor").append(row);
      }
      $("add").onclick = () => editRow();
      $("reset").onclick = () => {
        $("editor").replaceChildren();
        editRow("Read preferences", 0, 80);
        editRow("Fetch orders", 80, 510);
        editRow("Fetch inventory", 590, 360);
        editRow("Build response", 950, 90);
        $("formNote").textContent = "";
      };
      $("play").onclick = () => {
        $("builder").open = true;
        $("builder").scrollIntoView({ block: "start" });
      };
      $("form").onsubmit = (e) => {
        e.preventDefault();
        try {
          const steps = Array.from($("editor").children, (row) => {
            const [n, s, d] = row.querySelectorAll("input");
            return { name: n.value, start: +s.value, duration: +d.value, parent: 0, failed: false };
          }).sort((a, b) => a.start - b.start);
          if (!steps.length) throw Error("Add at least one step.");
          const duration = Math.max(...steps.map((r) => r.start + r.duration));
          const prior = active;
          addRuns([
            parse({
              version: 1,
              title: $("runName").value,
              example: true,
              spans: [
                { name: "Whole run", start: 0, duration, parent: null, failed: false },
                ...steps,
              ],
            }),
          ]);
          choose(active, prior);
          $("builder").open = false;
          $("report").scrollIntoView();
        } catch (err) {
          $("formNote").textContent = err.message;
        }
      };
      // Only store a run when requested. Use the same labels as the JSON download.
      const shelf = "spanpic.saved.v1";
      function saved() {
        return JSON.parse(localStorage.getItem(shelf) || "[]");
      }
      $("remember").onclick = () => {
        try {
          const items = saved();
          if (items.length >= 20) throw Error("Remove saved runs first (20 max).");
          items.push(exported());
          localStorage.setItem(shelf, JSON.stringify(items));
          $("storageNote").textContent = "Saved on this device (" + items.length + ").";
        } catch (err) {
          $("storageNote").textContent = "Could not save. Try downloading JSON. " + err.message;
        }
      };
      $("restore").onclick = () => {
        try {
          const items = saved().map(parse);
          if (!items.length) throw Error("No saved runs here.");
          addRuns(items);
          $("storageNote").textContent = "Loaded " + items.length + " saved runs.";
        } catch (err) {
          $("storageNote").textContent = err.message;
        }
      };
      $("forget").onclick = () => {
        if (confirm("Delete all SpanPic runs saved in this browser?"))
          try {
            localStorage.removeItem(shelf);
            $("storageNote").textContent = "Saved copies removed. Open runs remain in this tab.";
          } catch {
            $("storageNote").textContent = "Browser storage unavailable.";
          }
      };
      function download(blob, ext) {
        const url = URL.createObjectURL(blob),
          a = el("a");
        a.href = url;
        a.download =
          "spanpic" +
          (["gif", "png"].includes(ext) && runs[active].rows.length > pageSize
            ? "-" + (page + 1)
            : "") +
          "." +
          ext;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      function exported() {
        const t = runs[active];
        return {
          version: 1,
          title: title(active),
          example: t.example,
          spans: t.rows.map((r, i) => ({
            name: name(i),
            start: r.start,
            duration: r.duration,
            parent: r.parent,
            failed: r.failed,
            ...(r.usage ? { usage: r.usage } : {}),
          })),
        };
      }
      function md(s) {
        return s.replace(/[\r\n\t]+/g, " ").replace(/[\\`*_{}\[\]()<>#+.!|~-]/g, "\\$&");
      }
      function markdown() {
        const t = runs[active],
          b = runs[base];
        const lines = [
          "### " + md(title(active)),
          "",
          source(active) + " · " + ms(t.total) + " elapsed · " + t.peak + " peak leaf overlap",
        ];
        if (b)
          lines.push(
            "",
            source(base) +
              " baseline **" +
              md(title(base)) +
              "** · " +
              ms(b.total) +
              " · " +
              change(b.total, t.total),
          );
        if (t.usage.calls) lines.push("", usageText(t.usage) + " (estimated USD)");
        lines.push("", "| Step | Start | Duration | Kind |", "| --- | ---: | ---: | --- |");
        t.rows.forEach((r, i) =>
          lines.push(
            "| " +
              md(name(i)) +
              " | " +
              ms(r.start) +
              " | " +
              ms(r.duration) +
              " | " +
              kind(i) +
              " |",
          ),
        );
        return lines.join("\n") + "\n\n[SpanPic](https://github.com/rubyxbtc/spanpic)";
      }
      async function copy(text, status) {
        try {
          await navigator.clipboard.writeText(text);
          status.textContent = "Copied.";
        } catch {
          const box = el("textarea");
          box.value = text;
          box.rows = 4;
          box.readOnly = true;
          status.replaceChildren("Select and copy the text below.", box);
          box.select();
        }
      }
      $("copy").onclick = () => copy(markdown(), $("notice"));
      $("install").onclick = () => copy($("command").textContent, $("installNote"));
      $("json").onclick = () =>
        download(
          new Blob([JSON.stringify(exported(), null, 2)], { type: "application/json" }),
          "json",
        );
      // Draw the same report for the static image and the animated replay.
      function frame(progress = 1, scale = 1) {
        const t = runs[active],
          b = runs[base],
          start = page * pageSize,
          items = t.rows.slice(start, start + pageSize);
        const top = 190 + (b ? 96 : 0) + (t.usage.calls ? 38 : 0),
          height = top + items.length * 46 + 60;
        const c = el("canvas");
        c.width = 1200 * scale;
        c.height = Math.ceil(height * scale);
        const g = c.getContext("2d", { willReadFrequently: true });
        g.scale(scale, scale);
        g.fillStyle = "#13252c";
        g.fillRect(0, 0, 1200, height);
        function text(s, x, y, font = "21px sans-serif", color = "#f3faf7", max = 1112) {
          g.font = font;
          g.fillStyle = color;
          s = String(s).replace(/[\r\n\t]+/g, " ");
          if (g.measureText(s).width > max) {
            const a = Array.from(s);
            while (a.length && g.measureText(a.join("") + "…").width > max) a.pop();
            s = a.join("") + "…";
          }
          g.fillText(s, x, y);
        }
        text(
          "SpanPic    /    " + source(active).toUpperCase(),
          42,
          46,
          "bold 20px sans-serif",
          "#7ae6bd",
        );
        text(title(active), 42, 100, "bold 39px sans-serif");
        text(
          ms(t.total) +
            " elapsed    ·    " +
            t.rows.length +
            " steps    ·    " +
            t.peak +
            " peak leaf overlap",
          42,
          143,
        );
        if (b) {
          text(source(base) + " baseline: " + title(base) + "  (" + ms(b.total) + ")", 42, 185);
          text(change(b.total, t.total), 42, 225, "bold 25px sans-serif", "#ffbf86");
          const max = Math.max(t.total, b.total) || 1;
          for (const [value, y, color] of [
            [b.total, 203, "#ffbf86"],
            [t.total, 220, "#7ae6bd"],
          ]) {
            g.fillStyle = color;
            g.fillRect(515, y, (630 * value) / max, 10);
          }
        }
        if (t.usage.calls) text(usageText(t.usage) + " (estimate)", 42, top - 28);
        const width = 636,
          x = 360;
        for (let j = 0; j <= 4; j++) {
          g.fillStyle = "#31444b";
          g.fillRect(x + (width * j) / 4, top, 1, items.length * 46);
        }
        items.forEach((r, j) => {
          const i = start + j,
            y = top + j * 46 + 27,
            indent = Math.min(3, r.depth) * 12;
          text(
            (r.failed ? "× " : "") + name(i),
            42 + indent,
            y,
            "20px sans-serif",
            "#f3faf7",
            292 - indent,
          );
          const elapsed = Math.min(r.duration, progress * t.total - r.start);
          if (elapsed >= 0) {
            g.fillStyle = palette[kind(i)];
            g.fillRect(
              x + (width * r.start) / (t.total || 1),
              y - 16,
              Math.max(2, (width * elapsed) / (t.total || 1)),
              18,
            );
          }
          text(ms(r.duration), 1020, y, "19px monospace", undefined, 150);
        });
        text(
          "github.com/rubyxbtc/spanpic" +
            (t.rows.length > pageSize
              ? "    ·    Steps " + (start + 1) + "–" + (start + items.length)
              : ""),
          42,
          height - 23,
          "18px sans-serif",
          "#bbcfcb",
        );
        return c;
      }
      // GIF89a with a shared 3/3/2-bit palette. Reset the dictionary before
      // codes grow past nine bits so the decoder never has to switch widths.
      function gif() {
        const first = frame(1, 0.67),
          w = first.width,
          h = first.height,
          out = [];
        const word = (n) => out.push(n & 255, (n >> 8) & 255);
        const ascii = (s) => {
          for (const c of s) out.push(c.charCodeAt(0));
        };
        ascii("GIF89a");
        word(w);
        word(h);
        out.push(247, 0, 0);
        for (let i = 0; i < 256; i++)
          out.push(
            Math.round(((i >> 5) * 255) / 7),
            Math.round((((i >> 2) & 7) * 255) / 7),
            (i & 3) * 85,
          );
        out.push(33, 255, 11);
        ascii("NETSCAPE2.0");
        out.push(3, 1, 0, 0, 0);
        for (let k = 0; k <= 14; k++) {
          const c = k === 0 ? first : frame(k / 14, 0.67),
            pixels = c.getContext("2d").getImageData(0, 0, w, h).data;
          out.push(33, 249, 4, 0);
          word(k === 0 ? 100 : k === 14 ? 170 : 11);
          out.push(0, 0, 44);
          word(0);
          word(0);
          word(w);
          word(h);
          out.push(0, 8);
          let bits = 0,
            count = 0,
            bytes = [],
            dict = new Map(),
            prefix = -1;
          function emit(code) {
            bits |= code << count;
            count += 9;
            while (count >= 8) {
              bytes.push(bits & 255);
              bits >>>= 8;
              count -= 8;
            }
          }
          emit(256);
          for (let i = 0; i < pixels.length; i += 4) {
            const v = (pixels[i] & 224) | ((pixels[i + 1] >> 3) & 28) | (pixels[i + 2] >> 6);
            if (prefix < 0) {
              prefix = v;
              continue;
            }
            const key = prefix * 256 + v,
              next = dict.get(key);
            if (next !== undefined) {
              prefix = next;
              continue;
            }
            emit(prefix);
            dict.set(key, 258 + dict.size);
            prefix = v;
            if (dict.size >= 245) {
              emit(256);
              dict.clear();
            }
          }
          emit(prefix);
          emit(257);
          if (count) bytes.push(bits & 255);
          for (let i = 0; i < bytes.length; i += 255) {
            const block = bytes.slice(i, i + 255);
            out.push(block.length, ...block);
          }
          out.push(0);
        }
        out.push(59);
        return new Blob([new Uint8Array(out)], { type: "image/gif" });
      }
      $("png").onclick = () =>
        frame().toBlob((b) => {
          if (b) download(b, "png");
          else $("notice").textContent = "PNG export failed. Try a smaller report.";
        });
      $("gif").onclick = () => {
        try {
          download(gif(), "gif");
          $("notice").textContent = "GIF ready.";
        } catch {
          $("notice").textContent = "GIF export failed. Try PNG.";
        }
      };
      function theme(dark) {
        document.documentElement.classList.toggle("dark", dark);
        $("theme").textContent = dark ? "Light mode" : "Dark mode";
      }
      theme(matchMedia("(prefers-color-scheme: dark)").matches);
      $("theme").onclick = () => theme(!document.documentElement.classList.contains("dark"));
      function defaults() {
        choose(runs.length > 1 ? 1 : 0, runs.length > 1 ? 0 : -1);
      }
      $("reset").click();
      if (!initial.demo) {
        $("hero").hidden = true;
        $("quickstart").hidden = true;
      }
      try {
        runs = initial.traces.map(parse);
        defaults();
      } catch (err) {
        $("report").replaceChildren(el("p", "Cannot display this report. " + err.message));
        $("builder").hidden = true;
      }
    </script>
  </body>
</html>
"""

if __name__ == "__main__":
    main()
