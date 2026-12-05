# Memakai SpanPic di proyek Anda

Panduan ini mengikuti kode sumber 0.5. Lihat [rilis GitHub](https://github.com/rubyxbtc/spanpic/releases) untuk memeriksa paket yang sudah tersedia. Jika Anda masih memakai 0.4 dan ingin membandingkan grup rekaman, buka `index.html` dari cabang atau tag yang memuat panduan ini.

Mulai dari [alat browser](https://rubyxbtc.github.io/spanpic/lab.html?lang=id), [aplikasi desktop](DESKTOP.md), atau [panduan pemindai dan tes](SCAN.md). Untuk membaca JSON saja, buka [penampil](https://rubyxbtc.github.io/spanpic/?lang=id) atau berkas `index.html` lokal. Seret hasil rekaman ke sana. Untuk membandingkan dua versi kode, usahakan input, beban, dan kondisi cache sama.

- [Mencoba satu request](#mencoba-satu-request)
- [Memilih SDK](#memilih-sdk)
- [Membuka laporan di VS Code](#membuka-laporan-di-vs-code)
- [Menghubungkan asisten pemrograman](#menghubungkan-asisten-pemrograman)
- [Menerima data OpenTelemetry](#menerima-data-opentelemetry)

## Mencoba satu request

Contoh terminal di bawah memakai bash atau zsh. Mulai di folder utama [repo SpanPic](https://github.com/rubyxbtc/spanpic) yang baru diunduh. Gunakan Python 3.10 atau lebih baru untuk CLI, ekstensi VS Code, dan server MCP.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install .
python -I -m spanpic doctor
python example_async.py
```

Buka `search.html`. Pencarian dokumen dan pembacaan preferensi berjalan bersamaan. Kalau kedua durasinya dijumlahkan, hasilnya lebih panjang dari waktu tunggu sebenarnya. Simpan `search.json` untuk mencoba integrasi berikutnya.

Di PowerShell, buat lingkungan dengan `py -m venv .venv`, lalu aktifkan dengan `.\.venv\Scripts\Activate.ps1`. Untuk membaca bantuan CLI berbahasa Indonesia, jalankan `python -m spanpic --lang id view --help`.

## Memilih SDK

[Daftar bahasa dan perintah lengkap](sdk/README.md) memuat nama berkas keluaran tiap contoh. Mulai dengan satu request dan beri nama langkah sesuai pekerjaannya, misalnya `Load inventory`. Hindari memasukkan isi prompt, alamat pelanggan, atau token ke label.

| Aplikasi | Langkah awal |
| --- | --- |
| [Python async](example_async.py) | Bungkus fungsi dengan `@trace.track("Search")` atau satu blok dengan `with trace.span("Search"):`. |
| [FastAPI](example_fastapi.py) | Dari folder repo, jalankan `python -m pip install ".[fastapi-example]"`, lalu jalankan `python example_fastapi.py` untuk menghasilkan `request.html`. |
| [JavaScript atau TypeScript](sdk/js/README.md) | Dari proyek Anda, jalankan `npm install /jalur/ke/spanpic/sdk/js`. Sesuaikan jalurnya. Panduan ini juga memuat Express dan Next.js di Node. |
| [Go](sdk/go/README.md) | Hubungkan modul lokal dengan `go mod edit -replace`. Teruskan context ke goroutine dan tunggu semuanya selesai sebelum menyimpan. |
| [PHP dan Laravel](sdk/php/README.md) | Salin `Trace.php`. Untuk Laravel, pasang contoh middleware pada rute yang ingin diukur saat pengembangan. |
| [Rust](sdk/rust/README.md) | Tambahkan crate lokal lewat `path` di Cargo.toml. Perekam ini mengukur closure sinkron. |
| [Java, Kotlin, C#, Ruby](sdk/examples/README.md) | Tambahkan perekam dari folder contoh. Kotlin memakai kelas Java yang sama. |
| [C, C++, Swift, Dart](sdk/native/README.md) | Ikuti contoh kompilasi dan tandai langkah yang ingin diukur. |

Jika CLI Python dan Node sama-sama terpasang, gunakan `python -m spanpic` untuk Python atau `npx spanpic` di proyek yang sudah memasang paket Node.

Untuk mencoba perbandingan, jalankan contoh Node 18.17+ dari folder utama repo. Contoh ini mengukur dua panggilan yang semula berurutan, lalu dijalankan bersamaan. Gunakan folder bersih jika nama berkasnya sudah terpakai.

```sh
node sdk/js/example.mjs
python -m spanpic compare before.json after.json -o review.html
```

Buka `review.html` untuk melihat satu pasangan. Untuk beberapa pengulangan, simpan setiap pasangan ke lokasi baru. Di penampil 0.5, pilih **Bandingkan grup**, lalu masukkan seluruh rekaman awal lewat **Buka acuan** dan hasil baru lewat **Buka kandidat**. Periksa apakah hasil aplikasi masih benar sebelum membandingkan durasinya.

## Membuka laporan di VS Code

1. Gunakan VS Code desktop 1.85+ dan buka folder lokal yang Anda percaya. Unduh berkas VSIX dari [rilis](https://github.com/rubyxbtc/spanpic/releases) jika tersedia. Untuk membuatnya dari kode sumber dengan Node.js 24+, ikuti [langkah pengemasan](integrations/vscode/README.md#development).
2. Buka Command Palette, pilih **Extensions: Install from VSIX...**, lalu pilih berkas tadi.
3. Di pengaturan pengguna, isi `spanpic.python` dengan jalur lengkap interpreter. Jalankan `python -c "import sys; print(sys.executable)"` saat lingkungan tadi aktif untuk melihat jalurnya.
4. Klik kanan `search.json` di Explorer dan pilih **SpanPic: Open Trace**. Laporan akan terbuka di peramban.
5. Untuk membandingkan, klik kanan `before.json`, pilih **SpanPic: Compare Two Traces**, lalu pilih `after.json`. Gunakan satu request per berkas.

Laporan tersimpan di komputer dan menyertakan label asli. Gunakan **SpanPic: Show Reports Folder** untuk meninjau atau menghapus salinan lama.

## Menghubungkan asisten pemrograman

**Panduan untuk asisten.** Baca [SKILL.md](integrations/agent/SKILL.md), lalu salin ke salah satu lokasi berikut di proyek yang sedang dikerjakan. Buat foldernya jika perlu. Mulai sesi baru agar asisten memuat panduannya.

| Klien | Tujuan |
| --- | --- |
| Codex | `.agents/skills/spanpic/SKILL.md` |
| Claude Code | `.claude/skills/spanpic/SKILL.md` |
| GitHub Copilot | `.github/skills/spanpic/SKILL.md` |

**Akses ke hasil pengukuran.** Server MCP lokal bisa dipasang terpisah dari panduan tadi. Siapkan folder khusus yang hanya berisi rekaman yang boleh dibaca. Jalankan dari folder utama SpanPic dengan lingkungan Python tadi aktif.

```sh
root="$PWD"
mkdir -p traces
cp search.json traces/
python -I integrations/agent/server.py --help
```

Pilih perintah untuk klien Anda di terminal yang sama.

**Codex CLI**

```sh
codex mcp add spanpic -- "$root/.venv/bin/python" -I "$root/integrations/agent/server.py" --root "$root/traces"
```

**Claude Code**

```sh
claude mcp add --transport stdio spanpic -- "$root/.venv/bin/python" -I "$root/integrations/agent/server.py" --root "$root/traces"
```

Untuk Cursor, Gemini CLI, atau Copilot di VS Code, salin bagian konfigurasi yang sesuai dari [panduan MCP](integrations/agent/README.md). Ganti semua jalur contoh dengan jalur lengkap di komputer Anda. Di Windows, arahkan interpreter ke `.venv/Scripts/python.exe`.

Sambungkan ulang klien, lalu coba minta hal berikut.

> Pakai spanpic_summary untuk membaca search.json, run 0. Langkah mana yang tumpang tindih? Sebutkan indeksnya dan jelaskan berapa lama pengguna menunggu.

Untuk perbandingan, salin juga `before.json` dan `after.json` ke `traces/`. Minta asisten menjalankan `spanpic_compare` dengan `{"before":"before.json","after":"after.json"}`. Ulangi pengukuran sebelum menyimpulkan ada peningkatan.

Secara bawaan, alat MCP menyembunyikan label dari ringkasan. Tambahkan `--show-labels` hanya jika nama langkah, layanan, dan model boleh dibagikan. Klien dapat meneruskan nama berkas dan hasil pengukuran ke penyedia model. Periksa juga izin baca berkas milik klien itu sendiri.

## Menerima data OpenTelemetry

Jika aplikasi sudah memakai OpenTelemetry, teruskan konteks trace antar layanan. Buka ekspor OTLP/HTTP JSON langsung, atau jalankan penerima lokal dengan `python -m spanpic serve --port 4318`. Buka alamat yang dicetak di terminal.

Dari terminal kedua, kirim ekspor JSON tanpa kompresi. Ganti `otel.json` dengan berkas Anda.

```sh
curl -H 'Content-Type: application/json' --data-binary @otel.json http://127.0.0.1:4318/v1/traces
```

Untuk SpanPic v1, gunakan jalur `/runs`. Jika aplikasi mengirim protobuf atau gRPC, ekspor ke JSON lewat collector lebih dulu. Penerima lokal menyimpan riwayat terbatas di memori dan tidak memerlukan login. Gunakan di komputer tepercaya dan simpan hasil penting sebelum menutupnya. [Rincian CLI](CLI.md)
