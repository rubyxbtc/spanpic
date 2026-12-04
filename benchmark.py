"""Measure elapsed recording and snapshot time separately, without disk I/O."""

import platform
from statistics import median
from time import perf_counter_ns

from spanpic import Trace


def trial(n):
    t = Trace()
    start = perf_counter_ns()
    for _ in range(n):
        with t.span("empty"):
            pass
    recorded = perf_counter_ns()
    rows = t.snapshot()["spans"]
    end = perf_counter_ns()
    assert len(rows) == n
    return (recorded - start) / n / 1000, (end - recorded) / 1e6


if __name__ == "__main__":
    print(
        platform.python_implementation(),
        platform.python_version(),
        platform.system(),
        platform.machine(),
    )
    trial(1000)
    for n in (1000, 10000, 50000):
        recording, copying = map(median, zip(*(trial(n) for _ in range(7))))
        print(f"{n:,} spans: {recording:.2f} us/span, {copying:.2f} ms/snapshot")
