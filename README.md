# <img src="https://raw.githubusercontent.com/rubyxbtc/spanpic/main/logo.svg" width="34" alt=""> SpanPic

[![Tests](https://github.com/rubyxbtc/spanpic/actions/workflows/ci.yml/badge.svg)](https://github.com/rubyxbtc/spanpic/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/rubyxbtc/spanpic)](https://github.com/rubyxbtc/spanpic/releases/latest)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-346b89)
[![MIT](https://img.shields.io/badge/license-MIT-307962)](https://github.com/rubyxbtc/spanpic/blob/main/LICENSE)

Put a Python timing diagram in a pull request. Wrap a few blocks, run your code, and open the resulting HTML file in a browser. The report works offline and the recorder uses only the standard library.

**[Try the playground](https://rubyxbtc.github.io/spanpic/)** · [Read the guide](https://rubyxbtc.github.io/spanpic/docs.html) · [Download a release](https://github.com/rubyxbtc/spanpic/releases/latest)

[![Animated example of two overlapping calls in a search request](https://raw.githubusercontent.com/rubyxbtc/spanpic/main/preview.gif)](https://rubyxbtc.github.io/spanpic/)

In this simulated request, inventory takes 360 ms in both runs. The second run finishes 360 ms earlier because inventory starts while orders are still loading. That distinction gets lost in a list of durations.

## Try it on your code

Copy [spanpic.py](https://github.com/rubyxbtc/spanpic/blob/main/spanpic.py) into your project, or install the tagged version with Git and pip.

```sh
python -m pip install git+https://github.com/rubyxbtc/spanpic.git@v0.2.0
```

```python
from time import sleep
from spanpic import Trace

run = Trace("Search")
with run.span("Handle request"):
    with run.span("Read preferences"):
        sleep(0.08)
    with run.span("Fetch orders"):
        sleep(0.51)

run.save("search.html")
run.save("before.json")
```

Open `search.html` directly. After changing the code, save a second run as `after.json`. Load both in the viewer, or make one portable comparison.

```sh
spanpic compare before.json after.json -o review.html
```

Use **Copy Markdown** for exact timings, **Save PNG** for a screenshot, or **Save GIF** to replay the order of calls. Images cover the current page. JSON and Markdown include every step in the current run.

## Examples

- [Time concurrent calls](https://github.com/rubyxbtc/spanpic/blob/main/example_async.py) with a decorator and `asyncio.gather`.
- [Trace a FastAPI request](https://github.com/rubyxbtc/spanpic/blob/main/example_fastapi.py) with ASGI middleware and a bounded sample of recent requests.
- [Track model costs](https://rubyxbtc.github.io/spanpic/docs.html#models) using the token counts and rates you already have.

SpanPic measures elapsed time, including waits. You choose which blocks to record. It cannot infer dependencies between calls or tell you what the CPU was doing. Repeat the same workload several times before treating a change as a speedup.

## What leaves the machine?

The viewer reads JSON in your browser. Reports contain labels, timings, nesting, failure flags and any usage you add. Keep customer data and prompts out of labels. **Hide names** changes new exports. Your original HTML and previously saved copies still contain the original labels.

## Recording cost

Run `python benchmark.py` to repeat this measurement. These are medians of seven trials on one Linux x86-64 machine with CPython 3.12.16. Each step wraps an empty block. Snapshot time includes copying the rows. Disk writes and browser rendering are excluded.

| Steps | Recording per step | Snapshot |
| ---: | ---: | ---: |
| 1,000 | 1.97 µs | 2.06 ms |
| 10,000 | 1.92 µs | 21.15 ms |
| 50,000 | 1.96 µs | 122.94 ms |

Time larger blocks if your functions take only a few microseconds. The timer itself can change the result.

[Contributing](https://github.com/rubyxbtc/spanpic/blob/main/CONTRIBUTING.md) · [Changes](https://github.com/rubyxbtc/spanpic/blob/main/CHANGELOG.md) · [Roadmap](https://github.com/rubyxbtc/spanpic/blob/main/ROADMAP.md) · [MIT license](https://github.com/rubyxbtc/spanpic/blob/main/LICENSE)
