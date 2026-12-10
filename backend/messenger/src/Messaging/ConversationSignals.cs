using Messenger.Configuration;
using Microsoft.Extensions.Options;
using StackExchange.Redis;

namespace Messenger.Messaging;

internal sealed class ConversationSignals(IConnectionMultiplexer redis, IOptions<MessengerOptions> options,
    ILogger<ConversationSignals> logger)
{
    internal RedisChannel Channel(string member) =>
        RedisChannel.Literal($"messenger:{options.Value.Database}:changes:{member}");

    internal async Task PublishAsync(string[] members, CancellationToken ct)
    {
        if (members.Length == 0) return;
        try
        {
            var subscriber = redis.GetSubscriber();
            await Task.WhenAll(members.Select(member => subscriber.PublishAsync(Channel(member), "changed"))).WaitAsync(ct);
        }
        catch (Exception ex) when (ex is RedisException or TimeoutException)
        {
            // History and the command receipt have already committed. Clients reconcile over HTTP.
            logger.LogWarning("Messenger change notification failed with {Category}", ex.GetType().Name);
        }
    }
}
