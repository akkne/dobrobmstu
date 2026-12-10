using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using News.Domain;
using News.Infrastructure;
using Xunit;

namespace News.Tests.Integration;

public sealed class NewsApiTests(NewsFixture fixture) : IClassFixture<NewsFixture>
{
    private const string Admin = "/api/v1/admin/news";
    private const string Public = "/api/v1/news";

    [Fact]
    public async Task PublicationLifecycle_DraftIsPrivateAndRevisionProtectsEveryWrite()
    {
        using var client = Authorized();
        using var anonymous = fixture.CreateClient();
        var created = await CreateAsync(client);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal(TestIdentity.AdminId, created.GetProperty("authorId").GetGuid());
        Assert.Equal(1, created.GetProperty("revision").GetInt64());
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"{Public}/{id}")).StatusCode);

        using var first = await client.PatchAsJsonAsync($"{Admin}/{id}", new { revision = 1, status = "published" });
        var publication = await JsonAsync(first, HttpStatusCode.OK);
        var publishedAt = publication.GetProperty("publishedAt").GetDateTimeOffset();
        var item = await JsonAsync(await anonymous.GetAsync($"{Public}/{id}"), HttpStatusCode.OK);
        Assert.Equal(id, item.GetProperty("id").GetGuid());
        Assert.False(item.TryGetProperty("revision", out _));
        Assert.False(item.TryGetProperty("authorId", out _));

        using var stale = await client.PatchAsJsonAsync($"{Admin}/{id}", new { revision = 1, title = "Old" });
        Assert.Equal("concurrent_update", (await JsonAsync(stale, HttpStatusCode.Conflict)).GetProperty("code").GetString());
        var edited = await JsonAsync(await client.PatchAsJsonAsync($"{Admin}/{id}", new { revision = 2, title = "Updated" }),
            HttpStatusCode.OK);
        Assert.Equal(publishedAt, edited.GetProperty("publishedAt").GetDateTimeOffset());

        var hidden = await JsonAsync(await client.PatchAsJsonAsync($"{Admin}/{id}", new { revision = 3, status = "draft" }),
            HttpStatusCode.OK);
        Assert.Equal(JsonValueKind.Null, hidden.GetProperty("publishedAt").ValueKind);
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"{Public}/{id}")).StatusCode);

        var republished = await JsonAsync(await client.PatchAsJsonAsync($"{Admin}/{id}", new { revision = 4, status = "published" }),
            HttpStatusCode.OK);
        Assert.True(republished.GetProperty("publishedAt").GetDateTimeOffset() > publishedAt);
        Assert.Equal(HttpStatusCode.Conflict, await DeleteAsync(client, id, 4));
        Assert.Equal(HttpStatusCode.NoContent, await DeleteAsync(client, id, 5));
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"{Public}/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"{Admin}/{id}")).StatusCode);
    }

    [Fact]
    public async Task List_WhenTimestampsTie_UsesIdCursorWithoutDuplicates()
    {
        var now = DateTimeOffset.UtcNow.AddMinutes(1);
        var ids = Enumerable.Range(0, 3).Select(_ => Guid.NewGuid()).ToArray();
        await using (var db = fixture.OpenDb())
        {
            foreach (var id in ids)
                db.Add(Article.Create(id, TestIdentity.AdminId, "Tied", "Markdown", NewsStatus.Published, now));
            await db.SaveChangesAsync();
        }

        using var client = fixture.CreateClient();
        var first = await JsonAsync(await client.GetAsync($"{Public}?limit=2"), HttpStatusCode.OK);
        var cursor = first.GetProperty("nextCursor").GetString()!;
        var second = await JsonAsync(await client.GetAsync($"{Public}?limit=1&cursor={cursor}"), HttpStatusCode.OK);
        var result = first.GetProperty("items").EnumerateArray().Concat(second.GetProperty("items").EnumerateArray())
            .Select(x => x.GetProperty("id").GetGuid()).ToArray();
        Assert.Equal(ids.OrderDescending(), result);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"{Public}?cursor=bad")).StatusCode);
        using var admin = Authorized();
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync($"{Admin}?cursor={cursor}")).StatusCode);
    }

    [Fact]
    public async Task Save_WhenTwoContextsLoadSameRevision_SecondCannotOverwrite()
    {
        using var client = Authorized();
        var id = (await CreateAsync(client)).GetProperty("id").GetGuid();
        await using var first = fixture.OpenDb();
        await using var second = fixture.OpenDb();
        var left = new NewsStore(first);
        var right = new NewsStore(second);
        var a = (await left.LoadForEditAsync(id, default))!;
        var b = (await right.LoadForEditAsync(id, default))!;
        a.Revise(1, "Winner", null, null, DateTimeOffset.UtcNow);
        b.Revise(1, "Stale", null, null, DateTimeOffset.UtcNow);
        await left.SaveAsync(default);
        var conflict = await Assert.ThrowsAsync<NewsException>(() => right.SaveAsync(default));
        Assert.Equal(NewsError.ConcurrentUpdate, conflict.Error);

        await using var verify = fixture.OpenDb();
        var stored = await verify.Articles.AsNoTracking().SingleAsync(x => x.Id == id);
        Assert.Equal("Winner", stored.Title);
        Assert.Equal(2, stored.Revision);
    }

    [Theory]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    [InlineData("revoked", HttpStatusCode.Unauthorized)]
    [InlineData("student", HttpStatusCode.Forbidden)]
    [InlineData("teacher", HttpStatusCode.Forbidden)]
    [InlineData("offline", HttpStatusCode.ServiceUnavailable)]
    public async Task AdminWrite_WhenSessionIneligible_IsRejected(string? session, HttpStatusCode expected)
    {
        using var client = Authorized(session);
        client.DefaultRequestHeaders.Add("X-User-Id", TestIdentity.AdminId.ToString());
        client.DefaultRequestHeaders.Add("X-Role", "admin");
        using var response = await client.PostAsJsonAsync(Admin, new { title = "Draft", body = "", status = "draft" });
        Assert.Equal(expected, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Public)).StatusCode);
    }

    [Fact]
    public async Task CookieWrite_WhenOriginMissingOrForeign_IsRejected()
    {
        using var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Add("Cookie", "__Host-sso=admin");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Admin)).StatusCode);
        var input = new { title = "Draft", body = "", status = "draft" };
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(Admin, input)).StatusCode);
        client.DefaultRequestHeaders.Add("Origin", "https://other.example.test");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(Admin, input)).StatusCode);
        client.DefaultRequestHeaders.Remove("Origin");
        client.DefaultRequestHeaders.Add("Origin", "https://portal.example.test");
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync(Admin, input)).StatusCode);
    }

    [Fact]
    public async Task Create_WhenIdentityFieldIsSupplied_RejectsInEnglish()
    {
        using var client = Authorized();
        client.DefaultRequestHeaders.AcceptLanguage.ParseAdd("en");
        var response = await JsonAsync(await client.PostAsJsonAsync(Admin,
            new { title = "Title", body = "", status = "draft", authorId = Guid.NewGuid() }), HttpStatusCode.BadRequest);
        Assert.Equal("Invalid request.", response.GetProperty("message").GetString());
    }

    [Fact]
    public async Task Migration_WhenAppliedAgain_MatchesModelAndPreservesRows()
    {
        using var client = Authorized();
        var id = (await CreateAsync(client)).GetProperty("id").GetGuid();
        await using var db = fixture.OpenDb();
        Assert.False(db.Database.HasPendingModelChanges());
        await db.Database.MigrateAsync();
        Assert.NotEmpty(await db.Database.GetAppliedMigrationsAsync());
        Assert.True(await db.Articles.AnyAsync(x => x.Id == id));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health/ready")).StatusCode);
    }

    private HttpClient Authorized(string? session = "admin")
    {
        var client = fixture.CreateClient();
        if (session is not null)
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session);
        return client;
    }

    private static async Task<JsonElement> CreateAsync(HttpClient client) =>
        await JsonAsync(await client.PostAsJsonAsync(Admin, new { title = "Draft", body = "News", status = "draft" }),
            HttpStatusCode.Created);

    private static async Task<HttpStatusCode> DeleteAsync(HttpClient client, Guid id, int revision)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"{Admin}/{id}");
        request.Headers.IfMatch.Add(new EntityTagHeaderValue($"\"{revision}\""));
        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        using (response)
        {
            Assert.Equal(expected, response.StatusCode);
            return await response.Content.ReadFromJsonAsync<JsonElement>();
        }
    }
}
