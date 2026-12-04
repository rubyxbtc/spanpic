# SpanPic for VS Code

Right-click a local JSON trace and choose **SpanPic: Open Trace**. The extension runs the Python CLI and opens the resulting HTML in your default browser. You can use the same command from the command palette.

For a comparison, right-click the earlier run, choose **SpanPic: Compare Two Traces**, then select the later run. Use one request per file when comparing.

## Install

1. Install Python 3.10 or newer and the SpanPic 0.3.0 wheel from [GitHub Releases](https://github.com/rubyxbtc/spanpic/releases).
2. Download the VSIX from the same release. In VS Code, run **Extensions: Install from VSIX...** and choose that file.
3. In user settings, set `spanpic.python` to the interpreter with SpanPic installed. By default the extension uses `python3` on macOS and Linux or `python` on Windows. To check the installation, run that interpreter with `-I -m spanpic doctor`.

Use a desktop installation and a trusted workspace. Copy remote traces to your machine before opening them. If your system opens HTML files in an editor, open the generated file in a browser manually.

Reports stay on disk and include the labels from the input. **SpanPic: Show Reports Folder** reveals the directory so you can review or remove old copies. The extension does not upload traces or start a server.

## Development

Press F5 with this folder open in VS Code and select the VS Code Extension development environment. Run `node --test test.cjs` for the command checks. Set `SPANPIC_TEST_PYTHON` to an absolute interpreter path to include the real CLI test. The test replaces the VS Code UI with a small in-memory stand-in.

Package from this directory with `npx @vscode/vsce package --no-dependencies`.
