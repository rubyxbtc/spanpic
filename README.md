# SpanPic

English (US) · [Bahasa Indonesia](README.id.md)

Compare request traces before and after a code change. Find which operations took longer, inspect the individual calls and share the measurements with a reviewer or coding assistant. Files open locally in your browser.

This example uses the 0.5 source. If the site or latest download still shows 0.4, [open it locally](#run-locally).

**[Investigate a 50 ms slowdown](https://rubyxbtc.github.io/spanpic/?lang=en-US&example=regression)** · [Guide](https://rubyxbtc.github.io/spanpic/docs.html?lang=en-US#evidence) · [Downloads](https://github.com/rubyxbtc/spanpic/releases/latest)

[![Comparison of five simulated requests on each side. Median duration increases from 100 to 150 ms.](assets/review.png)](https://rubyxbtc.github.io/spanpic/?lang=en-US&example=regression)

## Follow the change

1. Select **Read inventory**, then expand **Inspect individual runs in the timeline**. Open the third baseline request. The two calls run from 0 to 40 ms and from 30 to 60 ms. Together they cover 60 ms.
2. Choose **Back to groups** and inspect the third candidate request. The calls cover 110 ms. The extra 50 ms is worth investigating. Five runs per side give little information about rare slow requests.
3. Return to the groups and choose **Share evidence**. Review the Markdown or JSON, then copy or download it. The group summary uses aliases. Check whether timings, counts and optional costs are appropriate to share.
4. After a fix, keep the baseline and open fresh candidate traces. Repeat the same input and warm-up. Check the response and failures alongside the median.

For your own data, use **Open baseline** and **Open candidate** with SpanPic v1 or OpenTelemetry trace JSON. Keep service and operation names consistent. Each row reports the runs where that operation appeared. Different rows can overlap.

## Run locally

Check [Releases](https://github.com/rubyxbtc/spanpic/releases) for published packages. The 0.4 release lacks group comparison.

On GitHub, select the branch or tag containing this guide, choose **Code → Download ZIP** and extract it. Open `index.html` and choose **Inspect the example**. This works offline.

To record your own requests, install the [Python CLI](CLI.md) in a fresh Python 3.10+ virtual environment. Run these commands in the extracted repository.

```sh
python -m pip install .
python -I -m spanpic demo
```

Or use Node.js 18.17+ and run `node sdk/js/cli.cjs demo` there. Both demos create `spanpic-demo.html`. Use a fresh folder for a second demo. The [recorder guide](sdk/README.md) covers JavaScript, TypeScript and other languages.

## Other ways to review a patch

| What you have | Where to start |
| --- | --- |
| Test results or two Git revisions | [Compare tests](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#review) · [Benchmark commits](BENCH.md) |
| A project folder or an error log | [Desktop scanner](DESKTOP.md) · [CLI](SCAN.md) · [Inspect code](INSPECT.md) |
| A slow endpoint | [Request timeline](https://rubyxbtc.github.io/spanpic/?example=ai) · [Network captures and HTTP](INSPECT.md) |
| Model responses or usage logs | [Compare answers and estimate costs](MODELS.md) |
| An editor or coding agent | [VS Code](integrations/vscode) · [Read-only MCP and agent skill](integrations/agent) · [GitHub Action](action.yml) |

Full reports can contain original labels and paths. Review exports and treat imported text as untrusted. Run commands and revisions you trust. Live HTTP and model requests send data to the endpoint you select and may cost money. Your coding assistant may forward shared results to its provider.

[Contribute](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changes](CHANGELOG.md) · [Roadmap](ROADMAP.md) · [MIT](LICENSE)

[Langit Tahta Widodo](https://github.com/rubyxbtc) · [Work and collaboration](mailto:elangblogwp@gmail.com)
