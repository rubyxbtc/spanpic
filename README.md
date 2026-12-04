# SpanPic

**English (US)** · [Bahasa Indonesia](README.id.md)

A request takes three seconds. Did the model spend that time generating an answer, or did the first call time out? SpanPic puts the attempts on a timeline. Open a second run to see what changed.

**[Try the demo](https://rubyxbtc.github.io/spanpic/?lang=en-US)** · [Compare model calls](https://rubyxbtc.github.io/spanpic/?lang=en-US&example=ai) · [Guide](https://rubyxbtc.github.io/spanpic/docs.html?lang=en-US) · [Downloads](https://github.com/rubyxbtc/spanpic/releases/latest)

[![SpanPic · API / AI](https://rubyxbtc.github.io/spanpic/preview.gif)](https://rubyxbtc.github.io/spanpic/?lang=en-US)

The demo uses simulated data. Try moving the stock lookup earlier. Both calls take exactly as long as before, but the response arrives 360 ms sooner.

## Open your first report

Pick one package from GitHub. Run the commands in an empty directory and open `spanpic-demo.html` in your browser. Both packages include the offline viewer.

**Python 3.10+**

```sh
python -m pip install https://github.com/rubyxbtc/spanpic/releases/download/v0.3.0/spanpic-0.3.0-py3-none-any.whl
python -m spanpic demo
```

**Node.js 18.17+ · JavaScript / TypeScript**

```sh
npm install https://github.com/rubyxbtc/spanpic/releases/download/v0.3.0/spanpic-0.3.0.tgz
npx spanpic demo
```

## Check a change from a coding assistant

1. Record the same input before and after the edit. Use stable step names. Repeat the run if network latency varies.
2. Open both JSON files in the viewer. Check failed attempts and overlapping calls. For model work, record usage and prices to compare estimated costs.
3. Review the export preview. Mask labels if needed, then copy the summary into your editor. Ask for one change you can measure. Run the same input again.

For a quick measurement of a Python script, replace `job.py` with your file. The profiler adds overhead. Use explicit spans for async code.

```sh
python -m spanpic run --python-functions -o before.json -- python job.py
# Edit job.py, then repeat the measurement.
python -m spanpic run --python-functions -o after.json -- python job.py
python -m spanpic compare before.json after.json -o comparison.html
```

## Connect your stack

| Environment | Entry point |
| --- | --- |
| Python | [CLI](CLI.md), [asyncio](example_async.py), [FastAPI](example_fastapi.py) |
| Node.js | [JavaScript, TypeScript, Express, Next.js](sdk/js) |
| Small JSON recorders | [Go](sdk/go), [PHP / Laravel](sdk/php), [Rust](sdk/rust) |
| Runnable format examples | [Java, Kotlin, C#, Ruby](sdk/examples) |
| OpenTelemetry | [OTLP JSON · import and local receiver](https://rubyxbtc.github.io/spanpic/docs.html?lang=en-US#live) |
| Editors and coding assistants | [MCP / Agent Skill](integrations/agent), [VS Code](integrations/vscode), [Panduan Indonesia](INTEGRASI.md) |
| GitHub Actions | [Median, p95, USD](https://rubyxbtc.github.io/spanpic/docs.html?lang=en-US#ci) |

The viewer reads files in your browser. An original HTML report includes its data. Check names, paths and costs before sharing a file or pasting text into a model. The local receiver accepts JSON on loopback. Keep it on a trusted machine.

[MIT](LICENSE) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [GitHub Discussions](https://github.com/rubyxbtc/spanpic/discussions)

[Langit Tahta Widodo](https://github.com/rubyxbtc) · Work and collaboration · [elangblogwp@gmail.com](mailto:elangblogwp@gmail.com)
