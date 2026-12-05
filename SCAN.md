# Check a code change

[English (US)](#start-with-a-folder) · [Bahasa Indonesia](#mulai-dari-folder-proyek) · [Browser workbench](https://rubyxbtc.github.io/spanpic/lab.html) · [Desktop](DESKTOP.md)

## Start with a folder

This guide follows the 0.5 source. Install it with `python -m pip install .` from this repository in a Python 3.10+ virtual environment. For packaged versions check [GitHub Releases](https://github.com/rubyxbtc/spanpic/releases/latest). Use `python -m spanpic` in place of `spanpic` if both the Python and Node CLIs are installed.

Suppose an assistant just rewrote a slow endpoint. First look for things worth checking. A network call inside a loop is a useful lead. Sometimes the next call needs the previous result. Check that dependency before introducing concurrency.

```sh
spanpic scan . -o scan.json
spanpic report scan.json -o review.html
spanpic report scan.json --format ai --mask
```

Open the HTML offline. The last command prints a short handoff for your editor. Review it before pasting. To keep the original file names, omit `--mask` after checking that the names are safe to share. The scan does not import your code, install dependencies or run tests.

### What the scanner can see

- Source counts use extensions. Framework hints come from Python imports and package names. Manifest readers cover common declarations in package.json, requirements files, pyproject.toml, Cargo.toml, go.mod, composer.json and pubspec.yaml. These are partial direct dependency lists. Dynamic configuration and transitive packages can be missed.
- Python checks include syntax for the current interpreter, shared mutable defaults, some I/O calls inside loops and functions with at least 100 lines or 12 branch points. The branch count is a review hint. Boolean alternatives count, nested functions are measured separately and generated code can trigger the same checks.
- JavaScript and TypeScript checks look for common sequential requests and async callbacks passed to forEach. SQL files are checked for simple SELECT * queries. These text patterns can also match comments and strings.
- Duplicate detection compares windows of eight substantive lines after trimming indentation. It keeps the first 100,000 fingerprints and reports at most one matching block per file. Similar logic written differently can slip through.
- Test counts in scans come from filenames and folder names. If you already generate Cobertura-style `coverage.xml`, the scanner reads line totals and flags the first uncovered line per class when present. With multiple reports, the last readable totals are shown. Regenerate the file for the revision under review. The scanner never opens filenames referenced by the XML.

Run on a stationary local checkout. Hidden entries, links, common build and dependency directories are excluded. Git ignore rules are not consulted. Large files are flagged at 1 MiB. Content inspection uses UTF-8, at most 1 MiB per file and 48 MiB overall. The scan stops at 10,000 regular files and retains up to 500 findings. Some inventory counts can include files whose contents were skipped. Look at skipped and truncated fields before relying on results. Use a narrower folder for large monorepos.

### Measure the same work twice

Choose a trusted, noninteractive test or benchmark command. Replace the Python test command below with yours. This repository includes `test_scan` if you want a small example.

```sh
spanpic test --repeat 3 --save -o before.json -- python -m unittest test_scan
# Make the change. Keep inputs, dependencies and cache conditions comparable.
spanpic test --repeat 3 --save -o after.json -- python -m unittest test_scan
spanpic verify before.json after.json --max-regression 10 -o comparison.html
spanpic history --max-regression 10
```

The command runs directly with your user permissions, environment and network access. It can write files or contact services. Review the checkout and command, remove credentials and isolate side effects. There is no automatic timeout. Use a bounded workload. Standard input is closed. To inspect raw output on failure, rerun the command directly.

Each sample includes process startup, execution, output parsing and shutdown. CPU time is available on systems with wait4. Peak resident memory is recorded on Linux and macOS where available. OS accounting may include child processes. Peak RSS is a high-water mark for an individual process. Both metrics can be unavailable on Windows. Compare the same platform and use enough repetitions. With fewer than 20 samples, nearest-rank p95 is the slowest sample.

SpanPic recognizes common unittest, pytest, Node, Jest, Cargo and dotnet summaries. Totals accumulate across repetitions. Localized, partial, mixed or unusual logs can give incomplete counts. A dash or null marks missing data. A zero exit from a command with no recognized test summary says only that the command exited successfully. The command, source text and raw console output stay out of the report. A hash identifies matching argument lists. Never put secrets in arguments. The hash can be guessed for predictable values.

`test` returns 1 if a run exits nonzero or a recognized summary reports failures. `verify` returns 1 for failed candidates. With a timing budget, it also fails on a broken baseline or excessive median slowdown. A change in command, peak memory or recognized pass count can produce a warning. Review those separately. Exit 2 means invalid input or configuration.

In the 0.5 source, the median change in milliseconds is the candidate minus the baseline. With a zero baseline, the percentage is undefined and any positive median exceeds a percentage budget. When individual samples are present, their counts and measurements must agree with the supplied totals. A report with `ok: true` and failed tests is rejected.

For a visual check, open [Compare test reports](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#review) or open `lab.html` from this checkout and select **Verify changes**. Load the original `before.json` and `after.json` locally. Check failures, run counts and the Markdown preview before copying. This comparison accepts `spanpic test` reports. Use [Compare groups](https://rubyxbtc.github.io/spanpic/?lang=en-US&example=regression) for request traces.

You can also compare two scans. New findings are matched by rule, path and line. A newly reported high-severity finding fails that check. Moving a function can change the match. Always run tests as well.

### Git, history and CI

```sh
spanpic git-diff HEAD
spanpic git-diff HEAD~1 --to HEAD -o changes.json
spanpic scan . --save
spanpic history
```

Git commands require a trusted clone with Git history. Skip them when using a source ZIP. The second example needs the parent commit, which can be missing in a shallow clone. The diff counts added and removed lines in tracked files. Untracked files are excluded, binary counts are unknown, and renames appear as removal plus addition. A measurement records HEAD and changes to tracked files when available. A dirty checkout cannot be reconstructed from the commit alone.

Only `--save` keeps a second copy under `.spanpic/history/`. Add this directory to your ignore rules. History reads up to 200 recent snapshots in filename order. Its optional warning compares consecutive successful measurements with matching argument hashes. A masked snapshot omits the hash. A slowdown between two recorded commits is a starting point. Use [bench](BENCH.md) to measure the intervening revisions.

In GitHub Actions, after producing comparable reports on a trusted runner with SpanPic installed, append the masked summary and keep the check's exit status.

```yaml
- name: Check the median and test result
  run: spanpic verify before.json after.json --max-regression 10 --mask >> "$GITHUB_STEP_SUMMARY"
```

### Share only the fields you need

```sh
spanpic report after.json --format readme --mask -o results.md
spanpic report after.json -o tests.svg
spanpic report after.json --format bug --steps "Run the search fixture with an empty cache" --expected "One successful lookup" -o issue.md
spanpic report after.json --format ai --mask -o brief.md
```

Replace reproduction details with your own observations. These commands create files without posting issues, modifying your README or sending data to a model. A badge captures the report at export time. Regenerate it when results change. Output files must have unused names.

The JSON format is `spanpic-project/1`. It is separate from timeline traces. Use `report` for these files and `view` for traces. Unmasked reports can include paths, package names, commit IDs, OS and interpreter versions, and a traceback filename. Masking keeps selected numbers and fixed rule labels, substitutes local file aliases and drops free text. Check even masked reports before sharing. Metrics and line numbers may still identify a workload. Only compare original scans locally because aliases are assigned per report.

## Mulai dari folder proyek

Panduan ini mengikuti kode sumber 0.5. Dari folder utama repo, jalankan `python -m pip install .` di lingkungan virtual Python 3.10 atau lebih baru. Untuk paket yang sudah terbit, lihat [rilis GitHub](https://github.com/rubyxbtc/spanpic/releases/latest). Jika CLI Python dan Node sama-sama terpasang, ganti perintah `spanpic` dengan `python -m spanpic`. Pilih bahasa sebelum nama perintah.

```sh
spanpic --lang id scan . -o awal.json
spanpic --lang id report awal.json -o tinjauan.html
spanpic --lang id report awal.json --format ai --mask
```

Buka HTML di browser. Perintah terakhir mencetak ringkasan untuk asisten coding. Tinjau isinya sebelum menyalin. Pemindai hanya membaca berkas. Kode proyek tidak dijalankan.

Nama paket dan impor memberi petunjuk framework. Pemindai memeriksa sejumlah pola Python, JavaScript, TypeScript dan SQL, serta blok kode yang sama persis setelah spasi tepi dibuang. Contohnya, panggilan API di dalam loop mungkin memang harus berurutan. Periksa ketergantungan datanya sebelum mengubah kode.

Jumlah berkas tes hanya perkiraan dari nama. Jika tersedia, `coverage.xml` memberi angka cakupan dan baris pertama yang terlewat per kelas. Buat ulang laporan cakupan setelah mengubah kode. Pemindai tidak membuka berkas yang dirujuk oleh XML.

Gunakan folder lokal yang tidak sedang berubah. Pemindaian melewati entri tersembunyi, symlink dan sejumlah folder hasil build atau dependensi. Aturan Git ignore tidak dibaca. Batasnya 10.000 berkas, 1 MiB per berkas yang dibaca, 48 MiB isi secara keseluruhan dan 500 temuan. Periksa jumlah berkas yang dilewati. Untuk proyek besar, pilih subfolder.

### Uji perubahan

Ganti perintah setelah `--` dengan tes proyek Anda. Contoh berikut bisa dijalankan di repo SpanPic. Lewati baris `git-diff` jika memakai ZIP tanpa riwayat Git.

```sh
spanpic --lang id test --repeat 3 --save -o sebelum.json -- python -m unittest test_scan
# Ubah kode, lalu ulangi dengan input dan kondisi cache yang sama.
spanpic --lang id test --repeat 3 --save -o sesudah.json -- python -m unittest test_scan
spanpic --lang id verify sebelum.json sesudah.json --max-regression 10 -o banding.html
spanpic --lang id history --max-regression 10
spanpic --lang id git-diff HEAD
```

Jalankan hanya perintah dan proyek yang dipercaya. Proses mendapat izin akun, variabel lingkungan dan akses jaringan Anda. Hindari kredensial dan layanan produksi. Pilih tugas yang berhenti sendiri karena tidak ada batas waktu otomatis. Jalankan langsung di terminal jika perlu melihat log lengkap.

Durasi mencakup waktu mulai dan berhentinya proses. CPU dan puncak memori bergantung pada sistem operasi. Jumlah tes dijumlahkan dari ringkasan yang dikenali pada seluruh pengulangan. Periksa log asli jika formatnya berbeda. Tanda pisah atau nilai null berarti data tidak tersedia. Untuk kurang dari 20 sampel, p95 sama dengan durasi terlama.

Perbandingan gagal jika versi baru gagal dijalankan. Dengan batas waktu relatif, acuan yang gagal atau kenaikan median melebihi batas juga menggagalkan pemeriksaan. Contoh di atas mengizinkan kenaikan 10%. Kode keluar 0 berarti pemeriksaan lulus, 1 berarti gagal dan 2 berarti input atau konfigurasi bermasalah. Jika membandingkan dua hasil pemindaian, temuan baru berprioritas tinggi membuat pemeriksaan gagal. Pencocokan memakai aturan, lokasi dan baris sehingga perpindahan kode bisa mengubah hasil.

Pada kode sumber 0.5, selisih dalam milidetik adalah median kandidat dikurangi median acuan. Jika median acuan nol, persentasenya tidak bisa dihitung. Dalam kondisi ini, median positif akan melewati batas persentase yang ditentukan. Jika laporan menyertakan sampel, jumlah dan pengukurannya harus sesuai dengan ringkasan. Laporan dengan `ok: true` yang memuat tes gagal akan ditolak.

Untuk memeriksa hasil di browser, buka [Bandingkan laporan tes](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#review) atau buka `lab.html` di folder sumber lalu pilih **Uji perubahan**. Masukkan `sebelum.json` dan `sesudah.json` dari `spanpic test`. Periksa kegagalan, jumlah pengulangan, dan pratinjau Markdown sebelum menyalin. Untuk rekaman permintaan, pakai [Bandingkan grup](https://rubyxbtc.github.io/spanpic/?lang=id&example=regression).

Dengan `--save`, salinan lokal masuk ke `.spanpic/history/`. Abaikan folder ini di Git. Riwayat membaca paling banyak 200 rekaman terbaru dan bisa menandai kenaikan median untuk argumen perintah yang sama. Perubahan yang belum di-commit dan isi cache bisa memengaruhi hasil. Gunakan [bench](BENCH.md) untuk menguji beberapa revisi Git.

### Siapkan laporan

```sh
spanpic --lang id report sesudah.json --format readme --mask -o hasil.md
spanpic --lang id report sesudah.json -o tes.svg
spanpic --lang id report sesudah.json --format bug --steps "Cari saat cache kosong" --expected "Pencarian berhasil sekali" -o masalah.md
```

Sesuaikan cara mengulang masalah dengan kasus Anda. Laporan dan badge disimpan sebagai berkas baru. Tidak ada unggahan otomatis. Gunakan nama keluaran baru dan buat ulang badge bila hasil berubah.

Laporan asli bisa berisi lokasi kode, nama paket, versi sistem, commit dan hash argumen. Hindari rahasia dalam argumen perintah. Opsi `--mask` menyamarkan nama berkas dan membuang teks bebas. Periksa kembali angka dan nomor baris sebelum membagikannya. Bandingkan pemindaian memakai berkas asli di komputer sendiri karena alias berbeda antarberkas. Untuk rekaman timeline, gunakan `spanpic view`.
