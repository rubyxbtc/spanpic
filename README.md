<h1 align="center">SpanPic</h1>
<p align="center"><strong>Turn a Python run into a timeline you can drop into a pull request.</strong></p>
<p align="center">
  <a href="https://rubyxbtc.github.io/spanpic/"><strong>Try the interactive demo</strong></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="./example_async.py">Async example</a> ·
  <a href="./LICENSE">MIT</a>
</p>

Was it the model, the database, or two calls waiting on each other? Wrap the steps you care about, open one HTML file, and share a picture of what happened.

**Python 3.10+** · One module · No runtime dependencies · Works offline

[![Three simulated SpanPic timelines showing an AI request, parallel API calls and a retry](./preview.gif)](https://rubyxbtc.github.io/spanpic/)

The examples above use simulated timings. In the first one, search and conversation loading overlap. Adding their durations would overstate how long the user waited.

## Quick start

Copy [spanpic.py](./spanpic.py) into your project, or install from GitHub with Git and pip.

```bash
python -m pip install git+https://github.com/rubyxbtc/spanpic.git
```

```python
from time import sleep
from spanpic import Trace

trace = Trace("Search request")

with trace.span("Handle request"):
    with trace.span("Load results"):
        sleep(0.08)  # Replace with your database query.
    with trace.span("Rank results"):
        sleep(0.03)

trace.save("trace.html")
```

Open **trace.html** in a browser. Select a bar to see its start, end, and share of elapsed time. Choose **Save PNG** for a screenshot-ready timeline or **Copy Markdown** for a table you can paste into an issue.

Want to try the viewer offline first? Run `python -m spanpic demo` and open `spanpic-demo.html`.

## Trace concurrent work

Use the same `with` block inside an async function, or decorate a coroutine. Each task inherits its parent through Python’s context variables.

```python
import asyncio
from spanpic import Trace

trace = Trace("Dashboard")

@trace.track("Fetch widget")
async def fetch(delay):
    await asyncio.sleep(delay)

async def main():
    with trace.span("Load dashboard"):
        await asyncio.gather(fetch(0.12), fetch(0.08))
    trace.save("dashboard.html")

asyncio.run(main())
```

The two calls should overlap. Expect roughly 120 ms of elapsed time, even though their individual durations add up to about 200 ms. The [runnable example](./example_async.py) also shows a sequential step after the parallel calls.

## Pick an output

| Output | How to get it | Useful for |
| --- | --- | --- |
| Interactive HTML | `trace.save("run.html")` | Inspect a run offline in one file |
| JSON | `trace.save("run.json")` or **Save JSON** | Reopen a run in the viewer or process it yourself |
| PNG | **Save PNG** | Share a timeline in a PR, issue or chat |
| Markdown | **Copy Markdown** | Paste exact timings alongside a code change |
| Python dictionary | `trace.snapshot()` | Analyze the recorded steps in your own code |

## What the numbers mean

- **Elapsed** runs from the first recorded start to the last finish, including gaps. The clock is `time.perf_counter_ns()`. Durations include waits.
- **Peak leaf overlap** counts the most simultaneous steps that have no recorded children. Two overlapping network calls can give you a peak of two on a single CPU.
- **Longest leaf** highlights a useful place to start looking. A slow call can overlap other work, so speeding it up may have little effect on total time.
- **Failed** means an exception left the timed block, including cancellation. SpanPic records a flag and lets the exception propagate. Save in a `finally` block if you need a report after failure.

## Scope and privacy

Create one `Trace` per request or job. Only explicitly marked blocks are timed. Wait for all tasks to finish before saving. New threads start independent roots unless you propagate the context. For generators, wrap iteration in a span.

A trace holds up to 1,000 steps in memory. Starting another step raises `ValueError`. Labels are limited to 160 characters. PNG exports show the first 100 steps, while the other formats retain the full trace. Saving to an existing path replaces that file.

The recorder stores the title, labels, parent relationships, timings, and failure flags. It does not collect function arguments, return values, exception messages, or source code. The viewer processes imported JSON locally.

**Review labels before sharing.** Select **Hide names** before exporting PNG, Markdown, or JSON to replace labels with numbered steps. Timing and structure remain visible. The original HTML and JSON files still contain the original labels.

## Development

```bash
python -m unittest -v
python example_async.py
```

The viewer lives in `spanpic.py`. After changing it, regenerate the public demo with `python spanpic.py demo -o index.html --force` and rerun the tests.

Found a timing pattern the viewer makes hard to understand? [Open an issue](https://github.com/rubyxbtc/spanpic/issues) with a small reproducible example and synthetic labels.

Built by [Langit Tahta Widodo](https://github.com/rubyxbtc) · [MIT license](./LICENSE)
