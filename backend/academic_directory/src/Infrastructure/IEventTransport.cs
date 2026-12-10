namespace AcademicDirectory.Infrastructure;

public interface IEventTransport
{
    Task SendAsync(string topic, string key, string json, CancellationToken ct);
}
