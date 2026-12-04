# Token use and model comparisons

[English (US)](#read-a-log) · [Bahasa Indonesia](#membaca-log)

## Read a log

Open [Tokens & cost](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#usage) and try the sample. Group by month, choose a project and set a spending limit. The limit covers the **filtered rows together**. For a monthly budget, set both date fields first. The token threshold counts individual rows over the limit. No alerts run after you close the tab.

To try your own data, select files or paste a table. Importing again replaces the previous data and rates. Choose up to 100 files at once, 24 MiB total, with up to 100,000 usage rows and 3,000 distinct projects or models. For large logs, start with a short session. Parsing runs in the browser.

| Format | What SpanPic reads |
| --- | --- |
| Claude Code JSONL | Assistant records with `message.usage`. Repeated message IDs are counted once, keeping the largest token total. Cache reads and writes are added to ordinary input. |
| Codex session JSONL | `event_msg` records with `payload.type = token_count`. After the first event, SpanPic takes differences between session totals. Equal totals are ignored. Decreasing counters are skipped and flagged. |
| Codex JSON events | Each `turn.completed` record with usage is counted once. Cached input is part of total input. Reasoning tokens already included in output are never added again. |
| SpanPic JSON | Each span with usage counts once. A trace title stands in for a missing project. Most trace files have no calendar date. |
| CSV, JSON rows or JSONL | Use the keys in the example below. Only nonnegative whole counts for `input` and `output` are required. Include cache reads and writes in the input total. Use decimal points for USD. |

```csv
date,project,model,input,output,cached,write,usd
2026-06-01,help,example,9000,800,4000,0,
2026-06-02,help,example,5500,900,1200,0,0.03
```

A missing date stays unknown. Date filters use UTC and exclude undated rows. For timestamps, include a time zone. If a coding log supplies a working directory, only its last folder name is used as the project. Two folders with the same name can therefore be grouped together.

Import one complete session or a set of non-overlapping sessions in chronological order. Avoid combining two formats for the same run. For the first Codex cumulative event, SpanPic uses the last call when available. Without it, the first total is assigned to the current date and model in that record. If only per-call counts exist, repeated events can inflate totals. Forked sessions, missing turns and changing log formats can affect attribution. Review the import notes before drawing conclusions. Conversation transcripts are unnecessary. Never paste credentials.

### Check the estimate

Prices are USD per million tokens. Enter the rates your provider applies to ordinary input, output, cache reads and cache writes. Enter zero only when a category is free. A blank rate for a used category leaves the estimate incomplete.

By default, SpanPic keeps recorded USD and fills missing or partial rows when a full set of rates is available. **Recalculate** applies your custom rates to rows for each edited model, including rows with recorded costs. The subtotal counts known amounts only. An asterisk marks incomplete pricing. Estimates can differ from a bill because of subscriptions, discounts, tools, storage, cache lifetimes and omitted calls. The optional text estimator uses roughly four characters per token for English prose. Check the provider's tokenizer before making a budget decision.

The JSON totals export includes group labels, filters and rates. It omits conversation text. Review names before sharing. Clear removes the imported data from this panel. Any exported files and optional activity history remain.

## Compare a pair of answers

1. Open [Compare models](https://rubyxbtc.github.io/spanpic/lab.html?lang=en-US#models). Try the sample. The faster answer fails the JSON check.
2. Clear the sample before a real run. Enter one prompt and define the expected phrases, forbidden phrases, JSON requirement or exact reference. Each unique phrase counts as one literal substring check. The case setting also applies to the trimmed reference. Syntax checks alone cannot establish factual accuracy.
3. Paste two responses, or open the connection section on each side. Enter the full Chat Completions URL (for example `https://api.openai.com/v1/chat/completions`) or [Ollama chat](https://docs.ollama.com/api/chat) URL (typically `http://localhost:11434/api/chat`). Use the exact model ID supported by that endpoint.
4. Confirm each request separately. The browser sends one user message, the model name and `stream: false`. Provider defaults control sampling. The optional Bearer key goes to the displayed endpoint. Use a limited test key with a trusted provider. A call can incur charges. Stopping the local wait may leave the remote job running.
5. Review elapsed time, token counts, estimated prices and checks. For manual results, fill measurements yourself. Leave unknown values blank. Give each response a separate human rating and write down the reason. Repeat with the same prompt and rules before relying on a timing difference.
6. **Save comparison** downloads the prompt, answers, labels, rules, scores, prices, notes and timing. This file can contain sensitive text. **Copy metrics only** leaves out prompt and response text but keeps model names. Reopening a saved comparison recomputes checks locally and never sends a request.

The direct client accepts HTTPS or HTTP on loopback. It rejects embedded credentials, query parameters, fragments and redirects. Keys clear on send and destination edits. Endpoint and key fields are excluded from exports. Only enter credentials in the key field. A browser or provider may block requests because of CORS or local network settings. In that case run the prompt in your usual client and paste the results here. Keep browser protections enabled. Text replies only, 90-second wait, maximum response body 2 MiB. The panel does not execute model output.

---

## Membaca log

Buka [Token dan biaya](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#usage), lalu coba data simulasi. Kelompokkan per bulan atau pilih proyek tertentu. Batas biaya berlaku untuk **seluruh baris hasil filter**. Untuk anggaran bulanan, tentukan tanggal awal dan akhir. Batas token menandai baris yang melebihi ambang. Setelah tab ditutup, tidak ada pemantauan di latar belakang.

Pilih beberapa file sekaligus atau tempel tabel seperti [contoh CSV di atas](#read-a-log). Impor berikutnya mengganti data dan tarif sebelumnya. Batas per impor adalah 100 file, total 24 MiB, 100.000 baris pemakaian, serta 3.000 proyek atau model unik. Browser memproses file secara lokal. Mulai dari sesi pendek jika log Anda besar.

- **Claude Code** membaca JSONL asisten dengan `message.usage`. Jika ID pesan berulang, hanya catatan dengan jumlah token terbesar yang dihitung. Token baca dan tulis cache ditambahkan ke input biasa.
- **Codex** membaca `event_msg` bertipe `token_count`. Setelah catatan pertama, SpanPic menghitung selisih total pemakaian tiap sesi. Total yang sama akan dilewati. Jika penghitung menurun, ada peringatan. Pada catatan pertama, SpanPic memakai pemakaian panggilan terakhir bila ada. Jika tidak tersedia, total awal masuk ke tanggal dan model pada catatan tersebut. Format `turn.completed` juga didukung. Token penalaran yang sudah termasuk dalam output tidak dihitung lagi.
- **SpanPic JSON** menghitung setiap langkah yang mencatat pemakaian. Jika nama proyek kosong, judul rekaman dipakai. Banyak rekaman tidak memiliki tanggal.
- **CSV, JSON, JSONL** memerlukan `input` dan `output` dalam bentuk bilangan bulat nonnegatif. Jumlah input sudah mencakup `cached` dan `write`. Gunakan titik untuk desimal USD.

Impor sesi lengkap secara berurutan. Hindari dua ekspor berbeda untuk proses yang sama. Jika log hanya memuat hitungan per panggilan, catatan berulang bisa ikut terhitung. Sesi bercabang, catatan yang hilang, atau perubahan format log bisa memengaruhi hasil. Periksa catatan impor. Filter tanggal memakai UTC dan mengecualikan baris tanpa tanggal. Nama proyek diambil dari folder terakhir jika tersedia. Dua folder bernama sama bisa tergabung.

### Membaca perkiraan biaya

Isi tarif USD per sejuta token untuk input biasa, output, baca cache, dan tulis cache. Isi nol jika gratis. Jika tarif yang dibutuhkan kosong, perhitungan belum lengkap.

Secara default, SpanPic mempertahankan biaya yang sudah tercatat. Baris kosong atau parsial dihitung ulang bila tarif lengkap tersedia. Opsi **Hitung ulang** juga mengganti biaya tercatat untuk model yang tarifnya Anda edit. Tanda bintang berarti subtotal hanya mencakup biaya yang diketahui. Tagihan sebenarnya bisa berbeda karena biaya langganan, diskon, masa cache, alat tambahan, dan panggilan yang tidak tercatat. Perkiraan panjang prompt memakai patokan kasar empat karakter per token untuk prosa Inggris. Untuk angka yang lebih tepat, gunakan tokenizer model Anda.

Ekspor total memuat nama grup, filter, dan tarif. Isi percakapan tidak ikut diekspor. Periksa nama sebelum membagikan. Tombol Bersihkan menghapus data di panel. File hasil unduhan dan riwayat aktivitas opsional tetap ada.

## Membandingkan jawaban

1. Buka [Bandingkan model](https://rubyxbtc.github.io/spanpic/lab.html?lang=id#models). Pada simulasi, jawaban yang lebih cepat gagal memenuhi syarat JSON.
2. Bersihkan contoh sebelum memakai data asli. Isi satu prompt dan tentukan frasa wajib, frasa yang harus dihindari, syarat JSON, atau jawaban acuan. Tiap frasa unik dihitung satu kali. Opsi huruf besar dan kecil juga berlaku untuk jawaban acuan. Pemeriksaan sintaks belum menjamin jawaban benar.
3. Tempel dua jawaban atau buka bagian koneksi di tiap sisi. Masukkan URL lengkap Chat Completions atau Ollama, misalnya `http://localhost:11434/api/chat`. Isi nama model yang tersedia di tujuan itu.
4. Konfirmasi tiap pengiriman. Browser mengirim satu pesan pengguna, nama model, dan `stream: false`. Pengaturan lain mengikuti penyedia. Jika diisi, kunci Bearer ikut dikirim ke alamat yang ditampilkan. Gunakan kunci uji terbatas dan penyedia tepercaya. Biaya bisa tetap berjalan meski Anda berhenti menunggu.
5. Bandingkan waktu, token, perkiraan biaya, dan hasil pemeriksaan. Jika menempel jawaban, isi hasil pengukuran secara manual. Kosongkan angka yang tidak diketahui. Beri nilai dan alasan untuk tiap jawaban. Ulangi dengan prompt dan kriteria yang sama.
6. **Simpan perbandingan** mengunduh prompt, jawaban, label, kriteria, nilai, tarif, catatan, dan waktu. Periksa dulu sebelum membagikan. **Salin metrik saja** menyertakan nama model tanpa isi prompt dan jawaban. Membuka ulang file hanya menghitung ulang kriteria secara lokal.

Koneksi langsung memerlukan HTTPS atau HTTP pada loopback. Kredensial di URL, parameter kueri, fragmen, dan pengalihan ditolak. Kolom kunci dikosongkan saat Anda mengirim atau mengubah tujuan. Kolom URL dan kunci tidak disertakan dalam ekspor. Masukkan kunci hanya di kolom khusus. Jika CORS atau kebijakan jaringan memblokir koneksi, jalankan prompt di aplikasi yang biasa Anda pakai lalu tempel hasilnya. Biarkan perlindungan browser tetap aktif. Hanya jawaban teks yang didukung. Batas tunggu 90 detik dan ukuran respons maksimal 2 MiB. Panel tidak menjalankan kode dari jawaban model.
