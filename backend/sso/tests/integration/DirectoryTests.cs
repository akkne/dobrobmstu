using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;
using static Sso.Tests.TestApp;

namespace Sso.Tests;

public sealed class DirectoryTests
{
    [Fact]
    public async Task Directory_WhenSignedIn_ReturnsOnlyOtherActiveAccountsWithMatchingNames()
    {
        await using var app = new TestApp(false, new StudyGroupCatalogStub());
        using var client = await app.StartAsync();
        const string path = "users/directory";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync($"{path}?query=иванов")).StatusCode);

        using var registration = await client.PostAsJsonAsync("users", new
        {
            email = "student@example.test",
            password = Password,
            role = "student",
            studentProfile = new
            {
                fullName = "Иванов Иван Иванович",
                group = "иу5 – 12/4",
                studentIdNumber = "00042",
                studyMode = "fullTime"
            }
        });
        registration.EnsureSuccessStatusCode();
        var student = await registration.Content.ReadFromJsonAsync<JsonElement>();
        var studentId = student.GetProperty("id").GetGuid();

        using var teacher = await client.PostAsJsonAsync("users", new
        {
            email = "teacher@example.test",
            displayName = "Иванова Анна Ивановна",
            password = Password,
            role = "teacher"
        });
        teacher.EnsureSuccessStatusCode();
        UseToken(client, (await LoginAsync(client, "teacher@example.test")).AccessToken);

        var matches = await client.GetFromJsonAsync<JsonElement>($"{path}?query={Uri.EscapeDataString("ИВАНОВИЧ иванов")}");
        var result = Assert.Single(matches.GetProperty("items").EnumerateArray());
        Assert.Equal(studentId, result.GetProperty("id").GetGuid());
        Assert.Equal("Иванов Иван Иванович", result.GetProperty("fullName").GetString());
        Assert.Equal("student", result.GetProperty("role").GetString());
        Assert.Equal("ИУ5-12/4", result.GetProperty("groupName").GetString());
        Assert.Equal("fullTime", result.GetProperty("studyMode").GetString());
        Assert.False(result.TryGetProperty("email", out _));
        Assert.False(result.TryGetProperty("studentIdNumber", out _));

        var byId = await client.GetFromJsonAsync<JsonElement>($"{path}?id={studentId}");
        Assert.Equal(result.GetRawText(), Assert.Single(byId.GetProperty("items").EnumerateArray()).GetRawText());
        var bySurname = await client.GetFromJsonAsync<JsonElement>($"{path}?query={Uri.EscapeDataString("иванов")}");
        Assert.Single(bySurname.GetProperty("items").EnumerateArray());
        var wildcard = await client.GetFromJsonAsync<JsonElement>($"{path}?query=%25%25");
        Assert.Empty(wildcard.GetProperty("items").EnumerateArray());

        await app.CreateAdminAsync("admin@example.test");
        var admin = await LoginAsync(client, "admin@example.test");
        UseToken(client, admin.AccessToken);
        using var disabled = await client.PatchAsJsonAsync($"admin/users/{studentId}", new { disabled = true });
        disabled.EnsureSuccessStatusCode();
        var unavailable = await client.GetFromJsonAsync<JsonElement>($"{path}?id={studentId}");
        Assert.Empty(unavailable.GetProperty("items").EnumerateArray());
    }
}
