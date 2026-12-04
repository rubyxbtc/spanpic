#nullable enable
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SpanPic;

public sealed class Trace
{
    private readonly string title, service;
    private readonly Stopwatch clock = new();
    private readonly List<Step> steps = new();
    private readonly AsyncLocal<int?> active = new();
    private int open;

    private sealed class Step
    {
        public required string name { get; init; }
        public required string service { get; init; }
        public int? parent { get; init; }
        public double start { get; init; }
        public double duration { get; set; }
        public bool failed { get; set; } = true;
        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
        public string? model { get; set; }
        [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
        public object? usage { get; set; }
        internal bool finished;
    }

    private static string Label(string value)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value);
        int count = 0;
        foreach (var _ in value.EnumerateRunes())
            if (++count > 160) throw new ArgumentException("Label exceeds 160 characters");
        return value;
    }

    public Trace(string title, string service)
    {
        this.title = Label(title);
        this.service = Label(service);
    }

    private Step Begin(string name)
    {
        lock (steps)
        {
            if (steps.Count >= 50_000) throw new InvalidOperationException("Trace is full");
            var parent = active.Value;
            if (parent is int i && steps[i].finished)
                throw new InvalidOperationException("Await child tasks before leaving their parent");
            var step = new Step {
                name = Label(name), service = service, parent = parent,
                start = clock.Elapsed.TotalMilliseconds
            };
            if (!clock.IsRunning) clock.Start();
            active.Value = steps.Count;
            steps.Add(step);
            open++;
            return step;
        }
    }

    private void Finish(Step step)
    {
        lock (steps)
        {
            step.duration = clock.Elapsed.TotalMilliseconds - step.start;
            step.finished = true;
            active.Value = step.parent;
            open--;
        }
    }

    public T Span<T>(string name, Func<T> work)
    {
        var step = Begin(name);
        try
        {
            T result = work();
            step.failed = false;
            return result;
        }
        finally { Finish(step); }
    }

    public async Task<T> SpanAsync<T>(string name, Func<Task<T>> work)
    {
        var step = Begin(name);
        try
        {
            T result = await work().ConfigureAwait(false);
            step.failed = false;
            return result;
        }
        finally { Finish(step); }
    }

    public void Usage(string model, long input, long output, double? usd = null)
    {
        if (input is < 0 or > 1_000_000_000_000 || output is < 0 or > 1_000_000_000_000
            || (usd is double cost && (!double.IsFinite(cost) || cost < 0 || cost > 1e290)))
            throw new ArgumentException("Invalid token count or cost");
        lock (steps)
        {
            if (active.Value is not int i || steps[i].finished)
                throw new InvalidOperationException("Call Usage inside a span");
            var step = steps[i];
            if (step.usage != null) throw new InvalidOperationException("Use one span per model call");
            step.model = Label(model);
            step.usage = new { input, output, usd = usd ?? 0, unpriced = usd.HasValue ? 0 : 1 };
        }
    }

    public string Json()
    {
        lock (steps)
        {
            if (open != 0 || steps.Count == 0) throw new InvalidOperationException("Finish recording first");
            // Parent must be present even on root spans. Omit only optional model fields.
            return JsonSerializer.Serialize(new { version = 1, title, language = "C#", spans = steps });
        }
    }

    public void Save(string path) => File.WriteAllText(path, Json() + "\n");
}
