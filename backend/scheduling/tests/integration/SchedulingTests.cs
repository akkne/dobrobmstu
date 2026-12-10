using System.Text.Json;
using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scheduling.Infrastructure;
using Xunit;

namespace Scheduling.Integration.Tests;

public sealed class SchedulingTests
{
    private const string Start = "2026-12-10T10:00:00Z";
    private const string End = "2026-12-10T11:00:00Z";
    private const string Period = "?from=" + Start + "&to=" + End;

    [Fact]
    public async Task Lesson_ImportMoveRevokeCancelRestore_UsesCurrentAccessAndContinuousVersions()
    {
        await using var app = new SchedulingApp();
        using var client = app.CreateClient();
        var api = new Api(client);
        var lesson = "lesson-" + Guid.NewGuid().ToString("N");
        var group = "g-" + lesson;
        var room = "r-" + lesson;
        var path = "/api/v1/admin/scheduling/lessons/" + lesson;
        var context = "/internal/v1/context/lesson/" + lesson;
        var schedule = "/api/v1/groups/" + group + "/schedule" + Period;
        var key = Guid.NewGuid().ToString();
        object Body(int revision, string location) => new { title = "Lab", groupIds = new[] { group }, subgroupIds = new[] { "lab" }, teacherAccountId = app.Owner.Teacher, startsAt = Start, endsAt = End, roomId = location, revision };
        await api.CallAsync(HttpMethod.Get, "/health/ready", "", 200);
        Assert.Equal("Требуется действующая сессия.", (await api.CallAsync(HttpMethod.Get, schedule, "", 401, lang: "ru")).GetProperty("message").GetString());
        await api.CallAsync(HttpMethod.Put, path, "student", 403, Body(0, room));
        await api.CallAsync(HttpMethod.Put, path, "admin", 201, Body(0, room), key);
        var conference = "/internal/v1/conferences/lessons/" + lesson;
        var binding = await api.CallAsync(HttpMethod.Get, conference, "student", 200);
        Assert.Equal(lesson, binding.GetProperty("id").GetString());
        Assert.Equal(app.Owner.Teacher, binding.GetProperty("teacherAccountId").GetGuid());
        var catalogId = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
        await using (var seed = app.Services.CreateAsyncScope())
        {
            var database = seed.ServiceProvider.GetRequiredService<SchedulingDb>();
            database.CatalogScheduleEntries.Add(new Scheduling.Domain.CatalogScheduleEntry
            {
                Id = catalogId,
                SourceId = lesson,
                GroupName = "Group",
                GroupUrlId = group,
                Title = "Lab",
                StartsAt = DateTimeOffset.Parse(Start),
                EndsAt = DateTimeOffset.Parse(End)
            });
            await database.SaveChangesAsync();
        }
        var occurrence = "/internal/v1/conferences/lessons/" + catalogId + ":20261210";
        Assert.Equal(lesson, (await api.CallAsync(HttpMethod.Get, occurrence, "student", 200)).GetProperty("id").GetString());
        const string teaching = "/internal/v1/teaching/lessons";
        var ownLessons = await api.CallAsync(HttpMethod.Get, teaching + Period, "teacher", 200);
        var ownLesson = Assert.Single(ownLessons.GetProperty("items").EnumerateArray());
        Assert.Equal(lesson, ownLesson.GetProperty("id").GetString());
        Assert.Equal(group, ownLesson.GetProperty("groupIds")[0].GetString());
        await api.CallAsync(HttpMethod.Get, teaching + "/" + lesson, "teacher", 200);
        await api.CallAsync(HttpMethod.Get, teaching + "/" + lesson, "other-teacher", 404);
        Assert.Empty((await api.CallAsync(HttpMethod.Get, teaching + Period, "other-teacher", 200)).GetProperty("items").EnumerateArray());
        await api.CallAsync(HttpMethod.Get, teaching + Period, "student", 403);
        const string gradebook = "/internal/v1/gradebook/lessons/";
        var card = await api.CallAsync(HttpMethod.Get, gradebook + lesson, "teacher", 200);
        Assert.Equal("lab", card.GetProperty("subgroupIds")[0].GetString());
        await api.CallAsync(HttpMethod.Get, gradebook + lesson, "other-teacher", 404);
        await api.CallAsync(HttpMethod.Get, gradebook + lesson, "student", 403);
        await api.CallAsync(HttpMethod.Get, gradebook + lesson, "admin", 200);
        const string adminLessons = "/api/v1/admin/scheduling/lessons";
        await api.CallAsync(HttpMethod.Get, adminLessons + Period, "teacher", 403);
        Assert.Contains((await api.CallAsync(HttpMethod.Get, adminLessons + Period, "admin", 200)).GetProperty("items").EnumerateArray(),
            item => item.GetProperty("id").GetString() == lesson);
        await api.CallAsync(HttpMethod.Put, path, "admin", 201, Body(0, room), key);
        await api.CallAsync(HttpMethod.Put, path, "admin", 409, Body(0, room + "-new"), key);
        await api.CallAsync(HttpMethod.Put, path, "admin", 409, Body(0, room));
        var page = await api.CallAsync(HttpMethod.Get, schedule, "cookie", 200);
        Assert.Equal("Room " + room, page.GetProperty("items")[0].GetProperty("room").GetString());
        Assert.Equal(1, (await api.CallAsync(HttpMethod.Get, context, "student", 200)).GetProperty("entityVersion").GetInt64());
        app.Owner.Subgroups = ["other"];
        await api.CallAsync(HttpMethod.Get, occurrence, "student", 404);
        await api.CallAsync(HttpMethod.Get, conference, "student", 404);
        Assert.Empty((await api.CallAsync(HttpMethod.Get, schedule, "cookie", 200)).GetProperty("items").EnumerateArray());
        await api.CallAsync(HttpMethod.Get, context, "student", 404);
        app.Owner.Subgroups = ["lab"];
        app.Owner.Visible = false;
        await api.CallAsync(HttpMethod.Get, context, "student", 404);
        await api.CallAsync(HttpMethod.Get, schedule, "cookie", 404);
        app.Owner.Visible = true;
        app.Owner.DirectoryDown = true;
        await api.CallAsync(HttpMethod.Get, context, "student", 503);
        app.Owner.DirectoryDown = false;
        var transfer = new { kind = "transfer", roomId = room + "-new", lessonId = lesson, startsAt = Start, endsAt = End };
        var request = (await api.CallAsync(HttpMethod.Post, "/api/v1/requests", "teacher", 201, transfer)).GetProperty("id").GetString();
        var queue = "/api/v1/admin/scheduling/requests?status=pending&kind=transfer&room=" + room + "-new";
        await api.CallAsync(HttpMethod.Get, queue, "teacher", 403);
        var listed = await api.CallAsync(HttpMethod.Get, queue, "admin", 200);
        var row = Assert.Single(listed.GetProperty("items").EnumerateArray());
        Assert.Equal(request, row.GetProperty("request").GetProperty("id").GetString());
        Assert.Equal("Room " + room + "-new", row.GetProperty("room").GetString());
        Assert.Equal(JsonValueKind.String, row.GetProperty("createdAt").ValueKind);
        var overview = await api.CallAsync(HttpMethod.Get, "/api/v1/admin/scheduling/overview?days=7", "admin", 200);
        Assert.True(overview.GetProperty("pending").GetInt32() >= 1);
        var occupancy = await api.CallAsync(HttpMethod.Get,
            "/api/v1/admin/scheduling/requests/" + request + "/occupancy", "admin", 200);
        Assert.Empty(occupancy.GetProperty("items").EnumerateArray());
        var decision = "/api/v1/requests/" + request + "/decision";
        await api.CallAsync(HttpMethod.Post, decision, "admin", 200, new { decision = "approve", revision = 1 });
        var moved = await api.CallAsync(HttpMethod.Get, context, "student", 200);
        Assert.Equal(2, moved.GetProperty("entityVersion").GetInt64());
        Assert.Equal(room + "-new", moved.GetProperty("data").GetProperty("roomId").GetString());
        Assert.False(moved.GetProperty("data").TryGetProperty("previousRoomId", out _));
        await api.CallAsync(HttpMethod.Post, path + "/cancel", "admin", 200, new { revision = 2 });
        await api.CallAsync(HttpMethod.Get, teaching + "/" + lesson, "teacher", 404);
        await api.CallAsync(HttpMethod.Get, context, "student", 404);
        Assert.Empty((await api.CallAsync(HttpMethod.Get, schedule, "student", 200)).GetProperty("items").EnumerateArray());
        await api.CallAsync(HttpMethod.Put, path, "admin", 200, Body(3, room));
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SchedulingDb>();
        var rows = await db.Outbox.Where(x => x.EntityId == lesson).OrderBy(x => x.EntityVersion).ToListAsync();
        Assert.Equal(new long[] { 1, 2, 3, 4 }, rows.Select(x => x.EntityVersion));
        using var json = JsonDocument.Parse(rows[1].Payload);
        var envelope = json.RootElement;
        Assert.Equal("LessonRescheduled", envelope.GetProperty("type").GetString());
        Assert.Equal("scheduling", envelope.GetProperty("source").GetString());
        Assert.Equal(rows[1].EventId, envelope.GetProperty("eventId").GetGuid());
        Assert.Equal(room, envelope.GetProperty("data").GetProperty("previousRoomId").GetString());
        Assert.Equal(room + "-new", envelope.GetProperty("data").GetProperty("roomId").GetString());
        Assert.False(db.Database.HasPendingModelChanges());
        await db.Database.MigrateAsync();
        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
    }

    [Fact]
    public async Task PlannerSchedule_UsesCatalogOnlyUntilGroupHasNormalizedLessons()
    {
        await using var app = new SchedulingApp(useRedis: false);
        using var client = app.CreateClient();
        var api = new Api(client);
        var group = "g-" + Guid.NewGuid().ToString("N");
        await api.CallAsync(HttpMethod.Get, "/health/ready", "", 200);
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchedulingDb>();
            db.CatalogScheduleEntries.Add(new Scheduling.Domain.CatalogScheduleEntry
            {
                Id = group,
                GroupName = group,
                SourceId = "test-catalog-lesson",
                Title = "Catalog class",
                StartsAt = DateTimeOffset.Parse(Start),
                EndsAt = DateTimeOffset.Parse(End),
                Description = "Лекция"
            });
            await db.SaveChangesAsync();
        }
        var schedule = $"/api/v1/groups/{group}/schedule" + Period;
        var planner = schedule + "&includeCatalog=true";
        Assert.Empty((await api.CallAsync(HttpMethod.Get, schedule, "student", 200)).GetProperty("items").EnumerateArray());
        var catalog = Assert.Single((await api.CallAsync(HttpMethod.Get, planner, "student", 200)).GetProperty("items").EnumerateArray());
        Assert.Equal("lecture", catalog.GetProperty("lessonKind").GetString());
        Assert.StartsWith("catalog-", catalog.GetProperty("id").GetString());
        app.Owner.Visible = false;
        await api.CallAsync(HttpMethod.Get, planner, "student", 404);
        app.Owner.Visible = true;
        var path = $"/api/v1/admin/scheduling/lessons/{group}";
        await api.CallAsync(HttpMethod.Put, path, "admin", 201, new
        {
            title = "Normalized class",
            groupIds = new[] { group },
            startsAt = Start,
            endsAt = End,
            lessonKind = "seminar",
            deliveryMode = "online"
        });
        var lesson = Assert.Single((await api.CallAsync(HttpMethod.Get, planner, "student", 200)).GetProperty("items").EnumerateArray());
        Assert.Equal("online", lesson.GetProperty("deliveryMode").GetString());
        await api.CallAsync(HttpMethod.Post, path + "/cancel", "admin", 200, new { revision = 1 });
        Assert.Empty((await api.CallAsync(HttpMethod.Get, planner, "student", 200)).GetProperty("items").EnumerateArray());
    }

    [Fact]
    public async Task TelegramSchedule_WhenGroupIsOutsideProfile_ReturnsOnlyWholeGroupLessons()
    {
        await using var app = new SchedulingApp(useRedis: false);
        using var client = app.CreateClient();
        var api = new Api(client);
        var group = "g-" + Guid.NewGuid().ToString("N");
        var lecture = group + "-lecture";
        const string lessons = "/api/v1/admin/scheduling/lessons/";
        object Lesson(string title, string[] subgroups) => new
        {
            title,
            groupIds = new[] { group },
            subgroupIds = subgroups,
            teacherAccountId = app.Owner.Teacher,
            startsAt = Start,
            endsAt = End
        };
        await api.CallAsync(HttpMethod.Put, lessons + lecture, "admin", 201, Lesson("Lecture", []));
        await api.CallAsync(HttpMethod.Put, lessons + group + "-lab", "admin", 201, Lesson("Lab", ["lab"]));
        app.Owner.Visible = false;
        await api.CallAsync(HttpMethod.Get, "/api/v1/groups/" + group + "/schedule" + Period, "student", 404);

        var path = "/internal/v1/telegram/schedule-groups/" + group + "/schedule" + Period;
        await api.CallAsync(HttpMethod.Get, path, "student", 401);
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = new("Telegram", "student");
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        using var timetable = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var row = Assert.Single(timetable.RootElement.GetProperty("items").EnumerateArray());
        Assert.Equal(lecture, row.GetProperty("id").GetString());
        Assert.False(row.TryGetProperty("revision", out _));
    }

    [Fact]
    public async Task Booking_CompetingApprovals_CommitOneWinnerAndReplayBothResults()
    {
        await using var app = new SchedulingApp(useRedis: false);
        using var client = app.CreateClient();
        var api = new Api(client);
        var room = "room-" + Guid.NewGuid().ToString("N");
        await api.CallAsync(HttpMethod.Put, "/api/v1/admin/scheduling/rooms/" + room, "admin", 200);
        var rooms = "/api/v1/rooms" + Period + "&capacity=40&equipment=projector," + room + "&limit=100";
        Assert.Contains((await api.CallAsync(HttpMethod.Get, rooms, "teacher", 200)).GetProperty("items").EnumerateArray(), x => x.GetProperty("id").GetString() == room);
        var booking = new { kind = "booking", roomId = room, startsAt = Start, endsAt = End };
        async Task<string> Create() => "/api/v1/requests/" + (await api.CallAsync(HttpMethod.Post, "/api/v1/requests", "teacher", 201, booking)).GetProperty("id").GetString();
        var a = await Create();
        var b = await Create();
        var own = await api.CallAsync(HttpMethod.Get, "/api/v1/requests?limit=1", "teacher", 200);
        Assert.Single(own.GetProperty("items").EnumerateArray());
        Assert.NotNull(own.GetProperty("nextCursor").GetString());
        var other = await api.CallAsync(HttpMethod.Get, "/api/v1/requests", "student", 200);
        Assert.DoesNotContain(other.GetProperty("items").EnumerateArray(), row => row.GetProperty("roomId").GetString() == room);
        await api.CallAsync(HttpMethod.Get, a, "student", 404);
        await api.CallAsync(HttpMethod.Get, "/internal/v1/context/request/" + a.Split('/').Last(), "student", 404);
        var cancelled = await Create();
        await api.CallAsync(HttpMethod.Post, cancelled + "/cancel", "student", 404, new { revision = 1 });
        await api.CallAsync(HttpMethod.Post, cancelled + "/cancel", "teacher", 200, new { revision = 1 });
        var rejected = await Create();
        await api.CallAsync(HttpMethod.Post, rejected + "/decision", "admin", 200, new { decision = "reject", revision = 1, reason = "Closed" });
        var command = new { decision = "approve", revision = 1 };
        async Task<(int Status, string Path, string Key)> Decide(string path)
        {
            var key = Guid.NewGuid().ToString();
            using var request = new HttpRequestMessage(HttpMethod.Post, path + "/decision") { Content = System.Net.Http.Json.JsonContent.Create(command) };
            request.Headers.Add("Authorization", "Bearer admin");
            request.Headers.Add("Idempotency-Key", key);
            using var response = await client.SendAsync(request);
            return ((int)response.StatusCode, path, key);
        }
        var results = await Task.WhenAll(Decide(a), Decide(b));
        Assert.Equal(new[] { 200, 409 }, results.Select(x => x.Status).Order());
        foreach (var (status, path, key) in results)
        {
            var state = await api.CallAsync(HttpMethod.Get, path, "teacher", 200);
            Assert.Equal(status == 200 ? "approved" : "conflict", state.GetProperty("status").GetString());
            await api.CallAsync(HttpMethod.Post, path + "/decision", "admin", status, command, key);
        }
        Assert.DoesNotContain((await api.CallAsync(HttpMethod.Get, rooms, "teacher", 200)).GetProperty("items").EnumerateArray(), x => x.GetProperty("id").GetString() == room);
        await api.CallAsync(HttpMethod.Post, "/api/v1/requests", "teacher", 409, booking);
        await api.CallAsync(HttpMethod.Post, "/api/v1/requests", "teacher", 201, new { kind = "booking", roomId = room, startsAt = End, endsAt = "2026-12-10T12:00:00Z" });
        Assert.Empty((await api.CallAsync(HttpMethod.Get, "/api/v1/groups/empty/schedule" + Period, "student", 200)).GetProperty("items").EnumerateArray());
    }

    [Fact]
    public async Task Import_ChangedAudience_PreventsStaleTransferAndHidesPastPlacement()
    {
        await using var app = new SchedulingApp();
        using var client = app.CreateClient();
        var api = new Api(client);
        var id = "series-" + Guid.NewGuid().ToString("N");
        var room = "room-" + id;
        var path = "/api/v1/admin/scheduling/lessons/" + id;
        var context = "/internal/v1/context/lesson/" + id;
        object Occurrence(int revision, string subgroup, string roomId, Guid teacherAccountId) => new
        {
            revision,
            title = "Series lab",
            roomId,
            teacherAccountId,
            groupIds = new[] { id },
            subgroupIds = new[] { subgroup },
            offeringId = id,
            seriesId = id,
            recurrenceAt = Start,
            startsAt = Start,
            endsAt = End
        };
        await api.CallAsync(HttpMethod.Put, path, "admin", 201, Occurrence(0, "lab", room, app.Owner.Teacher));
        var same = await api.CallAsync(HttpMethod.Put, path, "admin", 200, Occurrence(1, "lab", room, app.Owner.Teacher));
        Assert.Equal(1, same.GetProperty("revision").GetInt64());
        await api.CallAsync(HttpMethod.Put, path + "-duplicate", "admin", 409, Occurrence(0, "lab", room, app.Owner.Teacher));
        var transfer = new { kind = "transfer", lessonId = id, roomId = room + "-target", startsAt = Start, endsAt = End };
        var request = await api.CallAsync(HttpMethod.Post, "/api/v1/requests", "teacher", 201, transfer);
        var edited = await api.CallAsync(HttpMethod.Put, path, "admin", 200, Occurrence(1, "other", room + "-other", Guid.NewGuid()));
        Assert.Equal(2, edited.GetProperty("revision").GetInt64());
        await api.CallAsync(HttpMethod.Post, "/api/v1/requests", "teacher", 404, transfer);
        await api.CallAsync(HttpMethod.Get, context, "student", 404);
        app.Owner.Subgroups = ["other"];
        var current = await api.CallAsync(HttpMethod.Get, context, "student", 200);
        Assert.Equal(room + "-other", current.GetProperty("data").GetProperty("roomId").GetString());
        var decision = "/api/v1/requests/" + request.GetProperty("id").GetString() + "/decision";
        var stale = await api.CallAsync(HttpMethod.Post, decision, "admin", 409, new { decision = "approve", revision = 1 });
        Assert.Equal("revision_conflict", stale.GetProperty("code").GetString());
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SchedulingDb>();
        var payload = await db.Outbox.Where(x => x.EntityId == id && x.EntityVersion == 2).Select(x => x.Payload).SingleAsync();
        using var json = JsonDocument.Parse(payload);
        Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("data").GetProperty("previousRoomId").ValueKind);
    }

    [Fact]
    public async Task Readiness_WhenDatabaseDisconnects_Returns503ThenRecovers()
    {
        await using var app = new SchedulingApp();
        using var client = app.CreateClient();
        var api = new Api(client);
        await api.CallAsync(HttpMethod.Get, "/health/ready", "", 200);
        var config = app.Services.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>();
        var original = config["ConnectionStrings:Database"];
        config["ConnectionStrings:Database"] = "Host=127.0.0.1;Port=1;Database=unavailable;Timeout=1";
        try
        {
            var failure = await api.CallAsync(HttpMethod.Get, "/health/ready", "", 503);
            Assert.Equal("owner_unavailable", failure.GetProperty("code").GetString());
        }
        finally
        {
            config["ConnectionStrings:Database"] = original;
        }
        await api.CallAsync(HttpMethod.Get, "/health/ready", "", 200);
    }

    [Theory]
    [InlineData("https://sso.example/redirect")]
    [InlineData("https://user@sso.example")]
    [InlineData("file:///var/sso")]
    public void Startup_InvalidOwnerOrigin_RejectsConfiguration(string value)
    {
        using var baseline = new SchedulingApp();
        using var invalid = baseline.WithWebHostBuilder(builder => builder.UseSetting("Directory:BaseUrl", value));
        Assert.Throws<Microsoft.Extensions.Options.OptionsValidationException>(() => invalid.CreateClient());
    }

    [LiveKafkaFact]
    public async Task Outbox_InterruptedAfterBrokerAcknowledgement_ReplaysStableEnvelopeThenNextVersion()
    {
        await using var stopped = new SchedulingApp();
        using var client = stopped.CreateClient();
        var api = new Api(client);
        var id = "kafka-" + Guid.NewGuid().ToString("N");
        var key = "lesson/" + id;
        var path = "/api/v1/admin/scheduling/lessons/" + id;
        await api.CallAsync(HttpMethod.Put, path, "admin", 201, new { title = "Lab", groupIds = new[] { id }, startsAt = Start, endsAt = End, revision = 0 });
        await api.CallAsync(HttpMethod.Post, path + "/cancel", "admin", 200, new { revision = 1 });

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        await using (var scope = stopped.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchedulingDb>();
            var interrupted = new InterruptedTransport(scope.ServiceProvider.GetRequiredService<IEventTransport>(), key);
            var dispatcher = new OutboxDispatcher(db, interrupted, TimeProvider.System);
            await Assert.ThrowsAsync<IOException>(async () =>
            {
                while (await dispatcher.SendNextAsync(timeout.Token)) { }
            });
            Assert.Equal(2, await db.Outbox.CountAsync(x => x.EntityId == id && x.PublishedAt == null));
        }
        await using var restarted = new SchedulingApp(publish: true);
        using var restartedClient = restarted.CreateClient();
        using var consumer = new ConsumerBuilder<string, string>(new ConsumerConfig
        {
            BootstrapServers = Environment.GetEnvironmentVariable("SCHEDULING_TEST_KAFKA"),
            GroupId = "scheduling-test-" + id,
            AutoOffsetReset = AutoOffsetReset.Earliest,
            EnableAutoCommit = false
        }).Build();
        consumer.Subscribe("scheduling.events.v1");
        var values = new List<string>();
        while (values.Count < 3)
        {
            var record = consumer.Consume(timeout.Token);
            if (record.Message.Key == key) values.Add(record.Message.Value);
        }
        Assert.Equal(values[0], values[1]);
        using var first = JsonDocument.Parse(values[0]);
        using var next = JsonDocument.Parse(values[2]);
        Assert.Equal(1, first.RootElement.GetProperty("entityVersion").GetInt64());
        Assert.Equal(2, next.RootElement.GetProperty("entityVersion").GetInt64());
        Assert.Equal("LessonCancelled", next.RootElement.GetProperty("type").GetString());
        consumer.Close();
        await using var final = restarted.Services.CreateAsyncScope();
        var store = final.ServiceProvider.GetRequiredService<SchedulingDb>();
        while (await store.Outbox.AnyAsync(x => x.EntityId == id && x.PublishedAt == null, timeout.Token))
            await Task.Delay(50, timeout.Token);
    }
}
