namespace News.Application;

public interface IMediaObjects
{
    Task PutAsync(string key, UploadFile file, CancellationToken ct);
    Task DeleteAsync(string key, CancellationToken ct);
    Task<Uri> SignReadAsync(string key, CancellationToken ct);
    Task ProbeAsync(CancellationToken ct);
}
