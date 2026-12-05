"use strict";
const fs = require("node:fs");
const path = require("node:path");

function label(value) {
  if (typeof value !== "string" || !value.trim() || [...value].length > 160)
    throw new TypeError("Labels must contain 1 to 160 characters");
  return value.trim();
}
function number(value, name, max = 1e12) {
  if (!Number.isFinite(value) || value < 0 || value > max) throw new RangeError("Invalid " + name);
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
  for (const k of ["ttft_ms", "cpu_ms"]) if (fields[k] !== undefined) out[k] = number(fields[k], k);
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
  // Reconstruct the v1 document before embedding it in a shareable HTML file.
  // The original object can contain request bodies, headers or provider data.
  const result = { version: 1, title: label(trace.title), spans: [] };
  if (trace.language !== undefined) result.language = label(trace.language);
  if (trace.example === true) result.example = true;
  if (trace.warnings !== undefined) {
    if (!Array.isArray(trace.warnings)) throw new Error("Expected a list of trace warnings");
    result.warnings = trace.warnings.slice(0, 20).map(label);
  }
  let previous = 0;
  trace.spans.forEach((s, i) => {
    if (
      !s ||
      typeof s.failed !== "boolean" ||
      !(s.parent === null || (Number.isInteger(s.parent) && s.parent >= 0 && s.parent < i))
    )
      throw new Error("Invalid span or parent at row " + (i + 1));
    const row = {
      name: label(s.name),
      parent: s.parent,
      start: number(s.start, "start"),
      duration: number(s.duration, "duration"),
      failed: s.failed,
      ...metadata(s),
    };
    if ((!i && s.start !== 0) || s.start < previous)
      throw new Error("Expected spans ordered from time zero");
    previous = s.start;
    if (s.usage !== undefined) {
      row.usage = {
        input: count(s.usage?.input, "input"),
        output: count(s.usage.output, "output"),
        usd: number(s.usage.usd, "usd", 1e290),
        unpriced: count(s.usage.unpriced, "unpriced"),
      };
    }
    result.spans.push(row);
  });
  return result;
}
function viewerPath() {
  return path.join(__dirname, "viewer.html");
}
function replaceReport(output, body) {
  const existing = fs.lstatSync(output, { throwIfNoEntry: false });
  if (existing && !existing.isFile()) throw new Error("Choose a regular output file");
  const folder = fs.mkdtempSync(path.join(path.dirname(output), ".spanpic-"));
  const temporary = path.join(folder, "report");
  try {
    fs.writeFileSync(temporary, body, { flag: "wx", mode: 0o600 });
    fs.renameSync(temporary, output);
  } finally {
    fs.rmSync(temporary, { force: true });
    fs.rmdirSync(folder);
  }
}
function write(output, traces, { force = false, demo = false } = {}) {
  const ext = path.extname(output).toLowerCase();
  const runs = traces.map(validate);
  let body;
  if (ext === ".json" && runs.length === 1) {
    body = JSON.stringify(runs[0], null, 2) + "\n";
  } else if (ext === ".html") {
    const template = fs.readFileSync(viewerPath(), "utf8");
    if (!template.includes("__SPANPIC_DATA__"))
      throw new Error("Missing report data slot in viewer.html");
    const payload = JSON.stringify({ demo, traces: runs }).replaceAll("<", "\\u003c");
    body = template.replace("__SPANPIC_DATA__", () => payload);
  } else throw new Error("Use .html for comparisons or .html / .json for one run");
  if (force) replaceReport(output, body);
  else fs.writeFileSync(output, body, { flag: "wx", mode: 0o600 });
  return output;
}
module.exports = { label, number, count, metadata, validate, viewerPath, write };
