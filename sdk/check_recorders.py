"""Read each SDK's sample output with the same parser used by the Python CLI."""

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from spanpic import load_traces  # noqa: E402

PATHS = {
    "Go": "go/go",
    "PHP": "php/php",
    "Rust": "rust/rust",
    "Java": "examples/java",
    "Kotlin": "examples/kotlin",
    "Ruby": "examples/ruby",
    "C#": "examples/csharp",
    "C": "native/c",
    "C++": "native/cpp",
    "Dart": "native/dart",
    "Swift": "native/swift",
}


def check(language, path):
    data = path.read_text(encoding="utf-8")
    (run,) = load_traces(json.loads(data))
    assert run["language"] == language
    root, *children = run["spans"]
    assert root["parent"] is None and root["start"] == 0 and not root["failed"]
    for child in children:
        assert child["service"] == "catalog" and child["parent"] == 0
        assert root["duration"] + 1e-6 >= child["start"] + child["duration"]

    if language in {"Go", "PHP", "Rust"}:
        assert len(children) == 1 and not children[0]["failed"]
        return

    # Each of these examples catches a failed lookup and records a model call.
    assert "simulated timeout" not in data
    assert [row["failed"] for row in children] == [True, False, False]
    answer = children[-1]
    assert answer["name"] == 'Answer "café"' and answer["model"] == "sample"
    unknown = language in {"C", "Kotlin", "Dart"}
    assert answer["usage"] == {
        "input": 120,
        "output": 30,
        "usd": 0 if unknown else 0.004,
        "unpriced": int(unknown),
    }

    if language == "C++":
        events = json.loads(path.with_name("events.json").read_text())["traceEvents"]
        for event, row in zip(events, run["spans"], strict=True):
            assert event["ph"] == "X" and event["name"] == row["name"]
            assert math.isclose(event["dur"], row["duration"] * 1000)
            assert math.isclose(event["ts"], row["start"] * 1000)
            assert event["args"]["failed"] == row["failed"]


if __name__ == "__main__":
    for lang in sys.argv[1:] or PATHS:
        check(lang, ROOT / (PATHS[lang] + ".json"))
        print(lang, "OK")
