# Record a request · Rekam satu request

[English](#english) · [Bahasa Indonesia](#bahasa-indonesia) · [Commands / Perintah](#examples)

## English

Pick the language that runs your code. Python and Node include a CLI and can write offline HTML directly. The other recorders write SpanPic v1 JSON. Drop a file into the [viewer](https://rubyxbtc.github.io/spanpic/) or open the repository’s `index.html` locally. You can compare traces from two different runtimes.

Use a new recorder per request. Time the part you want to understand, including any wait for its result. Keep names stable across runs. When you catch an exception and retry, put each attempt in its own step so both remain visible. The smaller recorders accept the provider's token counts and total USD charge once per step. Leave an unknown price unset.

These are source integrations. The clocks start at zero independently. For a request that crosses service boundaries, propagate trace context and import an OpenTelemetry trace in OTLP JSON instead.

## Bahasa Indonesia

Pilih bahasa yang menjalankan kode Anda. Python dan Node menyertakan CLI dan bisa langsung membuat laporan HTML. Perekam lain menghasilkan JSON SpanPic v1. Seret hasilnya ke [dashboard](https://rubyxbtc.github.io/spanpic/?lang=id) atau buka `index.html` dari repo di komputer. Dua rekaman dari bahasa berbeda tetap bisa dibandingkan.

Gunakan perekam baru untuk setiap request. Ukur sampai hasilnya diterima dan pakai nama langkah yang konsisten. Kalau ada percobaan ulang, rekam tiap percobaan secara terpisah agar kegagalan pertama tetap terlihat. Untuk panggilan model, masukkan jumlah token dan total biaya dalam USD. Kosongkan tarif jika belum tahu biayanya.

Setiap rekaman lokal punya titik awal sendiri. Untuk mengikuti satu request yang melewati beberapa layanan, teruskan konteks trace dan impor hasil OpenTelemetry dalam format OTLP JSON. Lihat juga [panduan integrasi](../INTEGRASI.md).

## Examples

Run a row from the repository root in a fresh checkout. Output files may be overwritten. Replace simulated waits, failures and sample charges with your own calls.

Jalankan satu baris dari folder utama repo. Berkas lama bisa tertimpa. Ganti jeda, kegagalan, dan biaya simulasi dengan pengukuran aplikasi Anda.

| Runtime | Command / Perintah | Output |
| --- | --- | --- |
| [Python 3.10+](../CLI.md) | `python example_async.py` | `search.json` |
| [Node.js 18.17+ · JS / TS](js/README.md) | `node sdk/js/example.mjs` | `before.json`, `after.json` |
| [Go 1.20+](go/README.md) | `(cd sdk/go && go run example.go)` | `sdk/go/go.json` |
| [PHP 8+, 64-bit](php/README.md) | `php sdk/php/example.php` | `php.json` |
| [Rust](rust/README.md) | `(cd sdk/rust && cargo run --locked --example search)` | `sdk/rust/rust.json` |
| [Java 17+](examples/README.md) | `javac -encoding UTF-8 -d classes sdk/examples/SpanPic.java sdk/examples/Search.java && java -cp classes Search` | `java.json` |
| [Kotlin/JVM](examples/README.md) | `javac -d classes sdk/examples/SpanPic.java && kotlinc -cp classes sdk/examples/Search.kt -include-runtime -d search.jar && java -cp classes:search.jar SearchKt` | `kotlin.json` |
| [C# · .NET 8 SDK](examples/README.md) | `dotnet run --project sdk/examples/Search.csproj` | `csharp.json` |
| [Ruby 3](examples/README.md) | `ruby sdk/examples/search.rb` | `ruby.json` |
| [Swift](native/README.md) | `swiftc sdk/native/SpanPic.swift sdk/native/main.swift -o search-swift && ./search-swift` | `swift.json` |
| [Dart 3 / Flutter](native/README.md) | `dart sdk/native/search.dart` | `dart.json` |
| [C11 · POSIX](native/README.md) | `cc -std=c11 sdk/native/search.c -o search-c && ./search-c > c.json` | `c.json` |
| [C++17 · POSIX](native/README.md) | `c++ -std=c++17 sdk/native/search.cpp -o search-cpp && ./search-cpp > cpp.json` | `cpp.json`, `events.json` |

Commands use POSIX shell syntax. In PowerShell, enter the Go or Rust directory before running the command. For Kotlin on Windows use `-cp "classes;search.jar"`.

Di PowerShell, masuk dulu ke folder Go atau Rust lalu jalankan perintahnya. Untuk Kotlin di Windows, gunakan `-cp "classes;search.jar"`.

### HTML

With the Python CLI installed, substitute any JSON path from the table. The second command compares two Node runs.

Jika CLI Python sudah terpasang, ganti jalur JSON di bawah sesuai tabel. Perintah kedua membandingkan dua hasil dari Node.

```sh
spanpic view search.json -o report.html
spanpic compare before.json after.json -o review.html
```

Check labels, paths and billing details before sharing. Periksa nama langkah, lokasi berkas, dan rincian biaya sebelum membagikan laporan.
