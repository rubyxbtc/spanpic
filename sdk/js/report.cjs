"use strict";
const fs = require("node:fs");
const path = require("node:path");

function label(value) {
  if (typeof value !== "string" || !value.trim() || [...value].length > 160)
    throw new TypeError("Labels must contain 1 to 160 characters");
  return value.trim();
}
function number(value, name, max = 1e12) {
  if (!Number.isFinite(value) || value < 0 || value > max)
    throw new RangeError("Invalid " + name);
  return value;
}
function count(value, name, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value)) throw new TypeError(name + " must be an integer");
  return number(value, name, max);
}

// Copy only documented fields. Unrelated application objects never enter the report.
function metadata(fields) {
  const out = {};
  for (const k of ["service", "kind", "model", "source", "cache"])
    if (fields[k] !== undefined) out[k] = label(fields[k]);
  for (const k of ["ttft_ms", "cpu_ms"])
    if (fields[k] !== undefined) out[k] = number(fields[k], k);
  if (fields.memory_bytes !== undefined)
    out.memory_bytes = count(fields.memory_bytes, "memory_bytes");
  if (fields.retry !== undefined) {
    if (typeof fields.retry !== "boolean") throw new TypeError("retry must be boolean");
    out.retry = fields.retry;
  }
  return out;
}
function validate(trace) {
  if (
    trace?.version !== 1 ||
    !Array.isArray(trace.spans) ||
    !trace.spans.length ||
    trace.spans.length > 50000
  )
    throw new Error("Expected a SpanPic v1 JSON file with 1 to 50,000 spans");
  label(trace.title);
  let previous = 0;
  trace.spans.forEach((s, i) => {
    if (
      !s ||
      typeof s.failed !== "boolean" ||
      !(s.parent === null || (Number.isInteger(s.parent) && s.parent >= 0 && s.parent < i))
    )
      throw new Error("Invalid span or parent at row " + (i + 1));
    label(s.name);
    number(s.start, "start");
    number(s.duration, "duration");
    if ((!i && s.start !== 0) || s.start < previous)
      throw new Error("Expected spans ordered from time zero");
    previous = s.start;
    metadata(s);
    if (s.usage !== undefined) {
      for (const k of ["input", "output", "unpriced"]) count(s.usage?.[k], k);
      number(s.usage.usd, "usd", Number.MAX_VALUE);
    }
  });
  return trace;
}
function viewerPath() {
  return path.join(__dirname, "viewer.html");
}
function write(output, traces, { force = false, demo = false } = {}) {
  const ext = path.extname(output).toLowerCase();
  traces.forEach(validate);
  let body;
  if (ext === ".json" && traces.length === 1) {
    body = JSON.stringify(traces[0], null, 2) + "\n";
  } else if (ext === ".html") {
    const template = fs.readFileSync(viewerPath(), "utf8");
    if (!template.includes("__SPANPIC_DATA__"))
      throw new Error("Missing report data slot in viewer.html");
    const payload = JSON.stringify({ demo, traces }).replaceAll("<", "\\u003c");
    body = template.replace("__SPANPIC_DATA__", () => payload);
  } else throw new Error("Use .html for comparisons or .html / .json for one run");
  fs.writeFileSync(output, body, { flag: force ? "w" : "wx", mode: 0o600 });
  return output;
}
module.exports = { label, number, count, metadata, validate, viewerPath, write };
