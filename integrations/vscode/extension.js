"use strict";

const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");

const run = promisify(execFile);

async function render(python, inputs, directory) {
  await fs.mkdir(directory, { recursive: true });
  const folder = await fs.mkdtemp(path.join(directory, "report-"));
  const output = path.join(folder, "index.html");
  // Isolated mode keeps an unrelated spanpic.py in a workspace off sys.path.
  const command = inputs.length === 1 ? "view" : "compare";
  try {
    await run(python, ["-I", "-m", "spanpic", command, ...inputs, "-o", output], {
      cwd: folder,
      timeout: 120000,
      windowsHide: true,
    });
    await fs.access(output);
    return output;
  } catch (error) {
    if (error.code === "ENOENT" || /No module named spanpic/.test(error.stderr || "")) {
      throw new Error("Set spanpic.python to the Python executable with SpanPic installed.");
    }
    throw new Error("Could not render this trace. Check the JSON with the SpanPic CLI. Comparisons need one run per file.");
  }
}

function register(vscode, context) {
  const { commands, window, workspace, Uri } = vscode;
  const directory = path.join(context.globalStorageUri.fsPath, "reports");

  async function choose(title) {
    const selection = await window.showOpenDialog({
      title,
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { "JSON trace": ["json"] },
    });
    return selection?.[0];
  }

  async function open(first, compare) {
    const before = first || await choose(compare ? "Choose the earlier trace" : "Choose a trace");
    if (!before) return;
    const files = [before];
    if (compare) {
      const after = await choose("Choose the later trace");
      if (!after) return;
      files.push(after);
    }
    if (files.some(file => file.scheme !== "file" || !/\.json$/i.test(file.fsPath))) {
      throw new Error("Choose a local JSON file.");
    }

    const python = workspace.getConfiguration("spanpic").get("python") ||
      (process.platform === "win32" ? "python" : "python3");
    const output = await window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "Rendering SpanPic report" },
      () => render(python, files.map(file => file.fsPath), directory)
    );
    const uri = Uri.file(output);
    // Browser associations differ. Always offer the file if opening it fails.
    if (!await vscode.env.openExternal(uri).catch(() => false)) {
      await window.showInformationMessage("Open index.html in your browser to view the trace.");
      await commands.executeCommand("revealFileInOS", uri);
    }
  }

  function add(id, handler) {
    context.subscriptions.push(commands.registerCommand(id, async (...args) => {
      try {
        await handler(...args);
      } catch (error) {
        await window.showErrorMessage("SpanPic: " + error.message);
      }
    }));
  }

  add("spanpic.view", file => open(file, false));
  add("spanpic.compare", file => open(file, true));
  add("spanpic.folder", async () => {
    await fs.mkdir(directory, { recursive: true });
    await commands.executeCommand("revealFileInOS", Uri.file(directory));
  });
}

function activate(context) {
  register(require("vscode"), context);
}

module.exports = { activate, register, render };
