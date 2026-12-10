using System.Globalization;
using Confluent.Kafka;
using Confluent.Kafka.Admin;
using Messenger.Configuration;
using Messenger.Domain;
using Microsoft.Extensions.Options;
using MongoDB.Bson;
using MongoDB.Driver;

namespace Messenger.Http;

internal static class MessengerEndpoints
{
    internal static void MapMessenger(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/messenger").AddEndpointFilter<SessionFilter>();
        group.MapGet("/conversations", ListAsync);
        group.MapPost("/events/ticket", MessengerSocket.IssueTicketAsync);
        endpoints.MapMethods("/api/v1/messenger/events", ["GET", "CONNECT"], MessengerSocket.ConnectAsync);
        group.MapGet("/conversations/{id}/messages", HistoryAsync);
        group.MapGet("/commands/{id}", StatusAsync);
        endpoints.MapGet("/health/ready", ReadyAsync);
        endpoints.MapGet("/metrics", MetricsAsync);
    }

    private static async Task<IResult> ListAsync(HttpContext http, IMessengerStore store, CancellationToken ct)
    {
        var items = await store.ListAsync(SessionFilter.Actor(http), ct);
        return Results.Ok(new { items, canStartConversation = true });
    }

    private static async Task<IResult> HistoryAsync(string id, HttpContext http, IMessengerStore store, CancellationToken ct)
    {
        var query = http.Request.Query;
        var tail = query.ContainsKey("tail");
        if (!Guid.TryParseExact(id, "D", out var conversation)
            || (tail && (query["tail"].Count != 1 || query["tail"][0] != "true" || query.ContainsKey("cursor")))
            || !ParseNumber(query, "cursor", 0, out var cursor)
            || !ParseNumber(query, "limit", 50, out var limit) || limit is < 1 or > 100)
            return RequestErrors.Response(http, 400);

        var page = await store.HistoryAsync(SessionFilter.Actor(http), conversation.ToString(), tail ? null : cursor, (int)limit, ct);
        return page is null ? RequestErrors.Response(http, 404) : Results.Ok(page);
    }

    private static bool ParseNumber(IQueryCollection query, string name, long fallback, out long value)
    {
        value = fallback;
        return !query.TryGetValue(name, out var field) || field.Count == 1
            && long.TryParse(field[0], NumberStyles.None, CultureInfo.InvariantCulture, out value);
    }

    private static async Task<IResult> StatusAsync(string id, HttpContext http, IMessengerStore store, CancellationToken ct)
    {
        if (!Guid.TryParseExact(id, "D", out var command)) return RequestErrors.Response(http, 400);
        var result = await store.ResultAsync(SessionFilter.Actor(http), command.ToString(), ct);
        return result is null ? RequestErrors.Response(http, 404) : Results.Ok(result);
    }

    private static async Task<IResult> ReadyAsync(HttpContext http, IMongoDatabase db, IAdminClient kafka,
        IOptions<MessengerOptions> options, CancellationToken ct)
    {
        await db.RunCommandAsync<BsonDocument>(new BsonDocument("ping", 1), cancellationToken: ct);
        var topic = TopicCollection.OfTopicNames([options.Value.Topic]);
        var description = await kafka.DescribeTopicsAsync(topic, new DescribeTopicsOptions
        {
            RequestTimeout = TimeSpan.FromSeconds(3)
        }).WaitAsync(ct);
        return description.TopicDescriptions.Any(t => t.Name == options.Value.Topic && t.Partitions.Count > 0)
            ? Results.Ok(new { status = "ready" }) : RequestErrors.Response(http, 503);
    }

    private static async Task<IResult> MetricsAsync(IMessengerStore store, CancellationToken ct)
    {
        var total = await store.MessageCountAsync(ct);
        return Results.Text(FormattableString.Invariant(
            $"# TYPE messenger_messages_saved_total counter\nmessenger_messages_saved_total {total}\n"),
            "text/plain; version=0.0.4; charset=utf-8");
    }
}
