using SpanPic;

var trace = new Trace("Search", "catalog");
string answer = await trace.SpanAsync("Request", async () =>
{
    try
    {
        trace.Span<string>("Read index", () => throw new IOException("simulated timeout"));
    }
    catch (IOException)
    {
        await trace.SpanAsync("Read backup", async () => { await Task.Delay(12); return true; });
    }
    return trace.Span("Answer \"café\"", () =>
    {
        trace.Usage("sample", 120, 30, 0.004);
        return "Found";
    });
});
if (answer != "Found") throw new Exception("Lost callback result");
trace.Save("csharp.json");
