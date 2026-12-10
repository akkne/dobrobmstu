using System.Data.Common;
using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SupportService.Application;
using SupportService.Infrastructure;

namespace SupportService.Http;

internal static class SupportEndpoints
{
    internal const string AccessRequestsPolicy = "access-requests";

    internal static void MapSupport(this WebApplication app)
    {
        var routes = app.MapGroup("/api/v1/support");
        routes.MapGet("/tickets", (HttpContext http, SsoSession session, TicketService tickets) =>
            HandleAsync(http, session, caller => ListAsync(http, tickets, caller.Id)));
        routes.MapGet("/staff/tickets", (HttpContext http, SsoSession session, TicketService tickets) =>
            HandleAsync(http, session, caller => caller.Role == "admin"
                ? ListAsync(http, tickets, null) : throw new SupportFailure(403, "forbidden")));
        routes.MapPost("/tickets", (HttpContext http, SsoSession session, TicketService tickets, IOptions<SupportOptions> options) =>
            HandleAsync(http, session, async caller =>
            {
                if (!options.Value.AiEnabled) throw new SupportFailure(503, "support_unavailable");
                var key = CommandId(http);
                var body = await ReadAsync<CreateTicket>(http);
                return Results.Json(await tickets.CreateAsync(caller.Id, key, body, http.RequestAborted), statusCode: 202);
            }));
        routes.MapPost("/access-requests", (HttpContext http, TicketService tickets) =>
            HandleAsync(http, async () =>
            {
                var key = CommandId(http);
                var body = await ReadAsync<CreateAccessRequest>(http);
                return Results.Json(new AccessRequestReceipt(await tickets.CreateAccessRequestAsync(key, body, http.RequestAborted)),
                    statusCode: 201);
            })).RequireRateLimiting(AccessRequestsPolicy);
        routes.MapPost("/tickets/{id:guid}/decision", (Guid id, HttpContext http, SsoSession session, TicketService tickets) =>
            HandleAsync(http, session, async caller =>
            {
                var body = await ReadAsync<DecideTicket>(http);
                return Results.Ok(await tickets.DecideAsync(caller.Id, id, body.Decision, http.RequestAborted));
            }));
        WorkEndpoints.Map(routes);
        app.MapGet("/health/ready", async (SupportDb db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));
    }

    internal static Guid CommandId(HttpContext http) =>
        http.Request.Headers["Idempotency-Key"].Count == 1 &&
        Guid.TryParse(http.Request.Headers["Idempotency-Key"][0], out var key) && key != Guid.Empty
            ? key : throw new SupportFailure(400, "invalid_idempotency_key");

    private static async Task<IResult> ListAsync(HttpContext http, TicketService tickets, Guid? owner)
    {
        var cursor = Parse(http, "cursor", long.MaxValue);
        var limit = Parse(http, "limit", 50);
        if (limit is < 1 or > 100) throw new SupportFailure(400, "invalid_page");
        return Results.Ok(await tickets.ListAsync(owner, cursor, (int)limit, http.RequestAborted));
    }

    private static long Parse(HttpContext http, string name, long fallback)
    {
        if (!http.Request.Query.TryGetValue(name, out var value)) return fallback;
        return value.Count == 1 && long.TryParse(value[0], NumberStyles.None, CultureInfo.InvariantCulture, out var parsed)
            ? parsed : throw new SupportFailure(400, "invalid_page");
    }

    internal static async Task<T> ReadAsync<T>(HttpContext http) where T : class
    {
        if (!http.Request.HasJsonContentType()) throw new SupportFailure(400, "invalid_input");
        return await http.Request.ReadFromJsonAsync<T>(http.RequestAborted) ??
            throw new SupportFailure(400, "invalid_input");
    }

    internal static Task<IResult> HandleAsync(HttpContext http, SsoSession session, Func<Caller, Task<IResult>> action) =>
        HandleAsync(http, async () => await action(await session.IdentifyAsync(http)));

    private static async Task<IResult> HandleAsync(HttpContext http, Func<Task<IResult>> action)
    {
        http.Response.Headers.CacheControl = "no-store";
        try
        {
            return await action();
        }
        catch (SupportFailure error)
        {
            return Error(http, error.Status, error.Code);
        }
        catch (JsonException)
        {
            return Error(http, 400, "invalid_input");
        }
        catch (BadHttpRequestException error)
        {
            return Error(http, error.StatusCode, "invalid_input");
        }
        catch (Exception error) when (error is DbException or DbUpdateException)
        {
            return Error(http, 503, "support_unavailable");
        }
    }

    internal static IResult Error(HttpContext http, int status, string code)
    {
        var (ru, en) = status switch
        {
            401 => ("Войдите в личный кабинет.", "Sign in to the portal."),
            403 => ("Нет доступа к очереди обращений.", "You don’t have access to the support queue."),
            404 => ("Обращение не найдено.", "Support request not found."),
            409 when code is "decision_conflict" or "work_conflict" => ("Состояние обращения изменилось. Обновите список.", "The request status changed. Refresh the list."),
            409 => ("Этот ключ уже использован для другого обращения.", "This key already belongs to a different request."),
            429 => ("Повторите отправку через минуту.", "Try again in one minute."),
            503 => ("Сервис обращений временно недоступен.", "Support is temporarily unavailable."),
            _ => ("Проверьте данные обращения.", "Check the request details.")
        };
        var preferred = http.Request.GetTypedHeaders().AcceptLanguage?.Where(x => x.Quality is null or > 0)
            .OrderByDescending(x => x.Quality ?? 1).Select(x => x.Value.Value?.Split('-')[0].ToLowerInvariant())
            .FirstOrDefault(x => x is "ru" or "en") ?? "ru";
        http.Response.Headers.ContentLanguage = preferred;
        return Results.Json(new { code, message = preferred == "en" ? en : ru, requestId = http.TraceIdentifier }, statusCode: status);
    }
}
