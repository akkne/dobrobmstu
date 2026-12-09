using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Sso.Application;
using Sso.Domain;
using Xunit;
using static Sso.Tests.TestApp;

namespace Sso.Tests;

public sealed class IdentityApiTests
{
    private const string Email = "student@example.test";

    [Fact]
    public async Task Session_WhenRotatedAndRevoked_InvalidatesOldCredentials()
    {
        await using var app = new TestApp(false);
        using var client = await app.StartAsync();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health/ready")).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await RegisterAsync(client, Email)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await RegisterAsync(client, Email.ToUpperInvariant())).StatusCode);
        var login = await LoginAsync(client, Email);
        Assert.Equal(Role.Student, login.User.Role);
        UseToken(client, login.RefreshToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("users/me")).StatusCode);
        UseToken(client, login.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await client.PatchAsJsonAsync("users/me", new { displayName = "Студент" })).StatusCode);

        var attempts = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ =>
            client.PostAsJsonAsync("session/refresh", new { login.RefreshToken })));
        Assert.Single(attempts, r => r.StatusCode == HttpStatusCode.Unauthorized);
        var renewed = await Assert.Single(attempts, r => r.IsSuccessStatusCode).Content.ReadFromJsonAsync<TokenPair>(JsonOptions);
        Assert.Equal("Студент", renewed!.User.DisplayName);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("users/me")).StatusCode);
        UseToken(client, renewed.AccessToken);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("session")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("session/refresh", new { renewed.RefreshToken })).StatusCode);
    }

    [Fact]
    public async Task Password_WhenMailDisabled_RequiresCurrentPasswordAndRevokesAllSessions()
    {
        await using var app = new TestApp(false);
        using var client = await app.StartAsync(cookies: true);
        await RegisterAsync(client, Email);
        foreach (var path in new[] { "password/forgot", "email/resend" })
        {
            var accepted = await client.PostAsJsonAsync(path, new { email = Email });
            Assert.Equal(HttpStatusCode.Accepted, accepted.StatusCode);
            Assert.Empty(await accepted.Content.ReadAsStringAsync());
        }
        Assert.Null(await app.ReadMailAsync(Email, MailPurpose.VerifyEmail));
        Assert.Null(await app.ReadMailAsync(Email, MailPurpose.ResetPassword));

        var first = await LoginAsync(client, Email);
        var second = await LoginAsync(client, Email);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("users/me")).StatusCode);
        var change = await client.PostAsJsonAsync("password/change", new { currentPassword = "incorrect", newPassword = NewPassword });
        Assert.Equal(HttpStatusCode.Unauthorized, change.StatusCode);
        change = await client.PostAsJsonAsync("password/change", new { currentPassword = Password, newPassword = NewPassword });
        Assert.Equal(HttpStatusCode.NoContent, change.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("users/me")).StatusCode);
        foreach (var session in new[] { first, second })
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("session/refresh", new { session.RefreshToken })).StatusCode);

        await LoginAsync(client, Email, NewPassword);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("sessions")).StatusCode);
        await LoginAsync(client, Email, NewPassword);
        using var delete = new HttpRequestMessage(HttpMethod.Delete, "users/me") { Content = JsonContent.Create(new { password = NewPassword }) };
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(delete)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("session", new { login = Email, password = NewPassword })).StatusCode);
    }

    [Fact]
    public async Task Recovery_WhenMailEnabled_ConsumesOnlyLatestTokenAndRevokesSessions()
    {
        await using var app = new TestApp(true);
        using var client = await app.StartAsync();
        await RegisterAsync(client, Email);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("session", new { login = Email, password = Password })).StatusCode);
        var initial = await app.ReadMailAsync(Email, MailPurpose.VerifyEmail);
        await client.PostAsJsonAsync("email/resend", new { email = Email });
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("email/confirm", new { token = initial })).StatusCode);
        var verify = await app.ReadMailAsync(Email, MailPurpose.VerifyEmail);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("email/confirm", new { token = verify })).StatusCode);
        var session = await LoginAsync(client, Email);
        Assert.True(session.User.EmailVerified);
        foreach (var address in new[] { Email, "unknown@example.test" })
            Assert.Equal(HttpStatusCode.Accepted, (await client.PostAsJsonAsync("password/forgot", new { email = address })).StatusCode);
        var expired = await app.ReadMailAsync(Email, MailPurpose.ResetPassword);
        app.Clock.Advance(TimeSpan.FromMinutes(31));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("password/reset", new { token = expired, newPassword = NewPassword })).StatusCode);
        await client.PostAsJsonAsync("password/forgot", new { email = Email });
        var token = await app.ReadMailAsync(Email, MailPurpose.ResetPassword);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("email/confirm", new { token })).StatusCode);
        var reset = new { token, newPassword = NewPassword };
        var results = await Task.WhenAll(client.PostAsJsonAsync("password/reset", reset), client.PostAsJsonAsync("password/reset", reset));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.NoContent);
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.BadRequest);
        Assert.Null(await app.ReadMailAsync(Email, MailPurpose.ResetPassword));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("session/refresh", new { session.RefreshToken })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("session", new { login = Email, password = Password })).StatusCode);
        await LoginAsync(client, Email, NewPassword);
    }

    [Fact]
    public async Task Access_WhenRoleOrStatusChanges_RequiresNewLogin()
    {
        await using var app = new TestApp(false);
        using var client = await app.StartAsync();
        await RegisterAsync(client, Email);
        var student = await LoginAsync(client, Email);
        Assert.Equal(Role.Student, student.User.Role);
        UseToken(client, student.AccessToken);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PatchAsJsonAsync("users/me", new { displayName = "A", role = "admin" })).StatusCode);
        await app.CreateAdminAsync("admin@example.test");
        var admin = await LoginAsync(client, "admin@example.test");
        UseToken(client, admin.AccessToken);
        var page = await client.GetFromJsonAsync<UserPage>("admin/users?limit=1", JsonOptions);
        Assert.Single(page!.Items);
        var next = await client.GetFromJsonAsync<UserPage>($"admin/users?cursor={page.NextCursor}&limit=1", JsonOptions);
        Assert.Null(next!.NextCursor);
        Assert.NotEqual(page.Items[0].Id, Assert.Single(next.Items).Id);
        var created = await client.PostAsJsonAsync("admin/users", new { email = "teacher@example.test", displayName = "Teacher", password = Password, role = "teacher" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var teacher = await created.Content.ReadFromJsonAsync<Profile>(JsonOptions);
        Assert.Equal(Role.Teacher, teacher!.Role);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"admin/users/{admin.User.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"admin/users/{teacher.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"admin/users/{teacher.Id}")).StatusCode);
        var path = $"admin/users/{student.User.Id}";
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PatchAsJsonAsync(path, new { role = "teacher", disabled = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("session", new { login = Email, password = Password })).StatusCode);
        await client.PatchAsJsonAsync(path, new { disabled = false });
        UseToken(client, student.AccessToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("users/me")).StatusCode);
        var promoted = await LoginAsync(client, Email);
        Assert.Equal(Role.Teacher, promoted.User.Role);
        UseToken(client, promoted.AccessToken);
        using var profile = await client.GetAsync("users/me");
        profile.EnsureSuccessStatusCode();
        var identity = await profile.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(student.User.Id, identity.GetProperty("id").GetGuid());
        Assert.Equal("teacher", identity.GetProperty("role").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("admin/users")).StatusCode);
    }

    [Fact]
    public async Task Authentication_WhenTokensExpire_RejectsBothInTheirOwnTime()
    {
        await using var app = new TestApp(false);
        using var client = await app.StartAsync();
        await RegisterAsync(client, Email);
        var session = await LoginAsync(client, Email);
        UseToken(client, session.AccessToken);
        app.Clock.Advance(TimeSpan.FromMinutes(16));
        foreach (var lang in new[] { "ru", "en" })
        {
            client.DefaultRequestHeaders.AcceptLanguage.Clear();
            client.DefaultRequestHeaders.AcceptLanguage.ParseAdd(lang);
            var expired = await client.GetAsync("users/me");
            Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);
            var error = await expired.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(lang == "ru" ? "Требуется вход." : "Sign in again.", error.GetProperty("message").GetString());
        }
        var response = await client.PostAsJsonAsync("session/refresh", new { session.RefreshToken });
        response.EnsureSuccessStatusCode();
        var rotated = await response.Content.ReadFromJsonAsync<TokenPair>(JsonOptions);
        app.Clock.Advance(TimeSpan.FromDays(30));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("session/refresh", new { rotated!.RefreshToken })).StatusCode);
    }
}
