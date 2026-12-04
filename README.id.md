# SpanPic

[English (US)](README.md) · **Bahasa Indonesia**

Satu request butuh tiga detik. Apakah modelnya memang lama menjawab, atau panggilan pertama sempat timeout? SpanPic menampilkan setiap percobaan di satu timeline. Buka rekaman kedua untuk melihat apa yang berubah.

**[Coba demo](https://rubyxbtc.github.io/spanpic/?lang=id)** · [Bandingkan panggilan model](https://rubyxbtc.github.io/spanpic/?lang=id&example=ai) · [Panduan](https://rubyxbtc.github.io/spanpic/docs.html?lang=id) · [Unduhan](https://github.com/rubyxbtc/spanpic/releases/latest)

[![SpanPic · API / AI](https://rubyxbtc.github.io/spanpic/preview.gif)](https://rubyxbtc.github.io/spanpic/?lang=id)

Demo memakai data simulasi. Coba majukan waktu mulai cek stok. Durasi masing-masing panggilan tetap sama, tetapi respons sampai 360 ms lebih cepat.

## Buka laporan pertama

Pilih salah satu paket dari GitHub. Jalankan perintah di folder kosong lalu buka `spanpic-demo.html` di browser. Kedua paket sudah menyertakan dashboard yang bisa dipakai tanpa internet.

**Python 3.10+**

```sh
python -m pip install https://github.com/rubyxbtc/spanpic/releases/download/v0.3.0/spanpic-0.3.0-py3-none-any.whl
python -m spanpic demo
```

**Node.js 18.17+ · JavaScript / TypeScript**

```sh
npm install https://github.com/rubyxbtc/spanpic/releases/download/v0.3.0/spanpic-0.3.0.tgz
npx spanpic demo
```

## Uji perubahan dari asisten coding

1. Jalankan input yang sama sebelum dan sesudah perubahan. Gunakan nama langkah yang konsisten. Ulangi beberapa kali jika latensi jaringan berubah-ubah.
2. Buka kedua file JSON di dashboard. Periksa percobaan yang gagal dan panggilan yang berjalan bersamaan. Untuk membandingkan perkiraan biaya model, catat jumlah token dan tarifnya.
3. Periksa pratinjau ekspor. Samarkan nama bila perlu, lalu salin ringkasannya ke editor. Minta satu perubahan yang bisa diukur dan uji lagi dengan input yang sama.

Untuk mengukur skrip Python, ganti `job.py` dengan nama file Anda. Profiler menambah waktu eksekusi. Untuk kode async, tandai langkah secara manual dengan span.

```sh
python -m spanpic run --python-functions -o before.json -- python job.py
# Ubah job.py, lalu ulangi pengukuran.
python -m spanpic run --python-functions -o after.json -- python job.py
python -m spanpic compare before.json after.json -o comparison.html
```

## Hubungkan ke proyek Anda

| Lingkungan | Panduan |
| --- | --- |
| Python | [CLI](CLI.md), [asyncio](example_async.py), [FastAPI](example_fastapi.py) |
| Node.js | [JavaScript, TypeScript, Express, Next.js](sdk/js) |
| Perekam JSON ringan | [Go](sdk/go), [PHP / Laravel](sdk/php), [Rust](sdk/rust) |
| Contoh program pembuat JSON | [Java, Kotlin, C#, Ruby](sdk/examples) |
| OpenTelemetry | [OTLP JSON · impor dan penerima lokal](https://rubyxbtc.github.io/spanpic/docs.html?lang=id#live) |
| Editor dan asisten coding | [MCP / Agent Skill](integrations/agent), [VS Code](integrations/vscode), [Panduan Indonesia](INTEGRASI.md) |
| GitHub Actions | [Median, p95, USD](https://rubyxbtc.github.io/spanpic/docs.html?lang=id#ci) |

Dashboard membaca file di browser. Laporan HTML asli memuat data rekaman. Periksa nama, lokasi file, dan biaya sebelum membagikan laporan atau menempelkan teks ke layanan AI. Penerima lokal menerima JSON melalui loopback. Gunakan di komputer tepercaya.

[MIT](LICENSE) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [GitHub Discussions](https://github.com/rubyxbtc/spanpic/discussions)

[Langit Tahta Widodo](https://github.com/rubyxbtc) · Pekerjaan dan kerja sama · [elangblogwp@gmail.com](mailto:elangblogwp@gmail.com)
