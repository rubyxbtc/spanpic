"use strict";

const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");

const run = promisify(execFile);
const english = (en) => en;
const isLocalPath = (uri) =>
  uri.scheme === "file" &&
  typeof uri.fsPath === "string" &&
  path.isAbsolute(uri.fsPath);

function interpreterError(t) {
  return new Error(
    t(
      "Set spanpic.python to a Python executable with SpanPic 0.4 or later installed.",
      "Atur spanpic.python ke Python yang sudah terpasang SpanPic 0.4 atau lebih baru.",
    ),
  );
}

async function report(python, args, directory, t, fallback) {
  await fs.mkdir(directory, { recursive: true });
  const folder = await fs.mkdtemp(path.join(directory, "report-"));
  const output = path.join(folder, "index.html");
  // Ignore unrelated Python modules inside the selected project.
  try {
    await run(python, ["-I", "-m", "spanpic", ...args, "-o", output], {
      cwd: folder,
      timeout: 120000,
      windowsHide: true,
    });
    await fs.access(output);
    return output;
  } catch (error) {
    await fs.rm(folder, { recursive: true, force: true });
    if (
      error.code === "ENOENT" ||
      /No module named spanpic/.test(error.stderr || "")
    ) {
      throw interpreterError(t);
    }
    throw new Error(fallback);
  }
}

function render(python, inputs, directory, t = english) {
  const command = inputs.length === 1 ? "view" : "compare";
  return report(
    python,
    [command, ...inputs],
    directory,
    t,
    t(
      "Could not open this trace. Check the JSON with the CLI. Comparisons need one run per file.",
      "Trace gagal dibuka. Periksa JSON lewat CLI. Untuk membandingkan, gunakan satu rekaman per file.",
    ),
  );
}

function register(vscode, context) {
  const { commands, window, workspace, Uri } = vscode;
  const directory = path.join(context.globalStorageUri.fsPath, "reports");
  const language = () => {
    const setting = workspace.getConfiguration("spanpic").get("language");
    if (setting === "id" || setting === "en") return setting;
    return /^id(-|$)/i.test(vscode.env.language || "") ? "id" : "en";
  };
  const t = (en, id) => (language() === "id" ? id : en);
  const python = () =>
    workspace.getConfiguration("spanpic").get("python") ||
    (process.platform === "win32" ? "python" : "python3");

  async function choose(title, folder = false) {
    const selection = await window.showOpenDialog({
      title,
      canSelectFiles: !folder,
      canSelectFolders: folder,
      canSelectMany: false,
      ...(!folder && {
        filters: { "JSON trace": ["json", "jsonl", "ndjson"] },
      }),
    });
    return selection?.[0];
  }

  async function display(output) {
    const uri = Uri.file(output);
    const localized = uri.with({
      query: "lang=" + (language() === "id" ? "id" : "en-US"),
    });
    if (!(await vscode.env.openExternal(localized).catch(() => false))) {
      await window.showInformationMessage(
        t("Open index.html in your browser.", "Buka index.html di browser."),
      );
      await commands.executeCommand("revealFileInOS", uri);
    }
  }

  async function open(first, compare) {
    const before =
      first ||
      (await choose(
        compare
          ? t("Choose the earlier trace", "Pilih trace awal")
          : t("Choose a trace", "Pilih trace"),
      ));
    if (!before) return;
    const files = [before];
    if (compare) {
      const after = await choose(
        t("Choose the later trace", "Pilih trace berikutnya"),
      );
      if (!after) return;
      files.push(after);
    }
    if (
      files.some(
        (file) =>
          !isLocalPath(file) || !/\.(?:jsonl?|ndjson)$/i.test(file.fsPath),
      )
    ) {
      throw new Error(t("Choose a local JSON file.", "Pilih file JSON lokal."));
    }
    const output = await window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: t("Opening trace", "Membuka trace"),
      },
      () =>
        render(
          python(),
          files.map((file) => file.fsPath),
          directory,
          t,
        ),
    );
    await display(output);
  }

  async function project(first) {
    const folders = workspace.workspaceFolders || [];
    const uri =
      first ||
      (folders.length === 1
        ? folders[0].uri
        : await choose(
            t("Choose a project folder", "Pilih folder proyek"),
            true,
          ));
    if (!uri) return;
    if (!isLocalPath(uri) || !(await fs.stat(uri.fsPath)).isDirectory()) {
      throw new Error(t("Choose a local folder.", "Pilih folder lokal."));
    }
    return uri.fsPath;
  }

  async function scan(first) {
    const folder = await project(first);
    if (!folder) return;
    const output = await window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: t("Checking local project files", "Memeriksa file proyek lokal"),
      },
      () =>
        report(
          python(),
          ["--lang", language(), "scan", folder],
          directory,
          t,
          t(
            "Scan failed. Check the folder permissions and run spanpic scan in your terminal.",
            "Pemeriksaan gagal. Cek izin folder lalu jalankan spanpic scan di terminal.",
          ),
        ),
    );
    await display(output);
  }

  async function desktop(first) {
    const folder = await project(first);
    if (!folder) return;
    const child = spawn(
      python(),
      ["-I", "-m", "spanpic", "--lang", language(), "desktop", folder],
      {
        cwd: context.globalStorageUri.fsPath,
        stdio: "ignore",
        windowsHide: true,
      },
    );
    child.once("error", () =>
      window.showErrorMessage(interpreterError(t).message),
    );
    child.once("exit", (code) => {
      if (code)
        window.showErrorMessage(
          t(
            "Could not open SpanPic Desktop. Check Tk and run python -m spanpic desktop in your terminal.",
            "SpanPic Desktop gagal dibuka. Periksa Tk dan jalankan python -m spanpic desktop di terminal.",
          ),
        );
    });
    child.unref();
  }

  function add(id, handler) {
    context.subscriptions.push(
      commands.registerCommand(id, async (...args) => {
        try {
          await handler(...args);
        } catch (error) {
          await window.showErrorMessage("SpanPic: " + error.message);
        }
      }),
    );
  }
  add("spanpic.view", (file) => open(file, false));
  add("spanpic.compare", (file) => open(file, true));
  add("spanpic.scan", scan);
  add("spanpic.desktop", async (file) => {
    await fs.mkdir(context.globalStorageUri.fsPath, { recursive: true });
    await desktop(file);
  });
  add("spanpic.folder", async () => {
    await fs.mkdir(directory, { recursive: true });
    await commands.executeCommand("revealFileInOS", Uri.file(directory));
  });
}

function activate(context) {
  register(require("vscode"), context);
}

module.exports = { activate, register, render };
