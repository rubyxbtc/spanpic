using System.Diagnostics;
using System.Text.Json;

var clock = Stopwatch.StartNew();
await Task.Delay(4); // Read preferences.
var lookup = clock.Elapsed.TotalMilliseconds;
await Task.Delay(12); // Query the index.
var end = clock.Elapsed.TotalMilliseconds;

var spans = new object[]
{
    new { name = "Request", service = "catalog", parent = (int?)null, failed = false,
          start = 0, duration = end },
    new { name = "Read index", service = "catalog", parent = 0, failed = false,
          start = lookup, duration = end - lookup }
};
var report = new { version = 1, title = "Search", language = "C#", spans };
File.WriteAllText("csharp.json", JsonSerializer.Serialize(report) + Environment.NewLine);
