"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const os = require("node:os");
const { render, register } = require("./extension");

function harness(dir, selection, python, language) {
  const calls = {};
  const opened = [];
  const errors = [];
  const vscode = {
    commands: {
      registerCommand(id, fn) {
        calls[id] = fn;
      },
      executeCommand() {
        throw new Error("unexpected command");
      },
    },
    window: {
      showOpenDialog: async () => selection,
      showErrorMessage: (msg) => errors.push(msg),
      withProgress: (_, run) => run(),
    },
    Uri: {
      file: (fsPath) => ({
        scheme: "file",
        fsPath,
        with(extra) {
          return { ...this, ...extra };
        },
      }),
    },
    workspace: {
      getConfiguration: () => ({
        get: (key) => (key === "language" ? language : python),
      }),
    },
    ProgressLocation: { Notification: 1 },
    env: {
      openExternal: async (uri) => {
        opened.push(uri.fsPath);
        return true;
      },
    },
  };
  register(vscode, { globalStorageUri: { fsPath: dir }, subscriptions: [] });
  return { calls, opened, errors, file: vscode.Uri.file };
}

test("registers commands, handles cancellation and rejects remote files", async () => {
  const h = harness(os.tmpdir());
  assert.equal(Object.keys(h.calls).length, 5);
  await h.calls["spanpic.view"]();
  await h.calls["spanpic.compare"](h.file("missing.json"));
  assert.deepEqual(h.errors, []);
  await h.calls["spanpic.view"]({ scheme: "https", fsPath: "other.json" });
  assert.match(h.errors[0], /local JSON/);
  await h.calls["spanpic.view"](h.file("relative.json"));
  assert.match(h.errors[1], /local JSON/);
  assert.deepEqual(h.opened, []);
});

test("missing interpreter gives an actionable message", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "spanpic-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await assert.rejects(
    render(path.join(dir, "absent"), ["input.json"], dir),
    /spanpic.python/,
  );
});

test(
  "opens reports from the installed CLI, including paths with spaces",
  {
    skip:
      !process.env.SPANPIC_TEST_PYTHON &&
      "Set SPANPIC_TEST_PYTHON for the CLI integration test",
  },
  async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "spanpic test "));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const input = path.join(dir, "run sample.json");
    await fs.writeFile(
      input,
      JSON.stringify({
        version: 1,
        title: "ExampleRun",
        spans: [
          { name: "work", parent: null, start: 0, duration: 42, failed: false },
        ],
      }),
    );
    const h = harness(
      dir,
      [{ scheme: "file", fsPath: input }],
      process.env.SPANPIC_TEST_PYTHON,
    );
    await h.calls["spanpic.view"](h.file(input));
    await h.calls["spanpic.compare"](h.file(input));
    assert.deepEqual(h.errors, []);
    assert.equal(new Set(h.opened).size, 2);
    for (const file of h.opened) {
      assert.match(await fs.readFile(file, "utf8"), /ExampleRun/);
    }
  },
);

test("project scans require a local folder and respect the language setting", async () => {
  const h = harness(os.tmpdir(), undefined, undefined, "id");
  await h.calls["spanpic.scan"]();
  await h.calls["spanpic.scan"]({ scheme: "https", fsPath: "remote" });
  await h.calls["spanpic.scan"](h.file("."));
  assert.deepEqual(h.errors, Array(2).fill("SpanPic: Pilih folder lokal."));
  assert.deepEqual(h.opened, []);
});

test(
  "scans a folder through the installed CLI without running its code",
  {
    skip:
      !process.env.SPANPIC_TEST_PYTHON &&
      "Set SPANPIC_TEST_PYTHON for the scanner integration test",
  },
  async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "spanpic workspace "));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const project = path.join(dir, "sample project");
    await fs.mkdir(project);
    await fs.writeFile(
      path.join(project, "spanpic.py"),
      'raise RuntimeError("do not execute")\n',
    );
    await fs.writeFile(path.join(project, "broken.py"), "def broken(\n");
    const h = harness(dir, undefined, process.env.SPANPIC_TEST_PYTHON, "id");
    await h.calls["spanpic.scan"](h.file(project));
    assert.deepEqual(h.errors, []);
    assert.equal(h.opened.length, 1);
    assert.match(await fs.readFile(h.opened[0], "utf8"), /broken\.py/);
  },
);
