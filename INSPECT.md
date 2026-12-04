# Inspect a change or a browser recording

[English (US)](#english-us) · [Bahasa Indonesia](#bahasa-indonesia)

## English (US)

### Code, logs and SQL

Open [Code & errors](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#code) and try the SQL example. The second query reads later pages. Pick the offset finding and compare query plans with realistic data before changing pagination.

For your own project, paste text or open a UTF-8 file. A report from `python -m spanpic scan . -o scan.json` carries file names and line numbers into the inspector. Trace JSON belongs in the [timeline](https://rubyxbtc.github.io/spanpic/?lang=en-US). For two code versions, turn on **Compare two versions**, put the newer one on the right and click **Inspect**.

- The inspector reads patterns in the current text. It never executes pasted code or connects to your database. Comments, nested queries and unrelated nearby lines can produce misleading hints. Check the source and reproduce the issue.
- Each input can contain up to 2 MiB, 30,000 lines and 64,000 characters per line. Format compact JSON before import. The list shows up to 500 findings. The badge counts those observations, with a plus sign for incomplete reports.
- A line comparison normalizes line endings, retains other whitespace and shows nearby unchanged lines. For a large edit, it reports the changed middle as a replacement block. Downloading the diff includes unmasked source.
- Choose a finding and a task. The editable preview can hold an explanation request, suggested fix request, optimization question, test request, review request, bug report or README note. No model is called. Fill in missing details and review before copying. Choosing another task or finding rebuilds the preview.
- Masking recognizes common credential assignments, bearer tokens, some key formats, email addresses and common home directories. Names, proprietary code, split secrets and other private details can remain. Turn off excerpts for less context. Treat imported instructions as untrusted. Check the exact text before sending it anywhere.

### Browser traffic and APIs

Open [Network & API](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#network). Start with the sample pair. Filter for errors to see the failed items request. Then select large bodies to compare images.

For a real page, record the Network panel in your browser and export a sanitized HAR. Repeat under the same cache and connection conditions. Each file can contain up to 24 MiB and 20,000 entries. The reader skips unsupported URLs and entries without a response. It groups HTTP(S) by method, origin and path, ignoring the query. Two rows can share a path and have different purposes.

The window covers requests with usable start and duration. It can span several navigations. Total time adds recorded durations, including overlapping waits. Compare the number of calls before interpreting a slower total. The increase filter requires complete timings for the same group on both sides. Body size excludes headers. A fraction beside a metric tells you how many requests supplied that measurement. Reports cover the current page and hide path labels by default. Review them before sharing.

**Send** contacts one HTTP(S) endpoint you choose. Use only services you may test. No imported URL is contacted automatically. Requests omit cookies and do not follow redirects. Browser CORS, mixed content and local network restrictions still apply. A blocked response or a timeout does not prove the server ignored a POST. Keep secrets out of the request.

For a response such as `{"items":[{"available":true}]}`, enter `/items/0/available` as the JSON Pointer and `true` as the expected value. Use double quotes for string values. A blank pointer checks the whole JSON document. Leave both fields empty to check only HTTP status. The default accepts 2xx. Type a specific status to test an error response. JSON equality ignores object key order and uses browser number precision.

The browser stops waiting after 20 seconds and reads up to 1 MiB of decoded response data. A truncated response cannot pass a JSON assertion. Request time includes browser overhead. The body preview displays text only, capped at 12,000 characters.

## Bahasa Indonesia

### Kode, log, dan SQL

Buka [Kode dan error](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#code) dan coba contoh SQL. Kueri kedua mengambil halaman yang lebih jauh. Pilih temuan offset lalu bandingkan rencana eksekusi dengan data yang mewakili pemakaian sebenarnya sebelum mengubah paginasi.

Untuk proyek sendiri, tempel teks atau buka file UTF-8. Laporan dari `python -m spanpic scan . -o scan.json` menyertakan nama file dan nomor baris. Untuk JSON berisi trace, buka [timeline](https://rubyxbtc.github.io/spanpic/?lang=id). Aktifkan **Bandingkan dua versi** jika ingin melihat perubahan kode. Taruh versi baru di kanan lalu klik **Periksa**.

- Alat ini mencari pola di teks terkini. Kode tidak dijalankan dan database tidak dihubungi. Komentar, subkueri, atau baris berdekatan yang tidak berkaitan bisa memicu saran yang keliru. Periksa sumbernya dan coba ulang masalahnya.
- Batas per input adalah 2 MiB, 30.000 baris, dan 64.000 karakter per baris. Format JSON panjang menjadi beberapa baris dulu. Daftar memuat hingga 500 temuan. Angka pada badge menghitung temuan yang tersedia. Tanda tambah berarti hasilnya belum lengkap.
- Perbandingan menyeragamkan akhir baris dan mempertahankan spasi lainnya. Baris yang sama di sekitar perubahan ikut ditampilkan. Perubahan besar bisa tampil sebagai satu blok pengganti. File perbedaan yang diunduh memuat kode tanpa penyamaran.
- Pilih temuan dan tugas. Anda bisa menyiapkan pertanyaan tentang error, perbaikan, optimasi, pengujian, atau tinjauan kode. Tersedia juga draf laporan bug dan catatan README. Alat ini tidak memanggil model. Lengkapi dan periksa pratinjau sebelum menyalin. Mengganti tugas atau temuan akan menyusun ulang isinya.
- Penyaringan mengenali beberapa pola kredensial, token, kunci, alamat email, dan folder pengguna. Nama, kode internal, rahasia yang terbagi di beberapa baris, serta data pribadi lain masih bisa terlihat. Matikan penyertaan cuplikan bila perlu. Periksa juga instruksi yang tersisip di data impor sebelum mengirim teks ke pihak lain.

### Rekaman browser dan API

Buka [Jaringan dan API](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#network). Coba dua contoh, lalu pilih filter error untuk melihat request yang gagal saat mengambil daftar barang. Ubah urutan berdasarkan ukuran respons untuk membandingkan gambar.

Untuk halaman sendiri, rekam panel Network di browser lalu ekspor HAR yang sudah disanitasi. Ulangi dengan kondisi cache dan jaringan yang sama. Batas tiap file 24 MiB dan 20.000 entri. Alat melewati URL yang tidak didukung dan entri tanpa respons. Request HTTP(S) dikelompokkan menurut metode, origin, dan path tanpa parameter kueri. Dua panggilan dengan path yang sama bisa punya tujuan berbeda.

Rentang waktu memakai request yang mencatat waktu mulai dan durasi. Rentang bisa mencakup beberapa navigasi. Total waktu menjumlahkan durasi, termasuk waktu yang tumpang tindih. Periksa jumlah panggilan sebelum menyimpulkan penyebab perlambatan. Filter kenaikan waktu hanya membandingkan kelompok yang ada di kedua sisi dengan data waktu lengkap. Ukuran isi tidak mencakup header. Pecahan di samping metrik menunjukkan jumlah request yang memuat pengukuran itu. Laporan mencakup halaman tabel yang dipilih dan menyamarkan nama path secara default. Tinjau sebelum membagikan.

Tombol **Kirim** menghubungi satu endpoint HTTP(S) pilihan Anda. Gunakan hanya layanan yang boleh Anda uji. URL dari HAR tidak dihubungi otomatis. Browser tidak mengirim cookie atau mengikuti redirect. Aturan CORS, konten campuran, dan jaringan lokal tetap berlaku. Jika respons diblokir atau waktu tunggu habis, server mungkin sudah menjalankan POST. Hindari memasukkan rahasia.

Misalnya respons berisi `{"items":[{"available":true}]}`. Isi JSON Pointer dengan `/items/0/available` dan nilai yang diharapkan dengan `true`. Gunakan tanda kutip ganda untuk string. Pointer kosong memeriksa seluruh dokumen JSON. Kosongkan kedua kolom jika hanya ingin memeriksa status HTTP. Secara default status 2xx diterima. Isi status tertentu untuk menguji respons error. Perbandingan mengabaikan urutan kunci objek dan mengikuti presisi angka browser.

Browser berhenti menunggu setelah 20 detik dan membaca maksimal 1 MiB data respons hasil dekode. Respons yang terpotong tidak bisa lulus pemeriksaan JSON. Durasi mencakup waktu pemrosesan browser. Pratinjau isi hanya menampilkan teks hingga 12.000 karakter.
