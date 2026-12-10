using System.Net.Http.Headers;
using Microsoft.Extensions.Options;
using Sso.Application;
using Sso.Configuration;
using Sso.Http.Requests;

namespace Sso.Http;

internal static class TelegramEndpoints
{
    internal static void MapTelegram(this WebApplication app)
    {
        var member = app.MapGroup("/api/v1/users/me/telegram-link")
            .AddEndpointFilter<TransactionFilter>().AddEndpointFilter<AuthenticationFilter>();
        member.MapGet("", async (Caller caller, TelegramLinks links, CancellationToken ct) =>
            Results.Ok(new { linked = await links.IsLinkedAsync(caller.Account.Id, ct) }));
        member.MapPost("", async (HttpContext http, Caller caller, TelegramLinks links, IOptions<TelegramOptions> options, CancellationToken ct) =>
        {
            if (!options.Value.Enabled)
                return Errors.Response(http, StatusCodes.Status503ServiceUnavailable, ErrorCodes.TelegramUnavailable,
                    "Подключение Telegram пока недоступно.", "Telegram linking is currently unavailable.");
            var challenge = await links.IssueAsync(caller.Account.Id, ct);
            return Results.Json(new { url = $"https://t.me/{options.Value.BotName}?start={challenge.Token}", challenge.ExpiresAt }, statusCode: 201);
        });
        member.MapDelete("", async (Caller caller, TelegramLinks links, CancellationToken ct) =>
        {
            await links.UnlinkAsync(caller.Account.Id, ct);
            return Results.NoContent();
        });

        var internalApi = app.MapGroup("/internal/v1/telegram");
        var bot = internalApi.MapGroup("").AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var options = http.RequestServices.GetRequiredService<IOptions<TelegramOptions>>().Value;
            return options.Matches(Credential(http.Request, "Bearer")) ? await next(context) : Results.Unauthorized();
        }).AddEndpointFilter<TransactionFilter>();
        bot.MapPost("/redeem", async (TelegramRedemption input, TelegramLinks links, CancellationToken ct) =>
            await links.RedeemAsync(input.Token, input.ChatId, input.Language, ct) ? Results.NoContent() : Results.NotFound());
        bot.MapPost("/password-reset", async (TelegramPasswordResetInput input, IAccountRecovery recovery, CancellationToken ct) =>
            await recovery.IssueTelegramResetAsync(input.ChatId, ct) is { } challenge ? Results.Ok(challenge) : Results.NotFound());
        bot.MapPut("/preferences", async (TelegramPreference input, TelegramLinks links, CancellationToken ct) =>
        {
            var identity = await links.UpdatePreferenceAsync(input.ChatId, input.LinkId, input.Action, input.Value, ct);
            return identity is null ? Results.NotFound() : Results.Ok(identity);
        });
        bot.MapGet("/resolve", async (Guid? userId, long? chatId, TelegramLinks links, CancellationToken ct) =>
        {
            if (userId.HasValue == chatId.HasValue) return Results.BadRequest();
            var identity = await links.ResolveAsync(userId, chatId, ct);
            return identity is null ? Results.NotFound() : Results.Ok(identity);
        });
        bot.MapGet("/recipients", (Guid? after, ITelegramLinks links, CancellationToken ct) =>
            links.RecipientsAsync(after ?? Guid.Empty, ct));
        internalApi.MapGet("/profile", async (HttpRequest request, TelegramLinks links, CancellationToken ct) =>
        {
            var profile = await links.AuthenticateAsync(Credential(request, "Telegram"), ct);
            return profile is null ? Results.Unauthorized() : Results.Ok(profile);
        }).AddEndpointFilter<TransactionFilter>();
    }

    private static string? Credential(HttpRequest request, string scheme) =>
        request.Headers.Authorization.Count == 1 &&
        AuthenticationHeaderValue.TryParse(request.Headers.Authorization, out var value) &&
        value.Scheme.Equals(scheme, StringComparison.OrdinalIgnoreCase) ? value.Parameter : null;
}
