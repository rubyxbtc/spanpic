"""Small, explicit Python timings with a portable HTML report."""

from __future__ import annotations

import argparse
import inspect
import json
from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps
from pathlib import Path
from threading import Lock
from time import perf_counter_ns

__version__ = "0.1.0"
MAX_SPANS = 1000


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
                raise ValueError("Trace is full (1000 spans). Start a new Trace.")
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
                "spans": [dict(r) for r in self._rows],
            }

    def save(self, path="trace.html"):
        """Write a self-contained .html report or a .json trace."""
        path = Path(path)
        data = self.snapshot()
        if path.suffix.lower() == ".json":
            text = json.dumps(data, indent=2, allow_nan=False) + "\n"
        elif path.suffix.lower() == ".html":
            text = _render([data])
        else:
            raise ValueError("Choose an .html or .json file")
        path.write_text(text, encoding="utf-8")
        return path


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

    return [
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


def _render(traces, demo=False):
    payload = json.dumps({"demo": demo, "traces": traces}, allow_nan=False)
    return _PAGE.replace("__SPANPIC_DATA__", payload.replace("<", r"\u003c"))


def main():
    parser = argparse.ArgumentParser(
        description="Generate a SpanPic demo with synthetic timings."
    )
    parser.add_argument("command", choices=["demo"])
    parser.add_argument("-o", "--output", type=Path, default=Path("spanpic-demo.html"))
    parser.add_argument(
        "--force", action="store_true", help="Replace an existing demo file"
    )
    args = parser.parse_args()
    if args.output.exists() and not args.force:
        parser.error("Output already exists. Choose another path or use --force.")
    args.output.write_text(_render(_demo(), demo=True), encoding="utf-8")
    print(args.output.resolve())


_PAGE = r"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta
      name="description"
      content="Turn Python timings into an interactive timeline and share a PNG. Works offline, including async tasks."
    />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'"
    />
    <link rel="icon" href="data:," />
    <title>SpanPic · Python timelines</title>
    <style>
      * {
        box-sizing: border-box;
      }
      :root {
        color-scheme: dark;
        --bg: #10111b;
        --panel: #1a1c2b;
        --muted: #afb2c8;
        --ink: #f6f5ff;
        --line: #34364a;
        --mint: #71e6c0;
        --purple: #b8a0ff;
        --orange: #ffc17d;
        --red: #ff879c;
      }
      body {
        margin: 0;
        background: var(--bg);
        color: var(--ink);
        font:
          16px/1.55 system-ui,
          sans-serif;
      }
      main,
      header,
      footer {
        width: min(1050px, 92%);
        margin: auto;
      }
      header,
      footer,
      .row,
      .tools,
      .brand,
      .controls,
      .legend {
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
        padding: 23px 0;
        border-bottom: 1px solid var(--line);
      }
      .brand {
        font-size: 23px;
        font-weight: 800;
        letter-spacing: -1px;
        gap: 9px;
      }
      a {
        color: var(--mint);
        text-underline-offset: 4px;
      }
      button,
      .button,
      select {
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        color: var(--ink);
        background: #232537;
        border: 1px solid #45475c;
        border-radius: 9px;
        padding: 10px 15px;
        cursor: pointer;
        text-decoration: none;
      }
      button:hover,
      .button:hover,
      select:hover {
        border-color: var(--mint);
      }
      :focus-visible {
        outline: 3px solid var(--orange);
        outline-offset: 3px;
      }
      .primary {
        background: var(--mint);
        color: #102b24;
        border-color: var(--mint);
      }
      .hero {
        margin: 42px 0 30px;
      }
      h1,
      h2,
      h3,
      p {
        margin: 0;
      }
      h1 {
        font-size: clamp(32px, 5.3vw, 60px);
        line-height: 1.1;
        letter-spacing: -0.052em;
        margin: 9px 0 14px;
      }
      h2 {
        font-size: clamp(21px, 3vw, 30px);
        letter-spacing: -0.03em;
        overflow-wrap: anywhere;
      }
      h3 {
        font-size: 18px;
      }
      .muted,
      footer,
      .hint {
        color: var(--muted);
      }
      .eyebrow {
        font:
          700 12px/1.6 ui-monospace,
          monospace;
        letter-spacing: 0.13em;
        text-transform: uppercase;
        color: var(--mint);
      }
      .controls {
        margin-bottom: 16px;
        justify-content: space-between;
      }
      .controls label {
        font-size: 14px;
      }
      select {
        max-width: 100%;
      }
      .panel {
        border: 1px solid var(--line);
        border-radius: 19px;
        background: var(--panel);
        overflow: hidden;
      }
      .pad {
        padding: 24px 26px;
      }
      .metrics {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        border-block: 1px solid var(--line);
        background: #161824;
      }
      .metric {
        padding: 17px 26px;
      }
      .metric + .metric {
        border-left: 1px solid var(--line);
      }
      .metric small {
        display: block;
        color: var(--muted);
        font-size: 14px;
      }
      .metric strong {
        font-size: clamp(20px, 3vw, 33px);
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.04em;
      }
      .metric:first-child strong {
        color: var(--mint);
      }
      .chart {
        padding: 18px 18px 12px;
      }
      .axis,
      .span {
        display: grid;
        grid-template-columns: 24% 1fr 100px;
        align-items: center;
        gap: 12px;
        padding: 0 9px;
      }
      .axis {
        font:
          12px ui-monospace,
          monospace;
        color: var(--muted);
        margin-bottom: 9px;
      }
      .scale {
        display: flex;
        justify-content: space-between;
      }
      .span {
        width: 100%;
        border: 1px solid transparent;
        background: transparent;
        min-height: 45px;
        text-align: left;
        border-radius: 7px;
        font-weight: 500;
      }
      .span[aria-pressed="true"] {
        background: #2a2b41;
        border-color: #64617e;
      }
      .name {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .num {
        text-align: right;
        font:
          13px ui-monospace,
          monospace;
        white-space: nowrap;
      }
      .track {
        position: relative;
        height: 42px;
        background: repeating-linear-gradient(to right, #37394c 0 1px, transparent 1px 25%);
        border-right: 1px solid #37394c;
      }
      .bar {
        position: absolute;
        top: 12px;
        height: 18px;
        border-radius: 5px;
        min-width: 2px;
        max-width: 100%;
      }
      .detail {
        background: #141622;
        border-top: 1px solid var(--line);
        padding: 19px 26px;
        overflow-wrap: anywhere;
      }
      .detail p {
        font-size: 14px;
        color: var(--muted);
        margin-top: 4px;
      }
      .legend {
        font-size: 12px;
        color: var(--muted);
        padding: 10px 9px 5px;
        gap: 18px;
      }
      .dot {
        display: inline-block;
        width: 9px;
        height: 9px;
        border-radius: 50%;
        margin-right: 6px;
      }
      .tools {
        margin: 19px 0 8px;
      }
      input[type="checkbox"] {
        accent-color: var(--mint);
        width: 17px;
        height: 17px;
        vertical-align: middle;
      }
      .hint,
      #notice {
        font-size: 14px;
      }
      #notice {
        color: var(--orange);
        min-height: 24px;
        margin-top: 6px;
      }
      details {
        border-top: 1px solid var(--line);
        padding: 19px 0;
      }
      summary {
        font-weight: 650;
        cursor: pointer;
      }
      details p {
        margin-top: 12px;
        color: var(--muted);
      }
      pre {
        overflow: auto;
        background: #191b29;
        padding: 18px;
        border-radius: 12px;
        font:
          14px/1.65 ui-monospace,
          monospace;
        color: #c7f9e9;
      }
      footer {
        padding: 20px 0 32px;
        border-top: 1px solid var(--line);
        font-size: 14px;
      }
      [hidden] {
        display: none !important;
      }
      @media (max-width: 650px) {
        header {
          padding: 15px 0;
        }
        .hero {
          margin: 24px 0;
        }
        .pad,
        .detail {
          padding: 16px;
        }
        .metric {
          padding: 12px 9px;
        }
        .metric small {
          font-size: 11px;
        }
        .metric strong {
          font-size: 19px;
        }
        .chart {
          padding: 12px 7px;
        }
        .axis,
        .span {
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 0 8px;
          padding: 4px 7px;
        }
        .axis > span {
          display: none;
        }
        .scale {
          grid-column: 1/-1;
        }
        .track {
          grid-row: 2;
          grid-column: 1/-1;
          height: 25px;
        }
        .bar {
          top: 6px;
          height: 13px;
        }
        .name {
          font-size: 14px;
        }
        .num {
          font-size: 12px;
        }
        .legend {
          gap: 10px;
        }
        .tools {
          gap: 8px;
        }
        .controls .row {
          gap: 8px;
        }
        .controls .row label {
          width: 100%;
        }
        .scale {
          font-size: 10px;
        }
        .brand {
          font-size: 21px;
        }
        button,
        .button,
        select {
          padding: 9px 12px;
        }
      }
    </style>
  </head>
  <body>
    <header>
      <div class="brand">
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
          <rect width="34" height="34" rx="9" fill="#30314a" />
          <path d="M7 10h15" stroke="#71e6c0" stroke-width="4" stroke-linecap="round" />
          <path d="M12 17h15" stroke="#b8a0ff" stroke-width="4" stroke-linecap="round" />
          <path d="M7 24h10" stroke="#ffc17d" stroke-width="4" stroke-linecap="round" /></svg
        >SpanPic
      </div>
      <a class="button" href="https://github.com/rubyxbtc/spanpic">GitHub repository</a>
    </header>
    <main>
      <section class="hero">
        <div class="eyebrow" id="kicker">Python · Interactive timeline</div>
        <h1 id="headline">Where did the time go?</h1>
        <p class="muted" id="intro">
          See which Python steps overlap, inspect a slow call, and share the timeline as a PNG.
        </p>
      </section>
      <div class="controls">
        <div id="examples">
          <label for="example">Try an example &nbsp;</label
          ><select id="example"></select>
        </div>
        <div class="row">
          <label><input type="checkbox" id="hide" /> Hide names</label
          ><button id="open">Open local JSON</button
          ><button class="primary" id="quick">Save PNG</button>
        </div>
        <input id="file" type="file" accept=".json,application/json" hidden />
      </div>
      <section class="panel" aria-label="Timing report">
        <div class="row pad">
          <h2 id="title"></h2>
          <span class="eyebrow" id="source"></span>
        </div>
        <div class="metrics">
          <div class="metric"><small>Elapsed</small><strong id="elapsed"></strong></div>
          <div class="metric"><small>Timed steps</small><strong id="count"></strong></div>
          <div class="metric" title="Maximum number of overlapping steps with no recorded children">
            <small>Peak leaf overlap</small><strong id="peak"></strong>
          </div>
        </div>
        <div class="chart">
          <div class="axis">
            <span>Step</span>
            <div class="scale" id="ticks"></div>
            <span class="num">Duration</span>
          </div>
          <div id="rows"></div>
          <div class="legend" id="legend"></div>
        </div>
        <div class="detail" aria-live="polite">
          <h3 id="selected"></h3>
          <p id="info"></p>
          <p id="context"></p>
        </div>
      </section>
      <div class="tools">
        <button class="primary" id="png">Save PNG</button><button id="copy">Copy Markdown</button
        ><button id="json">Save JSON</button>
      </div>
      <p class="hint">
        This viewer processes imported files locally. Review labels before sharing. The name filter
        replaces labels in PNG, Markdown and JSON exports.
      </p>
      <p id="notice" role="status"></p>
      <details id="start">
        <summary>Time your own Python code</summary>
        <p>
          Install from GitHub with Python 3.10 or newer, or copy <code>spanpic.py</code> into your
          project.
        </p>
        <pre>python -m pip install git+https://github.com/rubyxbtc/spanpic.git</pre>
        <pre>
from time import sleep
from spanpic import Trace

trace = Trace("First run")
with trace.span("Request"):
    with trace.span("Load data"):
        sleep(0.04)
    with trace.span("Build response"):
        sleep(0.02)

trace.save("trace.html")
trace.save("trace.json")</pre>
        <p>
          Open trace.html directly, or load trace.json above. Replace the sleeps with your own work.
        </p>
      </details>
      <details>
        <summary>How to read the timeline</summary>
        <p>
          Each bar runs from a step’s start to its end. Select one for details. Elapsed time covers
          the first start through the last finish, including gaps. Nested durations include their
          children, so adding bars can double-count time.
        </p>
        <p>
          A leaf is a step with no recorded children. Peak leaf overlap counts how many such steps
          were active together. It measures overlapping wall time, including waits. It cannot tell
          you how many CPU cores were busy. Very short steps have a minimum visible width.
        </p>
      </details>
    </main>
    <footer>
      <span>SpanPic · Built by <a href="https://github.com/rubyxbtc">@rubyxbtc</a></span
      ><span>Python 3.10+ · MIT · No runtime dependencies</span>
    </footer>
    <script type="application/json" id="data">
      __SPANPIC_DATA__
    </script>
    <script>
      "use strict";
      const $ = (id) => document.getElementById(id);
      const el = (tag, text) => {
        const n = document.createElement(tag);
        if (text !== undefined) n.textContent = text;
        return n;
      };
      const initial = JSON.parse($("data").textContent);
      const colors = {
        Parent: "#8a9dca",
        Step: "#76dfc3",
        "Longest leaf": "#baa2ff",
        Failed: "#ff879c",
      };
      const ms = (v) =>
        v >= 1000
          ? +(v / 1000).toFixed(3) + " s"
          : v > 0 && v < 0.001
            ? "<0.001 ms"
            : +v.toFixed(3) + " ms";
      const label = (s) => typeof s === "string" && s.trim() && Array.from(s).length <= 160;
      let trace, rows, total, peak, longest, selected, synthetic;
      const end = (r) => r.start + r.duration;
      const name = (i) => ($("hide").checked ? "Step " + (i + 1) : rows[i].name);
      const title = () => ($("hide").checked ? "Python trace" : trace.title);
      const kind = (i) =>
        rows[i].failed
          ? "Failed"
          : rows[i].children.length
            ? "Parent"
            : i === longest
              ? "Longest leaf"
              : "Step";
      function validate(t) {
        if (
          !t ||
          t.version !== 1 ||
          !label(t.title) ||
          !Array.isArray(t.spans) ||
          !t.spans.length ||
          t.spans.length > 1000
        )
          throw Error("Choose a SpanPic v1 JSON file with 1–1000 steps.");
        const spans = t.spans.map((r, i) => {
          if (
            !r ||
            !label(r.name) ||
            typeof r.failed !== "boolean" ||
            ![r.start, r.duration].every((v) => Number.isFinite(v) && v >= 0 && v <= 1e12) ||
            !(r.parent === null || (Number.isInteger(r.parent) && r.parent >= 0 && r.parent < i)) ||
            (i === 0 && r.start !== 0) ||
            (i > 0 && r.start < t.spans[i - 1].start)
          )
            throw Error("Invalid timing or parent at step " + (i + 1) + ".");
          return {
            name: r.name,
            parent: r.parent,
            start: r.start,
            duration: r.duration,
            failed: r.failed,
          };
        });
        return { version: 1, title: t.title, spans };
      }
      function load(t, sample) {
        trace = validate(t);
        synthetic = sample;
        rows = trace.spans.map((r) => ({ ...r, children: [], depth: 0 }));
        rows.forEach((r, i) => {
          if (r.parent !== null) {
            rows[r.parent].children.push(i);
            r.depth = rows[r.parent].depth + 1;
          }
        });
        total = Math.max(...rows.map(end));
        peak = 0;
        let active = 0;
        longest = -1;
        const events = [];
        rows.forEach((r, i) => {
          if (r.children.length) return;
          if (longest < 0 || r.duration > rows[longest].duration) longest = i;
          if (r.duration > 0) events.push([r.start, 1], [end(r), -1]);
        });
        events
          .sort((a, b) => a[0] - b[0] || a[1] - b[1])
          .forEach(([, delta]) => {
            active += delta;
            peak = Math.max(peak, active);
          });
        selected = longest;
        $("notice").textContent = "";
        $("elapsed").textContent = ms(total);
        $("count").textContent = rows.length;
        $("peak").textContent = peak;
        $("source").textContent = sample ? "Simulated example" : "Recorded trace";
        $("ticks").replaceChildren(
          ...[0, 0.25, 0.5, 0.75, 1].map((f) => el("span", ms(total * f))),
        );
        render();
      }
      function render() {
        $("title").textContent = title();
        const list = $("rows");
        list.replaceChildren();
        rows.forEach((r, i) => {
          const b = el("button");
          b.className = "span";
          b.onclick = () => select(i);
          const n = el("span", (r.failed ? "× " : "") + name(i));
          n.className = "name";
          n.style.paddingLeft = Math.min(4, r.depth) * 9 + "px";
          const track = el("span");
          track.className = "track";
          const bar = el("span");
          bar.className = "bar";
          bar.style.left = Math.min(99.6, (r.start / (total || 1)) * 100) + "%";
          bar.style.width = (r.duration / (total || 1)) * 100 + "%";
          bar.style.background = colors[kind(i)];
          track.append(bar);
          const num = el("span", ms(r.duration));
          num.className = "num";
          b.title = name(i) + " · " + kind(i) + " · " + ms(r.duration);
          b.setAttribute("aria-label", b.title);
          b.append(n, track, num);
          list.append(b);
        });
        $("legend").replaceChildren(
          ...Object.entries(colors)
            .filter(([k]) => rows.some((_, i) => kind(i) === k))
            .map(([k, c]) => {
              const n = el("span"),
                dot = el("span");
              dot.className = "dot";
              dot.style.background = c;
              n.append(dot, k);
              return n;
            }),
        );
        select(selected);
      }
      function select(i) {
        selected = i;
        const r = rows[i];
        Array.from($("rows").children).forEach((b, j) => b.setAttribute("aria-pressed", i === j));
        $("selected").textContent = name(i) + " · " + kind(i);
        $("info").textContent =
          "Start " +
          ms(r.start) +
          "   ·   End " +
          ms(end(r)) +
          "   ·   " +
          (total ? (100 * r.duration) / total : 0).toFixed(1) +
          "% of elapsed time";
        const parts = [];
        if (r.parent !== null) parts.push("Parent: " + name(r.parent));
        if (r.children.length)
          parts.push(
            r.children.length + " direct child step" + (r.children.length === 1 ? "" : "s"),
          );
        if (r.failed) parts.push("Exited with an exception");
        if (i === longest && r.failed) parts.push("Longest step without recorded children");
        $("context").textContent =
          parts.join("   ·   ") ||
          (i === longest
            ? "This step took the most time among steps with no recorded children."
            : "No recorded children");
      }
      function exported() {
        return {
          version: 1,
          title: title(),
          spans: trace.spans.map((r, i) => ({ ...r, name: name(i) })),
          ...(synthetic ? { example: true } : {}),
        };
      }
      function download(blob, ext) {
        const url = URL.createObjectURL(blob),
          a = el("a");
        a.href = url;
        a.download = "spanpic." + ext;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      function md(s) {
        return s.replace(/[\r\n\t]+/g, " ").replace(/[\\`*_{}\[\]()<>#+.!|~-]/g, "\\$&");
      }
      function markdown() {
        return [
          "### " + md(title()),
          "",
          ms(total) +
            " elapsed · " +
            peak +
            " peak leaf overlap" +
            (synthetic ? " · Simulated example" : ""),
          "",
          "| Step | Start | Duration | Status |",
          "| --- | ---: | ---: | --- |",
          ...rows.map(
            (r, i) =>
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
          "",
          "[SpanPic](https://github.com/rubyxbtc/spanpic)",
        ].join("\n");
      }
      $("copy").onclick = async () => {
        const text = markdown();
        try {
          await navigator.clipboard.writeText(text);
          $("notice").textContent = "Markdown copied.";
        } catch {
          const box = el("textarea");
          box.value = text;
          box.rows = 6;
          box.style.width = "100%";
          box.readOnly = true;
          $("notice").replaceChildren("Select and copy the Markdown below.", box);
          box.select();
        }
      };
      $("hide").onchange = () => {
        $("notice").replaceChildren();
        render();
      };
      $("json").onclick = () =>
        download(
          new Blob([JSON.stringify(exported(), null, 2)], { type: "application/json" }),
          "json",
        );
      $("quick").onclick = $("png").onclick = () => {
        const c = el("canvas"),
          g = c.getContext("2d"),
          n = Math.min(100, rows.length);
        if (rows.length > 100 && !confirm("The PNG shows only the first 100 steps. Continue?"))
          return;
        c.width = 1440;
        c.height = 290 + 52 * n;
        g.fillStyle = "#141622";
        g.fillRect(0, 0, c.width, c.height);
        function text(s, x, y, font, color = "#f6f5ff", max = 1300) {
          g.font = font;
          g.fillStyle = color;
          s = s.replace(/[\r\n\t]+/g, " ");
          if (g.measureText(s).width > max) {
            const chars = Array.from(s);
            while (chars.length && g.measureText(chars.join("") + "…").width > max) chars.pop();
            s = chars.join("") + "…";
          }
          g.fillText(s, x, y);
        }
        text(
          "SpanPic    /    " + (synthetic ? "SIMULATED EXAMPLE" : "PYTHON TRACE"),
          48,
          58,
          "bold 23px sans-serif",
          "#71e6c0",
        );
        text(title(), 48, 124, "bold 44px sans-serif");
        text(
          ms(total) +
            " elapsed     ·     " +
            rows.length +
            " steps     ·     " +
            peak +
            " peak leaf overlap",
          48,
          173,
          "25px sans-serif",
          "#c2c4da",
        );
        const x = 475,
          w = 715;
        for (let j = 0; j <= 4; j++) {
          const u = x + (w * j) / 4;
          g.fillStyle = "#34364a";
          g.fillRect(u, 227, 1, 52 * n);
          text(ms((total * j) / 4), u - 10, 215, "18px sans-serif", "#afb2c8");
        }
        rows.slice(0, n).forEach((r, i) => {
          const y = 252 + i * 52,
            indent = Math.min(4, r.depth) * 16;
          text(
            (r.failed ? "× " : "") + name(i),
            48 + indent,
            y + 8,
            "23px sans-serif",
            r.failed ? colors.Failed : "#f6f5ff",
            395 - indent,
          );
          g.fillStyle = colors[kind(i)];
          g.fillRect(
            x + (w * r.start) / (total || 1),
            y - 11,
            Math.max(2, (w * r.duration) / (total || 1)),
            22,
          );
          text(ms(r.duration), 1240, y + 8, "22px monospace");
        });
        text(
          "github.com/rubyxbtc/spanpic" + (n < rows.length ? "    ·    First 100 steps shown" : ""),
          48,
          c.height - 25,
          "19px sans-serif",
          "#afb2c8",
        );
        c.toBlob((b) => {
          if (b) {
            download(b, "png");
            $("notice").textContent =
              n < rows.length
                ? "PNG includes the first 100 steps. JSON includes all steps."
                : "PNG ready.";
          } else $("notice").textContent = "Could not create a PNG in this browser.";
        });
      };
      $("open").onclick = () => $("file").click();
      $("file").onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          if (f.size > 4000000) throw Error("Choose a JSON file smaller than 4 MB.");
          const data = JSON.parse(await f.text());
          load(data, data.example === true);
          $("example").value = "local";
          $("notice").textContent = "Loaded locally.";
        } catch (err) {
          $("notice").textContent =
            err instanceof SyntaxError ? "Could not read this JSON file." : err.message;
        } finally {
          e.target.value = "";
        }
      };
      $("examples").hidden = !initial.demo;
      initial.traces.forEach((t, i) => $("example").add(new Option(t.title, i)));
      const local = new Option("Local file", "local");
      local.disabled = true;
      $("example").add(local);
      $("example").onchange = (e) => load(initial.traces[+e.target.value], true);
      if (!initial.demo) {
        $("headline").textContent = "Python timing report";
        $("intro").textContent = "Select a step to inspect its timing. Export a copy to share.";
      }
      load(initial.traces[0], initial.demo);
    </script>
  </body>
</html>
"""


if __name__ == "__main__":
    main()
