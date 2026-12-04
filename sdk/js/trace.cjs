"use strict";
const { AsyncLocalStorage } = require("node:async_hooks");
const { performance } = require("node:perf_hooks");
const { label, number, count, metadata, write } = require("./report.cjs");

const active = new AsyncLocalStorage();
const state = new WeakMap();

function currentTrace() {
  const scope = active.getStore();
  if (!scope || scope.row.duration !== null) throw new Error("No active SpanPic span");
  return scope.trace;
}
function currentRow(trace) {
  if (currentTrace() !== trace) throw new Error("Use the trace that owns the active span");
  return active.getStore().row;
}

// A single shared async store keeps sibling Promise.all branches independent.
function begin(trace, name, fields = {}, parent = active.getStore()) {
  const data = state.get(trace);
  if (data.rows.length >= 50000) throw new RangeError("Trace is full. Start a new Trace.");
  while (parent && (parent.trace !== trace || parent.row.duration !== null))
    parent = parent.parent;
  const row = {
    name: label(name),
    parent: parent?.index ?? null,
    start: 0,
    duration: null,
    failed: false,
    ...data.defaults,
    ...metadata(fields),
  };
  const start = performance.now();
  data.origin ??= start;
  row.start = start - data.origin;
  const scope = { trace, row, parent, index: data.rows.length, start };
  data.rows.push(row);
  data.open++;
  return {
    scope,
    finish(failed = false) {
      if (row.duration !== null) return;
      row.duration = performance.now() - start;
      row.failed ||= failed;
      data.open--;
      if (!data.open && data.ready) {
        const callback = data.ready;
        data.ready = undefined;
        callback();
      }
    },
  };
}

class Trace {
  constructor(title = "Node.js trace", options = {}) {
    state.set(this, {
      title: label(title),
      defaults: metadata({ service: options.service }),
      rows: [],
      origin: null,
      open: 0,
    });
  }
  get title() {
    return state.get(this).title;
  }
  span(name, fn, fields = {}) {
    if (typeof fn !== "function") throw new TypeError("Expected a callback");
    const step = begin(this, name, fields);
    return active.run(step.scope, () => {
      try {
        const value = fn();
        if (value && typeof value.then === "function")
          return Promise.resolve(value).then(
            (result) => {
              step.finish();
              return result;
            },
            (error) => {
              step.finish(true);
              throw error;
            },
          );
        step.finish();
        return value;
      } catch (error) {
        step.finish(true);
        throw error;
      }
    });
  }
  track(name, fn, fields = {}) {
    const trace = this;
    return function (...args) {
      return trace.span(name, () => fn.apply(this, args), fields);
    };
  }
  annotate(fields) {
    Object.assign(currentRow(this), metadata(fields));
  }
  firstToken() {
    const row = currentRow(this);
    row.ttft_ms ??= performance.now() - active.getStore().start;
  }
  usage(input, output, rates = {}) {
    const row = currentRow(this);
    count(input, "input", 1e12);
    count(output, "output", 1e12);
    const { inputPerMillion: a, outputPerMillion: b } = rates;
    const priced = a !== undefined || b !== undefined;
    if (priced) {
      number(a, "inputPerMillion", 1e9);
      number(b, "outputPerMillion", 1e9);
    }
    const prev = row.usage || { input: 0, output: 0, usd: 0, unpriced: 0 };
    row.usage = {
      input: count(prev.input + input, "total input"),
      output: count(prev.output + output, "total output"),
      usd: prev.usd + (priced ? (input * a + output * b) / 1e6 : 0),
      unpriced: prev.unpriced + Number(!priced),
    };
  }
  snapshot() {
    const { title, rows } = state.get(this);
    if (!rows.length) throw new Error("Record at least one span");
    if (rows.some((r) => r.duration === null))
      throw new Error("Wait for all spans to finish before exporting");
    return { version: 1, title, language: "javascript", spans: structuredClone(rows) };
  }
  save(output = "trace.html", { baseline, force = false } = {}) {
    const runs = baseline ? [baseline.snapshot(), this.snapshot()] : [this.snapshot()];
    return write(output, runs, { force });
  }
}
// A response may finish inside a timed handler, before its promise settles.
function afterSpans(trace, callback) {
  const data = state.get(trace);
  if (data.open) data.ready = callback;
  else callback();
}
module.exports = { Trace, currentTrace, begin, active, afterSpans };
