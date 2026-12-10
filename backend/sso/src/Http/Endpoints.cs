using Sso.Application;
using Sso.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Sso.Configuration;
using Sso.Http.Requests;

namespace Sso.Http;

public static class Endpoints
{
    public static void MapSso(this WebApplication app)
    {
        var api = app.MapGroup(ApiRoutes.Api);
        api.AddEndpointFilter<TransactionFilter>();

        var guest = api.MapGroup("").RequireRateLimiting(HttpConfiguration.PublicPolicy);
        guest.MapPost(ApiRoutes.Users, async (RegisterInput input, IAccountService service, CancellationToken ct) =>
            Results.Json(await service.RegisterPublicAsync(input.Email, input.DisplayName, input.Password, input.StudentProfile?.ToDraft(), input.Role, ct),
                statusCode: StatusCodes.Status201Created));
        guest.MapPost(ApiRoutes.Session, (LoginInput input, ISessionService service, CancellationToken ct) =>
            service.LoginAsync(input.Login, input.Password, ct));
        guest.MapPost(ApiRoutes.Refresh, (RefreshInput input, ISessionService service, CancellationToken ct) =>
            service.RefreshAsync(input.RefreshToken, ct));
        guest.MapPost(ApiRoutes.ResendEmail, async (EmailInput input, IAccountRecovery service, CancellationToken ct) =>
        {
            await service.RequestVerificationAsync(input.Email, ct);
            return Results.Accepted();
        });
        app.MapGet(ApiRoutes.Api + ApiRoutes.TelegramPasswordReset, (IOptions<TelegramOptions> options) =>
            Results.Ok(new { url = options.Value.Enabled ? $"https://t.me/{options.Value.BotName}?start=reset_password" : null }))
            .RequireRateLimiting(HttpConfiguration.PublicPolicy);
        guest.MapPost(ApiRoutes.ResetPassword, async (ResetInput input, IAccountRecovery service, IOptions<TelegramOptions> options, CancellationToken ct) =>
        {
            if (!options.Value.Enabled) throw new AccountError(Failure.InvalidToken);
            await service.ResetPasswordAsync(input.Token, input.NewPassword, ct);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());
        guest.MapPost(ApiRoutes.ConfirmEmail, async (ConfirmInput input, IAccountRecovery service, CancellationToken ct) =>
        {
            await service.ConfirmEmailAsync(input.Token, ct);
            return Results.NoContent();
        });

        var member = api.MapGroup("");
        member.AddEndpointFilter<AuthenticationFilter>();
        member.MapGet(ApiRoutes.UsersDirectory, async (string? query, [FromQuery] Guid[] id, string? role,
            int? limit, Caller caller, IAccountService service, CancellationToken ct) =>
        {
            Role? parsedRole = null;
            if (role is not null)
            {
                if (!Enum.TryParse<Role>(role.Trim(), ignoreCase: true, out var parsed) ||
                    parsed is not (Role.Student or Role.Lead or Role.Teacher or Role.Admin))
                    throw new AccountError(Failure.InvalidInput);
                parsedRole = parsed;
            }
            return new { items = await service.FindDirectoryEntriesAsync(caller.Account.Id, query, id, parsedRole, limit, ct) };
        });
        member.MapGet(ApiRoutes.UsersDirectory + ApiRoutes.ById, async (Guid id, Caller caller,
            IAccountService service, CancellationToken ct) =>
        {
            var items = await service.FindDirectoryEntriesAsync(caller.Account.Id, null, [id], null, null, ct);
            return items.Count == 0 ? Results.NotFound() : Results.Ok(items[0]);
        });
        member.MapGet(ApiRoutes.MyProfile, (Caller caller) => Profile.From(caller.Account));
        member.MapPatch(ApiRoutes.MyProfile, (NameInput input, Caller caller, IAccountService service) => service.Rename(caller.Account, input.DisplayName));
        member.MapGet(ApiRoutes.MyStudentProfile, (Caller caller) =>
            new { studentProfile = StudentProfile.From(caller.Account) });
        member.MapPatch(ApiRoutes.MyStudentProfile, (StudentProfileInput input, Caller caller, IAccountService service, CancellationToken ct) =>
            service.UpdateStudentProfileAsync(caller.Account, input.ToDraft(), ct));
        member.MapGet(ApiRoutes.MyProfile + "/details", (Caller caller) =>
            new ProfileDetails(caller.Account.ContactEmail, caller.Account.Avatar));
        member.MapPatch(ApiRoutes.MyProfile + "/details", (ProfileDetailsInput input, Caller caller) =>
        {
            if (input.ContactEmail == null && input.Avatar == null) throw new AccountError(Failure.InvalidInput);
            if (input.ContactEmail != null)
                caller.Account.ContactEmail = input.ContactEmail.Length == 0 ? null : Rules.Email(input.ContactEmail);
            if (input.Avatar != null)
                caller.Account.Avatar = input.Avatar.Length == 0 ? null : Rules.Avatar(input.Avatar);
            return new ProfileDetails(caller.Account.ContactEmail, caller.Account.Avatar);
        });
        member.MapDelete(ApiRoutes.MyProfile, ([FromBody] DeleteInput input, Caller caller, IAccountService service) =>
        {
            service.Delete(caller.Account, input.Password);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());
        member.MapDelete(ApiRoutes.Session, (Caller caller, ISessionService service) =>
        {
            service.Logout(caller.Session);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());
        member.MapDelete(ApiRoutes.Sessions, async (Caller caller, ISessionService service, CancellationToken ct) =>
        {
            await service.LogoutAllAsync(caller.Account, ct);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());
        member.MapPost(ApiRoutes.ChangePassword, async (ChangeInput input, Caller caller, IAccountRecovery service, CancellationToken ct) =>
        {
            await service.ChangePasswordAsync(caller.Account, input.CurrentPassword, input.NewPassword, ct);
            return Results.NoContent();
        }).WithMetadata(new ClearCookie());

        var admin = member.MapGroup(ApiRoutes.AdminUsers);
        admin.AddEndpointFilter<AdminFilter>();
        admin.MapGet("/overview", AccountOverview.ReadAsync);
        admin.MapPost("", (CreateUserInput input, IAccountService service) =>
            Results.Json(service.Register(input.Email, input.DisplayName, input.Password, input.Role, input.LeadGroupId), statusCode: StatusCodes.Status201Created));
        admin.MapDelete(ApiRoutes.ById, async (Guid id, Caller caller, IAccountService service, CancellationToken ct) =>
        {
            await service.DeleteUserAsync(caller.Account, id, ct);
            return Results.NoContent();
        });
        admin.MapGet("", (Guid? cursor, int? limit, IAccountService service, CancellationToken ct) =>
            service.ListUsersAsync(cursor, limit ?? AccountLimits.DefaultPageSize, ct));
        admin.MapGet(ApiRoutes.ById, async (Guid id, IAccountService service, CancellationToken ct) =>
            Profile.From(await service.GetUserAsync(id, ct)));
        admin.MapPatch(ApiRoutes.ById, (Guid id, AccessInput input, Caller caller, IAccountService service, CancellationToken ct) =>
            service.SetAccessAsync(caller.Account, id, input.Role, input.Disabled, ct, input.LeadGroupId));
    }
}
