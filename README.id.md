[![SpanPic](https://rubyxbtc.github.io/spanpic/cover.jpg)](https://rubyxbtc.github.io/spanpic/lab.html?lang=id)

[English (US)](README.md) · Bahasa Indonesia

# SpanPic

Waktu pengujian turun dari 820 ms ke 310 ms. Sudah aman untuk di-merge? Di contoh ini, pemakaian memori ikut naik dan dua tes gagal setiap kali dijalankan.

SpanPic membantu memeriksa hasil perubahan kode. Pindai folder proyek, jalankan tes sebelum dan sesudah perubahan, lalu bawa hasilnya ke editor. Contoh di browser bisa dicoba tanpa akun.

**[Coba perbandingan](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#review)** · [Buka alat](https://rubyxbtc.github.io/spanpic/lab.html?lang=id) · [Unduhan](https://github.com/rubyxbtc/spanpic/releases/latest) · [Panduan](https://rubyxbtc.github.io/spanpic/docs.html?lang=id)

## Apa yang ingin diperiksa?

| Tujuan | Mulai dari sini | Kegunaan |
| --- | --- | --- |
| Periksa folder | [Pemindai desktop](DESKTOP.md) · [CLI](SCAN.md) | Temukan file besar, blok berulang, dan fungsi rumit. Periksa baris yang ditandai. |
| Tinjau perubahan | [Bandingkan tes](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#review) · [Git](BENCH.md) | Lihat kegagalan, durasi, serta data CPU dan memori jika tersedia. Ukur revisi Git yang dipercaya dan ekspor grafik atau badge. |
| Diskusi dengan asisten coding | [Kode dan log](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#code) · [MCP](integrations/agent) · [VS Code](integrations/vscode) | Bandingkan potongan kode, periksa SQL, atau susun pertanyaan berdasarkan temuan. Baca ulang sebelum mengirim. |
| Telusuri request lambat | [Linimasa](https://rubyxbtc.github.io/spanpic/?lang=id&example=ai) · [OpenTelemetry](CLI.md) | Periksa percobaan ulang, proses paralel, dan jeda antarlayanan. Simpan laporan HTML atau grafik. |
| Periksa situs atau API | [HAR / HTTP](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#network) · [Guide](INSPECT.md) | Bandingkan rekaman jaringan browser atau kirim satu request dan periksa respons JSON. |
| Periksa biaya AI | [Pemakaian](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#usage) · [Formats](MODELS.md) | Impor log yang didukung, isi tarif, dan cek anggaran. Perkiraan bisa berbeda dari tagihan. |
| Pilih model | [Bandingkan jawaban](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#models) | Nilai dua jawaban dengan kriteria sendiri. Tempel jawaban atau kirim prompt ke layanan yang kompatibel. |

## Jalankan secara lokal

Untuk memindai folder, unduh [aplikasi desktop](DESKTOP.md). Untuk memakai alat browser, ekstrak ZIP workbench dan buka `lab.html`. Untuk CLI lengkap, gunakan Python 3.10 atau lebih baru di lingkungan virtual.

```sh
python -m pip install https://github.com/rubyxbtc/spanpic/releases/download/v0.4.0/spanpic-0.4.0-py3-none-any.whl
python -m spanpic scan . -o scan.html
python -m spanpic lab
```

Untuk proyek Python yang memakai unittest, coba langkah berikut saat mengubah kode. Ganti bagian setelah `--` dengan perintah tes yang Anda percaya. Gunakan nama file baru.

```sh
python -m spanpic test --repeat 5 -o before.json -- python -m unittest
# Ubah kode, lalu ulangi tes yang sama.
python -m spanpic test --repeat 5 -o after.json -- python -m unittest
python -m spanpic verify before.json after.json
```

Buka kedua file di **Uji perubahan**. Untuk linimasa request, rekam langkah dengan SDK atau impor trace OTLP JSON. Animasi berikut memakai data simulasi.

[![SpanPic workbench](https://rubyxbtc.github.io/spanpic/preview.gif)](https://rubyxbtc.github.io/spanpic/lab.html?lang=id)

## Rekam request

[Python](CLI.md) · [Node.js / TypeScript](sdk/js) · [Go](sdk/go) · [PHP](sdk/php) · [Rust](sdk/rust) · [Java, Kotlin, C#, Ruby](sdk/examples) · [C, C++, Swift, Dart](sdk/native)

```sh
npm install https://github.com/rubyxbtc/spanpic/releases/download/v0.4.0/spanpic-0.4.0.tgz
npx spanpic demo
```

[Panduan bahasa](sdk/README.md) menjelaskan kemampuan tiap perekam. Python dan Node menyertakan penampil laporan. Perekam lain menghasilkan JSON yang bisa dibuka di penampil yang sama.

## Sebelum membagikan hasil

Pemindaian dan pembacaan file berjalan lokal. Periksa kembali setiap temuan. Perintah pengujian berjalan dengan izin akun Anda, termasuk saat mengukur commit lama. Jalankan hanya kode tepercaya. Periksa lokasi file, prompt, dan data rahasia sebelum berbagi. Penyamaran otomatis bisa melewatkan informasi sensitif. Uji API dan permintaan model langsung mengirim data ke tujuan yang dipilih, bisa berbayar, dan mengikuti aturan CORS browser. Asisten coding bisa meneruskan hasil MCP ke penyedia model.

[MIT](LICENSE) · [Changes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Panduan Indonesia](INTEGRASI.md) · [Discussions](https://github.com/rubyxbtc/spanpic/discussions)

[Langit Tahta Widodo](https://github.com/rubyxbtc) · Pekerjaan dan kerja sama · [elangblogwp@gmail.com](mailto:elangblogwp@gmail.com)
