using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Threading.Channels;
using Messenger.Configuration;
using Messenger.Messaging;
using Microsoft.Extensions.Options;
using StackExchange.Redis;

namespace Messenger.Http;

internal static class MessengerSocket
{
    private const string Protocol = "messenger.v1";
    private const string TicketPrefix = "ticket.";
    private static readonly byte[] Changed = "changed"u8.ToArray();

    private static string Key(MessengerOptions options, string ticket) => $"messenger:{options.Database}:ticket:{ticket}";

    internal static async Task<IResult> IssueTicketAsync(HttpContext http, IConnectionMultiplexer redis,
        IOptions<MessengerOptions> options, CancellationToken ct)
    {
        var ticket = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await redis.GetDatabase().StringSetAsync(Key(options.Value, ticket), SessionFilter.Actor(http),
            TimeSpan.FromSeconds(30)).WaitAsync(ct);
        return Results.Ok(new { ticket });
    }

    internal static async Task<IResult> ConnectAsync(HttpContext http, IConnectionMultiplexer redis,
        IOptions<MessengerOptions> options, ConversationSignals signals, CancellationToken ct)
    {
        var protocols = http.WebSockets.WebSocketRequestedProtocols;
        if (!http.WebSockets.IsWebSocketRequest || protocols.Count != 2 || protocols[0] != Protocol
            || !protocols[1].StartsWith(TicketPrefix, StringComparison.Ordinal))
            return RequestErrors.Response(http, 400);

        var ticket = protocols[1][TicketPrefix.Length..];
        if (ticket.Length != 64 || !ticket.All(Uri.IsHexDigit)) return RequestErrors.Response(http, 401);
        var member = await redis.GetDatabase().StringGetDeleteAsync(Key(options.Value, ticket)).WaitAsync(ct);
        if (!member.HasValue) return RequestErrors.Response(http, 401);

        var channel = signals.Channel(member.ToString());
        var subscriber = redis.GetSubscriber();
        var changes = System.Threading.Channels.Channel.CreateBounded<bool>(1);
        void ChangedHandler(RedisChannel _, RedisValue value) => changes.Writer.TryWrite(true);
        await subscriber.SubscribeAsync(channel, ChangedHandler);
        try
        {
            using var socket = await http.WebSockets.AcceptWebSocketAsync(Protocol);
            using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(ct);
            lifetime.CancelAfter(TimeSpan.FromMinutes(5));
            changes.Writer.TryWrite(true); // Synchronize after subscribing, including on reconnect.
            var send = SendAsync(socket, changes.Reader, lifetime.Token);
            var receive = socket.ReceiveAsync(new ArraySegment<byte>(new byte[1]), lifetime.Token);
            try
            {
                if (await Task.WhenAny(send, receive) == receive && receive.IsCompletedSuccessfully)
                {
                    changes.Writer.TryComplete();
                    await send;
                    var frame = await receive;
                    await socket.CloseOutputAsync(frame.MessageType == WebSocketMessageType.Close
                        ? WebSocketCloseStatus.NormalClosure : WebSocketCloseStatus.PolicyViolation, null, lifetime.Token);
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException) { }
            finally
            {
                await lifetime.CancelAsync();
                try
                {
                    await Task.WhenAll(send, receive);
                }
                catch (Exception ex) when (ex is OperationCanceledException or WebSocketException) { }
            }
        }
        finally
        {
            await subscriber.UnsubscribeAsync(channel, ChangedHandler);
        }
        return Results.Empty;
    }

    private static async Task SendAsync(WebSocket socket, ChannelReader<bool> changes, CancellationToken ct)
    {
        await foreach (var _ in changes.ReadAllAsync(ct))
            await socket.SendAsync(Changed.AsMemory(), WebSocketMessageType.Text, true, ct);
    }
}
