# SpanPic from the terminal

For folder checks, test comparisons and history see [project commands](SCAN.md). For commit timings see [benchmarks](BENCH.md). Run `spanpic lab` for the local browser tools or `spanpic desktop` for a folder picker. These commands need the complete distribution. The standalone `spanpic.py` still supports the trace commands below.

Use Python 3.10 or newer. From the repository root, run `python -m spanpic` in place of `spanpic`, or install the checkout with `python -m pip install .` for the shorter command. The recorder and viewer use the standard library.

```sh
spanpic doctor
spanpic --lang id check --help
spanpic demo
```

Open `spanpic-demo.html` in a browser. Its numbers are simulated. The two support runs change both caching and the model. To find out how much caching alone helps, repeat the same request with the same model and toggle the cache.

`doctor` prints the Python version, module path and process CPU timing availability. Use `--version` for just the package version. Put `--lang id` or `--lang en` before the command to select help descriptions. An Indonesian `LANG` also selects Indonesian descriptions. Diagnostics and comparison summaries use English.

## Time a command

```sh
spanpic run --title "Cold start" -o cold.json -- python -c "import json"
spanpic run --title "Second run" -o warm.json -- python -c "import json"
spanpic compare cold.json warm.json -o startup.html
```

Replace everything after `--` with your command and its arguments. For example, use `node app.js`, `go test ./...` or a compiled binary. Run only commands you trust. The program inherits your environment, working directory and terminal. SpanPic runs the executable directly and returns its exit status. A signal on Unix maps to 128 plus the signal number. A nonzero exit marks the process as failed in the report.

The outer span includes startup and shutdown. It excludes the time spent writing the report. The report omits the argument list and terminal output. If the OS exposes child resource usage, SpanPic records CPU milliseconds, which can exceed wall time on multiple cores. On Linux and macOS it can also record peak resident bytes when no earlier child has contributed to the high-water mark. These OS counters may include descendants. Peak memory is the largest resident set reported for an individual process.

For a quick look inside a local Python script, try the function profiler.

```sh
spanpic run --python-functions -o calls.html -- python job.py
```

This mode runs a `.py` file through `runpy` with a profiling hook. It times named synchronous calls on the main thread under the script directory, including locally installed modules there. It skips coroutine and generator frames, limits capture to 49,999 calls and includes relative filenames and line numbers. The exit status tells you whether the process failed. Function rows do not infer exceptions. Profiling affects timings and can change script behavior. For async work or more repeatable benchmarks, time the relevant blocks directly.

File-writing CLI commands print the output path and refuse to replace existing files unless you add `--force`. Defaults are `run.html`, `report.html`, `comparison.html` and `spanpic-demo.html`. Use a new filename for each measurement. Both Python and Node create trace reports with owner-only permissions on POSIX systems. Forced writes replace a regular file after the new report has been written and refuse symbolic links. Review labels, source paths and warnings before sharing. These fields can contain private details even when the importer drops unrelated properties.

## Record an operation in Python

```python
from spanpic import Trace

trace = Trace("Answer a support question", service="api")


@trace.track("Read FAQ", kind="db")
def lookup():
    return ["Shipping takes two days."]


with trace.span("Request", kind="http"):
    lookup()
    with trace.span("Draft answer", kind="llm", model="example"):
        # Stand-ins for a provider stream, its final usage and example rates.
        for chunk in ["Two", " days."]:
            if chunk:
                trace.first_token()
        trace.usage(120, 3, input_per_million=1, output_per_million=4)
        trace.annotate(cache="miss", retry=False)

trace.save("request.json")
trace.save("request.html")
```

Use one `Trace` per request. Decorators work on synchronous functions and coroutines. For generators, wrap the loop in `with trace.span(...)` so iteration is timed. A raised exception marks the block failed and continues to propagate. Finish all tasks before calling `snapshot()`, `save()` or `send()`. The Python `save()` method replaces an existing file. Pass `baseline=previous_trace` to include a previous run in HTML.

- `first_token()` keeps the elapsed time of the first call in the current span. Call it when usable text arrives. Skip empty chunks, role headers and keepalives.
- `usage(input_tokens, output_tokens, ...)` accumulates counts on the current span. Supply both prices in USD per million tokens or omit both to record an unpriced call. For separately billed cache reads, split counts into their applicable pricing tiers. Use a span per attempt to compare retries.
- `span()`, `track()`, `annotate()` and `usage()` accept `service`, `kind`, `model`, `source` and `cache` as labels, `retry` as a boolean, and `ttft_ms`, `cpu_ms` and `memory_bytes` as nonnegative measurements. Supply your own measurements. The recorder does not inspect provider responses.
- For ASGI, wrap your app with `SpanPicMiddleware(app, on_trace, service="api")` and call `current_trace()` inside a handler. The callback receives a completed trace and can be async. Offload blocking writes or network calls from the event loop. See [example_fastapi.py](example_fastapi.py).

## Read files from several services

```sh
spanpic view gateway.json worker.jsonl -o request.html
spanpic view gateway.json worker.jsonl -o portable.json
spanpic compare before.json after.json
```

`view` accepts native v1 JSON, arrays of native runs, a `{"traces": [...]}` bundle or OpenTelemetry trace exports in OTLP/HTTP JSON. Files can also contain one complete JSON document per line. Each file is limited to 64 MB. An HTML report includes the viewer and the normalized data. JSON output is a single run or a bundle. `compare` takes exactly one run per file, keeping the two files independent.

In Python, `read_traces(path)` reads a file and `load_traces(data)` normalizes one parsed JSON document. Both return a list. A minimal native run looks like this.

```json
{
  "version": 1,
  "title": "Search",
  "language": "Go",
  "spans": [
    {"name": "Request", "start": 0, "duration": 39, "parent": null, "failed": false},
    {"name": "Read index", "start": 4, "duration": 30, "parent": 0, "failed": false}
  ]
}
```

Use milliseconds from a common origin. Start the first span at zero, sort by start time and reference parents by their earlier zero-based array index. Each run holds 1 to 50,000 spans. Labels are limited to 160 characters. Optional usage has the shape `{"input":120,"output":3,"usd":0.000132,"unpriced":0}`. The last field counts calls with missing prices.

### OTLP mapping

Supply `resourceSpans` with `scopeSpans` or the older `instrumentationLibrarySpans`. Use hexadecimal trace and span IDs of 32 and 16 digits respectively. Encode Unix nanoseconds as decimal strings to preserve precision through JavaScript. Python subtracts the earliest integer timestamp before converting to milliseconds.

`view` joins OTLP batches across its inputs by trace ID. Each side of `check` does the same independently. Use a new trace ID per measurement. Identical normalized duplicates collapse. Conflicting duplicates in file imports, cycles and negative durations fail validation. Missing parents and parents that start later produce warnings and separate roots. Check clock synchronization before interpreting cross-host gaps. SpanPic leaves timestamps as recorded.

| Source | Report |
| --- | --- |
| Resource `service.name`, `telemetry.sdk.language` | Service and run languages |
| Span name, parent ID, status code | Label, ancestry and failure for OTLP error status |
| `gen_ai.response.model` or `gen_ai.request.model` | Model, preferring the response |
| `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens` | Token counts. Missing counts default to zero if usage or a price is present |
| `spanpic.usd` | Recorded span cost. Token usage without a price is marked unpriced |
| `spanpic.ttft_ms` | Time to first token in milliseconds |
| `gen_ai.response.time_to_first_chunk` | Fallback in seconds, converted to ms. The first chunk can precede visible text |
| `spanpic.kind` | Overrides inferred model, database, HTTP or OTLP span kind |
| `spanpic.source`, `spanpic.cache`, `spanpic.retry` | Source label, cache label and boolean retry flag |
| `spanpic.cpu_ms`, `spanpic.memory_bytes` | Optional resource measurements |

The importer keeps selected fields. Events, links, arbitrary attributes and raw IDs are left out of normalized reports. Keep original exports separately if you need those details. Check labels, paths, warnings and metadata before sharing any report. A span name can itself contain user data.

## Watch local runs

```sh
spanpic serve --port 4318
```

Open the printed loopback URL. In a second terminal, send a file, or call `trace.send(port=4318)` from Python after a run finishes.

```sh
curl -H 'Content-Type: application/json' --data-binary @request.json http://127.0.0.1:4318/runs
curl -H 'Content-Type: application/json' --data-binary @web/example.otlp.json http://127.0.0.1:4318/v1/traces
curl http://127.0.0.1:4318/runs -o recent.json
```

Use uncompressed JSON with a content length. The receiver handles one JSON document per request, up to 64 MB. Check your exporter settings since many SDKs default to protobuf. For gRPC or protobuf, export JSON through a collector first.

Native runs append to the history. OTLP batches update matching trace IDs, including parents that arrive later. Resending the same span is safe. If a retained span ID arrives with different data for that trace, the receiver rejects the batch and keeps the previous history. `GET /runs` returns `revision` and `traces`. Send `?since=N` to receive HTTP 204 if revision N is still current. The server retains at most 30 recent runs and 100,000 spans in memory. It rejects updates if the retained JSON would exceed 64 MB. Save important runs before they roll out or you stop the process.

The server binds to `127.0.0.1` and has no login. Other local processes can read and submit runs. Use it on a trusted machine and keep the port private. Use port zero to choose a free port.

## Check repeated runs in CI

```sh
spanpic check --before baseline/*.json --after candidate/*.json \
  --max-regression 10 --max-p95 1800 --fail-on-error
```

Generate the files first, with the same workload, concurrency and warm-up policy on each side. Each run contributes one sample, including failures. Elapsed time ends at the last span finish. Overlapping spans count once and gaps count toward elapsed time.

The report includes sample count, minimum, median, nearest-rank p95, maximum, failures and recorded costs. With fewer than 20 samples, p95 equals the maximum. Treat small changes cautiously. These checks compare observed values without estimating statistical significance.

| Option | When the check fails |
| --- | --- |
| `--max-regression 10` | Candidate median exceeds 110% of baseline. A zero baseline allows only zero |
| `--max-p95 1800` | Candidate p95 exceeds 1,800 ms |
| `--max-usd 0.01` | Any candidate run exceeds one cent in recorded charges or lacks complete pricing |
| `--fail-on-error` | Any candidate span failed, including an attempt followed by a successful retry |

The price check requires usage in each candidate run. It also rejects unpriced calls and spans with a model, `kind="llm"` or first-token timing but no usage. It cannot detect calls omitted from the trace. Count each charge once, on the span that incurred it. Avoid duplicating the same charge on a parent.

For the same summary in Python, pass normalized runs to `trace_statistics`. Check `incomplete_cost_runs` before interpreting `max_recorded_usd`. A zero subtotal can mean no prices were recorded.

```python
from spanpic import read_traces, trace_statistics

print(trace_statistics(read_traces("request.json")))
```

Use `--json` for machine-readable output. The comparison includes the median change in milliseconds (`delta_ms`, after minus before). With a zero baseline, `delta_pct` is `null`. Add `--github-summary` in GitHub Actions to append aggregate Markdown to `GITHUB_STEP_SUMMARY` even if a budget fails. The repository also includes a [composite action](action.yml) for file lists. Exit code 0 means all configured checks passed, 1 means a limit failed and 2 means invalid input or configuration. Without limits, `check` only reports measurements.
