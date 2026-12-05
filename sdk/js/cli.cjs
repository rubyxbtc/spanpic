#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { parseArgs } = require("node:util");
const { write, viewerPath } = require("./report.cjs");

const help = `SpanPic for Node.js

  spanpic demo                                     Write a sample comparison
  spanpic view run.json                            Open a trace as an HTML file
  spanpic compare before.json after.json            Create a comparison report
  spanpic run -o run.json -- node app.js [args...]  Time a Node script and HTTP calls
  spanpic doctor                                   Check the local installation

Use -o FILE to choose an output path and --force to replace a file.
The run command measures outgoing HTTP through response headers. It writes
the trace on normal process exit. Add Trace spans for application details.
Guide: https://rubyxbtc.github.io/spanpic/docs.html`;

function demo(parallel) {
  const span = (name, start, duration, parent, fields = {}) => ({
    name,
    start,
    duration,
    parent,
    failed: false,
    ...fields,
  });
  return {
    version: 1,
    language: "javascript",
    example: true,
    title: parallel ? "Search · concurrent" : "Search · sequential",
    spans: [
      span("Search request", 0, parallel ? 680 : 1040, null, { kind: "http", service: "api" }),
      span("Read preferences", 0, 80, 0, { service: "api", cache: "hit" }),
      span("Fetch orders", 80, 510, 0, { service: "orders", kind: "http" }),
      span("Fetch inventory", parallel ? 80 : 590, 360, 0, {
        service: "inventory",
        kind: "http",
      }),
      span("Build response", parallel ? 590 : 950, 90, 0, { service: "api" }),
    ],
  };
}

function read(file) {
  // Bound the read even if a recorder is still appending to this file.
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
  let bytes;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > 64_000_000)
      throw new Error("Choose a regular trace file up to 64 MB");
    bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const n = fs.readSync(fd, bytes, offset, bytes.length - offset);
      if (!n) break;
      offset += n;
    }
    if (offset !== bytes.length || fs.fstatSync(fd).size !== bytes.length)
      throw new Error("The trace changed size while reading. Try again after recording ends.");
  } finally {
    fs.closeSync(fd);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    // Some Node versions quote the offending input in JSON syntax errors.
    throw new Error("Expected valid UTF-8 JSON. Check the file locally before retrying.");
  }
}

function main(args) {
  const command = args.shift();
  if (!command || ["help", "-h", "--help"].includes(command)) {
    console.log(help);
    return;
  }
  if (["-v", "--version"].includes(command)) {
    console.log(require("./package.json").version);
    return;
  }
  if (command === "doctor") {
    if (!fs.readFileSync(viewerPath(), "utf8").includes("__SPANPIC_DATA__"))
      throw new Error("Missing HTML template placeholder");
    console.log(
      "Node " +
        process.version +
        " · SpanPic " +
        require("./package.json").version +
        " · offline viewer ready",
    );
    return;
  }
  const defaults = new Map([
    ["demo", "spanpic-demo.html"],
    ["view", "report.html"],
    ["compare", "comparison.html"],
    ["run", "run.json"],
  ]);
  if (!defaults.has(command)) throw new Error(help);
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      output: { type: "string", short: "o" },
      force: { type: "boolean", default: false },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  const output = path.resolve(values.output ?? defaults.get(command));
  const { force } = values;
  if (!force && fs.existsSync(output))
    throw new Error(output + " already exists. Choose another path or use --force.");
  if (command === "run") {
    if (positionals[0] !== "node" || !positionals[1] || positionals[1].startsWith("-"))
      throw new Error("Use spanpic run -o run.json -- node app.js [args...]");
    if (!/\.(html|json)$/i.test(output)) throw new Error("Choose an .html or .json output");
    if (output === path.resolve(positionals[1])) throw new Error("Use a separate output file");
    const result = spawnSync(
      process.execPath,
      ["--require", require.resolve("./record.cjs"), ...positionals.slice(1)],
      {
        stdio: "inherit",
        env: { ...process.env, SPANPIC_NODE_RUN: JSON.stringify({ output, force }) },
      },
    );
    if (result.error) throw result.error;
    if (result.signal) {
      console.error(
        "Node stopped with " + result.signal + ". A report requires normal process exit.",
      );
      process.exitCode = 1;
    } else process.exitCode = result.status;
    return;
  }
  const expected = { demo: 0, view: 1, compare: 2 }[command];
  if (positionals.length !== expected || !output.toLowerCase().endsWith(".html"))
    throw new Error(help);
  if (positionals.some((file) => path.resolve(file) === output))
    throw new Error("Use a separate output file");
  const runs = command === "demo" ? [demo(false), demo(true)] : positionals.map(read);
  console.log(write(output, runs, { force }));
  if (command === "demo") console.log("Guide: https://rubyxbtc.github.io/spanpic/docs.html");
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
