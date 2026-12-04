"use strict";
const { Trace, currentTrace, active, begin, afterSpans } = require("./trace.cjs");

// Timing should never replace an application error with a reporting error.
function deliver(callback, trace) {
  try {
    Promise.resolve(callback(trace)).catch(warn);
  } catch {
    warn();
  }
}
function warn() {
  process.emitWarning("SpanPic could not deliver a completed trace. Check onTrace.");
}

function expressMiddleware(onTrace) {
  if (typeof onTrace !== "function") throw new TypeError("Expected an onTrace callback");
  return (_req, res, next) => {
    const trace = new Trace("HTTP request");
    const root = begin(trace, "Request", { kind: "http" });
    let done = false;
    function finish(failed) {
      if (done) return;
      done = true;
      res.off("finish", sent);
      res.off("close", closed);
      root.finish(failed || res.statusCode >= 500);
      afterSpans(trace, () => deliver(onTrace, trace));
    }
    const sent = () => finish(false),
      closed = () => finish(!res.writableFinished);
    res.once("finish", sent);
    res.once("close", closed);
    try {
      return active.run(root.scope, next);
    } catch (error) {
      finish(true);
      throw error;
    }
  };
}

// Next App Router resolves its handler before a streaming body is consumed.
function withTrace(handler, onTrace) {
  if (typeof handler !== "function" || typeof onTrace !== "function")
    throw new TypeError("Expected a handler and an onTrace callback");
  return async function (...args) {
    const trace = new Trace("Route handler");
    const root = begin(trace, "Handler", { kind: "http" });
    try {
      const result = await active.run(root.scope, () => handler.apply(this, args));
      root.finish(result?.status >= 500);
      return result;
    } catch (error) {
      root.finish(true);
      throw error;
    } finally {
      afterSpans(trace, () => deliver(onTrace, trace));
    }
  };
}

// Explicit assignments let both require() and ESM named imports share one store.
exports.Trace = Trace;
exports.currentTrace = currentTrace;
exports.expressMiddleware = expressMiddleware;
exports.withTrace = withTrace;
