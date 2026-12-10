using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace PersonalPlanner.Tests;

public sealed class PlannerHttpTests(PlannerHost host) : IClassFixture<PlannerHost>
{
    private const string Api = "/api/v1/planner";
    private OwnerStub Owners => host.Owners;

    private async Task<JsonObject> SendAsync(HttpMethod method, string path, Guid? user, object? body = null, HttpStatusCode expected = HttpStatusCode.OK, string? key = null)
    {
        using var request = new HttpRequestMessage(method, path);
        if (user.HasValue) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", user.Value.ToString());
        if (key is not null) request.Headers.Add("Idempotency-Key", key);
        if (body is not null) request.Content = JsonContent.Create(body);
        using var response = await host.Http.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"{method} {path}: expected {(int)expected}, got {(int)response.StatusCode} {text}");
        return text.Length == 0 ? new JsonObject() : JsonNode.Parse(text)!.AsObject();
    }

    [Fact]
    public async Task TimeAdvice_UsesTaskAndPublishedBusyInterval_WithoutCreatingProposal()
    {
        var user = Guid.NewGuid();
        var input = new
        {
            from = "2050-06-02T09:00:00Z",
            to = "2050-06-02T18:00:00Z",
            busy = new[] { new { startsAt = "2050-06-02T09:00:00Z", endsAt = "2050-06-02T14:00:00Z" } }
        };
        const string endpoint = "/internal/v1/planner/time-advice";
        await SendAsync(HttpMethod.Post, endpoint, null, input, HttpStatusCode.Unauthorized);
        var empty = await SendAsync(HttpMethod.Post, endpoint, user, input);
        Assert.Equal(0, (int)empty["taskCount"]!);
        Assert.Null(empty["suggestions"]![0]!["title"]);
        await SendAsync(HttpMethod.Post, Api + "/tasks", user, new { title = "Read chapter 2", estimatedMinutes = 45 }, HttpStatusCode.Created);
        var advice = await SendAsync(HttpMethod.Post, endpoint, user, input);
        var slot = Assert.Single(advice["suggestions"]!.AsArray())!.AsObject();
        Assert.Equal("Read chapter 2", slot.Text("title"));
        Assert.Equal(DateTimeOffset.Parse("2050-06-02T14:00:00Z"), slot.Instant("startsAt"));
        using var scope = host.Scope();
        var store = scope.ServiceProvider.GetRequiredService<PlannerStore>();
        Assert.False(await store.Active(Types.Proposal).AnyAsync(e => e.OwnerId == user));
        Assert.False(await store.Active(Types.Block).AnyAsync(e => e.OwnerId == user));
    }

    [Fact]
    public async Task Workload_UsesConfirmedMinutesAndForecast_OnlyForCurrentUser()
    {
        var task = await SendAsync(HttpMethod.Post, Api + "/tasks", Owners.Stranger, new
        {
            title = "Private workload task",
            category = "homework",
            estimatedMinutes = 90,
            priority = "high",
            due = new { kind = "date", date = "2050-06-02", timeZone = "Europe/Samara" }
        }, HttpStatusCode.Created);
        await SendAsync(HttpMethod.Put, Api + "/preferences", Owners.Stranger, new { timeZone = "Europe/Samara" });
        await SendAsync(HttpMethod.Post, Api + "/study-blocks", Owners.Stranger, new
        {
            target = new { kind = "personalTask", id = task.Uuid("id") },
            startsAt = "2050-05-31T23:45:00+04:00",
            endsAt = "2050-06-01T00:15:00+04:00"
        }, HttpStatusCode.Created);
        const string url = Api + "/workload?date=2050-06-01";
        var summary = await SendAsync(HttpMethod.Get, url, Owners.Stranger);
        Assert.Equal("Europe/Samara", summary.Text("timeZone"));
        Assert.Equal(90, (int?)summary["totals"]!["weeklyTaskMinutes"]);
        Assert.Equal(60, (int?)summary["totals"]!["openTaskMinutes"]);
        Assert.DoesNotContain("Private workload task", summary.ToJsonString());
        var days = summary.Array("dailySeries", 7).OfType<JsonObject>().ToDictionary(day => day.Text("day"));
        Assert.Equal(15, (int?)days["2050-05-31"]["scheduledTaskMinutes"]);
        Assert.Equal(15, (int?)days["2050-06-01"]["scheduledTaskMinutes"]);
        Assert.Equal(60, (int?)days["2050-06-02"]["forecastTaskMinutes"]);
        var outsider = await SendAsync(HttpMethod.Get, url, Guid.NewGuid());
        Assert.Equal(0, (int?)outsider["totals"]!["totalTasks"]);
        await SendAsync(HttpMethod.Get, url, null, expected: HttpStatusCode.Unauthorized);
        await SendAsync(HttpMethod.Get, Api + "/workload?date=2050-02-31", Owners.Stranger, expected: HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task AssistedTasks_UseOnlyNamedVisibleCourses_AndAppearWithoutDeadlines()
    {
        var user = Owners.CourseStudent;
        var proposal = await SendAsync(HttpMethod.Post, Api + "/proposals", user, new
        {
            from = "2050-06-01T09:00:00Z",
            to = "2050-06-01T18:00:00Z",
            newTasks = new[]
            {
                new { title = "Physics review", subjectHint = "  physics  ", estimatedMinutes = 30, category = "prep", priority = "normal" },
                new { title = "General review", subjectHint = "Unknown course", estimatedMinutes = 30, category = "prep", priority = "normal" }
            }
        }, HttpStatusCode.Created);
        var draftItems = proposal.Array("draftTasks", 2).OfType<JsonObject>().ToDictionary(item => item.Object("task").Text("title"));
        Assert.Equal(Owners.Offering, draftItems["Physics review"].Object("task").Text("offeringId"));
        Assert.Null(draftItems["General review"].Object("task")["offeringId"]);
        Assert.Null(draftItems["General review"].Object("task")["subjectHint"]);
        var items = proposal.Array("items", 256).OfType<JsonObject>()
            .Where(item => item.Object("target").Text("kind") == "draftTask").Select(item => item.Uuid("itemId")).ToArray();
        await SendAsync(HttpMethod.Post, Api + $"/proposals/{proposal.Uuid("id")}/confirm", user,
            new { revision = 1, itemIds = items }, key: Guid.NewGuid().ToString());
        var workload = await SendAsync(HttpMethod.Get, Api + "/workload?date=2050-06-01", user);
        var groups = workload.Array("taskGroups", 4).OfType<JsonObject>().ToDictionary(row => row.Text("category"));
        Assert.True((int?)groups["prep"]["count"] >= 1);
        Assert.True((int?)groups["noSubject"]["count"] >= 1);
        const string calendar = "/api/v1/me/calendar?from=2050-06-01T00:00:00Z&to=2050-06-02T00:00:00Z&includeUndated=true";
        var pending = (await SendAsync(HttpMethod.Get, calendar, user)).Array("undatedTasks", 100)
            .OfType<JsonObject>().Where(item => item.Text("title") is "Physics review" or "General review")
            .ToDictionary(item => item.Text("title"));
        Assert.Equal("Physics", pending["Physics review"].Text("taskSubject"));
        Assert.Null(pending["General review"]["taskSubject"]);
        Assert.Empty((await SendAsync(HttpMethod.Get, calendar, Guid.NewGuid())).Array("undatedTasks", 2));
    }

    [Fact]
    public async Task TeachingCalendar_PublishesMaterialsOnlyForCurrentTeacherAndVisibleClass()
    {
        var id = Guid.NewGuid().ToString();
        const string period = "?from=2026-12-10T00:00:00Z&to=2026-12-11T00:00:00Z";
        var teaching = Api + "/teaching/calendar" + period;
        var materials = Api + $"/teaching/lessons/{id}/materials";
        var lesson = Input.Json(new { id, title = "Discrete mathematics", startsAt = "2026-12-10T10:00:00Z", endsAt = "2026-12-10T11:00:00Z", groupIds = new[] { Owners.Group } });
        Owners.Lessons = [lesson];
        Owners.TeachingLessons = [lesson];
        try
        {
            var before = (await SendAsync(HttpMethod.Get, teaching, Owners.CourseTeacher)).Array("items", 1)[0]!.AsObject();
            Assert.Equal("ИУ7-31Б", (string?)before["groups"]![0]!["name"]);
            Assert.Equal(0L, (long?)before.Object("materials")["revision"]);
            await SendAsync(HttpMethod.Get, teaching, Owners.Student, expected: HttpStatusCode.Forbidden);
            Assert.Empty((await SendAsync(HttpMethod.Get, teaching, Owners.OtherTeacher)).Array("items", 1));
            var body = new { revision = 0, topic = "Graphs", description = "Trees and paths", homework = "Exercises 2–5" };
            await SendAsync(HttpMethod.Put, materials, Owners.OtherTeacher, body, HttpStatusCode.NotFound);
            await SendAsync(HttpMethod.Put, materials, Owners.Student, body, HttpStatusCode.Forbidden);
            var saved = await SendAsync(HttpMethod.Put, materials, Owners.CourseTeacher, body);
            Assert.Equal(1L, (long?)saved["revision"]);
            Assert.True(JsonNode.DeepEquals(saved, await SendAsync(HttpMethod.Put, materials, Owners.CourseTeacher, body)));
            await SendAsync(HttpMethod.Put, materials, Owners.CourseTeacher, body with { homework = "Stale edit" }, HttpStatusCode.Conflict);
            var after = (await SendAsync(HttpMethod.Get, teaching, Owners.CourseTeacher)).Array("items", 1)[0]!.AsObject();
            Assert.Equal(before.Uuid("conferenceId"), after.Uuid("conferenceId"));
            Assert.True(JsonNode.DeepEquals(saved, after.Object("materials")));
            var calendar = "/api/v1/me/calendar" + period;
            var visible = (await SendAsync(HttpMethod.Get, calendar, Owners.Student)).Array("items", 1)[0]!.AsObject();
            Assert.Equal(body.homework, visible.Object("materials").Text("homework"));
            Assert.Empty((await SendAsync(HttpMethod.Get, calendar, Owners.Stranger)).Array("items", 1));
            async Task<JsonObject[]> Homework(Guid user) =>
                (await SendAsync(HttpMethod.Get, Api + "/tasks?limit=100", user)).Array("items", 100)
                    .OfType<JsonObject>().Where(task => (string?)task["lessonId"] == id).ToArray();
            var copy = Assert.Single(await Homework(Owners.Student));
            Assert.Equal(body.homework, copy.Text("title"));
            Assert.Single(await Homework(Owners.CourseStudent));
            Assert.Empty(await Homework(Owners.Stranger));
            await SendAsync(HttpMethod.Patch, Api + "/tasks/" + copy.Uuid("id"), Owners.Student, new { revision = 1, status = "done" });
            await SendAsync(HttpMethod.Put, materials, Owners.CourseTeacher, body with { revision = 1, homework = "Exercise 6" });
            var updated = Assert.Single(await Homework(Owners.Student));
            Assert.Equal(copy.Uuid("id"), updated.Uuid("id"));
            Assert.Equal("done", updated.Text("status"));
            Assert.Equal("Exercise 6", updated.Text("title"));
            await SendAsync(HttpMethod.Put, materials, Owners.CourseTeacher, body with { revision = 2, homework = "" });
            Assert.Empty(await Homework(Owners.Student));
            Assert.Empty(await Homework(Owners.CourseStudent));
            Owners.TeachingLessons = [];
            await SendAsync(HttpMethod.Put, materials, Owners.CourseTeacher, body, HttpStatusCode.NotFound);
        }
        finally
        {
            Owners.TeachingLessons = [];
            Owners.Lessons = [];
        }
    }

    [Fact]
    public async Task Tasks_EnforceOwnerRevisionsAndDeletion_PublishStableMinimalEvents()
    {
        var user = Guid.NewGuid();
        var task = await SendAsync(HttpMethod.Post, Api + "/tasks", user, new { title = "PRIVATE TITLE", description = "PRIVATE NOTE" }, HttpStatusCode.Created);
        var id = task.Uuid("id");
        var path = Api + $"/tasks/{id}";
        await SendAsync(HttpMethod.Get, path, Owners.Stranger, expected: HttpStatusCode.NotFound);
        var context = $"/internal/v1/context/personalTask/{id}";
        Assert.DoesNotContain("PRIVATE", (await SendAsync(HttpMethod.Get, context, user)).ToJsonString());
        await SendAsync(HttpMethod.Get, context, Owners.Stranger, expected: HttpStatusCode.NotFound);
        var done = await SendAsync(HttpMethod.Patch, path, user, new { revision = 1, status = "done" });
        Assert.NotNull(done["completedAt"]);
        await SendAsync(HttpMethod.Patch, path, user, new { revision = 1, title = "stale" }, HttpStatusCode.Conflict);
        var page = await SendAsync(HttpMethod.Get, Api + "/tasks?status=done&withoutDue=true", user);
        Assert.Equal(id, page["items"]![0]!.AsObject().Uuid("id"));
        var reopened = await SendAsync(HttpMethod.Patch, path, user, new { revision = 2, status = "todo", description = (string?)null });
        Assert.Null(reopened["completedAt"]);
        Assert.Null(reopened["description"]);
        await SendAsync(HttpMethod.Delete, path + "?revision=3", user, expected: HttpStatusCode.NoContent);
        await SendAsync(HttpMethod.Get, context, user, expected: HttpStatusCode.NotFound);
        using var scope = host.Scope();
        var db = scope.ServiceProvider.GetRequiredService<PlannerDb>();
        var messages = await db.Outbox.Where(m => m.EntityId == id).OrderBy(m => m.EntityVersion).ToListAsync();
        Assert.Equal(new long[] { 1, 2, 3, 4 }, messages.Select(m => m.EntityVersion));
        Assert.All(messages, m => Assert.DoesNotContain("PRIVATE", m.Envelope));
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        while (await db.Outbox.AnyAsync(m => m.EntityId == id && m.PublishedAt == null, timeout.Token))
            await Task.Delay(100, timeout.Token);
        using var consumer = new ConsumerBuilder<string, string>(new ConsumerConfig
        {
            BootstrapServers = host.Brokers,
            GroupId = Guid.NewGuid().ToString(),
            AutoOffsetReset = AutoOffsetReset.Earliest
        }).Build();
        consumer.Subscribe("planner.events.v1");
        var events = new List<Guid>();
        while (events.Count < 4)
        {
            var record = consumer.Consume(timeout.Token);
            if (record.Message.Key != $"personalTask/{id}") continue;
            var envelope = JsonNode.Parse(record.Message.Value)!.AsObject();
            Assert.Equal("planner", envelope.Text("source"));
            Assert.Equal(1, (int)envelope["schemaVersion"]!);
            Assert.Equal(user, envelope.Object("data").Uuid("ownerUserId"));
            Assert.Equal(events.Count + 1, (int)envelope["entityVersion"]!);
            events.Add(envelope.Uuid("eventId"));
        }
        Assert.Equal(messages.Select(m => m.EventId), events);
    }

    [Fact]
    public async Task TaskPage_AfterRevisionOrOwnerChange_UsesCurrentVisibleRows()
    {
        var user = Guid.NewGuid();
        var task = await SendAsync(HttpMethod.Post, Api + "/tasks", user, new { title = "Before" }, HttpStatusCode.Created);
        var path = Api + "/tasks?limit=1";
        var first = await SendAsync(HttpMethod.Get, path, user);
        var cached = await SendAsync(HttpMethod.Get, path, user);
        Assert.True(JsonNode.DeepEquals(first, cached));
        Assert.Empty((await SendAsync(HttpMethod.Get, path, Guid.NewGuid())).Array("items", 1));
        await SendAsync(HttpMethod.Patch, Api + $"/tasks/{task.Uuid("id")}", user, new { revision = 1, title = "After" });
        var updated = await SendAsync(HttpMethod.Get, path, user);
        Assert.Equal("After", (string?)updated["items"]![0]!["title"]);
        await SendAsync(HttpMethod.Delete, Api + $"/tasks/{task.Uuid("id")}?revision=2", user, expected: HttpStatusCode.NoContent);
        Assert.Empty((await SendAsync(HttpMethod.Get, path, user)).Array("items", 1));
    }

    [Fact]
    public async Task Assignment_DelegationAndRevocation_IsolateProgressAndContext()
    {
        var audience = new { kind = "subgroup", id = "second", groupId = Owners.Group };
        var input = new { title = "Report", audience };
        await SendAsync(HttpMethod.Post, Api + "/assignments", Owners.Student, input, HttpStatusCode.Forbidden);
        await SendAsync(HttpMethod.Post, Api + "/assignments", Owners.Publisher, new { title = "Outside", audience = new { kind = "group", id = "another" } }, HttpStatusCode.Forbidden);
        await SendAsync(HttpMethod.Post, Api + "/assignments", Owners.Publisher, new { title = "Course", audience = new { kind = "offering", id = "course" } }, HttpStatusCode.Forbidden);
        var assignment = await SendAsync(HttpMethod.Post, Api + "/assignments", Owners.Publisher, input, HttpStatusCode.Created);
        var id = assignment.Uuid("id");
        var path = Api + $"/assignments/{id}";
        var progress = await SendAsync(HttpMethod.Put, path + "/my-progress", Owners.Student, new { status = "done", privateNote = "PRIVATE" });
        var deadline = new { kind = "date", date = "2030-01-01", timeZone = "Europe/Samara" };
        var updated = await SendAsync(HttpMethod.Patch, path, Owners.Publisher, new { revision = 1, due = deadline });
        Assert.Equal("todo", (string?)updated["myProgress"]!["status"]);
        Assert.Equal("done", (string?)(await SendAsync(HttpMethod.Get, path, Owners.Student))["myProgress"]!["status"]);
        var context = $"/internal/v1/context/groupAssignment/{id}";
        Assert.Equal(2, (int)(await SendAsync(HttpMethod.Get, context, Owners.Student))["entityVersion"]!);
        var progressContext = $"/internal/v1/context/assignmentProgress/{progress.Uuid("id")}";
        await SendAsync(HttpMethod.Get, progressContext, Owners.Publisher, expected: HttpStatusCode.NotFound);
        Owners.Revoked = true;
        try
        {
            await SendAsync(HttpMethod.Get, context, Owners.Student, expected: HttpStatusCode.NotFound);
            await SendAsync(HttpMethod.Get, progressContext, Owners.Student, expected: HttpStatusCode.NotFound);
            var list = await SendAsync(HttpMethod.Get, Api + $"/assignments?groupId={Owners.Group}", Owners.Student);
            Assert.Empty(list.Array("items", 100));
        }
        finally { Owners.Revoked = false; }
        Owners.DirectoryDown = true;
        try { await SendAsync(HttpMethod.Get, context, Owners.Student, expected: HttpStatusCode.ServiceUnavailable); }
        finally { Owners.DirectoryDown = false; }
    }

    [Fact]
    public async Task OfferingAssignment_UsesCurrentCourseAccessAcrossListsProgressCalendarAndConfirmation()
    {
        var audience = new { kind = "offering", id = Owners.Offering };
        var start = new DateTimeOffset(DateTime.UtcNow.Date.AddDays(10).AddHours(9), TimeSpan.Zero);
        var due = new { kind = "dateTime", at = start.AddHours(5), timeZone = "UTC" };
        var assignments = Api + "/assignments";
        await SendAsync(HttpMethod.Post, assignments, Owners.Publisher, new { title = "Group grant only", audience }, HttpStatusCode.Forbidden);
        var group = await SendAsync(HttpMethod.Post, assignments, Owners.Publisher,
            new { title = "Group only", audience = new { kind = "group", id = Owners.Group }, offeringId = Owners.Offering }, HttpStatusCode.Created);
        var created = await SendAsync(HttpMethod.Post, assignments, Owners.CourseTeacher,
            new { title = "Course report", kind = "academic", audience, due }, HttpStatusCode.Created);
        var id = created.Uuid("id");
        var path = assignments + "/" + id;
        var context = $"/internal/v1/context/groupAssignment/{id}";
        Assert.Equal(Owners.CourseTeacher, created.Uuid("authorUserId"));
        Assert.Equal(Owners.Offering, created.Text("offeringId"));
        await SendAsync(HttpMethod.Patch, path, Owners.OtherTeacher, new { revision = 1, title = "Other author" }, HttpStatusCode.Forbidden);
        Owners.CoursePublishRevoked = true;
        try { await SendAsync(HttpMethod.Patch, path, Owners.CourseTeacher, new { revision = 1, title = "Revoked publisher" }, HttpStatusCode.Forbidden); }
        finally { Owners.CoursePublishRevoked = false; }
        await SendAsync(HttpMethod.Patch, path, Owners.CourseTeacher, new { revision = 1, audience = new { kind = "group", id = Owners.Group } }, HttpStatusCode.BadRequest);
        await SendAsync(HttpMethod.Patch, path, Owners.CourseTeacher, new { revision = 1, title = "Amended report" });
        await SendAsync(HttpMethod.Get, context, Owners.Student, expected: HttpStatusCode.NotFound);
        var facts = (await SendAsync(HttpMethod.Get, context, Owners.CourseStudent)).Object("data");
        Assert.Equal(Owners.Offering, facts.Text("offeringId"));
        Assert.False(facts.ContainsKey("groupIds"));
        using (var scope = host.Scope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PlannerDb>();
            var row = await db.Entries.SingleAsync(e => e.Id == id);
            Assert.Null(row.GroupId);
            Assert.Equal(Owners.Offering, row.OfferingId);
            Assert.Null((await db.Entries.SingleAsync(e => e.Id == group.Uuid("id"))).OfferingId);
            var events = await db.Outbox.Where(e => e.EntityId == id).OrderBy(e => e.EntityVersion).Select(e => e.Envelope).ToListAsync();
            Assert.Equal(2, events.Count);
            foreach (var envelope in events)
            {
                var data = JsonNode.Parse(envelope)!.AsObject().Object("data");
                Assert.Equal(Owners.Offering, data.Text("offeringId"));
                Assert.False(data.ContainsKey("groupIds"));
                Assert.True(JsonNode.DeepEquals(data["audience"], facts["audience"]));
            }
        }
        foreach (var listPath in new[] { assignments, assignments + "?offeringId=" + Owners.Offering })
        {
            var items = (await SendAsync(HttpMethod.Get, listPath, Owners.CourseStudent)).Array("items", 10);
            Assert.Equal(id, Assert.Single(items)!.AsObject().Uuid("id"));
        }
        var groups = await SendAsync(HttpMethod.Get, assignments + "?groupId=" + Owners.Group, Owners.Student);
        Assert.DoesNotContain(groups.Array("items", 100), item => item!.AsObject().Uuid("id") == id);
        var progress = await SendAsync(HttpMethod.Put, path + "/my-progress", Owners.CourseStudent, new { status = "inProgress", estimatedMinutes = 45, privateNote = "Private" });
        var progressContext = $"/internal/v1/context/assignmentProgress/{progress.Uuid("id")}";
        Assert.Equal("todo", (string?)(await SendAsync(HttpMethod.Get, path, Owners.CourseTeacher))["myProgress"]!["status"]);
        var calendarPath = $"/api/v1/me/calendar?from={Uri.EscapeDataString(start.Stamp())}&to={Uri.EscapeDataString(start.AddHours(6).Stamp())}";
        var calendar = await SendAsync(HttpMethod.Get, calendarPath, Owners.CourseStudent);
        Assert.Contains(calendar.Array("items", 10), item => item!.AsObject().Uuid("sourceId") == id);
        var proposal = await SendAsync(HttpMethod.Post, Api + "/proposals", Owners.CourseStudent, new { from = start, to = start.AddHours(3) }, HttpStatusCode.Created);
        var item = proposal.Array("items", 1).Single()!.AsObject();
        Assert.Equal(id, item.Object("target").Uuid("id"));
        var proposalPath = Api + "/proposals/" + proposal.Uuid("id");
        var confirm = new { revision = 1, itemIds = new[] { item.Uuid("itemId") } };
        var key = Guid.NewGuid().ToString();
        var result = await SendAsync(HttpMethod.Post, proposalPath + "/confirm", Owners.CourseStudent, confirm, key: key);
        var blockContext = "/internal/v1/context/studyBlock/" + result["blockIds"]![0];
        var personal = await SendAsync(HttpMethod.Post, Api + "/tasks", Owners.CourseStudent, new { title = "Personal", offeringId = Owners.Offering }, HttpStatusCode.Created);
        Owners.CourseRevoked = true;
        try
        {
            foreach (var hidden in new[] { path, context, progressContext, proposalPath, blockContext })
                await SendAsync(HttpMethod.Get, hidden, Owners.CourseStudent, expected: HttpStatusCode.NotFound);
            await SendAsync(HttpMethod.Put, path + "/my-progress", Owners.CourseStudent, new { revision = 1, status = "done" }, HttpStatusCode.NotFound);
            await SendAsync(HttpMethod.Post, proposalPath + "/confirm", Owners.CourseStudent, confirm, HttpStatusCode.NotFound, key);
            Assert.Empty((await SendAsync(HttpMethod.Get, assignments, Owners.CourseStudent)).Array("items", 10));
            Assert.Empty((await SendAsync(HttpMethod.Get, calendarPath, Owners.CourseStudent)).Array("items", 10));
            var tasks = await SendAsync(HttpMethod.Get, Api + "/tasks?offeringId=" + Owners.Offering, Owners.CourseStudent);
            Assert.Equal(personal.Uuid("id"), Assert.Single(tasks.Array("items", 10))!.AsObject().Uuid("id"));
        }
        finally { Owners.CourseRevoked = false; }
        Owners.MalformedCourseAccess = true;
        try
        {
            await SendAsync(HttpMethod.Get, context, Owners.CourseStudent, expected: HttpStatusCode.ServiceUnavailable);
            await SendAsync(HttpMethod.Get, assignments, Owners.CourseStudent, expected: HttpStatusCode.ServiceUnavailable);
        }
        finally { Owners.MalformedCourseAccess = false; }
    }

    [Fact]
    public async Task Proposal_RechecksScheduleAndSerializesConcurrentReplay_ReturnsSameBlocks()
    {
        var user = Owners.Student;
        var start = new DateTimeOffset(DateTime.UtcNow.Date.AddDays(3).AddHours(9), TimeSpan.Zero);
        var task = await SendAsync(HttpMethod.Post, Api + "/tasks", user, new { title = "Plan", estimatedMinutes = 90 }, HttpStatusCode.Created);
        var target = new { kind = "personalTask", id = task.Uuid("id") };
        var proposal = await SendAsync(HttpMethod.Post, Api + "/proposals", user, new { from = start, to = start.AddHours(5), targets = new[] { target } }, HttpStatusCode.Created);
        var ids = proposal.Array("items", 10).Select(n => n!.AsObject().Uuid("itemId")).ToArray();
        Assert.Equal(2, ids.Length);
        var path = Api + $"/proposals/{proposal.Uuid("id")}/confirm";
        var confirm = new { revision = 1, itemIds = ids };
        var key = Guid.NewGuid().ToString();
        Owners.Lessons = [Input.Json(new { id = "lesson-new", title = "Class", startsAt = start.AddMinutes(55), endsAt = start.AddHours(2), room = "301" })];
        try
        {
            var conflict = await SendAsync(HttpMethod.Post, path, user, confirm, HttpStatusCode.Conflict, key);
            Assert.Equal("slot_conflict", conflict.Text("code"));
            Assert.NotNull(conflict["fields"]!["itemId"]);
            using var scope = host.Scope();
            Assert.False(await scope.ServiceProvider.GetRequiredService<PlannerDb>().Entries.AnyAsync(e => e.Kind == Types.Block && e.TargetId == target.id));
        }
        finally { Owners.Lessons = []; }
        Owners.RepeatScheduleCursor = true;
        try { await SendAsync(HttpMethod.Post, path, user, confirm, HttpStatusCode.ServiceUnavailable, key); }
        finally { Owners.RepeatScheduleCursor = false; }
        Owners.SchedulingDown = true;
        try
        {
            await SendAsync(HttpMethod.Post, path, user, confirm, HttpStatusCode.ServiceUnavailable, key);
            var calendar = await SendAsync(HttpMethod.Get, $"/api/v1/me/calendar?from={Uri.EscapeDataString(start.Stamp())}&to={Uri.EscapeDataString(start.AddHours(5).Stamp())}", user);
            Assert.Equal("unavailable", (string?)calendar["sources"]!["scheduling"]);
        }
        finally { Owners.SchedulingDown = false; }
        var results = await Task.WhenAll(SendAsync(HttpMethod.Post, path, user, confirm, key: key), SendAsync(HttpMethod.Post, path, user, confirm, key: key));
        Assert.True(JsonNode.DeepEquals(results[0], results[1]));
        Assert.Equal(2, results[0].Array("blockIds", 2).Count);
        await SendAsync(HttpMethod.Post, path, user, new { revision = 1, itemIds = ids.Take(1) }, HttpStatusCode.Conflict, key);
        await SendAsync(HttpMethod.Delete, Api + $"/tasks/{target.id}?revision=1", user, expected: HttpStatusCode.NoContent);
        foreach (var block in results[0].Array("blockIds", 2))
            await SendAsync(HttpMethod.Get, $"/internal/v1/context/studyBlock/{block}", user, expected: HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Reminder_UpdatedDeadline_DispatchesOnceFromPostgres()
    {
        var user = Guid.NewGuid();
        var future = DateTimeOffset.UtcNow.AddDays(2);
        var task = await SendAsync(HttpMethod.Post, Api + "/tasks", user, new { title = "Private", due = new { kind = "dateTime", at = future, timeZone = "UTC" } }, HttpStatusCode.Created);
        var path = Api + $"/tasks/{task.Uuid("id")}";
        var reminder = await SendAsync(HttpMethod.Put, path + "/reminder", user, new { enabled = true, offsetMinutes = 1 });
        var id = reminder.Uuid("id");
        await SendAsync(HttpMethod.Patch, path, user, new { revision = 1, due = new { kind = "dateTime", at = DateTimeOffset.UtcNow, timeZone = "UTC" } });
        using var scope = host.Scope();
        var db = scope.ServiceProvider.GetRequiredService<PlannerDb>();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        while (!await db.Outbox.AnyAsync(m => m.EntityId == id && m.Type == "ReminderDue", timeout.Token)) await Task.Delay(100, timeout.Token);
        Assert.Equal(1, await db.Outbox.CountAsync(m => m.EntityId == id && m.Type == "ReminderCreated"));
        var entry = await db.Entries.SingleAsync(e => e.Id == id);
        Assert.Null(entry.DueAt);
        Assert.Equal(3, entry.Revision);
        await SendAsync(HttpMethod.Delete, path + "?revision=2", user, expected: HttpStatusCode.NoContent);
        await SendAsync(HttpMethod.Get, $"/internal/v1/context/reminder/{id}", user, expected: HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Confirmation_AfterMembershipRevoked_HidesPriorGroupSelection()
    {
        var assignment = await SendAsync(HttpMethod.Post, Api + "/assignments", Owners.Publisher,
            new { title = "Shared", audience = new { kind = "group", id = Owners.Group } }, HttpStatusCode.Created);
        var start = new DateTimeOffset(DateTime.UtcNow.Date.AddDays(6).AddHours(10), TimeSpan.Zero);
        var target = new { kind = "groupAssignment", id = assignment.Uuid("id") };
        var proposal = await SendAsync(HttpMethod.Post, Api + "/proposals", Owners.Student,
            new { targets = new[] { target }, from = start, to = start.AddHours(3) }, HttpStatusCode.Created);
        var path = Api + $"/proposals/{proposal.Uuid("id")}";
        var item = proposal.Array("items", 1).Single()!.AsObject();
        var body = new { revision = 1, itemIds = new[] { item.Uuid("itemId") } };
        var key = Guid.NewGuid().ToString();
        await SendAsync(HttpMethod.Post, path + "/confirm", Owners.Student, body, key: key);
        Owners.Revoked = true;
        try
        {
            await SendAsync(HttpMethod.Get, path, Owners.Student, expected: HttpStatusCode.NotFound);
            await SendAsync(HttpMethod.Post, path + "/confirm", Owners.Student, body, HttpStatusCode.NotFound, key);
        }
        finally { Owners.Revoked = false; }
    }

    [Fact]
    public async Task Calendar_ReschedulesManualBlocksAndEvents_PreservesTaskDeadline()
    {
        var user = Guid.NewGuid();
        var start = new DateTimeOffset(DateTime.UtcNow.Date.AddDays(4).AddHours(12), TimeSpan.Zero);
        var task = await SendAsync(HttpMethod.Post, Api + "/tasks", user, new { title = "Lab", due = new { kind = "dateTime", at = start.AddHours(4), timeZone = "UTC" } }, HttpStatusCode.Created);
        var target = new { kind = "personalTask", id = task.Uuid("id") };
        var personalEvent = await SendAsync(HttpMethod.Post, Api + "/events", user, new { title = "Consultation", interval = new { kind = "timed", startsAt = start, endsAt = start.AddHours(1) } }, HttpStatusCode.Created);
        await SendAsync(HttpMethod.Post, Api + "/study-blocks", user, new { target, startsAt = start, endsAt = start.AddMinutes(45) }, HttpStatusCode.Conflict);
        var block = await SendAsync(HttpMethod.Post, Api + "/study-blocks", user, new { target, startsAt = start.AddHours(1), endsAt = start.AddHours(2) }, HttpStatusCode.Created);
        await SendAsync(HttpMethod.Post, Api + "/events", user, new { title = "Overlap", interval = new { kind = "timed", startsAt = start.AddHours(1), endsAt = start.AddHours(2) } }, HttpStatusCode.Conflict);
        var blockPath = Api + $"/study-blocks/{block.Uuid("id")}";
        var moved = await SendAsync(HttpMethod.Patch, blockPath, user, new { revision = 1, startsAt = start.AddHours(2), endsAt = start.AddHours(3) });
        Assert.Equal("manual", moved.Text("origin"));
        var ep = Api + $"/events/{personalEvent.Uuid("id")}";
        await SendAsync(HttpMethod.Patch, ep, user, new { revision = 1, busy = false });
        var calendarPath = $"/api/v1/me/calendar?from={Uri.EscapeDataString(start.Stamp())}&to={Uri.EscapeDataString(start.AddHours(5).Stamp())}";
        var calendar = await SendAsync(HttpMethod.Get, calendarPath, user);
        Assert.Equal(new[] { "personalEvent", "studyBlock", "deadline" }, calendar.Array("items", 3).Select(i => (string?)i!["kind"]));
        await SendAsync(HttpMethod.Delete, blockPath + "?revision=2", user, expected: HttpStatusCode.NoContent);
        await SendAsync(HttpMethod.Delete, ep + "?revision=2", user, expected: HttpStatusCode.NoContent);
        Assert.Single((await SendAsync(HttpMethod.Get, calendarPath, user)).Array("items", 3));
        var preferences = await SendAsync(HttpMethod.Get, Api + "/preferences", user);
        Assert.Equal(0, (int)preferences["revision"]!);
        var saved = await SendAsync(HttpMethod.Put, Api + "/preferences", user, new { revision = 0, timeZone = "Europe/Samara", preferredBlockMinutes = 60 });
        Assert.Equal(60, (int)saved["preferredBlockMinutes"]!);
        await SendAsync(HttpMethod.Put, Api + "/preferences", user, new { revision = 0, breakMinutes = 0 }, HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Authentication_ForwardsOnlySessionCookie_AndLocalizesFailures()
    {
        foreach (var (language, message) in new[] { ("ru", "Войдите снова."), ("en", "Sign in again.") })
        {
            using var invalid = new HttpRequestMessage(HttpMethod.Get, Api + "/tasks");
            invalid.Headers.Add("Accept-Language", language);
            using var response = await host.Http.SendAsync(invalid);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal(message, (string?)(await response.Content.ReadFromJsonAsync<JsonObject>())!["message"]);
        }
        var cookie = $"__Host-sso={Owners.Student}";
        using var req = new HttpRequestMessage(HttpMethod.Get, Api + "/assignments");
        req.Headers.TryAddWithoutValidation("Cookie", $"tracking=private; {cookie}; other=x");
        using var ok = await host.Http.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Contains(cookie, Owners.Cookies);
        Assert.DoesNotContain(Owners.Cookies, value => value.Contains("tracking") || value.Contains("other="));
    }
}
