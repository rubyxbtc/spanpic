# Swift, Dart, C and C++

Each example times a request, catches a simulated lookup failure and records a model call. Replace the waits and token numbers with actual measurements. Open the resulting JSON in the [viewer](https://rubyxbtc.github.io/spanpic/). Run the examples from this directory in a clean checkout. Existing output files will be overwritten.

### Swift

Add [SpanPic.swift](SpanPic.swift) to your target. Each instance measures synchronous work on one thread. A throwing callback marks the step as failed and propagates the error. Run the standalone [example](main.swift) from this folder.

```sh
swiftc SpanPic.swift main.swift -o search-swift
./search-swift
```

Use `try trace.json()` for report bytes or `try trace.save(url)` to write them. In a sandboxed app, choose a writable location. A callback that launches a task and returns measures only the launch.

### Dart and Flutter

Copy [spanpic.dart](spanpic.dart) into `lib/`. It uses the Dart standard library and has no dependency on Flutter widgets or file access. The [CLI sample](search.dart) writes `dart.json`. Run it with `dart search.dart`.

A span returns a Future. Await all children before returning from their parent. Concurrent Futures in the same isolate inherit their parent through Dart zones. Use a separate recorder per isolate.

For a Flutter screen, wrap your existing data loader. Let the app decide where to save or share the JSON. This example uses Flutter's clipboard after the user requests an export. Review labels first.

```dart
import 'package:flutter/services.dart';
import 'spanpic.dart';

final trace = SpanPic('Catalog screen', 'mobile');

Future<T> measureLoad<T>(Future<T> Function() load) {
  return trace.span('Fetch catalog', load);
}

Future<void> copyReport() {
  return Clipboard.setData(ClipboardData(text: trace.json()));
}
```

This times the loader. Measuring frame rendering requires separate Flutter instrumentation.

### C11 and C++17

Include [spanpic.h](spanpic.h) on a POSIX platform with `clock_gettime(CLOCK_MONOTONIC, ...)`. Define `_POSIX_C_SOURCE=200809L` before system headers in C. For automatic scope timing in C++, include [spanpic.hpp](spanpic.hpp) alongside the C header.

```sh
cc -std=c11 search.c -o search-c
./search-c > c.json
c++ -std=c++17 search.cpp -o search-cpp
./search-cpp > cpp.json
```

- Allocate a trace and a row buffer per thread. Pass the capacity to `sp_init`. Allocate large buffers on the heap. Labels are copied and limited to 160 UTF-8 bytes.
- Check each return value. End each successful `sp_begin` with `sp_end` in reverse order. Pass a nonzero failure flag on error. A C++ `spanpic::Scope` closes on destruction and marks unwinding exceptions. Call `fail()` for errors returned as status codes.
- Record one call per step with `sp_usage`. Its final argument is the **total in millionths of a US dollar**, or -1 for unknown. Swift and Dart take the total directly in USD.
- After the last step, use `sp_write(&trace, stream, 0)` for SpanPic JSON or `sp_write(&trace, stream, 1)` for Chrome Trace Event JSON. Check the final flush or close as well. The C++ sample writes both. Load `events.json` into a compatible profiler such as Perfetto to inspect the timed scopes on one track. Events contain timings and failure flags. Keep `cpp.json` for the usage details.

## Bahasa Indonesia

Jalankan contoh sesuai bahasa dari folder ini, lalu seret hasil JSON ke [dashboard](https://rubyxbtc.github.io/spanpic/?lang=id). Setiap contoh menyimulasikan pencarian yang gagal, percobaan ulang, dan satu panggilan model. Ganti jeda dan angka biaya sesuai aplikasi Anda.

- **Swift** — Tambahkan `SpanPic.swift` ke target aplikasi. Ukur pekerjaan sinkron pada satu thread. Simpan hasil di lokasi yang boleh ditulis aplikasi.
- **Dart dan Flutter** — Salin `spanpic.dart` ke `lib/`. Gunakan `await` untuk menunggu seluruh pekerjaan anak. Pisahkan perekam untuk setiap isolate. Contoh Flutter di atas menyalin JSON ke clipboard saat pengguna ingin mengekspor hasil. Waktu pemuatan data dan waktu render layar perlu diukur terpisah.
- **C dan C++** — Siapkan penampung langkah per thread di sistem POSIX. Periksa hasil tiap pemanggilan. Akhiri langkah dari yang paling dalam. C++ bisa memakai `Scope` agar langkah ditutup saat keluar dari blok. Buka `cpp.json` di SpanPic atau `events.json` di Perfetto.
- **Biaya** — Untuk Swift dan Dart masukkan biaya total dalam USD atau biarkan kosong jika belum tahu. Untuk C dan C++ gunakan satuan sepersejuta dolar. Misalnya, $0,004 ditulis 4000. Gunakan -1 jika biayanya belum diketahui.
