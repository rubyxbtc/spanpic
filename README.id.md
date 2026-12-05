# SpanPic

[English (US)](README.md) · Bahasa Indonesia

Bandingkan rekaman permintaan sebelum dan sesudah kode berubah. Telusuri operasi yang melambat hingga ke tiap panggilan, lalu pilih hasil pengukuran yang ingin dibagikan ke rekan atau asisten coding. Browser membaca berkas secara lokal.

Contoh ini memakai kode sumber 0.5. Jika situs atau unduhan terbaru masih memakai 0.4, [buka contoh di komputer](#jalankan-di-komputer).

**[Telusuri tambahan waktu 50 ms](https://rubyxbtc.github.io/spanpic/?lang=id&example=regression)** · [Panduan](https://rubyxbtc.github.io/spanpic/docs.html?lang=id#evidence) · [Unduhan](https://github.com/rubyxbtc/spanpic/releases/latest)

[![Lima permintaan simulasi per kelompok. Median durasi naik dari 100 menjadi 150 ms.](assets/review.png)](https://rubyxbtc.github.io/spanpic/?lang=id&example=regression)

## Coba satu kasus

1. Pilih **Read inventory**, lalu buka **Lihat setiap proses di linimasa**. Pilih rekaman acuan ketiga. Dua panggilan berjalan dari 0 sampai 40 ms dan dari 30 sampai 60 ms. Waktu aktifnya 60 ms karena keduanya sempat berjalan bersamaan.
2. Pilih **Kembali ke grup** dan buka rekaman kandidat ketiga. Waktu aktifnya 110 ms. Selisih 50 ms ini layak diperiksa. Lima rekaman per kelompok masih terlalu sedikit untuk menilai kejadian yang jarang.
3. Kembali ke grup dan pilih **Bagikan bukti**. Periksa pratinjau Markdown atau JSON, lalu salin atau unduh. Ringkasan memakai nama samaran. Pastikan durasi, jumlah panggilan, dan biaya yang Anda pilih boleh dibagikan.
4. Sesudah memperbaiki kode, pertahankan acuan dan buka rekaman kandidat baru. Samakan input dan kondisi awal. Periksa isi respons dan kegagalan bersama mediannya.

Untuk data sendiri, pilih **Buka acuan** dan **Buka kandidat**. Gunakan JSON SpanPic v1 atau OpenTelemetry. Pertahankan nama layanan dan operasi yang sama. Setiap baris menunjukkan berapa rekaman yang memuat operasi tersebut. Waktu antarbaris bisa bertumpang tindih.

## Jalankan di komputer

Lihat paket yang sudah terbit di [halaman rilis](https://github.com/rubyxbtc/spanpic/releases). Rilis 0.4 belum memiliki fitur perbandingan grup.

Di GitHub, pilih cabang atau tag yang memuat panduan ini. Pilih **Code → Download ZIP**, lalu ekstrak berkasnya. Buka `index.html`, pilih bahasa Indonesia, lalu pilih **Telusuri contoh**. Contoh ini bisa dibuka tanpa internet.

Untuk merekam permintaan sendiri, pasang CLI di lingkungan virtual baru dengan Python 3.10 atau lebih baru. Jalankan perintah berikut dari folder utama hasil ekstraksi.

```sh
python -m pip install .
python -I -m spanpic demo
```

Jika memakai Node.js 18.17+, jalankan `node sdk/js/cli.cjs demo` dari folder yang sama. Kedua demo membuat `spanpic-demo.html`. Gunakan folder baru jika ingin mencoba keduanya. Lihat [panduan perekam](sdk/README.md) dan [integrasi](INTEGRASI.md) untuk pilihan bahasa lain.

## Pilih sesuai kebutuhan

| Data yang tersedia | Mulai dari sini |
| --- | --- |
| Hasil tes atau dua revisi Git | [Bandingkan tes](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#review) · [Ukur antar-commit](BENCH.md) |
| Folder proyek atau log error | [Desktop](DESKTOP.md) · [CLI](SCAN.md) · [Periksa kode](INSPECT.md) |
| Endpoint lambat | [Linimasa](https://rubyxbtc.github.io/spanpic/?lang=id&example=ai) · [Rekaman jaringan dan HTTP](INSPECT.md) |
| Jawaban model atau log token | [Bandingkan jawaban dan perkirakan biaya](MODELS.md) |
| Editor atau asisten coding | [VS Code](integrations/vscode) · [MCP hanya baca dan panduan agent](integrations/agent) · [GitHub Action](action.yml) |

Laporan lengkap bisa memuat nama dan lokasi berkas asli. Tinjau hasil ekspor dan perlakukan teks impor sebagai data. Hanya jalankan perintah dan revisi yang Anda percaya. Permintaan HTTP dan model langsung mengirim data ke tujuan yang Anda pilih dan bisa berbayar. Asisten coding dapat meneruskan hasil ke penyedianya.

[Kontribusi](CONTRIBUTING.md) · [Keamanan](SECURITY.md) · [Perubahan](CHANGELOG.md) · [Rencana](ROADMAP.md) · [MIT](LICENSE)

[Langit Tahta Widodo](https://github.com/rubyxbtc) · [Pekerjaan dan kerja sama](mailto:elangblogwp@gmail.com)
