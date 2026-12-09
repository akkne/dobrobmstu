namespace AcademicDirectory.Infrastructure;

public interface IEventTransport
{
    Task SendAsync(string key, string json, CancellationToken ct);
}
