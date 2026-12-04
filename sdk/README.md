# Record a request · Rekam satu request

[English](#english) · [Bahasa Indonesia](#bahasa-indonesia) · [Commands / Perintah](#examples) · [Agent & VS Code](../INTEGRASI.md)

## English

Pick a recorder for the code you own. Each one writes a SpanPic v1 JSON file. Open it in the [viewer](https://rubyxbtc.github.io/spanpic/) or open `index.html` from a checkout and drop the file there. You only need Python if you choose the Python tools.

| Runtime | What you can use |
| --- | --- |
| [Python 3.10+](../CLI.md) | Sync and async spans, [async example](../example_async.py), [FastAPI middleware](../example_fastapi.py), reports and CLI |
| [JavaScript and TypeScript](js/README.md) | Node 18.17+, ESM and CommonJS, types, Express, Next.js on Node, reports and CLI |
| [Go 1.20+](go/README.md) | Pass context to child calls, including goroutines |
| [PHP 8+, 64-bit](php/README.md) | Synchronous callbacks and [sample Laravel middleware](php/TraceRequest.php) |
| [Rust](rust/README.md) | Synchronous closures, local Cargo dependency |
| [Java, Kotlin, C#, Ruby](examples/README.md) | Runnable examples of the file format. These cover successful calls only |

Already tracing across services? Keep propagating the trace context and export OTLP/HTTP JSON. The viewer and Python CLI can read it directly. Independent local recordings have separate clocks.

## Bahasa Indonesia

Pilih perekam sesuai bahasa aplikasi. Semua contoh menghasilkan JSON yang bisa dibuka di [penampil](https://rubyxbtc.github.io/spanpic/) atau lewat `index.html` di komputer. Untuk melihat hasilnya, cukup seret berkas ke halaman itu.

Python dan Node bisa langsung membuat laporan HTML. Go memakai context untuk mengikuti panggilan paralel. PHP dan Rust merekam kode sinkron. Untuk Java, Kotlin, C#, dan Ruby, tersedia contoh penulisan JSON yang bisa disalin dan dikembangkan sendiri. Jika satu request melewati beberapa layanan, teruskan konteks OpenTelemetry dan ekspor OTLP/HTTP JSON agar urutannya bisa dilacak.

Lihat [panduan integrasi](../INTEGRASI.md) untuk pemasangan, VS Code, dan cara meminta asisten membaca hasil pengukuran.

## Examples

Run one row from the **repository root** in a fresh checkout. Some examples replace existing files. The waits simulate work. Replace them with your own calls.

Jalankan satu baris dari **folder utama repo** yang masih bersih. Beberapa contoh menimpa berkas lama. Ganti jeda simulasi dengan fungsi aplikasi Anda.

| Runtime | Command / Perintah | JSON |
| --- | --- | --- |
| Python | `python example_async.py` | `search.json` |
| Node | `node sdk/js/example.mjs` | `before.json`, `after.json` |
| Go | `(cd sdk/go && go run example.go)` | `sdk/go/go.json` |
| PHP | `php sdk/php/example.php` | `php.json` |
| Rust | `(cd sdk/rust && cargo run --locked --example search)` | `sdk/rust/rust.json` |
| Java 17+ | `java sdk/examples/Search.java` | `java.json` |
| Kotlin/JVM | `kotlinc sdk/examples/Search.kt -include-runtime -d search.jar && java -jar search.jar` | `kotlin.json` |
| .NET 8 SDK | `dotnet run --project sdk/examples/Search.csproj` | `csharp.json` |
| Ruby 3 | `ruby sdk/examples/search.rb` | `ruby.json` |

For Go and Rust the parentheses use POSIX shell syntax. In PowerShell, change into the SDK folder first and run the command after `&&`.

Di PowerShell, masuk dulu ke folder SDK Go atau Rust, lalu jalankan perintah setelah `&&`.

### HTML

From the repository root, use Python 3.10+ to render any one file. Substitute the path from the table. The second command compares the two Node recordings.

Dari folder utama repo, ganti `search.json` dengan salah satu jalur di tabel. Perintah kedua membandingkan dua hasil contoh Node.

```sh
python -m spanpic view search.json -o report.html
python -m spanpic compare before.json after.json -o review.html
```

Keep labels short and check reports for private data before sharing. Periksa nama langkah, layanan, dan model sebelum membagikan laporan.
