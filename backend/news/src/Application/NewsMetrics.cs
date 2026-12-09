using System.Diagnostics.Metrics;

namespace News.Application;

public sealed class NewsMetrics : IDisposable
{
    private readonly Meter _meter = new("Portal.News");
    private readonly Counter<long> _publications;
    private readonly Counter<long> _errors;

    public NewsMetrics()
    {
        _publications = _meter.CreateCounter<long>("portal.news.publications", "{publication}");
        _errors = _meter.CreateCounter<long>("portal.news.request.errors", "{request}");
    }

    public void RecordPublication() => _publications.Add(1);

    public void RecordError(string code) =>
        _errors.Add(1, new KeyValuePair<string, object?>("error_code", code));

    public void Dispose() => _meter.Dispose();
}
