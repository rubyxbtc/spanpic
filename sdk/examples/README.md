# Writing a trace from another language

These small programs measure a request and a nested lookup with a monotonic clock. Replace the two waits with your own work. Each program writes one SpanPic v1 JSON file to the current directory. Existing files with the same name are replaced.

| Example | Run from this folder | Output |
| --- | --- | --- |
| Java 17+ | `java Search.java` | java.json |
| Kotlin/JVM | `kotlinc Search.kt -include-runtime -d search.jar` then `java -jar search.jar` | kotlin.json |
| C# with .NET 8 SDK | `dotnet run --project Search.csproj` | csharp.json |
| Ruby 3 | `ruby search.rb` | ruby.json |

Open the output in the [viewer](https://rubyxbtc.github.io/spanpic/) or run a command such as `spanpic view java.json -o report.html`.

These are file format examples. They only write successful runs and don't instrument your application automatically. For production code, use your language's JSON serializer, record failures in a cleanup block and keep private values out of labels. If you already export OpenTelemetry, try loading an OTLP JSON trace directly.

The first step starts at zero. Times are milliseconds relative to that start. Put parents before children, ordered by start time. A parent is either null or the zero-based index of an earlier row. The request includes its child, so adding both durations would double-count the lookup.
