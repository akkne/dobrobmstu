using System.Collections.Concurrent;
using System.Diagnostics.Metrics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using AcademicDirectory.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AcademicDirectory.Tests;

public sealed class DirectoryHttpTests
{
    private const string Admin = "admin/academic/";
    private const string Header = "studentProfileId,offeringId,assessmentId,value,scale,assessedAt\n";

    private static void As(HttpClient c, string token) => c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{response.RequestMessage?.RequestUri}: {(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<JsonElement> AddAsync(HttpClient c, string path, object data) => await JsonAsync(await c.PostAsJsonAsync(Admin + path, data));
    private static async Task<JsonElement> GetAsync(HttpClient c, string path) => await JsonAsync(await c.GetAsync(path));

    private static async Task SeedAsync(TestApp app, HttpClient c)
    {
        As(c, "admin");
        await AddAsync(c, "groups", new { id = "g", name = "Group" });
        await AddAsync(c, "groups", new { id = "new", name = "New" });
        await AddAsync(c, "profiles", new { id = "s", name = "Student", accountId = app.Sso.Student });
        await AddAsync(c, "memberships", new { id = "m", studentProfileId = "s", groupId = "g", validFrom = "2026-09-01" });
        await AddAsync(c, "offerings", new { id = "o", name = "Physics", termId = "fall", groupIds = new[] { "g" } });
    }

    [Fact]
    public async Task LessonGradebook_EnforcesRosterAndRevisions_AndPublishesOnlyCommittedGrades()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        await SeedAsync(app, c);
        await AddAsync(c, "profiles", new { id = "s2", name = "Other student" });
        await AddAsync(c, "memberships", new { id = "m2", studentProfileId = "s2", groupId = "g", validFrom = "2026-09-01" });
        await AddAsync(c, "teachers", new { id = "t", name = "Teacher", accountId = app.Sso.Teacher });
        await AddAsync(c, "subgroups", new { id = "sub", name = "Lab", groupId = "g", offeringId = "o" });
        await AddAsync(c, "subgroup-memberships", new { id = "sm", subgroupId = "sub", studentProfileId = "s", validFrom = "2026-12-09" });
        await AddAsync(c, "teaching-assignments", new { id = "a", teacherId = "t", offeringId = "o", subgroupId = "sub", validFrom = "2026-09-01" });
        var starts = DateTimeOffset.Parse("2026-12-08T22:00:00Z");
        var lesson = new AcademicDirectory.Application.GradebookLesson("lesson", "Physics", starts, starts.AddHours(1), ["g"], [], "o", 5);
        app.Schedule.Lessons.Add("lesson", lesson);
        app.Schedule.Lessons.Add("another-teacher", lesson with { Id = "another-teacher" });
        app.Schedule.Lessons.Add("subgroup", lesson with { Id = "subgroup", SubgroupIds = ["sub"] });
        const string root = "academic/gradebook/lessons/";
        const string path = root + "lesson";
        const string lab = path + "/students/s/assessments/lab";
        var points = new { lessonRevision = 5, revision = 0, points = 0m, maxPoints = 10m };

        Assert.Equal(2, (await GetAsync(c, path)).GetProperty("students").GetArrayLength());
        Assert.Single((await GetAsync(c, root + "subgroup")).GetProperty("students").EnumerateArray());
        var adminGrade = await JsonAsync(await c.PutAsJsonAsync(path + "/students/s2/assessments/seminar", points));
        Assert.Equal("seminar", adminGrade.GetProperty("assessmentKind").GetString());

        As(c, "teacher");
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync(root + "another-teacher")).StatusCode);
        Assert.Equal("s", Assert.Single((await GetAsync(c, path)).GetProperty("students").EnumerateArray()).GetProperty("studentProfileId").GetString());
        Assert.Empty((await GetAsync(c, path)).GetProperty("grades").EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await c.PutAsJsonAsync(path + "/students/s2/assessments/lab", points)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await c.PutAsJsonAsync(lab, points with { lessonRevision = 4 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsJsonAsync(lab, points with { points = 10.01m })).StatusCode);
        var created = await JsonAsync(await c.PutAsJsonAsync(lab, points));
        Assert.Equal("0", created.GetProperty("value").GetString());
        Assert.Equal(starts, created.GetProperty("assessedAt").GetDateTimeOffset());
        Assert.Equal(HttpStatusCode.Conflict, (await c.PutAsJsonAsync(lab, points)).StatusCode);
        var changed = await JsonAsync(await c.PutAsJsonAsync(lab, points with { revision = 1, points = 7.25m }));
        Assert.Equal(2, changed.GetProperty("revision").GetInt32());

        As(c, "student");
        Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PutAsJsonAsync(lab, points)).StatusCode);
        var personal = Assert.Single((await GetAsync(c, "academic/me/grades")).GetProperty("items").EnumerateArray());
        Assert.Equal("Physics", personal.GetProperty("subject").GetString());
        Assert.Equal("7.25", personal.GetProperty("value").GetString());
        Assert.Equal("lab", personal.GetProperty("assessmentKind").GetString());
        As(c, "other");
        Assert.Empty((await GetAsync(c, "academic/me/grades")).GetProperty("items").EnumerateArray());

        As(c, "admin");
        using var deletion = new HttpRequestMessage(HttpMethod.Delete,
            path + "/grades/" + created.GetProperty("gradeId").GetString() + "?lessonRevision=5");
        deletion.Headers.TryAddWithoutValidation("If-Match", "2");
        Assert.Equal(HttpStatusCode.NoContent, (await c.SendAsync(deletion)).StatusCode);
        As(c, "student");
        Assert.Empty((await GetAsync(c, "academic/me/grades")).GetProperty("items").EnumerateArray());
        await using var db = app.Open();
        Assert.Equal(4, await db.Outbox.CountAsync(x => x.EntityType == "grade"));
    }

    [Fact]
    public async Task TelegramGroups_WhenProfileIsAdmin_ExcludesUnrelatedGroupsAndRejectsWebCommands()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        await SeedAsync(app, c);
        Assert.Equal(2, (await GetAsync(c, "groups")).GetArrayLength());
        const string groups = "/internal/v1/telegram/groups";
        const string catalog = "/internal/v1/telegram/schedule-groups?query=NEW";
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(groups)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(catalog)).StatusCode);

        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Telegram", "admin");
        Assert.Empty((await GetAsync(c, groups)).EnumerateArray());
        Assert.False((await GetAsync(c, groups + "/g/access")).GetProperty("canRead").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("groups")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await c.PostAsJsonAsync(Admin + "groups", new { id = "unrelated", name = "Unrelated" })).StatusCode);

        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Telegram", "student");
        Assert.Equal("g", Assert.Single((await GetAsync(c, groups)).EnumerateArray()).GetProperty("id").GetString());
        Assert.False((await GetAsync(c, groups + "/new/access")).GetProperty("canRead").GetBoolean());
        var scheduleGroup = Assert.Single((await GetAsync(c, catalog)).EnumerateArray());
        Assert.Equal("new", scheduleGroup.GetProperty("id").GetString());
        Assert.Equal(new[] { "id", "name" }, scheduleGroup.EnumerateObject().Select(x => x.Name));
    }

    [Fact]
    public async Task Directory_TransferAndRevocation_EnforceCurrentScopeForEveryLookup()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/health/ready")).StatusCode);
        c.DefaultRequestHeaders.AcceptLanguage.ParseAdd("en");
        var unauthorized = await c.GetAsync("academic/me");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        Assert.Equal("A valid session is required.", (await unauthorized.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString());
        await SeedAsync(app, c);
        await AddAsync(c, "rooms", new { id = "r", building = "Main", number = "204", capacity = 24 });
        await AddAsync(c, "teachers", new { id = "t", name = "Teacher", accountId = app.Sso.Teacher, officeRoomId = "r", publicContact = "office" });
        await AddAsync(c, "subgroups", new { id = "sub", name = "Lab", groupId = "g", offeringId = "o" });
        await AddAsync(c, "teaching-assignments", new { id = "a", teacherId = "t", offeringId = "o", validFrom = "2026-09-01" });
        await AddAsync(c, "subgroup-memberships", new { id = "sm", subgroupId = "sub", studentProfileId = "s", validFrom = "2026-09-01" });
        var grant = new { id = "role", personId = "s", groupId = "g", role = "headman", validFrom = "2026-09-01" };
        await AddAsync(c, "group-role-assignments", grant);

        As(c, "other");
        Assert.Equal("unlinked", (await GetAsync(c, "academic/me")).GetProperty("linkStatus").GetString());
        Assert.False((await GetAsync(c, "/internal/v1/groups/g/access")).GetProperty("canRead").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("groups/g")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync(Admin + "groups", new { id = "x", name = "X" })).StatusCode);
        As(c, "teacher");
        Assert.True((await GetAsync(c, "/internal/v1/groups/g/access")).GetProperty("canPublish").GetBoolean());
        As(c, "student");
        var scope = await GetAsync(c, "/internal/v1/groups/g/access");
        Assert.True(scope.GetProperty("canPublish").GetBoolean());
        Assert.Equal("sub", scope.GetProperty("subgroupIds")[0].GetString());
        Assert.Equal("s", (await GetAsync(c, "groups/g/members?on=2026-09-01"))[0].GetProperty("studentProfileId").GetString());
        Assert.Equal("204", (await GetAsync(c, "directory/rooms/r")).GetProperty("number").GetString());
        Assert.Equal("fall", (await GetAsync(c, "academic/me/offerings?termId=fall"))[0].GetProperty("termId").GetString());
        Assert.Equal("t", (await GetAsync(c, "offerings/o")).GetProperty("teachers")[0].GetProperty("teacherId").GetString());
        Assert.Equal("t", (await GetAsync(c, "teachers?query=Teach"))[0].GetProperty("id").GetString());
        Assert.Equal("office", (await GetAsync(c, "teachers/t")).GetProperty("publicContact").GetString());
        foreach (var target in new[] { "group/g", "teacher/t", "room/r", "membership/m", "profile/s", "subgroup/sub", "offering/o", "groupRole/role", "subgroupMembership/sm" })
            Assert.Equal(1, (await GetAsync(c, "/internal/v1/context/" + target)).GetProperty("entityVersion").GetInt32());

        As(c, "admin");
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync(Admin + "group-role-assignments/role")).StatusCode);
        As(c, "student");
        Assert.False((await GetAsync(c, "/internal/v1/groups/g/access")).GetProperty("canPublish").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("groups/g/members?on=2026-09-01")).StatusCode);
        As(c, "admin");
        await AddAsync(c, "group-transfers", new { studentProfileId = "s", fromGroupId = "g", toGroupId = "new", effectiveOn = "2026-12-10" });
        Assert.Equal(1, (await GetAsync(c, "groups/g/members?on=2026-12-09")).GetArrayLength());
        Assert.Equal(0, (await GetAsync(c, "groups/g/members?on=2026-12-10")).GetArrayLength());
        As(c, "student");
        Assert.False((await GetAsync(c, "/internal/v1/groups/g/access")).GetProperty("canRead").GetBoolean());
        foreach (var target in new[] { "group/g", "membership/m", "groupRole/role", "subgroup/sub", "subgroupMembership/sm", "offering/o" })
            Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/internal/v1/context/" + target)).StatusCode);
        Assert.Equal("new", (await GetAsync(c, "groups"))[0].GetProperty("id").GetString());
        c.DefaultRequestHeaders.Authorization = null;
        c.DefaultRequestHeaders.Add("Cookie", "other_cookie=private; __Host-sso=student");
        Assert.Equal("linked", (await GetAsync(c, "academic/me")).GetProperty("linkStatus").GetString());
        app.Sso.Offline = true;
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await c.GetAsync("/internal/v1/context/group/new")).StatusCode);
    }

    [Fact]
    public async Task OfferingAccess_RequiresCurrentWholeCourseAssignmentForTeacherPublication()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        const string path = "/internal/v1/offerings/o/access";
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(path)).StatusCode);
        await SeedAsync(app, c);
        await AddAsync(c, "offerings", new { id = "other-course", name = "Chemistry", termId = "fall", groupIds = new[] { "g" } });
        await AddAsync(c, "offerings", new { id = "individual", name = "Elective", termId = "fall", groupIds = Array.Empty<string>(), studentProfileIds = new[] { "s" } });
        await AddAsync(c, "group-role-assignments", new { personId = "s", groupId = "g", role = "headman", validFrom = "2026-09-01" });
        await AddAsync(c, "teachers", new { id = "t", name = "Teacher", accountId = app.Sso.Teacher });
        await AddAsync(c, "subgroups", new { id = "lab", name = "Lab", groupId = "g", offeringId = "o" });
        await AddAsync(c, "teaching-assignments", new { teacherId = "t", offeringId = "other-course", validFrom = "2026-09-01" });
        await AddAsync(c, "teaching-assignments", new { teacherId = "t", offeringId = "o", validFrom = "2026-12-11" });

        await AssertAccessAsync(path, true, true);
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/internal/v1/offerings/missing/access")).StatusCode);
        As(c, "other");
        await AssertAccessAsync(path, false, false);
        c.DefaultRequestHeaders.Authorization = null;
        c.DefaultRequestHeaders.Add("Cookie", "other_cookie=private; __Host-sso=student");
        await AssertAccessAsync(path, true, false);
        await AssertAccessAsync("/internal/v1/offerings/individual/access", true, false);
        c.DefaultRequestHeaders.Remove("Cookie");

        As(c, "teacher");
        await AssertAccessAsync("/internal/v1/offerings/other-course/access", true, true);
        await AssertAccessAsync(path, false, false);
        As(c, "admin");
        await AddAsync(c, "teaching-assignments", new { id = "sub-only", teacherId = "t", offeringId = "o", subgroupId = "lab", validFrom = "2026-09-01" });
        As(c, "teacher");
        await AssertAccessAsync(path, true, false);
        As(c, "admin");
        await AddAsync(c, "teaching-assignments", new { id = "whole", teacherId = "t", offeringId = "o", validFrom = "2026-12-10" });
        As(c, "teacher");
        await AssertAccessAsync(path, true, true);
        As(c, "admin");
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync(Admin + "teaching-assignments/whole")).StatusCode);
        As(c, "teacher");
        await AssertAccessAsync(path, true, false);
        As(c, "admin");
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync(Admin + "teaching-assignments/sub-only")).StatusCode);
        As(c, "teacher");
        await AssertAccessAsync(path, false, false);
        app.Sso.Offline = true;
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await c.GetAsync(path)).StatusCode);

        async Task AssertAccessAsync(string route, bool canRead, bool canPublish)
        {
            var result = await GetAsync(c, route);
            Assert.Equal(2, result.EnumerateObject().Count());
            Assert.Equal(canRead, result.GetProperty("canRead").GetBoolean());
            Assert.Equal(canPublish, result.GetProperty("canPublish").GetBoolean());
        }
    }

    [Fact]
    public async Task Subgroup_EndDatedLinks_RemoveStudentAndTeacherScopeImmediately()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        await SeedAsync(app, c);
        await AddAsync(c, "teachers", new { id = "t", name = "Teacher", accountId = app.Sso.Teacher });
        await AddAsync(c, "subgroups", new { id = "sub", name = "Lab", groupId = "g", offeringId = "o" });
        await AddAsync(c, "subgroup-memberships", new { id = "sm", subgroupId = "sub", studentProfileId = "s", validFrom = "2026-09-01" });
        await AddAsync(c, "teaching-assignments", new { id = "a", teacherId = "t", subgroupId = "sub", offeringId = "o", validFrom = "2026-09-01" });
        As(c, "teacher");
        var before = await GetAsync(c, "/internal/v1/groups/g/access");
        Assert.True(before.GetProperty("canRead").GetBoolean());
        Assert.False(before.GetProperty("canPublish").GetBoolean());
        Assert.Equal("sub", before.GetProperty("subgroupIds")[0].GetString());
        As(c, "admin");
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync(Admin + "subgroup-memberships/sm")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync(Admin + "teaching-assignments/a")).StatusCode);
        As(c, "student");
        var after = await GetAsync(c, "/internal/v1/groups/g/access");
        Assert.True(after.GetProperty("canRead").GetBoolean());
        Assert.Empty(after.GetProperty("subgroupIds").EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/internal/v1/context/subgroup/sub")).StatusCode);
        As(c, "teacher");
        Assert.False((await GetAsync(c, "/internal/v1/groups/g/access")).GetProperty("canRead").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/internal/v1/context/teachingAssignment/a")).StatusCode);
    }

    [Fact]
    public async Task Membership_ConcurrentOverlappingPeriods_CommitOnlyOneGroupAndEvent()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        As(c, "admin");
        await AddAsync(c, "groups", new { id = "g1", name = "First" });
        await AddAsync(c, "groups", new { id = "g2", name = "Second" });
        await AddAsync(c, "profiles", new { id = "s", name = "Student", accountId = app.Sso.Student });
        var responses = await Task.WhenAll(new[] { "g1", "g2" }.Select(groupId =>
            c.PostAsJsonAsync(Admin + "memberships", new { studentProfileId = "s", groupId, validFrom = "2026-09-01" })));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
        var conflict = Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        Assert.Equal("Конфликт данных или версии.", (await conflict.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString());
        await using var db = app.Open();
        Assert.Equal(1, await db.Memberships.CountAsync());
        Assert.Equal(1, await db.Outbox.CountAsync(x => x.EntityType == "membership"));
    }

    private static Task<HttpResponseMessage> ImportAsync(HttpClient c, string key, string csv)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, Admin + "grades/import");
        request.Headers.Add("Idempotency-Key", key);
        request.Content = new MultipartFormDataContent { { new ByteArrayContent(Encoding.UTF8.GetBytes(Header + csv)), "file", "grades.csv" } };
        return c.SendAsync(request);
    }

    [Fact]
    public async Task Grades_ConcurrentImportsAndCrud_CheckOwnershipRevisionAndAtomicity()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        await SeedAsync(app, c);
        var outcomes = new ConcurrentDictionary<string, long>();
        using var listener = new MeterListener();
        listener.InstrumentPublished = (instrument, source) =>
        {
            if (instrument.Meter.Name == "AcademicDirectory.Imports" && instrument.Name == "portal_directory_grade_import_rows")
                source.EnableMeasurementEvents(instrument);
        };
        listener.SetMeasurementEventCallback<long>((_, rows, tags, _) =>
        {
            var outcome = (string)tags[0].Value!;
            outcomes.AddOrUpdate(outcome, rows, (_, value) => value + rows);
        });
        listener.Start();
        var grade = new { studentProfileId = "s", offeringId = "o", assessmentId = "a", value = "8", scale = "points", assessedAt = "2026-12-10T08:00:00Z" };
        var created = await AddAsync(c, "grades", grade);
        var id = created.GetProperty("gradeId").GetString();
        Assert.Equal(HttpStatusCode.Conflict, (await c.PostAsJsonAsync(Admin + "grades", grade)).StatusCode);
        var path = Admin + "grades/" + id;
        Assert.Equal("8", (await GetAsync(c, path)).GetProperty("value").GetString());
        await JsonAsync(await c.PatchAsJsonAsync(path, new { revision = 1, value = "9" }));
        Assert.Equal(HttpStatusCode.Conflict, (await c.PatchAsJsonAsync(path, new { revision = 1, value = "7" })).StatusCode);

        const string first = "s,o,a,10,points,2026-12-10T08:00:00Z\n";
        const string second = "s,o,b,\"8,5\",points,2026-12-10T08:00:00Z\n";
        var bad = await ImportAsync(c, "invalid", first + second.Replace("s,o,b", "missing,o,b"));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal(3, (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("row").GetInt64());
        Assert.Equal("9", (await GetAsync(c, path)).GetProperty("value").GetString());
        var replies = await Task.WhenAll(ImportAsync(c, "exact", first + second), ImportAsync(c, "exact", first + second));
        var one = await JsonAsync(replies[0]);
        Assert.Equal(one.ToString(), (await JsonAsync(replies[1])).ToString());
        Assert.Equal(1, one.GetProperty("created").GetInt32());
        Assert.Equal(1, one.GetProperty("updated").GetInt32());
        Assert.Equal(2, (await JsonAsync(await ImportAsync(c, "new-key", first + second))).GetProperty("unchanged").GetInt32());
        Assert.Equal(HttpStatusCode.Conflict, (await ImportAsync(c, "exact", first)).StatusCode);
        Assert.Equal(1, outcomes["created"]);
        Assert.Equal(1, outcomes["updated"]);
        Assert.Equal(2, outcomes["unchanged"]);
        Assert.Equal(1, outcomes["rejected"]);
        var list = await GetAsync(c, Admin + "grades?limit=1&offeringId=o");
        Assert.Equal(1, list.GetProperty("items").GetArrayLength());
        Assert.Equal(1, (await GetAsync(c, Admin + "grades?limit=1&cursor=" + list.GetProperty("nextCursor").GetString())).GetProperty("items").GetArrayLength());
        As(c, "other");
        Assert.Equal(0, (await GetAsync(c, "academic/me/grades")).GetProperty("items").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/internal/v1/context/grade/" + id)).StatusCode);
        As(c, "student");
        Assert.Equal(2, (await GetAsync(c, "academic/me/grades?offeringId=o")).GetProperty("items").GetArrayLength());
        Assert.Equal("10", (await GetAsync(c, "/internal/v1/context/grade/" + id)).GetProperty("data").GetProperty("value").GetString());
        As(c, "admin");
        using var del = new HttpRequestMessage(HttpMethod.Delete, path);
        del.Headers.TryAddWithoutValidation("If-Match", "\"3\"");
        Assert.Equal(HttpStatusCode.NoContent, (await c.SendAsync(del)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/internal/v1/context/grade/" + id)).StatusCode);
        await using var db = app.Open();
        var versions = await db.Outbox.Where(x => x.EntityType == "grade" && x.EntityId == id).OrderBy(x => x.EntityVersion).Select(x => x.EntityVersion).ToListAsync();
        Assert.Equal(new long[] { 1, 2, 3, 4 }, versions);

        var transport = new RecordingTransport();
        while (await OutboxPublisher.PublishNextAsync(db, transport, TimeProvider.System, default)) { }
        var notifications = transport.Sent.Where(x => x.Topic == "notifications.events.v1").ToArray();
        Assert.Equal(5, notifications.Length);
        Assert.Equal(5, notifications.Select(x =>
        {
            using var json = JsonDocument.Parse(x.Json);
            Assert.Equal(app.Sso.Student, json.RootElement.GetProperty("recipientId").GetGuid());
            Assert.Equal("grades", json.RootElement.GetProperty("type").GetString());
            Assert.False(json.RootElement.TryGetProperty("value", out _));
            return json.RootElement.GetProperty("eventId").GetGuid();
        }).Distinct().Count());
    }

    [Fact]
    public async Task Publisher_FailedAcknowledgement_ReplaysStableEnvelopeInVersionOrder()
    {
        await using var app = new TestApp();
        using var c = await app.StartAsync();
        As(c, "admin");
        await AddAsync(c, "rooms", new { id = "r", number = "204", building = "Main", capacity = 20 });
        await JsonAsync(await c.PutAsJsonAsync(Admin + "rooms/r", new { id = "r", number = "310", building = "Main", capacity = 20 }));
        var transport = new RecordingTransport { Fail = true };
        await using (var db = app.Open())
            await Assert.ThrowsAsync<TimeoutException>(() => OutboxPublisher.PublishNextAsync(db, transport, TimeProvider.System, default));
        transport.Fail = false;
        await using (var db = app.Open())
        {
            Assert.True(await OutboxPublisher.PublishNextAsync(db, transport, TimeProvider.System, default));
            Assert.True(await OutboxPublisher.PublishNextAsync(db, transport, TimeProvider.System, default));
            Assert.False(await OutboxPublisher.PublishNextAsync(db, transport, TimeProvider.System, default));
        }
        Assert.Equal(transport.Sent[0], transport.Sent[1]);
        Assert.Equal("room/r", transport.Sent[2].Key);
        using var envelope = JsonDocument.Parse(transport.Sent[2].Json);
        var e = envelope.RootElement;
        Assert.True(Guid.TryParse(e.GetProperty("eventId").GetString(), out _));
        Assert.Equal(1, e.GetProperty("schemaVersion").GetInt32());
        Assert.Equal("RoomUpdated", e.GetProperty("type").GetString());
        Assert.Equal("academic_directory", e.GetProperty("source").GetString());
        Assert.Equal(2, e.GetProperty("entityVersion").GetInt32());
        Assert.Equal("310", e.GetProperty("data").GetProperty("number").GetString());
    }
}
