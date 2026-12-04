# SpanPic Desktop

[English (US)](#open-a-project) · [Bahasa Indonesia](#buka-proyek)

## Open a project

Download the archive for your computer from [GitHub Releases](https://github.com/rubyxbtc/spanpic/releases). Each desktop archive includes Python and Tk. Extract it first.

| Computer | Archive suffix | Open |
| --- | --- | --- |
| Windows x64 | `windows-x64.zip` | `SpanPic.exe` |
| macOS on Apple silicon | `macos-arm64.zip` | `SpanPic.app` |
| macOS on Intel | `macos-x64.zip` | `SpanPic.app` |
| Linux x64 with a graphical desktop | `linux-x64.tar.gz` | `./SpanPic` in the extracted folder |

The bundles have no publisher signature or Apple notarization. Your operating system may block them. If so, use the Python package below. Each archive has a separate `.sha256` file on the release page.

1. Choose **Browse**, select a local project, then click **Analyze**. Start with the folder containing your app. A scan reads files without starting the app or installing dependencies.
2. Select a finding to see the path, line and reason. Check the source before editing. A repeated block might be intentional. A missing test filename tells you little about actual coverage.
3. **Review for AI** opens an editable preview. Choose a brief, issue draft, README section, Markdown report or SVG badge. Names are masked by default. Changing the format or masking resets your edits. Check the text before copying it into another app.
4. **Save HTML report** writes the full scan with original names to a file you choose. **Open traces** accepts one or more SpanPic or OTLP JSON files and saves a separate interactive timeline. If a report fails to open automatically, open the saved HTML file in a browser.

Scanning, copying and viewing saved reports work offline. **Browser tools ↗** opens the bundled workbench in your browser. Keep the desktop app open if you want to reload it. Opening the workbench sends no project files. Live API and model requests require a connection to your chosen endpoint. There is also a [public web version](https://rubyxbtc.github.io/spanpic/lab.html). Changing the display language clears the current scan. Choose **Analyze** again to read the folder in the selected language.

**Remember folders** is off by default. Turn it on to keep up to ten recent folder paths on this computer. Turn it off to clear that list. This does not remove exported reports. Language and folder preferences live in `spanpic/desktop.json` under the user's application configuration directory (`LOCALAPPDATA`, `~/Library/Application Support`, or `XDG_CONFIG_HOME` with `~/.config` as the fallback).

### Run with Python

Install the Python wheel from [the release](https://github.com/rubyxbtc/spanpic/releases/latest) or run `python -m pip install .` from a checkout with Python 3.10+. Check Tk with `python -m tkinter`. On Debian or Ubuntu, the system Python uses the `python3-tk` package.

```sh
python -m spanpic desktop
python -m spanpic desktop /path/to/project
```

For a terminal without a display, use `python -m spanpic scan . -o scan.html`. To run a trusted test command and compare measurements, see [the scanner guide](https://github.com/rubyxbtc/spanpic/blob/main/SCAN.md).

## Buka proyek

Unduh arsip untuk sistem operasi Anda dari [rilis GitHub](https://github.com/rubyxbtc/spanpic/releases). Ekstrak lalu buka `SpanPic.exe` di Windows, `SpanPic.app` di macOS, atau jalankan `./SpanPic` di Linux. Untuk Mac, pilih arm64 jika memakai Apple silicon atau x64 jika memakai Intel.

Paket ini belum memiliki tanda tangan penerbit atau notarisasi Apple. Jika sistem memblokir aplikasi, pakai paket Python. Pasang wheel dari halaman rilis. Dengan Python 3.10+ dan Tk, jalankan perintah berikut.

```sh
python -m spanpic --lang id desktop
```

1. Klik **Pilih folder**, lalu **Periksa**. SpanPic membaca kode secara lokal tanpa menjalankan program Anda.
2. Pilih temuan untuk melihat alasan dan lokasi kode. Periksa dugaan tersebut sebelum mengubah apa pun.
3. Klik **Tinjau untuk AI**. Pilih ringkasan, draf laporan bug, bagian README, Markdown, atau badge SVG. Periksa teks sebelum menyalinnya. Nama disamarkan secara default. Mengganti format atau pengaturan penyamaran akan mereset suntingan.
4. **Simpan laporan HTML** menyertakan nama asli. **Buka trace** mengubah satu atau beberapa file JSON menjadi timeline interaktif yang bisa dibaca tanpa internet.

Tombol **Alat web ↗** membuka salinan lokal di browser tanpa mengunggah proyek. Biarkan aplikasi desktop terbuka jika ingin memuat ulang halaman. Permintaan API dan model langsung memerlukan koneksi ke layanan yang Anda pilih. Setelah mengganti bahasa, klik **Periksa** lagi. Opsi **Ingat folder** menyimpan hingga sepuluh lokasi folder di komputer. Matikan untuk menghapus daftar itu. Laporan yang sudah diekspor tetap ada.

### Maintaining the bundles

The **Desktop bundles** workflow opens each packaged app, checks a temporary project, opens the copy preview and verifies the embedded report template. On Linux the window test runs under Xvfb. Run `xvfb-run -a ./SpanPic --smoke-test` to repeat it locally. A normal workflow run produces downloadable Actions artifacts. To attach all four builds to an existing GitHub release, dispatch the workflow at the tagged commit and enter its exact tag in `release_tag`. It will refuse a different version or commit, or an existing asset with the same name.
