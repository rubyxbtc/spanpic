# Changes

## 0.5.0

Check [GitHub Releases](https://github.com/rubyxbtc/spanpic/releases) for published builds. The source tree can be ahead of the downloads.

- Compare two groups of recorded requests in the viewer. Try ten simulated runs, inspect an operation in its original timeline and export the measurements as Markdown or JSON. Overlapping calls to the same operation count once per run.
- See elapsed changes in milliseconds when a zero baseline makes percentages undefined. Missing prices stay visible. An operation median covers only runs where it appeared.
- Follow the same example from the English and Indonesian guides. The workbench now checks test summaries before comparing them and lets you swap sides.
- Review the exact group evidence before sharing. Names become aliases in that export. Full reports, raw downloads and other tools can still contain sensitive details.
- Refresh workbench assets when their contents change. Decimal results at a regression budget no longer fail due to rounding. Empty telemetry batches now stop an import so the report cannot silently omit a file.
- Recorders check inputs and protect files during saves. The CLI and agent server share trace statistics. Packaging checks cover fresh installations and the desktop upload waits for all platform builds.

### Updating from 0.4

Existing v1 traces still open. Keep stable operation and service names across runs. Aliases from separately masked reports may refer to different calls. Older HTML files keep their embedded viewer. Open the original JSON in a new viewer to use groups. Malformed or inconsistent inputs may now be rejected. Keep originals and regenerate reports from the recorder when possible. Use a new output path if a recording already exists.

To roll back, install the previous release in a separate environment and reopen the originals. Older readers may ignore newer summary fields.

## 0.4.0

- Open the workbench online, from the offline ZIP, or with `spanpic lab`. Review code, errors, SQL snippets, HAR files, test results and model usage in English or Indonesian.
- Scan a folder from the desktop app, CLI or VS Code. Review findings and prepare a bug report or a question for a coding assistant.
- Compare repeated test commands and benchmark trusted Git revisions. Export measurements for a pull request, including optional animated charts.
- Compare pasted model answers against the same criteria. Live API and model calls are optional and subject to browser restrictions.
- Read project reports from the local MCP server. The server exposes measurements without running commands.
- Add source recorders for JVM languages, C#, Ruby, Swift, Dart, C and C++. Existing v1 traces still open.
- Keep trace comparisons, project verification and model evaluations separate so their inputs and limitations are explicit.

## 0.3.0

- Record in Python or Node.js and compare the files in one report. Go, PHP and Rust can write traces too. Java, Kotlin, C# and Ruby have runnable examples.
- Open OpenTelemetry trace JSON or send it to a local Python receiver. Follow calls across services when parent IDs are available.
- Inspect repeated runs, filter the timeline, zoom in and switch between waterfall, flame and service views. The viewer and guide now include English (US) and Indonesian.
- Copy a reviewed summary for a coding assistant. Try the read-only MCP tools, Agent Skill or VS Code extension. Export a chart, a card or an offline report.
- Check latency and recorded model costs from a shell or GitHub Actions.
- Keep the selected live trace across updates and preserve import warnings when exporting JSON. Existing SpanPic v1 files still open.

## 0.2.0

- Compare two runs in the browser, from Python or with the CLI.
- See overlap on the longest leaf, failed steps and optional model usage. Unpriced calls stay visible.
- Trace ASGI requests with an optional callback. Try the FastAPI example locally.
- Edit sample timings, switch themes and keep selected runs in browser storage.
- Export animated GIFs. Browse and export long timelines in pages of 40 instead of losing everything after the first 100 rows in a PNG.
- Record up to 50,000 steps per trace. Existing v1 JSON files still open.

## 0.1.0

Initial Python recorder, offline HTML viewer, JSON, PNG and Markdown exports.
