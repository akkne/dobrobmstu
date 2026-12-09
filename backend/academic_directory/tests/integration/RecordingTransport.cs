using AcademicDirectory.Infrastructure;

namespace AcademicDirectory.Tests;

internal sealed class RecordingTransport : IEventTransport
{
    public bool Fail { get; set; }
    public List<(string Key, string Json)> Sent { get; } = [];
    public Task SendAsync(string key, string json, CancellationToken ct)
    {
        Sent.Add((key, json));
        if (Fail) throw new TimeoutException();
        return Task.CompletedTask;
    }
}
