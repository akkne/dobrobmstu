using System.Diagnostics.Metrics;

namespace AiContext.Search;

public sealed class IndexMetrics : IDisposable
{
    private readonly Meter _meter = new("AiContext.Index");
    private readonly Counter<long> _attempts;
    private readonly Histogram<double> _duration;
    public IndexMetrics()
    {
        _attempts = _meter.CreateCounter<long>("ai_context_index_attempts");
        _duration = _meter.CreateHistogram<double>("ai_context_index_duration", "s");
    }
    public void Observe(bool success, TimeSpan duration)
    {
        var tag = new KeyValuePair<string, object?>("outcome", success ? "success" : "error");
        _attempts.Add(1, tag);
        _duration.Record(duration.TotalSeconds, tag);
    }
    public void Dispose() => _meter.Dispose();
}
