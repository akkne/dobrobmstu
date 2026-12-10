using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;
using Xunit;
using static Sso.Tests.TestApp;

namespace Sso.Tests;

public sealed class TelegramLinkTests
{
    private const string Link = "users/me/telegram-link";
    private const string Internal = "/internal/v1/telegram";

    [Fact]
    public async Task Link_WhenRedeemed_GrantsOnlyRevocableTelegramReadIdentity()
    {
        await using var app = new TestApp(false);
        using var member = await app.StartAsync(cookies: true);
        using var bot = app.CreateClient();
        using var reader = app.CreateClient();
        const string email = "telegram@example.test";
        Assert.Equal(HttpStatusCode.Created, (await RegisterAsync(member, email)).StatusCode);
        var login = await LoginAsync(member, email);
        Assert.Equal(HttpStatusCode.Unauthorized, (await bot.GetAsync(Internal + "/recipients")).StatusCode);
        UseToken(bot, TelegramServiceKey);

        using var challenge = await member.PostAsync(Link, null);
        Assert.Equal(HttpStatusCode.Created, challenge.StatusCode);
        var url = new Uri((await JsonAsync(challenge)).GetProperty("url").GetString()!);
        var token = QueryHelpers.ParseQuery(url.Query)["start"].ToString();
        Assert.Equal("https://t.me/FixtureBot", url.GetLeftPart(UriPartial.Path));
        var input = new { token, chatId = 123456L, language = "en" };
        var redeemed = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => bot.PostAsJsonAsync(Internal + "/redeem", input)));
        Assert.Single(redeemed, x => x.StatusCode == HttpStatusCode.NoContent);
        Assert.Single(redeemed, x => x.StatusCode == HttpStatusCode.NotFound);
        Assert.True((await JsonAsync(await member.GetAsync(Link))).GetProperty("linked").GetBoolean());
        Assert.Equal([login.User.Id], (await bot.GetFromJsonAsync<Guid[]>(Internal + "/recipients"))!);
        Assert.Empty((await bot.GetFromJsonAsync<Guid[]>(Internal + $"/recipients?after={login.User.Id}"))!);

        var identity = await JsonAsync(await bot.GetAsync(Internal + "/resolve?chatId=123456"));
        Assert.Equal(login.User.Id, identity.GetProperty("id").GetGuid());
        Assert.Equal("en", identity.GetProperty("language").GetString());
        Assert.Equal("language", identity.GetProperty("setupStep").GetString());
        var linkId = identity.GetProperty("linkId").GetGuid();
        Task<HttpResponseMessage> SetPreference(string action, string value, Guid? generation = null) =>
            bot.PutAsJsonAsync(Internal + "/preferences", new { chatId = input.chatId, linkId = generation ?? linkId, action, value });

        Assert.Equal(HttpStatusCode.NotFound, (await SetPreference("continue", "group-1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SetPreference("language", "ru", Guid.NewGuid())).StatusCode);
        var language = await JsonAsync(await SetPreference("language", "ru"));
        Assert.Equal("group", language.GetProperty("setupStep").GetString());
        Assert.Equal("ru", language.GetProperty("language").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await SetPreference("group", "invalid/group")).StatusCode);
        await JsonAsync(await SetPreference("group", "group-2"));
        await JsonAsync(await SetPreference("continue", "group-1"));
        var saved = await JsonAsync(await bot.GetAsync(Internal + "/resolve?chatId=123456"));
        Assert.Equal(JsonValueKind.Null, saved.GetProperty("setupStep").ValueKind);
        Assert.Equal("group-2", saved.GetProperty("scheduleGroupId").GetString());
        Assert.Equal("ru", saved.GetProperty("language").GetString());

        var access = identity.GetProperty("accessToken").GetString()!;
        reader.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Telegram", access);
        Assert.Equal(HttpStatusCode.OK, (await reader.GetAsync(Internal + "/profile")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await reader.GetAsync("/api/v1/users/me")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await member.DeleteAsync(Link)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await reader.GetAsync(Internal + "/profile")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SetPreference("group", "group-1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bot.GetAsync(Internal + $"/resolve?userId={login.User.Id}")).StatusCode);
    }

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}
