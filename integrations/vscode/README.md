# SpanPic for VS Code

[English (US)](#open-a-folder-or-trace) · [Bahasa Indonesia](#buka-folder-atau-trace)

## Open a folder or trace

Check [GitHub Releases](https://github.com/rubyxbtc/spanpic/releases) for the Python wheel and VSIX. For the 0.5 source, install Python support with `python -m pip install .` from the repository root in a virtual environment and [build the VSIX](#development). In desktop VS Code, run **Extensions: Install from VSIX…** and select the downloaded VSIX. Set `spanpic.python` in user settings to the Python 3.10+ interpreter with SpanPic 0.4 or later installed. Check that interpreter with `python -I -m spanpic doctor`. The extension defaults to `python3` on macOS and Linux, and `python` on Windows.

| Right-click | Command | What opens |
| --- | --- | --- |
| Project folder | **SpanPic: Scan Project** | An offline HTML report with file and line references |
| Project folder | **SpanPic: Open Desktop** | A native window with the folder selected. Requires Tk. Click Analyze to scan and review a masked summary before copying. |
| JSON trace | **SpanPic: Open Trace** | An interactive timeline |
| Earlier JSON trace | **SpanPic: Compare Two Traces** | A file picker for the later run, then a comparison. Use one run per file. |

All commands also work from the command palette. For a single-folder workspace the project commands use the open folder. Use a trusted local workspace. The extension invokes the installed Python tools and opens generated HTML with the system file handler. Choose a browser if another app handles HTML. No trace is uploaded. Reports stay on disk and can include original labels. Find them with **SpanPic: Show Reports Folder**. Set `spanpic.language` to `en` or `id` to override the editor language in dialogs and reports.

## Buka folder atau trace

Periksa ketersediaan wheel Python dan VSIX di [rilis GitHub](https://github.com/rubyxbtc/spanpic/releases). Untuk memakai kode sumber 0.5, jalankan `python -m pip install .` dari folder utama repo di lingkungan virtual dan [buat VSIX](#development). Di VS Code desktop, jalankan **Extensions: Install from VSIX…**. Pilih file VSIX. Atur `spanpic.python` ke Python 3.10+ yang sudah terpasang SpanPic 0.4 atau lebih baru. Pilih `id` pada `spanpic.language` untuk dialog dan laporan berbahasa Indonesia.

Klik kanan folder lokal yang Anda percaya. Gunakan **Scan Project** untuk membuka laporan HTML atau **Open Desktop** untuk memeriksa temuan dan meninjau ringkasan sebelum menyalin. Aplikasi desktop memerlukan Tk. Untuk membandingkan trace, klik kanan file JSON awal, pilih **Compare Two Traces**, lalu pilih file kedua. Gunakan satu rekaman per file.

Laporan tersimpan di komputer dan bisa memuat nama asli. Buka **Show Reports Folder** untuk meninjau atau menghapusnya.

### Development

Press F5 with this folder open in VS Code and select the extension development environment. Run `node --test test.cjs` for command checks. Set `SPANPIC_TEST_PYTHON` to an absolute interpreter path for the installed CLI tests. These tests use a stand-in for the editor UI. To build the VSIX with the repository's pinned packager, start in `integrations/vscode` with Node.js 24+ and npm installed.

```sh
npm ci --prefix ../../tools --ignore-scripts
npm exec --prefix ../../tools --offline -- vsce package --no-dependencies
```

Install the resulting `.vsix` in desktop VS Code.
