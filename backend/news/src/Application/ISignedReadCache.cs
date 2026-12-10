namespace News.Application;

public interface ISignedReadCache
{
    Task<Uri?> ReadAsync(string key, CancellationToken ct);
    Task StoreAsync(string key, Uri url, CancellationToken ct);
}
