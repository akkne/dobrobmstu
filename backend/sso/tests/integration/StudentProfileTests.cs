using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace Sso.Tests;

public sealed class StudentProfileTests
{
    private const string Path = "users/me/student-profile";
    private const string Email = "student-profile@example.test";

    [Fact]
    public async Task StudentProfile_RegistersWithCanonicalGroup_AndUpdatesOnlyOwnerData()
    {
        await using var app = new TestApp(false, new StudyGroupCatalogStub());
        using var client = await app.StartAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Path)).StatusCode);

        var missing = await RegisterAsync(client, "unknown");
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        Assert.Equal("study_group_not_found", (await missing.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        var created = await RegisterAsync(client, "иу5 – 12/4");
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var account = await created.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Иванов Иван Иванович", account.GetProperty("displayName").GetString());
        Assert.False(account.TryGetProperty("studentProfile", out _));
        Assert.False(account.TryGetProperty("studentIdNumber", out _));

        var session = await TestApp.LoginAsync(client, Email);
        TestApp.UseToken(client, session.AccessToken);
        var current = await client.GetFromJsonAsync<JsonElement>(Path);
        var original = current.GetProperty("studentProfile");
        Assert.Equal("ИУ5-12/4", original.GetProperty("groupName").GetString());
        Assert.Equal("00042", original.GetProperty("studentIdNumber").GetString());
        Assert.Equal("fullTime", original.GetProperty("studyMode").GetString());

        var invalidMode = await client.PatchAsJsonAsync(Path, Draft("иу5 − 12/5", "remote"));
        Assert.Equal(HttpStatusCode.BadRequest, invalidMode.StatusCode);
        var rejected = await client.PatchAsJsonAsync(Path, Draft("unknown"));
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Equal(current.GetRawText(), (await client.GetFromJsonAsync<JsonElement>(Path)).GetRawText());

        var saved = await client.PatchAsJsonAsync(Path, Draft("иу5 − 12/5"));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var updated = (await client.GetFromJsonAsync<JsonElement>(Path)).GetProperty("studentProfile");
        Assert.Equal("Петрова Анна Сергеевна", updated.GetProperty("fullName").GetString());
        Assert.Equal("ИУ5-12/5", updated.GetProperty("groupId").GetString());
        Assert.Equal("ИУ5-12/5", updated.GetProperty("groupName").GetString());
        Assert.Equal("0043-А", updated.GetProperty("studentIdNumber").GetString());
        Assert.Equal("partTime", updated.GetProperty("studyMode").GetString());

        using var other = app.CreateClient(new() { BaseAddress = client.BaseAddress!, HandleCookies = false });
        const string otherEmail = "other@example.test";
        Assert.Equal(HttpStatusCode.Created, (await TestApp.RegisterAsync(other, otherEmail)).StatusCode);
        TestApp.UseToken(other, (await TestApp.LoginAsync(other, otherEmail)).AccessToken);
        Assert.Equal(JsonValueKind.Null, (await other.GetFromJsonAsync<JsonElement>(Path)).GetProperty("studentProfile").ValueKind);
    }

    [Fact]
    public async Task Registration_WhenCatalogIsUnavailable_DoesNotCreateAccount()
    {
        await using var app = new TestApp(false);
        using var client = await app.StartAsync();

        var response = await RegisterAsync(client, "иу5 – 12/4");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("study_group_catalog_unavailable", (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        Assert.Equal(HttpStatusCode.Created, (await TestApp.RegisterAsync(client, Email)).StatusCode);
    }

    private static Task<HttpResponseMessage> RegisterAsync(HttpClient client, string group) =>
        client.PostAsJsonAsync("users", new
        {
            email = Email,
            password = TestApp.Password,
            studentProfile = new { fullName = " Иванов Иван Иванович ", group, studentIdNumber = "00042", studyMode = "fullTime" }
        });

    private static object Draft(string group, string studyMode = "partTime") =>
        new { fullName = "Петрова Анна Сергеевна", group, studentIdNumber = "0043-А", studyMode };
}
