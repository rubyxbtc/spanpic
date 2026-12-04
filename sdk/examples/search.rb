require "json"

def now_ms
  Process.clock_gettime(Process::CLOCK_MONOTONIC, :float_millisecond)
end

start = now_ms
sleep 0.004 # Read preferences.
lookup = now_ms
sleep 0.012 # Query the index.
finish = now_ms

spans = [
  { name: "Request", service: "catalog", parent: nil, failed: false,
    start: 0, duration: finish - start },
  { name: "Read index", service: "catalog", parent: 0, failed: false,
    start: lookup - start, duration: finish - lookup }
]
report = { version: 1, title: "Search", language: "Ruby", spans: spans }
File.write("ruby.json", JSON.pretty_generate(report) + "\n")
