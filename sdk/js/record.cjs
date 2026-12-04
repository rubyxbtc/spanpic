"use strict";
// Loaded by the CLI in a fresh Node process. No URLs, argument lists, request
// bodies, response data, headers, stack traces or application logs are copied.
const dc = require("node:diagnostics_channel");
const { isMainThread } = require("node:worker_threads");
const { Trace, begin, active } = require("./trace.cjs");

const config = process.env.SPANPIC_NODE_RUN;
delete process.env.SPANPIC_NODE_RUN;
if (config && isMainThread) record(JSON.parse(config));

function record({ output, force }) {
  const trace = new Trace("Node process");
  const cpu = process.cpuUsage();
  const root = begin(trace, "Process", { kind: "process" });
  active.enterWith(root.scope);
  const pending = new Map();
  let full = false;
  function start(request, name) {
    if (full || !request || pending.has(request)) return;
    // A diagnostics subscriber runs inside the application's call stack.
    // Never let the trace size limit interrupt a request.
    try {
      const current = active.getStore();
      const parent = current?.trace === trace ? current : root.scope;
      pending.set(request, begin(trace, name, { kind: "http" }, parent));
    } catch {
      full = true;
      process.emitWarning("SpanPic reached the capture limit. Later requests are omitted.");
    }
  }
  function finish(request, failed) {
    pending.get(request)?.finish(failed);
    pending.delete(request);
  }
  dc.subscribe("undici:request:create", ({ request }) => start(request, "Fetch"));
  dc.subscribe("undici:request:headers", ({ request, response }) =>
    finish(request, response.statusCode >= 400),
  );
  dc.subscribe("undici:request:error", ({ request }) => finish(request, true));
  dc.subscribe("http.client.request.start", ({ request }) => {
    start(request, "HTTP client");
    request.once("close", () => finish(request, true));
  });
  // Avoid installing a response listener. Node automatically drains an
  // unhandled response, and a tracing listener would change that behavior.
  dc.subscribe("http.client.response.finish", ({ request, response }) => {
    finish(request, response.statusCode >= 400);
  });
  process.once("exit", (code) => {
    const usage = process.cpuUsage(cpu);
    root.scope.row.cpu_ms = (usage.user + usage.system) / 1000;
    root.scope.row.memory_bytes = process.resourceUsage().maxRSS * 1024;
    for (const span of pending.values()) span.finish(true);
    root.finish(code !== 0);
    try {
      trace.save(output, { force });
      console.error("SpanPic wrote " + output);
    } catch (error) {
      console.error("SpanPic could not write the report. " + error.message);
      if (!code) process.exitCode = 1;
    }
  });
}
