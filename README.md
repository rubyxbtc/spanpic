[![SpanPic](https://rubyxbtc.github.io/spanpic/cover.jpg)](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US)

English (US) · [Bahasa Indonesia](README.id.md)

# SpanPic

A patch cuts the median test time from 820 ms to 310 ms. Would you merge it? In the sample below, memory also goes up and two tests fail on every run.

SpanPic helps you check what changed after a patch. Scan a folder, run the same tests twice, then take the measurements back to your editor. The browser tools include examples you can try without signing in.

**[Try the comparison](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#review)** · [Open workbench](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US) · [Downloads](https://github.com/rubyxbtc/spanpic/releases/latest) · [Guide](https://rubyxbtc.github.io/spanpic/docs.html?lang=en-US)

## What do you want to check?

| Task | Start here | What you can do |
| --- | --- | --- |
| Check a folder | [Desktop scanner](DESKTOP.md) · [CLI](SCAN.md) | Find large files, duplicate blocks and complex functions. Open the flagged lines and check the context. |
| Review a patch | [Compare tests](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#review) · [Git](BENCH.md) | Check failures, timing and available CPU and memory counters. Benchmark trusted revisions and export a trend or badge. |
| Ask a coding assistant | [Code and logs](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#code) · [MCP](integrations/agent) · [VS Code](integrations/vscode) | Compare snippets, inspect SQL or prepare a focused question using selected evidence. Review the text before sharing. |
| Follow a slow request | [Timeline](https://rubyxbtc.github.io/spanpic/?lang=en-US&example=ai) · [OpenTelemetry](CLI.md) | Look for retries, overlap and gaps across services. Save an offline HTML report or a chart. |
| Inspect a website or API | [HAR / HTTP](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#network) · [Guide](INSPECT.md) | Compare browser network captures or send an individual request and check its JSON response. |
| Review AI spending | [Usage](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#usage) · [Formats](MODELS.md) | Import supported usage logs, supply prices and check a budget. Estimates can differ from your bill. |
| Choose a model | [Compare answers](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#models) | Score two answers against your criteria. Paste them or explicitly send a prompt to a compatible endpoint. |

## Run it locally

For a folder scan, download the [desktop app](DESKTOP.md). For the browser tools, unpack the workbench ZIP and open `lab.html`. For the full CLI, use Python 3.10 or newer in a virtual environment.

```sh
python -m pip install https://github.com/rubyxbtc/spanpic/releases/download/v0.4.0/spanpic-0.4.0-py3-none-any.whl
python -m spanpic scan . -o scan.html
python -m spanpic lab
```

In a Python project with unittest, try this around your next change. Substitute your own trusted test command after `--`. Use fresh output paths.

```sh
python -m spanpic test --repeat 5 -o before.json -- python -m unittest
# Edit the code, then run the same tests again.
python -m spanpic test --repeat 5 -o after.json -- python -m unittest
python -m spanpic verify before.json after.json
```

Open both files under **Verify changes**. For the separate request timeline, record spans with an SDK or import OTLP trace JSON. The animation uses simulated data.

[![SpanPic workbench](https://rubyxbtc.github.io/spanpic/preview.gif)](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US)

## Record a request

[Python](CLI.md) · [Node.js / TypeScript](sdk/js) · [Go](sdk/go) · [PHP](sdk/php) · [Rust](sdk/rust) · [Java, Kotlin, C#, Ruby](sdk/examples) · [C, C++, Swift, Dart](sdk/native)

```sh
npm install https://github.com/rubyxbtc/spanpic/releases/download/v0.4.0/spanpic-0.4.0.tgz
npx spanpic demo
```

The [language guide](sdk/README.md) explains what each recorder captures. Python and Node include a report viewer. The smaller recorders write compatible JSON.

## Before sharing

Scans and file analysis run locally. Findings are leads to investigate. A test command runs with your permissions, including when benchmarking older commits. Only run trusted code. Review reports for paths, prompts and secrets. Masking can miss sensitive text. API tests and live model requests send data to the endpoint you select, may cost money and depend on browser CORS rules. Your coding assistant may send MCP results to its provider.

[MIT](LICENSE) · [Changes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Panduan Indonesia](INTEGRASI.md) · [Discussions](https://github.com/rubyxbtc/spanpic/discussions)

[Langit Tahta Widodo](https://github.com/rubyxbtc) · Work and collaboration · [elangblogwp@gmail.com](mailto:elangblogwp@gmail.com)
