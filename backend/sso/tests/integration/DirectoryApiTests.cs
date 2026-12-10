using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Sso.Application;
using Sso.Domain;
using Xunit;
using static Sso.Tests.TestApp;

namespace Sso.Tests;

public sealed class DirectoryApiTests
{
    [Fact]
    public async Task Directory_SearchesByFullNameAndRole_WithoutLeakingPrivateFields()
    {
        await using var app = new TestApp(false, new StudyGroupCatalogStub());
        using var client = await app.StartAsync();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("users/directory")).StatusCode);

        const string adminEmail = "dir-admin@example.test";
        const string studentEmail = "dir-student@example.test";
        const string leadEmail = "dir-lead@example.test";
        const string disabledEmail = "dir-disabled@example.test";
        const string teacherEmail = "dir-teacher@example.test";

        await app.CreateAdminAsync(adminEmail);
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("users", new
        {
            email = studentEmail,
            password = Password,
            role = "student",
            studentProfile = new
            {
                fullName = "Соколов Кирилл Дмитриевич",
                group = "иу5 – 12/4",
                studentIdNumber = "00091",
                studyMode = "fullTime"
            }
        })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("users", new
        {
            email = leadEmail,
            password = Password,
            role = "student",
            studentProfile = new
            {
                fullName = "Морозова Екатерина Сергеевна",
                group = "иу5 – 12/4",
                studentIdNumber = "00092",
                studyMode = "fullTime"
            }
        })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await RegisterAsync(client, disabledEmail)).StatusCode);

        var adminSession = await LoginAsync(client, adminEmail);
        UseToken(client, adminSession.AccessToken);

        var leadAccount = (await client.GetFromJsonAsync<UserPage>("admin/users", JsonOptions))!
            .Items.Single(u => u.Email == leadEmail);
        var disabledAccount = (await client.GetFromJsonAsync<UserPage>("admin/users", JsonOptions))!
            .Items.Single(u => u.Email == disabledEmail);

        Assert.Equal(HttpStatusCode.OK, (await client.PatchAsJsonAsync($"admin/users/{leadAccount.Id}", new
        {
            role = "lead",
            leadGroupId = "ИУ5-12/4"
        })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PatchAsJsonAsync($"admin/users/{disabledAccount.Id}", new
        {
            disabled = true
        })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("admin/users", new
        {
            email = teacherEmail,
            displayName = "Воронов Алексей Сергеевич",
            password = Password,
            role = "teacher"
        })).StatusCode);

        UseToken(client, adminSession.AccessToken);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("users/directory?role=unknown")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("users/directory?limit=99")).StatusCode);

        var byName = await client.GetFromJsonAsync<JsonElement>("users/directory?query=%D0%BC%D0%BE%D1%80%D0%BE%D0%B7%D0%BE%D0%B2%D0%B0");
        var leadItem = Assert.Single(byName.GetProperty("items").EnumerateArray());
        Assert.Equal("Морозова Екатерина Сергеевна", leadItem.GetProperty("fullName").GetString());
        Assert.Equal("lead", leadItem.GetProperty("role").GetString());
        Assert.Equal("ИУ5-12/4", leadItem.GetProperty("groupName").GetString());
        Assert.Equal("ИУ5-12/4", leadItem.GetProperty("leadGroupId").GetString());
        Assert.Equal("fullTime", leadItem.GetProperty("studyMode").GetString());
        Assert.False(leadItem.TryGetProperty("email", out _));
        Assert.False(leadItem.TryGetProperty("contactEmail", out _));
        Assert.False(leadItem.TryGetProperty("studentIdNumber", out _));

        var allStudents = await client.GetFromJsonAsync<JsonElement>("users/directory?role=student");
        var studentEntry = Assert.Single(allStudents.GetProperty("items").EnumerateArray());
        Assert.Equal("Соколов Кирилл Дмитриевич", studentEntry.GetProperty("fullName").GetString());

        var allUsers = await client.GetFromJsonAsync<JsonElement>("users/directory");
        Assert.DoesNotContain(allUsers.GetProperty("items").EnumerateArray(),
            item => item.GetProperty("id").GetString() == disabledAccount.Id.ToString());

        var cardResponse = await client.GetFromJsonAsync<JsonElement>($"users/directory/{leadAccount.Id}");
        Assert.Equal("Морозова Екатерина Сергеевна", cardResponse.GetProperty("fullName").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"users/directory/{disabledAccount.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"users/directory/{Guid.NewGuid()}")).StatusCode);
    }
}
