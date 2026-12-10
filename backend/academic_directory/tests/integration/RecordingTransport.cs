using AcademicDirectory.Infrastructure;

namespace AcademicDirectory.Tests;

internal sealed class RecordingTransport : IEventTransport
{
    public bool Fail { get; set; }
    public List<(string Topic, string Key, string Json)> Sent { get; } = [];
    public Task SendAsync(string topic, string key, string json, CancellationToken ct)
    {
        Sent.Add((topic, key, json));
        if (Fail) throw new TimeoutException();
        return Task.CompletedTask;
    }
}
