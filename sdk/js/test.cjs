"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { EventEmitter } = require("node:events");
const { setTimeout: wait } = require("node:timers/promises");
const { Trace, currentTrace, withTrace, expressMiddleware } = require("./index.cjs");

function directory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spanpic-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function cli(cwd, ...args) {
  return spawnSync(process.execPath, [path.join(__dirname, "cli.cjs"), ...args], {
    cwd,
    encoding: "utf8",
    timeout: 15000,
  });
}

test("ES and CommonJS callers share the same scope across Promise.all branches", async () => {
  const esm = await import("./index.cjs");
  const t = new esm.Trace("Request", { service: "api" });
  await t.span("root", () =>
    Promise.all(
      [2, 1].map((i) =>
        t.span("branch " + i, async () => {
          await wait(i);
          assert.equal(currentTrace(), t);
          t.span("leaf " + i, () => 1);
        }),
      ),
    ),
  );
  const rows = t.snapshot().spans;
  assert.deepEqual(
    rows.slice(0, 3).map((r) => r.parent),
    [null, 0, 0],
  );
  for (const row of rows.slice(3)) assert.equal(rows[row.parent].name, "branch " + row.name.at(-1));
  assert.ok(rows.every((r) => r.service === "api"));
  assert.throws(currentTrace);
});

test("method binding, return values and errors survive tracing", async () => {
  const t = new Trace();
  const obj = {
    n: 2,
    plus: t.track("sum", function (x) {
      return x + this.n;
    }),
  };
  assert.equal(obj.plus(3), 5);
  assert.throws(
    () =>
      t.span("bad", () => {
        throw Error("private detail");
      }),
    /private detail/,
  );
  await assert.rejects(
    t.span("bad", async () => {
      throw Error("private detail");
    }),
    /private detail/,
  );
  assert.deepEqual(
    t.snapshot().spans.map((r) => r.failed),
    [false, true, true],
  );
  assert.ok(!JSON.stringify(t.snapshot()).includes("private detail"));
});

test("usage keeps unknown prices separate, metadata stays explicit, snapshots are detached", () => {
  const t = new Trace();
  assert.throws(() => t.snapshot());
  assert.throws(() => t.usage(2, 1));
  assert.throws(() => t.span(" ", () => {}));
  assert.throws(() => t.span("oops", () => {}, { cpu_ms: Infinity }));
  t.span(
    "answer",
    () => {
      assert.throws(() => t.snapshot());
      t.usage(1000, 200, { inputPerMillion: 1, outputPerMillion: 5 });
      t.usage(3, 4);
      assert.throws(() => t.usage(1.2, 2));
      assert.throws(() => t.usage(1, 2, { inputPerMillion: 1 }));
      t.annotate({ retry: true, cache: "miss", prompt: "private" });
      t.firstToken();
    },
    { model: "demo", kind: "llm" },
  );
  const row = t.snapshot().spans[0];
  assert.equal(row.start, 0);
  assert.equal(row.retry, true);
  assert.equal(row.prompt, undefined);
  assert.ok(row.ttft_ms >= 0 && row.ttft_ms <= row.duration);
  assert.deepEqual(row.usage, { input: 1003, output: 204, usd: 0.002, unpriced: 1 });
  row.usage.input = 0;
  assert.equal(t.snapshot().spans[0].usage.input, 1003);
});

test("Next handlers are isolated and record rejected and 5xx responses", async () => {
  const reports = [];
  const handler = withTrace(
    async (status) => {
      await currentTrace().span(String(status), () => wait(1));
      if (!status) throw Error("rejected");
      return { status };
    },
    (t) => reports.push(t.snapshot()),
  );
  await Promise.all([handler(200), handler(503), assert.rejects(handler(0), /rejected/)]);
  assert.deepEqual(reports.map((t) => [t.spans[1].name, t.spans[0].failed]).sort(), [
    ["0", true],
    ["200", false],
    ["503", true],
  ]);
});

test("Express reports once, waits for the timed handler and flags aborted responses", async () => {
  const reports = [];
  const middleware = expressMiddleware((t) => reports.push(t.snapshot()));
  const res = new EventEmitter();
  await middleware({}, res, () =>
    currentTrace().span("handler", async () => {
      res.emit("finish");
      res.emit("close");
      await wait(1);
    }),
  );
  const other = new EventEmitter();
  middleware({}, other, () => other.emit("close"));
  assert.equal(reports.length, 2);
  assert.equal(reports[0].spans[1].parent, 0);
  assert.equal(reports[0].spans[0].failed, false);
  assert.equal(reports[1].spans[0].failed, true);
});

test("HTML round trip preserves Unicode, literal replacement syntax and escaped labels", (t) => {
  const cwd = directory(t),
    out = path.join(cwd, "report.html");
  const run = new Trace("Café $& </script>");
  run.span("Process", () => 0);
  run.save(out);
  const html = fs.readFileSync(out, "utf8");
  assert.ok(html.includes("Café $& \\u003c/script>"));
  assert.ok(!html.includes("__SPANPIC_DATA__"));
  assert.throws(() => run.save(out), /EEXIST/);
  run.save(out, { baseline: run, force: true });
  assert.throws(() => run.save(path.join(cwd, "a.json"), { baseline: run }));
});

test("CLI generates reports and declines malformed input without replacing an existing report", (t) => {
  const cwd = directory(t);
  for (const cmd of ["doctor", "demo"]) {
    const result = cli(cwd, cmd);
    assert.equal(result.status, 0, result.stderr);
  }
  const run = new Trace();
  run.span("Read", () => 0);
  const file = run.save(path.join(cwd, "input.json"));
  for (const args of [
    ["view", file],
    ["compare", file, file],
  ]) {
    const result = cli(cwd, ...args);
    assert.equal(result.status, 0, result.stderr);
  }
  const previous = fs.readFileSync(path.join(cwd, "report.html"), "utf8");
  const bad = run.snapshot();
  bad.spans[0].parent = 0;
  fs.writeFileSync(file, JSON.stringify(bad));
  assert.equal(cli(cwd, "view", file, "--force").status, 1);
  assert.equal(fs.readFileSync(path.join(cwd, "report.html"), "utf8"), previous);
});

test("forced writes preserve other names for an existing file", (t) => {
  const cwd = directory(t);
  const trace = new Trace("New measurement");
  trace.span("Fetch", () => 0);
  const original = path.join(cwd, "original.json");
  const output = path.join(cwd, "report.json");
  fs.writeFileSync(original, "previous measurement");
  fs.linkSync(original, output);
  trace.save(output, { force: true });
  assert.equal(fs.readFileSync(original, "utf8"), "previous measurement");
  assert.equal(JSON.parse(fs.readFileSync(output, "utf8")).title, "New measurement");
  if (process.platform !== "win32") assert.equal(fs.statSync(output).mode & 0o077, 0);
});

test("import keeps portable measurements and leaves unrelated fields and parser excerpts private", (t) => {
  const cwd = directory(t);
  const trace = new Trace("Request");
  trace.span("Answer", () => trace.usage(12, 3), { model: "example-model" });
  const run = trace.snapshot();
  const marker = "synthetic-private-value";
  run.headers = { authorization: marker };
  run.warnings = ["Check clocks"];
  run.spans[0].response = { body: marker };
  run.spans[0].usage.extra = [{ value: marker }];
  const file = path.join(cwd, "input.json");
  fs.writeFileSync(file, JSON.stringify(run));
  const result = cli(cwd, "compare", file, file);
  assert.equal(result.status, 0, result.stderr);
  const html = fs.readFileSync(path.join(cwd, "comparison.html"), "utf8");
  assert.ok(!html.includes(marker));
  assert.ok(html.includes("example-model") && html.includes("Check clocks"));
  fs.truncateSync(file, 64_000_001);
  const oversized = cli(cwd, "view", file);
  assert.equal(oversized.status, 1);
  assert.match(oversized.stderr, /64 MB/);
  for (const invalid of [marker, Buffer.from([0xff])]) {
    fs.writeFileSync(file, invalid);
    const bad = cli(cwd, "view", file);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /valid UTF-8 JSON/);
    assert.ok(!(bad.stdout + bad.stderr).includes(marker));
    assert.ok(!fs.existsSync(path.join(cwd, "report.html")));
  }
});

test("run traces local fetch and HTTP headers without copying request data or masking exit status", (t) => {
  const cwd = directory(t);
  fs.writeFileSync(
    path.join(cwd, "job.cjs"),
    `
    const http=require('node:http');
    const server=http.createServer((req,res)=>{res.writeHead(503);res.end('private response');});
    server.listen(0,'127.0.0.1',async()=>{
      const url='http://127.0.0.1:'+server.address().port+'/private';
      await (await fetch(url)).text();
      http.get(url,res=>{res.resume();server.close();server.closeAllConnections();process.exitCode=7;});
    });
  `,
  );
  const result = cli(cwd, "run", "--", "node", "job.cjs", "private");
  assert.equal(result.status, 7, result.stderr);
  const raw = fs.readFileSync(path.join(cwd, "run.json"), "utf8");
  assert.ok(!raw.includes("private") && !raw.includes("127.0.0.1"));
  const rows = JSON.parse(raw).spans;
  assert.deepEqual(
    rows.map((r) => r.name),
    ["Process", "Fetch", "HTTP client"],
  );
  assert.ok(rows.every((r) => r.failed));
  assert.ok(rows[0].cpu_ms >= 0 && rows[0].memory_bytes > 0);
});

test("run keeps successful HTTP calls under the current explicit process span", (t) => {
  const cwd = directory(t);
  const sdk = JSON.stringify(path.join(__dirname, "index.cjs"));
  fs.writeFileSync(
    path.join(cwd, "job.cjs"),
    `
    const http=require('node:http');
    const {currentTrace}=require(${sdk});
    const server=http.createServer((req,res)=>res.end('ok'));
    server.listen(0,'127.0.0.1',async()=>{
      const url='http://127.0.0.1:'+server.address().port;
      await currentTrace().span('API call',()=>new Promise((resolve,reject)=>{
        http.get(url,res=>{res.resume();res.on('end',resolve)}).on('error',reject);
      }));
      server.close();
    });
  `,
  );
  const result = cli(cwd, "run", "--", "node", "job.cjs");
  assert.equal(result.status, 0, result.stderr);
  const rows = JSON.parse(fs.readFileSync(path.join(cwd, "run.json"), "utf8")).spans;
  assert.deepEqual(
    rows.map((r) => r.name),
    ["Process", "API call", "HTTP client"],
  );
  assert.deepEqual(
    rows.map((r) => r.parent),
    [null, 0, 1],
  );
  assert.ok(rows.every((r) => !r.failed));
});
