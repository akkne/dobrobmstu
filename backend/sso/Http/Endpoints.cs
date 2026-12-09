using Sso.Application;
using Sso.Domain;
using Sso.Infrastructure;

namespace Sso.Http;

public sealed record RegisterInput(string Email, string DisplayName, string Password);
public sealed record LoginInput(string Login, string Password);
public sealed record RefreshInput(string RefreshToken);
public sealed record NameInput(string DisplayName);
public sealed record ChangeInput(string CurrentPassword, string NewPassword);
public sealed record EmailInput(string Email);
public sealed record ConfirmInput(string Token);
public sealed record ResetInput(string Token, string NewPassword);
public sealed record DeleteInput(string Password);
public sealed record CreateUserInput(string Email, string DisplayName, string Password, Role Role);
public sealed record AccessInput(Role? Role, bool? Disabled);

public sealed class Caller
{
    public Account Account { get; set; } = null!;
    public Session Session { get; set; } = null!;
}

public static class Endpoints
{
    private const string Cookie = "__Host-sso";
    private static CookieOptions CookieOptions() => new() { HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict, Path = "/" };

    public static void MapSso(this WebApplication app)
    {
        var api = app.MapGroup("/api/v1");
        api.AddEndpointFilter(async (ctx, next) =>
        {
            var http = ctx.HttpContext;
            var tx = http.RequestServices.GetRequiredService<Transaction>();
            var result = await tx.RunAsync(async () => await next(ctx), http.RequestAborted);
            if (result is TokenPair tokens)
            {
                var options = CookieOptions();
                options.Expires = tokens.AccessExpiresAt;
                http.Response.Cookies.Append(Cookie, tokens.AccessToken, options);
            }
            else if (http.GetEndpoint()?.Metadata.GetMetadata<ClearCookie>() != null)
                http.Response.Cookies.Delete(Cookie, CookieOptions());
            return result;
        });

        var guest = api.MapGroup("").RequireRateLimiting("public");
        guest.MapPost("/users", (RegisterInput input, AccountService service) =>
            Results.Json(service.Register(input.Email, input.DisplayName, input.Password, Role.Student), statusCode: 201));
        guest.MapPost("/session", (LoginInput input, AccountService service, CancellationToken ct) =>
            service.LoginAsync(input.Login, input.Password, ct));
        guest.MapPost("/session/refresh", (RefreshInput input, AccountService service, CancellationToken ct) =>
            service.RefreshAsync(input.RefreshToken, ct));
        guest.MapPost("/password/forgot", (EmailInput input, AccountService service, CancellationToken ct) =>
            RequestMailAsync(input, service, MailPurpose.ResetPassword, ct));
        guest.MapPost("/email/resend", (EmailInput input, AccountService service, CancellationToken ct) =>
            RequestMailAsync(input, service, MailPurpose.VerifyEmail, ct));
        guest.MapPost("/password/reset", async (ResetInput input, AccountService service, CancellationToken ct) =>
        {
            await service.CompleteMailAsync(input.Token, MailPurpose.ResetPassword, input.NewPassword, ct);
            return Results.NoContent();
        });
        guest.MapPost("/email/confirm", async (ConfirmInput input, AccountService service, CancellationToken ct) =>
        {
            await service.CompleteMailAsync(input.Token, MailPurpose.VerifyEmail, null, ct);
            return Results.NoContent();
        });

        var member = api.MapGroup("");
        member.AddEndpointFilter(async (ctx, next) =>
        {
            var http = ctx.HttpContext;
            var auth = http.Request.Headers.Authorization;
            var token = auth.Count == 0 ? http.Request.Cookies[Cookie] :
                System.Net.Http.Headers.AuthenticationHeaderValue.TryParse(auth, out var header)
                && header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) ? header.Parameter : null;
            var caller = http.RequestServices.GetRequiredService<Caller>();
            (caller.Account, caller.Session) = await http.RequestServices.GetRequiredService<AccountService>()
                .AuthenticateAsync(token, false, http.RequestAborted);
            return await next(ctx);
        });
        member.MapGet("/users/me", (Caller caller) => Profile.From(caller.Account));
        member.MapPatch("/users/me", (NameInput input, Caller caller) => AccountService.Rename(caller.Account, input.DisplayName));
        member.MapDelete("/users/me", ([Microsoft.AspNetCore.Mvc.FromBody] DeleteInput input, Caller caller, AccountService service) =>
        {
            service.Delete(caller.Account, input.Password);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());
        member.MapDelete("/session", (Caller caller, AccountService service) =>
        {
            service.Logout(caller.Session);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());
        member.MapDelete("/sessions", async (Caller caller, AccountService service, CancellationToken ct) =>
        {
            await service.LogoutAllAsync(caller.Account, ct);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());
        member.MapPost("/password/change", async (ChangeInput input, Caller caller, AccountService service, CancellationToken ct) =>
        {
            await service.ChangePasswordAsync(caller.Account, input.CurrentPassword, input.NewPassword, ct);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());

        var admin = member.MapGroup("/admin/users");
        admin.AddEndpointFilter((ctx, next) => ctx.HttpContext.RequestServices.GetRequiredService<Caller>().Account.Role == Role.Admin
            ? next(ctx) : throw new AccountError(Failure.Forbidden));
        admin.MapPost("", (CreateUserInput input, AccountService service) =>
            Results.Json(service.Register(input.Email, input.DisplayName, input.Password, input.Role), statusCode: 201));
        admin.MapDelete("/{id:guid}", async (Guid id, Caller caller, AccountService service, CancellationToken ct) =>
        {
            await service.DeleteUserAsync(caller.Account, id, ct);
            return Results.NoContent();
        });
        admin.MapGet("", (Guid? cursor, int? limit, AccountService service, CancellationToken ct) =>
            service.ListUsersAsync(cursor, limit ?? 50, ct));
        admin.MapGet("/{id:guid}", async (Guid id, AccountService service, CancellationToken ct) =>
            Profile.From(await service.GetUserAsync(id, ct)));
        admin.MapPatch("/{id:guid}", (Guid id, AccessInput input, Caller caller, AccountService service, CancellationToken ct) =>
            service.SetAccessAsync(caller.Account, id, input.Role, input.Disabled, ct));
    }

    private sealed record ClearCookie;

    private static async Task<IResult> RequestMailAsync(EmailInput input, AccountService service, MailPurpose purpose, CancellationToken ct)
    {
        await service.RequestMailAsync(input.Email, purpose, ct);
        return Results.Accepted();
    }
}
