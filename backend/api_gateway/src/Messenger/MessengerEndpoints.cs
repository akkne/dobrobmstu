using System.Text.Json;
using ApiGateway.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace ApiGateway.Messenger;

internal static class MessengerEndpoints
{
    internal static void MapMessengerCommands(this WebApplication app)
    {
        if (!app.Services.GetRequiredService<IOptions<MessengerOptions>>().Value.Enabled) return;
        var routes = app.MapGroup("/api/v1/messenger/conversations")
            .WithMetadata(new RequestSizeLimitAttribute(65536));
        routes.MapPost("", CreateAsync);
        routes.MapPut("/{conversationId}/messages/{clientMessageId}", SendAsync);
    }

    private static Task<IResult> CreateAsync(HttpContext http, MessengerSession session, ICommandPublisher publisher)
        => SubmitAsync(http, session, publisher, async actor =>
        {
            var body = await ReadBodyAsync<CreateConversationRequest>(http.Request, http.RequestAborted);
            var keys = http.Request.Headers["Idempotency-Key"];
            return MessengerCommand.Create(actor, keys.Count == 1 ? keys[0] : null, body.MemberIds);
        });

    private static Task<IResult> SendAsync(HttpContext http, MessengerSession session, ICommandPublisher publisher,
        string conversationId, string clientMessageId)
        => SubmitAsync(http, session, publisher, async actor =>
        {
            var body = await ReadBodyAsync<SendMessageRequest>(http.Request, http.RequestAborted);
            return MessengerCommand.Send(actor, conversationId, clientMessageId, body.Text);
        });

    private static async Task<T> ReadBodyAsync<T>(HttpRequest request, CancellationToken cancellationToken)
    {
        if (!request.HasJsonContentType()) throw MessengerFailure.InvalidInput();
        try
        {
            return await request.ReadFromJsonAsync<T>(cancellationToken) ?? throw MessengerFailure.InvalidInput();
        }
        catch (JsonException)
        {
            throw MessengerFailure.InvalidInput();
        }
    }

    private static async Task<IResult> SubmitAsync(HttpContext http, MessengerSession session,
        ICommandPublisher publisher, Func<Guid, Task<MessengerCommand>> build)
    {
        http.Response.Headers.CacheControl = "no-store";
        try
        {
            var actor = await session.IdentifyAsync(http);
            var command = await build(actor);
            await publisher.PublishAsync(command, http.RequestAborted);
            return Results.Accepted($"/api/v1/messenger/commands/{command.CommandId}", new { command.CommandId });
        }
        catch (MessengerFailure failure)
        {
            var language = ResponseLanguage.Select(http.Request);
            http.Response.Headers.ContentLanguage = language;
            return Results.Json(new
            {
                code = failure.Code,
                message = failure.LocalizedMessage(language),
                requestId = http.TraceIdentifier
            }, statusCode: failure.Status);
        }
    }
}
