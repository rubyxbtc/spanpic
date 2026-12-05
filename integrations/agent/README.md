# Ask a coding assistant about a change

[English](#install-the-skill) · [Bahasa Indonesia](#meninjau-hasil-dari-editor)

Try asking, “Compare before.json and after.json. Which calls overlapped, and what would you measure next?”

There are two independent pieces here. The skill gives an assistant a measurement checklist. The local MCP server gives it three read-only tools for inspecting saved traces and project reports. Either works on its own.

## Install the skill

Copy [SKILL.md](./SKILL.md) into a folder named `spanpic` in your client's skills directory. For a project, common destinations include

- [Codex](https://developers.openai.com/codex/skills/) — `.agents/skills/spanpic/SKILL.md`
- [Claude Code](https://code.claude.com/docs/en/skills) — `.claude/skills/spanpic/SKILL.md`
- [GitHub Copilot](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills) — `.github/skills/spanpic/SKILL.md`

Review the instructions before enabling them. Start a new session if the client has already loaded its skill list.

## Connect the local MCP server

Use the parser and [server.py](./server.py) from the same revision. These instructions cover the 0.5 source. Check [Releases](https://github.com/rubyxbtc/spanpic/releases) for available wheels. To run directly from this checkout, activate a Python 3.10+ virtual environment and run the following from the repository root.

```sh
python -m pip install .
python -I integrations/agent/server.py --help
```

Replace the sample paths below. Use a dedicated folder containing only reports you want the assistant to inspect. The server accepts individual filenames directly inside that folder. It reads regular JSON files up to 16 MiB with up to 200 runs per file, including SpanPic bundles and OTLP JSON. It does not listen on a network port.

**What the client sees.** By default the tools return numbers, flags, span indices and group IDs. Add `--show-labels` only if trace labels, finding titles, paths and benchmark commit IDs are safe to share. Your client may send filenames, tool results and other conversation context to its model provider. Check its permissions separately, especially if it can also read files or run commands.

### Codex CLI

```sh
codex mcp add spanpic -- /absolute/path/venv/bin/python -I /absolute/path/server.py --root /absolute/path/traces
```

[Codex MCP settings](https://developers.openai.com/codex/mcp/)

### Claude Code

```sh
claude mcp add --transport stdio spanpic -- /absolute/path/venv/bin/python -I /absolute/path/server.py --root /absolute/path/traces
```

[Claude Code MCP settings](https://code.claude.com/docs/en/mcp)

### Cursor and Gemini CLI

Merge the following entry into Cursor's local MCP configuration (`.cursor/mcp.json`, where supported by your client) or the [Gemini CLI settings](https://geminicli.com/docs/tools/mcp-server/) (`.gemini/settings.json`). Preserve other entries in your configuration.

```json
{
  "mcpServers": {
    "spanpic": {
      "command": "/absolute/path/venv/bin/python",
      "args": ["-I", "/absolute/path/server.py", "--root", "/absolute/path/traces"]
    }
  }
}
```

### GitHub Copilot in VS Code

Merge this into [VS Code's MCP settings](https://code.visualstudio.com/docs/agent-customization/mcp-servers) in `.vscode/mcp.json` or your user configuration.

```json
{
  "servers": {
    "spanpic": {
      "type": "stdio",
      "command": "/absolute/path/venv/bin/python",
      "args": ["-I", "/absolute/path/server.py", "--root", "/absolute/path/traces"]
    }
  }
}
```

On Windows, use your virtual environment's `Scripts/python.exe` and forward slashes in JSON paths. Keep machine-specific settings out of shared commits. These examples target local clients that can start a stdio process. Hosted sessions need their own access to the program and the traces.

## Try the tools

Restart or reconnect your client. Its tool list should include all three names.

| Tool | Example arguments | Result |
| --- | --- | --- |
| `spanpic_review` | `{"file":"scan.json","offset":0}` | Evidence from a saved project scan, test, verification, history, Git diff or benchmark |
| `spanpic_summary` | `{"file":"before.json","run":0}` | Elapsed distribution, recorded usage, failures and overlap for a selected sample |
| `spanpic_compare` | `{"before":"before.json","after":"after.json"}` | Two distributions and the signed change in median elapsed time |

Run indices start at zero. p95 uses nearest rank, so a small sample often returns its slowest observation. Overlapping spans count once toward elapsed time. The server includes failed runs. Compare similar workloads and check `failed_runs` and `incomplete_cost_runs` on each side. Missing usage or prices can leave the dollar total incomplete.

To test the stdio exchange locally with SpanPic installed, run `python integrations/agent/test_server.py` from the repository root. The tests use temporary synthetic traces.

### Review a local change

Save the results you want to share in a separate folder. For example, from the project root on macOS or Linux, use a fresh sibling directory.

```sh
mkdir ../review
spanpic scan . -o ../review/scan.json
```

Point the server at that folder. Ask your assistant to call `spanpic_review` with `{"file":"scan.json"}` and pick one finding to check. The response uses zero-based finding indices and includes rule codes, severity and line numbers where available. Supply the returned `next_offset` as `offset` to read the next page of 20 findings. Compare the result with the local scan before editing. For `verify`, compare the reported counts alongside the median. Check the test runner locally for specific test names. For `bench`, use revision indices to identify a pair to rerun. The tool reads saved numbers only. It cannot execute code, edit files, or independently confirm the workload.

### Meninjau hasil dari editor

Panduan ini mengikuti kode sumber 0.5. Pakai paket Python dan `server.py` dari revisi yang sama. Untuk memasang dari kode sumber, jalankan `python -m pip install .` dari folder utama repo dengan lingkungan virtual Python 3.10+ aktif. Siapkan folder khusus berisi laporan JSON yang sudah Anda periksa. Ikuti contoh konfigurasi editor di atas dan ganti semua lokasi berkas. Jika hanya membutuhkan panduan kerja, salin `SKILL.md` ke folder skill yang sesuai. Keduanya bisa digunakan secara terpisah.

- Gunakan `spanpic_summary` untuk membaca satu rekaman dan ringkasan seluruh percobaan di berkas tersebut.
- Gunakan `spanpic_compare` untuk membandingkan dua kelompok rekaman. Durasi yang tumpang tindih dihitung sekali. Periksa jumlah sampel, percobaan yang gagal (`failed_runs`), dan percobaan dengan biaya yang belum lengkap (`incomplete_cost_runs`) sebelum menyimpulkan hasilnya.
- Gunakan `spanpic_review` untuk membaca hasil scan, test, verify, history, git-diff, atau bench. Misalnya, minta asisten membaca `scan.json` dan menjelaskan satu temuan yang layak diperiksa. Untuk halaman berikutnya, isi `offset` dengan nilai `next_offset`.

Server hanya membaca berkas. Secara bawaan, nama langkah, lokasi berkas, judul temuan, dan hash commit disembunyikan. Opsi `--show-labels` dapat menampilkan informasi tersebut. Nama berkas yang Anda berikan dan hasil pembacaan bisa diteruskan oleh editor ke penyedia model. Periksa izin editor sebelum menghubungkan server.
