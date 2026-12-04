# Which commit got slower?

[English](#run-the-same-command-on-two-commits) · [Bahasa Indonesia](#mencari-commit-yang-mulai-melambat)

## Run the same command on two commits

Suppose a scheduled job has started taking longer. Pick a known baseline and a recent commit. Use a short, deterministic workload that already works on both revisions. In this repository, `benchmark.py` is a runnable example. Substitute your own command after `--`.

```sh
spanpic bench HEAD~1 HEAD --repeat 7 -o bench.json -- python benchmark.py
spanpic bench-report bench.json -o trend.html
```

The first command needs Git and the commits locally. The second reads the saved measurements and works without the repository. Open the HTML file offline or omit `-o` to get Markdown. Use fresh filenames or pass `--force` to replace an output.

**Review every revision you run.** SpanPic exports each commit with `git archive` into its own temporary directory. It leaves the working checkout alone. The command runs with your account's permissions, network access and inherited environment, apart from Git variables. It can read secrets, modify other files or write to external services. Use trusted code, local fixtures and a disposable environment without credentials. Avoid jobs that write to a shared database. SpanPic does not install packages. Supply compatible dependencies and make sure your interpreter imports code from the exported tree.

The archive excludes uncommitted files, Git metadata, submodule contents and paths marked `export-ignore`. Links are rejected. The warm-up and measured trials share the same directory **within** a revision. A workload that writes files must reset its state between runs. For cold starts, clear your application cache in the workload and set `--warmup 0`. The default is one warm-up and five trials. Set `--timeout` in seconds per invocation (default 120). Avoid commands that spawn detached processes. Timeout cleanup addresses the process group on Unix and the immediate child on Windows.

### Find a change along a branch

```sh
spanpic bench HEAD~6 HEAD --history --repeat 7 --max-slowdown 12 -o week.json -- python benchmark.py
spanpic bench-report week.json
```

With `--history`, both ends and every first-parent commit between them are measured, up to 100 revisions. Without it, only the endpoints are measured. The table compares each median with the **first** median. A positive delta means slower. The first row over budget is worth investigating. Rerun that pair on a quiet machine and check the change before assigning a cause. A merge can contain several changes.

Timings include startup, program execution and shutdown. The sample count includes failures. Median and nearest-rank p95 use successful trials. Below 20 successful samples p95 equals the largest one. The report suppresses comparisons involving failed trials. A warm-up failure aborts measurement. A failed trial or budget violation gives exit 1 even when the report was written, including on re-export. Invalid inputs or a failed export give exit 2. A series with failed trials cannot produce a comparison card.

### Share measured results

```sh
spanpic bench-report bench.json -o comparison.svg
spanpic bench-report bench.json --badge -o latency.svg
spanpic bench-report bench.json -o comparison.gif
```

SVG works with the standard library. For animated GIFs, install the optional dependency with `python -m pip install "Pillow>=10.1"`. Cards compare the first and last revisions, even if the report includes intermediate ones. The badge shows the final median or flags failed trials. To display it, commit the generated file alongside a line like `![Job median](latency.svg)` in your README. Regenerate it after the next measurement.

The JSON contains hashes, sample durations, exit codes, timeouts, thresholds, warm-up count and basic platform details. The command and its output stay out of the generated JSON. Record your exact workload, dependency versions and machine separately so you can reproduce a comparison. The process can print sensitive data to the terminal or CI logs. Check artifacts before sharing. To query a saved benchmark from your editor, use [spanpic_review](integrations/agent/README.md).

### Use in a trusted CI job

After checking out both revisions with sufficient history, installing SpanPic, and preparing the workload, add a step like this. The Markdown goes to the job summary and the exit status controls the check. Restrict the job to reviewed revisions on an isolated runner with minimal permissions. A shallow checkout containing only HEAD needs more history.

```yaml
- name: Compare the last two commits
  shell: bash
  run: |
    spanpic bench HEAD~1 HEAD --repeat 7 --max-slowdown 12 -- python benchmark.py >> "$GITHUB_STEP_SUMMARY"
```

For a PR, explicitly supply the reviewed base and candidate commits. HEAD on a CI runner may be a generated merge commit.

## Mencari commit yang mulai melambat

Pilih commit acuan dan versi yang ingin diperiksa. Uji keduanya dengan input yang sama. Ganti `python benchmark.py` dengan perintah di proyek Anda yang bisa dijalankan pada kedua versi.

```sh
spanpic --lang id bench HEAD~1 HEAD --repeat 7 -o hasil.json -- python benchmark.py
spanpic --lang id bench-report hasil.json -o grafik.html
```

Buka HTML di browser. Tanpa `-o`, hasilnya berupa Markdown. Gunakan nama berkas baru atau tambahkan `--force` untuk menimpa berkas. Untuk menelusuri riwayat, tambahkan `--history --max-slowdown 12` pada perintah pertama sebelum `--`. SpanPic mengukur setiap commit di jalur induk pertama, maksimal 100 commit termasuk kedua ujung. Perubahan positif berarti lebih lambat. Periksa commit pertama yang mediannya melampaui batas 12% dari acuan. Ulangi pengukuran untuk memastikan hasilnya konsisten.

**Periksa kode pada semua commit yang akan dijalankan.** Git menyalin setiap revisi ke folder sementara lewat `git archive`. Perintah tetap punya hak akses akun Anda, termasuk akses jaringan dan variabel lingkungan selain variabel Git. Pakai data uji lokal dan lingkungan terpisah tanpa kredensial. Siapkan dependensi sendiri. Pastikan kode yang dimuat berasal dari salinan yang sedang diuji. Berkas yang belum masuk commit, metadata Git, isi submodule, dan berkas bertanda `export-ignore` tidak ikut. Tautan simbolik ditolak.

Secara bawaan ada satu pemanasan dan lima pengukuran per commit di folder yang sama. Atur `--warmup 0` untuk melewati pemanasan. Bersihkan cache aplikasi sendiri bila perlu. Waktu mencakup proses dari mulai hingga selesai. Batas per proses 120 detik dan bisa diubah lewat `--timeout`. Hindari program yang meninggalkan proses terpisah. Di Windows hanya proses anak langsung yang dihentikan saat batas waktu habis.

Median dan p95 hanya memakai percobaan yang berhasil. Jika sampel berhasil kurang dari 20, p95 sama dengan nilai terbesar. Pemanasan yang gagal menghentikan pengukuran. Kode keluar 1 menandakan percobaan gagal atau batas terlampaui, termasuk saat laporan diekspor ulang. Kode 2 berarti input atau ekspor bermasalah.

Untuk membuat kartu perbandingan commit awal dan akhir, pilih keluaran `.svg` atau `.gif`. GIF memerlukan Pillow 10.1 atau lebih baru. Tambahkan `--badge` pada ekspor SVG untuk membuat lencana README. Periksa hash commit dan data pengukuran sebelum membagikan hasil. Catat perintah, versi dependensi, dan kondisi mesin secara terpisah. Laporan tidak menyimpan perintah atau keluarannya, tetapi terminal atau log CI bisa memuat informasi sensitif.
