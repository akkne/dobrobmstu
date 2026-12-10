using System.Diagnostics.Metrics;

namespace News.Application;

public sealed class NewsMetrics : IDisposable
{
    private readonly Meter _meter = new("Portal.News");
    private readonly Counter<long> _publications;
    private readonly Counter<long> _errors;
    private readonly Counter<long> _uploads;
    private readonly Counter<long> _uploadBytes;
    private readonly Counter<long> _cleanupFailures;
    private readonly Counter<long> _cache;
    private long _pending;

    public NewsMetrics()
    {
        _publications = _meter.CreateCounter<long>("portal.news.publications", "{publication}");
        _errors = _meter.CreateCounter<long>("portal.news.request.errors", "{request}");
        _uploads = _meter.CreateCounter<long>("portal.news.media.uploads", "{upload}");
        _uploadBytes = _meter.CreateCounter<long>("portal.news.media.upload.bytes", "By");
        _cleanupFailures = _meter.CreateCounter<long>("portal.news.media.cleanup.failures", "{attempt}");
        _cache = _meter.CreateCounter<long>("portal.news.media.cache.reads", "{lookup}");
        _meter.CreateObservableGauge("portal.news.media.cleanup.pending", () => Interlocked.Read(ref _pending), "{job}");
    }

    public void RecordPublication() => _publications.Add(1);

    public void RecordError(string code) =>
        _errors.Add(1, new KeyValuePair<string, object?>("error_code", code));

    public void RecordUpload(long bytes)
    {
        _uploads.Add(1);
        _uploadBytes.Add(bytes);
    }

    public void RecordCleanupFailure() => _cleanupFailures.Add(1);
    public void SetPending(long count) => Interlocked.Exchange(ref _pending, count);
    public void RecordCacheRead(string outcome) =>
        _cache.Add(1, new KeyValuePair<string, object?>("outcome", outcome));

    public void Dispose() => _meter.Dispose();
}
