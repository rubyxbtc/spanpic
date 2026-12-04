# Java, Kotlin/JVM, C# and Ruby

Copy the recorder file into your project. The companion programs exercise the same request in each language. They catch a simulated lookup error, retry against a backup, and log token usage on a separate model call. Costs are examples. Every output replaces the file of the same name.

| Language | Reusable source | Example | Concurrency |
| --- | --- | --- | --- |
| Java 17+ | [SpanPic.java](SpanPic.java), package `spanpic` | [Search.java](Search.java) | One thread per recorder |
| Kotlin/JVM | Same Java class, pass `"Kotlin"` as the third constructor argument | [Search.kt](Search.kt) | Synchronous callbacks |
| .NET 8 | [SpanPic.cs](SpanPic.cs), namespace `SpanPic` | [Search.cs](Search.cs) | `Span` for synchronous callbacks and `SpanAsync` for awaited tasks |
| Ruby 3 | [spanpic.rb](spanpic.rb) | [search.rb](search.rb) | One fiber per recorder |

Run from this directory. Choose the commands for your runtime.

```sh
javac --release 17 -encoding UTF-8 -d classes SpanPic.java Search.java
java -cp classes Search

# Kotlin also needs the compiled Java recorder from the first command.
kotlinc -cp classes Search.kt -include-runtime -d search.jar
java -cp classes:search.jar SearchKt

dotnet run --project Search.csproj
ruby search.rb
```

On Windows use `-cp "classes;search.jar"` in the Kotlin command. Open `java.json`, `kotlin.json`, `csharp.json` or `ruby.json` in the [viewer](https://rubyxbtc.github.io/spanpic/).

A span times its callback and propagates exceptions. Catch expected failures outside the child callback to let the parent succeed. In Ruby, a nonlocal exit from a block also marks the step as failed. In C#, await every child task before the parent returns. For Java futures, Kotlin coroutines or lazy enumerators, a synchronous callback only measures the work done before it returns.

Call `usage` (`Usage` in C#) once inside the model step. Supply the model name, input and output token counts and the total price in USD. Pass null or nil if you lack pricing. An explicit zero means the call was free. The recorder stores these numbers and the labels you choose. Exception messages stay out of the trace.

## Bahasa Indonesia

Salin berkas perekam pada tabel ke proyek Anda. Contoh di setiap bahasa menangani kegagalan pencarian, mencoba sumber cadangan, lalu mencatat token untuk satu panggilan model. Semua angka biaya hanya contoh. Jalankan perintah sesuai bahasa dari folder ini dan buka JSON di [dashboard](https://rubyxbtc.github.io/spanpic/?lang=id). Berkas lama dengan nama yang sama akan tertimpa.

Buat satu perekam per request. Tangani exception di luar langkah yang gagal agar langkah induk tetap bisa selesai. Untuk Java dan Kotlin gunakan callback sinkron. Di C# gunakan `SpanAsync` dan tunggu semua tugas anak. Di Ruby pisahkan perekam untuk tiap fiber.

Panggil `usage` atau `Usage` satu kali di langkah yang ditagih. Sertakan nama model, token masuk, token keluar, dan biaya total dalam USD. Gunakan null atau nil jika biaya belum diketahui. Angka nol berarti gratis.
