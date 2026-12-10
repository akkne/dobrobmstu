using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Infrastructure.Jobs;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Http;

internal static class IntegrationEndpoints
{
    internal static void MapIntegrations(this WebApplication app)
    {
        var prefix = app.MapGroup("/api/v1/integrations").RequireRateLimiting("integrations");
        var api = prefix.MapGroup("").AddEndpointFilter<RequireAccountFilter>();
        api.MapGet("/providers", Providers);
        api.MapGet("/connections", ConnectionsAsync);
        api.MapPost("/connections/{providerKey}/init", StartConnectionAsync);
        api.MapGet("/connections/{id:guid}", ConnectionAsync);
        api.MapPost("/connections/{id:guid}/reconnect", ReconnectAsync);
        api.MapPost("/connections/{id:guid}/pause", PauseAsync);
        api.MapPost("/connections/{id:guid}/resume", ResumeAsync);
        api.MapPost("/connections/{id:guid}/disconnect", DisconnectAsync);
        api.MapDelete("/connections/{id:guid}/data", DeleteAsync);
        api.MapGet("/connections/{id:guid}/calendars", CalendarsAsync);
        api.MapPut("/connections/{id:guid}/calendars/{resourceId:guid}/sync-config", SaveConfigAsync);
        api.MapPost("/sync-configs/{id:guid}/sync", SyncAsync);
        api.MapGet("/jobs/{id:guid}", JobAsync);
        api.MapGet("/connections/{id:guid}/history", HistoryAsync);
        api.MapGet("/conflicts", ConflictsAsync);
        api.MapPost("/conflicts/{id:guid}/resolve", ResolveConflictAsync);
        api.MapGet("/calendar-events", CalendarEventsAsync);
        api.MapPost("/sync-configs/{id:guid}/events", CreateEventAsync);
        api.MapPut("/sync-configs/{id:guid}/events/{eventId:guid}", UpdateEventAsync);
        api.MapDelete("/sync-configs/{id:guid}/events/{eventId:guid}", DeleteEventAsync);
        prefix.MapGet("/oauth/{providerKey}/callback", CallbackAsync);
        prefix.MapPost("/webhooks/{providerKey}", WebhookAsync);
    }

    private static IResult Providers(HttpContext context, ProviderRegistry registry, ProviderAvailability availability)
    {
        var english = context.Request.Headers.AcceptLanguage.ToString().StartsWith("en", StringComparison.OrdinalIgnoreCase);
        var items = registry.Providers.Select(provider => new
        {
            providerKey = provider.Descriptor.ProviderKey,
            category = IntegrationViews.Name(provider.Descriptor.Category),
            authKind = provider.Descriptor.AuthKind == AuthKind.OAuth2Pkce ? "oauth2_pkce" : "app_specific_password",
            displayName = english ? provider.Descriptor.DisplayNameEn : provider.Descriptor.DisplayNameRu,
            capabilities = provider.Capabilities.Flags.Select(value => JsonNamingPolicy.CamelCase.ConvertName(value.ToString())).Order(),
            supportedDirections = provider is ICalendarWriteProvider
                ? new[] { "import_only", "export_only", "bidirectional" } : ["import_only"],
            isEnabled = availability.IsEnabled(provider),
            isBeta = provider.Descriptor.IsBeta
        });
        return Results.Ok(new { items });
    }

    private static async Task<IResult> ConnectionsAsync(HttpContext context, ConnectionManager manager, CancellationToken token)
    {
        var items = await manager.ListAsync(Owner(context), token);
        return Results.Ok(new { items = items.Select(IntegrationViews.Connection), nextCursor = (string?)null });
    }

    private static async Task<IResult> ConnectionAsync(Guid id, HttpContext context, ConnectionManager manager, CancellationToken token) =>
        Results.Ok(IntegrationViews.Connection(await manager.GetAsync(Owner(context), id, token)));

    private static Task<IResult> StartConnectionAsync(string providerKey, ConnectInput input, HttpContext context,
        AuthenticationManager authentication, ProviderRegistry providers, ConnectionManager connections, CommandReceipts receipts,
        TimeProvider timeProvider, CancellationToken token) =>
        AuthorizeAsync(providerKey, input, context, authentication, providers, connections, receipts, timeProvider, null, token);

    private static async Task<IResult> ReconnectAsync(Guid id, ConnectInput input, HttpContext context,
        AuthenticationManager authentication, ProviderRegistry providers, ConnectionManager connections, CommandReceipts receipts,
        TimeProvider timeProvider, CancellationToken token)
    {
        var connection = await connections.GetAsync(Owner(context), id, token);
        return await AuthorizeAsync(connection.ProviderKey, input, context, authentication, providers, connections,
            receipts, timeProvider, id, token);
    }

    private static async Task<IResult> AuthorizeAsync(string providerKey, ConnectInput input, HttpContext context,
        AuthenticationManager authentication, ProviderRegistry providers, ConnectionManager connections,
        CommandReceipts receipts, TimeProvider timeProvider, Guid? reconnect, CancellationToken token)
    {
        var key = ReadIdempotencyKey(context);
        if (input.RedirectPath is not (null or AuthenticationManager.ReturnPath))
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }

        var owner = Owner(context);
        var command = new { providerKey, reconnect, input };
        if (providers.Find(providerKey) is IOAuth2InteractiveProvider)
        {
            var result = await receipts.ExecuteAsync<ConnectReply>(owner, key, command, async complete =>
            {
                var binding = context.Request.Cookies["__Host-burmalstu-oauth"];
                if (binding is not { Length: 43 })
                {
                    binding = OAuthProof.Generate();
                }
                var started = await authentication.BeginAsync(owner, providerKey, input.RequestedDirection, binding, reconnect,
                    token, response => complete(new ConnectReply(null, response.AuthorizationUrl, response.ExpiresAt, binding)));
                return new ConnectReply(null, started.AuthorizationUrl, started.ExpiresAt, binding);
            }, TimeSpan.FromMinutes(10), token);
            var remaining = result.ExpiresAt!.Value - timeProvider.GetUtcNow();
            if (remaining <= TimeSpan.Zero)
            {
                throw Error(IntegrationErrorCategory.InvalidOAuthState);
            }
            context.Response.Cookies.Append("__Host-burmalstu-oauth", result.BrowserBinding!, new CookieOptions
            {
                HttpOnly = true,
                Secure = true,
                SameSite = SameSiteMode.Lax,
                Path = "/",
                MaxAge = remaining
            });
            return Results.Ok(new { flow = "oauth_redirect", authorizationUrl = result.AuthorizationUrl, result.ExpiresAt });
        }

        if (input.Email is not { Length: > 0 and <= 254 } email
            || input.AppSpecificPassword is not { Length: 16 or 19 } password)
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }

        using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(TimeSpan.FromSeconds(10));
        try
        {
            var result = await receipts.ExecuteAsync<ConnectReply>(owner, key, command, async complete =>
            {
                var authorized = await authentication.ConnectAsync(owner, providerKey, new(email, password), reconnect,
                    limit.Token, connection => complete(new ConnectReply(connection.Id, null, null, null)));
                return new ConnectReply(authorized, null, null, null);
            }, TimeSpan.FromDays(1), limit.Token);
            var id = result.ConnectionId!.Value;
            var connection = await connections.GetAsync(owner, id, token);
            var response = new { flow = "direct_connected", connection = IntegrationViews.Connection(connection) };
            return reconnect is null ? Results.Created($"/api/v1/integrations/connections/{id:D}", response) : Results.Ok(response);
        }
        catch (IntegrationException exception) when (exception.Error.Category == IntegrationErrorCategory.ReauthorizationRequired)
        {
            throw Error(IntegrationErrorCategory.InvalidProviderCredentials);
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested)
        {
            throw Error(IntegrationErrorCategory.Transient);
        }
    }

    private static async Task<IResult> CallbackAsync(string providerKey, HttpContext context,
        AuthenticationManager authentication, string? state, string? code, CancellationToken token)
    {
        try
        {
            var result = await authentication.CompleteAsync(providerKey, state ?? "", context.Request.Cookies["__Host-burmalstu-oauth"] ?? "",
                code, token);
            return Results.Redirect(result.RedirectPath + (result.ConnectionId.HasValue ? "?oauth=connected" : "?oauth=cancelled"));
        }
        catch (IntegrationException exception)
        {
            var reason = IntegrationViews.Name(exception.Error.Category);
            return Results.Redirect(AuthenticationManager.ReturnPath + "?oauth=" + reason);
        }
    }

    private static async Task<IResult> PauseAsync(Guid id, HttpContext context, ConnectionControls controls, CancellationToken token) =>
        Results.Ok(IntegrationViews.Connection(await controls.SetPausedAsync(Owner(context), id, true, token)));

    private static async Task<IResult> ResumeAsync(Guid id, HttpContext context, ConnectionControls controls, CancellationToken token) =>
        Results.Ok(IntegrationViews.Connection(await controls.SetPausedAsync(Owner(context), id, false, token)));

    private static async Task<IResult> DisconnectAsync(Guid id, DisconnectInput input, HttpContext context,
        ConnectionControls controls, CancellationToken token)
    {
        var job = await controls.DisconnectAsync(Owner(context), id, input.DataPolicy, token);
        return Results.Ok(new
        {
            id,
            status = job.Status == JobStatuses.Succeeded ? "disconnected" : "disconnecting",
            cleanupJobId = job.Id
        });
    }

    private static async Task<IResult> DeleteAsync(Guid id, HttpContext context, ConnectionControls controls, CancellationToken token)
    {
        await controls.DeleteAsync(Owner(context), id, token);
        return Results.NoContent();
    }

    private static async Task<IResult> CalendarsAsync(Guid id, bool? refresh, HttpContext context, ConnectionManager manager,
        IntegrationsDatabase database, SyncJobQueue queue, CancellationToken token)
    {
        var owner = Owner(context);
        await manager.GetAsync(owner, id, token);
        Guid? jobId = null;
        if (refresh == true)
        {
            var job = await queue.EnqueueAsync(owner, id, null, JobKinds.Discover, token);
            await database.SaveChangesAsync(token);
            jobId = job.Id;
        }
        var resources = await database.ExternalResources.AsNoTracking().Where(row => row.ConnectionId == id)
            .OrderByDescending(row => row.IsPrimary).ThenBy(row => row.DisplayName).ThenBy(row => row.Id).ToListAsync(token);
        var configs = await (
            from config in database.IntegrationSyncConfigs.AsNoTracking()
            join state in database.IntegrationSyncStates.AsNoTracking() on config.Id equals state.SyncConfigId
            where config.ConnectionId == id && config.OwnerAccountId == owner
            select new { config, state }).ToDictionaryAsync(item => item.config.ExternalResourceId, token);
        var items = resources.Select(row => new CalendarResourceView(row.Id, row.ExternalResourceId, row.DisplayName, row.TimeZone,
            IntegrationViews.Name(row.AccessRole), row.IsPrimary, row.IsDeletedUpstream,
            row.SupportedCapabilities.Select(JsonNamingPolicy.CamelCase.ConvertName).ToArray(),
            configs.TryGetValue(row.Id, out var item) ? IntegrationViews.Config(item.config, item.state) : null));
        return Results.Ok(new { items, refreshJobId = jobId });
    }

    private static async Task<IResult> SaveConfigAsync(Guid id, Guid resourceId, SyncConfigurationInput input, HttpContext context,
        SyncConfigurationManager configurations, CancellationToken token)
    {
        var result = await configurations.SaveAsync(Owner(context), id, resourceId, input, token);
        return Results.Ok(IntegrationViews.Config(result.Config, result.State, result.InitialSyncJobId));
    }

    private static async Task<IResult> SyncAsync(Guid id, SyncInput? input, HttpContext context,
        SyncConfigurationManager configurations, CommandReceipts receipts, CancellationToken token)
    {
        if (input?.Mode is not (null or "incremental" or "full_resync"))
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }
        var key = ReadIdempotencyKey(context);
        var owner = Owner(context);
        var full = input?.Mode == "full_resync";
        var reply = await receipts.ExecuteAsync<SyncReply>(owner, key, new { operation = "sync", id, full }, async complete =>
        {
            var job = await configurations.RequestAsync(owner, id, full, key, token,
                value => complete(new SyncReply(value.Id, value.Status)));
            return new SyncReply(job.Id, job.Status);
        }, TimeSpan.FromDays(1), token);
        return Results.Accepted($"/api/v1/integrations/jobs/{reply.JobId:D}", reply);
    }

    private static async Task<IResult> JobAsync(Guid id, HttpContext context, IntegrationsDatabase database, CancellationToken token)
    {
        var owner = Owner(context);
        var job = await database.IntegrationSyncJobs.AsNoTracking().SingleOrDefaultAsync(row => row.OwnerAccountId == owner && row.Id == id,
            token) ?? throw Error(IntegrationErrorCategory.NotFound);
        return Results.Ok(IntegrationViews.Job(job));
    }

    private static async Task<IResult> HistoryAsync(Guid id, Guid? cursor, int? limit, HttpContext context, ConnectionManager connections,
        IntegrationsDatabase database, CancellationToken token)
    {
        var owner = Owner(context);
        await connections.GetAsync(owner, id, token);
        var count = Limit(limit);
        var history = database.IntegrationSyncJobs.AsNoTracking().Where(row => row.OwnerAccountId == owner && row.ConnectionId == id);
        if (cursor is { } key)
        {
            var last = await history.SingleOrDefaultAsync(row => row.Id == key, token) ?? throw Error(IntegrationErrorCategory.NotFound);
            history = history.Where(row => row.CreatedAt < last.CreatedAt || row.CreatedAt == last.CreatedAt && row.Id.CompareTo(key) < 0);
        }
        var rows = await history.OrderByDescending(row => row.CreatedAt).ThenByDescending(row => row.Id).Take(count + 1).ToListAsync(token);
        return Results.Ok(new
        {
            items = rows.Take(count).Select(IntegrationViews.Job),
            nextCursor = rows.Count > count ? (Guid?)rows[count - 1].Id : null
        });
    }

    private static async Task<IResult> ConflictsAsync(HttpContext context, Guid? cursor, int? limit, IntegrationsDatabase database,
        CancellationToken token)
    {
        var owner = Owner(context);
        var count = Limit(limit);
        var query = database.IntegrationConflicts.AsNoTracking().Where(row => row.OwnerAccountId == owner);
        if (cursor is { } key)
        {
            var last = await query.SingleOrDefaultAsync(row => row.Id == key, token) ?? throw Error(IntegrationErrorCategory.NotFound);
            query = query.Where(row => row.CreatedAt < last.CreatedAt || row.CreatedAt == last.CreatedAt && row.Id.CompareTo(key) < 0);
        }
        var rows = await query.OrderByDescending(row => row.CreatedAt).ThenByDescending(row => row.Id).Take(count + 1).ToListAsync(token);
        return Results.Ok(new
        {
            items = rows.Take(count).Select(row => new
            {
                row.Id,
                row.SyncConfigId,
                row.ConflictType,
                row.Status,
                row.ConflictingFields,
                row.CreatedAt,
                row.ResolvedAt
            }),
            nextCursor = rows.Count > count ? (Guid?)rows[count - 1].Id : null
        });
    }

    private static async Task<IResult> ResolveConflictAsync(Guid id, ResolveConflictInput input, HttpContext context,
        ConflictManager conflicts, CancellationToken token)
    {
        var result = await conflicts.ResolveAsync(Owner(context), id, input.Resolution, token);
        return Results.Ok(new { id, result.Status, syncJobId = result.JobId });
    }

    private static async Task<IResult> CalendarEventsAsync(HttpContext context, IntegrationsDatabase database, Guid? cursor, int? limit,
        Guid? syncConfigId, CancellationToken token)
    {
        var owner = Owner(context);
        var count = Limit(limit);
        var query = database.IntegrationCalendarEvents.AsNoTracking().Where(row => row.OwnerAccountId == owner && row.EventJson != null);
        if (syncConfigId is { } configId)
        {
            query = query.Where(row => row.TargetSyncConfigId == configId);
        }

        if (cursor is { } key)
        {
            query = query.Where(row => row.Id.CompareTo(key) > 0);
        }
        var rows = await query.OrderBy(row => row.Id).Take(count + 1).ToListAsync(token);
        return Results.Ok(new
        {
            items = rows.Take(count).Select(row => new
            {
                row.Id,
                row.TargetSyncConfigId,
                row.OriginSyncConfigId,
                row.Revision,
                row.ChangedAt,
                @event = JsonSerializer.Deserialize<Domain.UnifiedCalendarEvent>(row.EventJson!)
            }),
            nextCursor = rows.Count > count ? (Guid?)rows[count - 1].Id : null
        });
    }

    private static async Task<IResult> CreateEventAsync(Guid id, CalendarEventInput input, HttpContext context,
        CalendarEventCommands calendar, CancellationToken token)
    {
        if (input.Event is null || input.ExpectedRevision is not null)
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }
        var result = await calendar.ApplyAsync(Owner(context), id, Guid.NewGuid(), null, input.Event, token);
        return Results.Created("/api/v1/integrations/calendar-events", new { result.Id, result.Revision, @event = result.Value });
    }

    private static async Task<IResult> UpdateEventAsync(Guid id, Guid eventId, CalendarEventInput input, HttpContext context,
        CalendarEventCommands calendar, CancellationToken token)
    {
        if (input.Event is null || input.ExpectedRevision is not > 0)
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }
        var result = await calendar.ApplyAsync(Owner(context), id, eventId, input.ExpectedRevision, input.Event, token);
        return Results.Ok(new { result.Id, result.Revision, @event = result.Value });
    }

    private static async Task<IResult> DeleteEventAsync(Guid id, Guid eventId, long expectedRevision, HttpContext context,
        CalendarEventCommands calendar, CancellationToken token)
    {
        if (expectedRevision <= 0)
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }
        await calendar.ApplyAsync(Owner(context), id, eventId, expectedRevision, null, token);
        return Results.NoContent();
    }

    private static async Task<IResult> WebhookAsync(string providerKey, HttpContext context, WebhookManager hooks,
        CancellationToken token)
    {
        var headers = context.Request.Headers.Where(item => item.Value.Count == 1)
            .ToDictionary(item => item.Key, item => item.Value.ToString(), StringComparer.OrdinalIgnoreCase);
        await hooks.ReceiveAsync(providerKey, headers, token);
        return Results.Accepted();
    }

    private static Guid Owner(HttpContext context) => (Guid)context.Items[RequireAccountFilter.AccountItem]!;

    private static string ReadIdempotencyKey(HttpContext context)
    {
        var key = context.Request.Headers["Idempotency-Key"].ToString();
        return key.Length is > 0 and <= 128 && key.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_' or '.')
            ? key : throw Error(IntegrationErrorCategory.InvalidInput);
    }

    private static int Limit(int? value) => value is null or (>= 1 and <= 100) ? value ?? 50 : throw Error(IntegrationErrorCategory.InvalidInput);

    private static IntegrationException Error(IntegrationErrorCategory category) => new(new(category));
}
