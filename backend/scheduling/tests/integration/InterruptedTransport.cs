using Scheduling.Infrastructure;

namespace Scheduling.Integration.Tests;

public sealed class InterruptedTransport(IEventTransport broker, string target) : IEventTransport
{
    public async Task SendAsync(string key, string json, CancellationToken ct)
    {
        await broker.SendAsync(key, json, ct);
        if (key == target) throw new IOException("Simulated interruption after broker acknowledgement.");
    }
}
