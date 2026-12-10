using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AiContext.Events;
using AiContext.Http;
using AiContext.Storage;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Xunit;
using static AiContext.Tests.PeerHandler;

namespace AiContext.Tests;

public sealed class QueryHttpTests
{
    [Fact]
    public async Task InternalQuery_RechecksCurrentSessionScopeVersionAndOwnerAvailability()
    {
        await using var server = new TestDatabase();
        await using var db = server.Open();
        await db.Database.MigrateAsync();
        var ownerStatus = HttpStatusCode.OK;
        var ssoStatus = HttpStatusCode.OK;
        var searchStatus = HttpStatusCode.OK;
        var version = 1;
        var ownerCalls = 0;
        var scheduleEmpty = false;
        string? selected = null;
        string? profileGroup = "ИУ5-12/4";
        var membershipCount = 0;
        var hasPublishedSchedule = false;
        var groupReadable = true;
        var at = DateTimeOffset.UtcNow;
        var title = "Lab";
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Database"] = server.ConnectionString,
            ["Context:ServiceKey"] = "test-key",
            ["Elasticsearch:BaseUrl"] = "http://elastic"
        });
        builder.AddContextService();
        builder.Services.RemoveAll<IHostedService>();
        foreach (var name in new[] { "sso", "scheduling", "elastic", "academic_directory", "portal", "planner" })
            builder.Services.AddHttpClient(name).ConfigurePrimaryHttpMessageHandler(() => new PeerHandler(request =>
            {
                if (name == "planner")
                {
                    Assert.Equal("/internal/v1/planner/time-advice", request.RequestUri!.AbsolutePath);
                    Assert.Equal(HttpMethod.Post, request.Method);
                    return Json(new { taskCount = 1 });
                }
                if (name == "portal")
                {
                    Assert.Equal("/api/v1/academic/me/group", request.RequestUri!.AbsolutePath);
                    return Json(new { selectedGroupId = selected });
                }
                if (name == "academic_directory")
                {
                    var groups = new[] { new { id = "g", name = "Managed" }, new { id = "g2", name = "Second" } };
                    if (request.RequestUri!.AbsolutePath == "/api/v1/groups") return Json(groups);
                    if (request.RequestUri.AbsolutePath == "/api/v1/academic/me") return Json(new { groups = groups.Take(membershipCount) });
                    Assert.Equal("/internal/v1/groups/g/access", request.RequestUri!.AbsolutePath);
                    return Json(new { canRead = groupReadable });
                }
                if (name == "sso")
                {
                    if (request.RequestUri!.AbsolutePath == "/api/v1/users/me/student-profile")
                        return Json(new { studentProfile = profileGroup == null ? null : new { groupId = profileGroup } });
                    Assert.Equal("/api/v1/users/me", request.RequestUri!.AbsolutePath);
                    return ssoStatus == HttpStatusCode.OK ? Json(new { id = Guid.NewGuid(), role = "student" }) : new(ssoStatus);
                }
                if (name == "elastic")
                    return searchStatus == HttpStatusCode.OK ? Json(new
                    {
                        timed_out = false,
                        _shards = new { failed = 0 },
                        hits = new
                        {
                            hits = new[] {
                        new { _source = new { source = "scheduling", entityType = "lesson", entityId = "a", entityVersion = 2 } } }
                        }
                    }) : new(searchStatus);
                ownerCalls++;
                if (ownerStatus != HttpStatusCode.OK) return new(ownerStatus);
                if (request.RequestUri!.AbsolutePath == "/api/v1/schedule-catalog/groups/schedule")
                {
                    var group = QueryHelpers.ParseQuery(request.RequestUri.Query)["group"].ToString();
                    if (group == "Managed" && !hasPublishedSchedule) return new(HttpStatusCode.NotFound);
                    Assert.Contains(group, new[] { "ИУ5-12/4", "Managed", "ИУ6-13" });
                    return Json(new { items = new[] { new { id = "catalog:20261211", title = "Lab", startsAt = at, endsAt = at.AddHours(1), status = "scheduled", room = "101", teacher = "Ivanov" } } });
                }
                if (request.RequestUri.AbsolutePath == "/api/v1/groups/g/schedule")
                {
                    var parameters = QueryHelpers.ParseQuery(request.RequestUri.Query);
                    Assert.Matches(@"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$", parameters["from"].ToString());
                    return Json(new { items = scheduleEmpty ? [] : new[] { new { id = "a", startsAt = at, revision = version } } });
                }
                Assert.Equal("/internal/v1/context/lesson/a", request.RequestUri.AbsolutePath);
                return Json(new
                {
                    entityType = "lesson",
                    entityId = "a",
                    entityVersion = version,
                    data = new { title, startsAt = at, roomId = "new", note = "secret", previousRoomId = "old" }
                });
            }));
        await using var app = builder.Build();
        app.MapContext();
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
        const string endpoint = "/internal/v1/context/query";
        var direct = new { intent = "current", source = "scheduling", entityType = "lesson", entityId = "a" };
        async Task<JsonElement> Query(object body, HttpStatusCode status = HttpStatusCode.OK)
        {
            using var response = await client.PostAsJsonAsync(endpoint, body);
            Assert.Equal(status, response.StatusCode);
            return await response.Content.ReadFromJsonAsync<JsonElement>();
        }

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health/ready")).StatusCode);
        await Query(direct, HttpStatusCode.Unauthorized);
        client.DefaultRequestHeaders.Add("X-Context-Key", "test-key");
        var unauthorized = await Query(direct, HttpStatusCode.Unauthorized);
        Assert.Contains("сессия", unauthorized.GetProperty("message").GetString());
        Assert.False(string.IsNullOrEmpty(unauthorized.GetProperty("requestId").GetString()));
        client.DefaultRequestHeaders.Add("Accept-Language", "ru;q=0.1, en-US;q=0.9");
        Assert.Contains("active session", (await Query(direct, HttpStatusCode.Unauthorized)).GetProperty("message").GetString());
        client.DefaultRequestHeaders.Add("Cookie", "other=private; __Host-sso=example");
        client.DefaultRequestHeaders.Add("Authorization", "Bearer example");
        client.DefaultRequestHeaders.Add("X-User-Id", "untrusted");
        ssoStatus = HttpStatusCode.Unauthorized;
        await Query(direct, HttpStatusCode.Unauthorized);
        Assert.Equal(0, ownerCalls);
        ssoStatus = HttpStatusCode.OK;
        var current = await Query(direct);
        Assert.Equal("new", current.GetProperty("facts")[0].GetProperty("data").GetProperty("roomId").GetString());
        Assert.DoesNotContain("secret", current.GetRawText());
        Assert.DoesNotContain("previousRoomId", current.GetRawText());
        var changes = new { intent = "changes", from = at.AddHours(-1), to = at.AddHours(1) };
        Assert.Empty((await Query(changes)).GetProperty("facts").EnumerateArray());
        var sink = new EventSink(db, TimeProvider.System, TestDatabase.Archive());
        await sink.StoreAsync(new("scheduling.events.v1", 0, 0, "lesson/a"u8.ToArray(), JsonSerializer.SerializeToUtf8Bytes(
            new
            {
                eventId = Guid.NewGuid(),
                type = "LessonRescheduled",
                schemaVersion = 1,
                source = "scheduling",
                entityType = "lesson",
                entityId = "a",
                entityVersion = 2,
                occurredAt = at,
                data = new { previousRoomId = "old" }
            })), default);
        Assert.Empty((await Query(changes)).GetProperty("facts").EnumerateArray());
        version = 2;
        var allowed = await Query(changes);
        Assert.Single(allowed.GetProperty("facts").EnumerateArray());
        Assert.True(allowed.GetProperty("completeness").GetProperty("hasVersionGaps").GetBoolean());
        Assert.DoesNotContain("old", allowed.GetRawText());
        var search = new { intent = "search", query = "Lab" };
        Assert.Single((await Query(search)).GetProperty("facts").EnumerateArray());
        title = "Hidden earlier title";
        Assert.Empty((await Query(search)).GetProperty("facts").EnumerateArray());
        ownerStatus = HttpStatusCode.NotFound;
        await Query(direct, HttpStatusCode.NotFound);
        Assert.Empty((await Query(changes)).GetProperty("facts").EnumerateArray());
        Assert.Empty((await Query(search)).GetProperty("facts").EnumerateArray());
        ownerStatus = HttpStatusCode.ServiceUnavailable;
        await Query(changes, HttpStatusCode.ServiceUnavailable);
        await Query(search, HttpStatusCode.ServiceUnavailable);
        await Query(direct, HttpStatusCode.ServiceUnavailable);
        var next = new { intent = "nextLesson", groupId = "g", from = at.AddHours(-1), to = at.AddHours(1) };
        await Query(next, HttpStatusCode.ServiceUnavailable);
        ownerStatus = HttpStatusCode.OK;
        searchStatus = HttpStatusCode.ServiceUnavailable;
        await Query(search, HttpStatusCode.ServiceUnavailable);
        Assert.Single((await Query(next)).GetProperty("facts").EnumerateArray());
        var implicitGroup = new { next.intent, next.from, next.to };
        var byProfile = await Query(implicitGroup);
        Assert.Equal("ИУ5-12/4", byProfile.GetProperty("groupId").GetString());
        Assert.Equal("Ivanov", byProfile.GetProperty("catalogLessons")[0].GetProperty("teacher").GetString());
        var advice = await Query(new { intent = "timeAdvice" });
        Assert.Equal("ИУ5-12/4", advice.GetProperty("groupName").GetString());
        Assert.Equal(1, advice.GetProperty("advice").GetProperty("taskCount").GetInt32());
        selected = "ИУ6-13";
        Assert.Equal(selected, (await Query(implicitGroup)).GetProperty("groupId").GetString());
        await Query(new { next.intent, next.from, next.to, groupId = "unknown" }, HttpStatusCode.NotFound);
        selected = null;
        profileGroup = null;
        Assert.Equal("group_required", (await Query(implicitGroup, HttpStatusCode.Conflict)).GetProperty("code").GetString());
        membershipCount = 1;
        Assert.Equal("g", (await Query(implicitGroup)).GetProperty("groupId").GetString());
        membershipCount = 2;
        await Query(implicitGroup, HttpStatusCode.Conflict);
        hasPublishedSchedule = true;
        Assert.Single((await Query(next)).GetProperty("catalogLessons").EnumerateArray());
        hasPublishedSchedule = false;
        var groupChanges = new { changes.intent, changes.from, changes.to, groupId = "g" };
        Assert.Single((await Query(groupChanges)).GetProperty("facts").EnumerateArray());
        groupReadable = false;
        await Query(groupChanges, HttpStatusCode.NotFound);
        groupReadable = true;
        scheduleEmpty = true;
        Assert.Empty((await Query(groupChanges)).GetProperty("facts").EnumerateArray());
        Assert.Empty((await Query(next)).GetProperty("facts").EnumerateArray());
        await Query(new { intent = "current", source = "http://external", entityType = "lesson", entityId = "a" }, HttpStatusCode.BadRequest);
        await Query(new { intent = "current", source = "scheduling", entityType = "..", entityId = "a" }, HttpStatusCode.BadRequest);
    }
}
