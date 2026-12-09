using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Xunit;

namespace LiveLectures.Tests;

public sealed class PreparedRoomTests
{
    [Fact]
    public async Task PreparedLesson_RetainsInviteAcrossStartAndEnforcesOwnershipAndCapacity()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("LIVE_TEST_CONNECTION")
            ?? throw new InvalidOperationException("Set LIVE_TEST_CONNECTION"))
        { Database = $"lectures_prepare_{Guid.NewGuid():N}", Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<LectureDb>().UseNpgsql(connection).Options;
        var clock = new TestClock();
        var owner = Guid.NewGuid();
        var stranger = Guid.NewGuid();
        var student = Guid.NewGuid();
        const string collection = "/api/v1/live-rooms";
        var first = $"{collection}/{Guid.NewGuid()}";
        var second = $"{collection}/{Guid.NewGuid()}";
        var legacy = Guid.NewGuid();
        WebApplication? app = null;
        try
        {
            await using (var db = new LectureDb(options))
                await db.GetService<IMigrator>().MigrateAsync("20261209182601_StateConstraints");
            var earlier = DateTimeOffset.UtcNow.AddDays(-1);
            await using (var old = new PreviousRoomDb(new DbContextOptionsBuilder<PreviousRoomDb>().UseNpgsql(connection).Options))
            {
                old.Rooms.Add(new LiveRoom
                {
                    Id = legacy,
                    Title = "Legacy",
                    HostUserId = owner,
                    HostDisplayName = "Owner",
                    State = "ended",
                    StartedAt = earlier,
                    EndedAt = earlier.AddMinutes(30),
                    HostDeadlineAt = earlier.AddMinutes(2),
                    InviteUntil = earlier.AddHours(24)
                });
                await old.SaveChangesAsync();
            }
            await using (var db = new LectureDb(options))
            {
                await db.Database.MigrateAsync();
                await db.GetService<IMigrator>().MigrateAsync("20261209182601_StateConstraints");
                Assert.Single(await db.Database.GetPendingMigrationsAsync());
            }
            app = await AdmissionTests.StartAsync(connection, clock, new TestDependencies());
            using var client = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
            async Task<(int Status, JsonElement Data)> Send(HttpMethod method, string path, object? body = null, Guid? user = null, bool listener = false)
            {
                using var request = new HttpRequestMessage(method, path);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", listener ? $"student.{student}" : $"teacher.{user ?? owner}");
                if (body != null) request.Content = JsonContent.Create(body);
                using var response = await client.SendAsync(request);
                var content = await response.Content.ReadAsStringAsync();
                return ((int)response.StatusCode, content.Length == 0 ? default : JsonSerializer.Deserialize<JsonElement>(content));
            }
            string Code(JsonElement data) => data.GetProperty("code").GetString()!;
            string Token(JsonElement data) => new Uri(data.GetProperty("url").GetString()!).Fragment.Split('=')[1];
            var oldRoom = await Send(HttpMethod.Get, $"{collection}/{legacy}");
            Assert.Equal(200, oldRoom.Status);
            Assert.Equal(oldRoom.Data.GetProperty("startedAt").GetDateTimeOffset(), oldRoom.Data.GetProperty("createdAt").GetDateTimeOffset());
            var title = new { title = "Optics" };
            Assert.Equal(403, (await Send(HttpMethod.Put, first + "/prepare", title, listener: true)).Status);
            var prepared = await Send(HttpMethod.Put, first + "/prepare", title);
            Assert.Equal(201, prepared.Status);
            Assert.Equal("prepared", prepared.Data.GetProperty("state").GetString());
            Assert.Equal(JsonValueKind.Null, prepared.Data.GetProperty("startedAt").ValueKind);
            var duplicate = await Send(HttpMethod.Put, first + "/prepare", title);
            Assert.Equal(200, duplicate.Status);
            Assert.Equal(prepared.Data.GetRawText(), duplicate.Data.GetRawText());
            Assert.Equal(409, (await Send(HttpMethod.Put, first + "/prepare", new { title = "Conflict" })).Status);
            Assert.Equal(404, (await Send(HttpMethod.Put, first + "/prepare", title, stranger)).Status);
            Assert.Equal(404, (await Send(HttpMethod.Get, first + "/invitation", user: stranger)).Status);
            Assert.Equal(404, (await Send(HttpMethod.Put, first + "/presence")).Status);
            Assert.Equal(404, (await Send(HttpMethod.Get, first + "/participants")).Status);
            clock.Advance(TimeSpan.FromMinutes(3));
            Assert.Equal(201, (await Send(HttpMethod.Put, second + "/prepare", title)).Status);
            var page = await Send(HttpMethod.Get, collection + "?limit=1");
            var cursor = page.Data.GetProperty("nextCursor").GetString();
            Assert.Equal(second, collection + "/" + page.Data.GetProperty("items")[0].GetProperty("id").GetString());
            var next = await Send(HttpMethod.Get, collection + "?limit=1&cursor=" + cursor);
            Assert.Equal(first, collection + "/" + next.Data.GetProperty("items")[0].GetProperty("id").GetString());
            var original = Token((await Send(HttpMethod.Get, first + "/invitation")).Data);
            var admission = first + "/admissions/" + Guid.NewGuid();
            Assert.Equal("invalid_invitation", Code((await Send(HttpMethod.Put, admission, new { token = "incorrect" }, listener: true)).Data));
            var early = await Send(HttpMethod.Put, admission, new { token = original }, listener: true);
            Assert.Equal(409, early.Status);
            Assert.Equal("room_not_started", Code(early.Data));
            clock.Advance(TimeSpan.FromHours(25));
            Assert.Equal("invalid_invitation", Code((await Send(HttpMethod.Put, admission, new { token = original }, listener: true)).Data));
            var rotate = await Send(HttpMethod.Post, first + "/invitation/rotate", new { expectedVersion = 1 });
            var invite = Token(rotate.Data);
            Assert.NotEqual(original, invite);
            Assert.Equal(409, (await Send(HttpMethod.Post, first + "/invitation/rotate", new { expectedVersion = 1 })).Status);
            // Concurrent starts on different prepared lessons can produce only one live room.
            var race = await Task.WhenAll(new[] { first, second }.Select(path => Send(HttpMethod.Put, path, title)));
            Assert.Equal(new[] { 200, 409 }, race.Select(r => r.Status).Order());
            var active = race[0].Status == 200 ? first : second;
            if (active == second)
            {
                await Send(HttpMethod.Put, second + "/end");
                await WaitEnded(second);
                Assert.Equal(200, (await Send(HttpMethod.Put, first, title)).Status);
            }
            var started = await Send(HttpMethod.Put, first, title);
            Assert.Equal("live", started.Data.GetProperty("state").GetString());
            Assert.True(started.Data.GetProperty("startedAt").GetDateTimeOffset() > started.Data.GetProperty("createdAt").GetDateTimeOffset());
            Assert.Equal(invite, Token((await Send(HttpMethod.Get, first + "/invitation")).Data));
            Assert.Equal(201, (await Send(HttpMethod.Put, admission, new { token = invite }, listener: true)).Status);
            Assert.Equal(2, (await Send(HttpMethod.Get, first + "/participants")).Data.GetProperty("count").GetInt32());
            var cancelled = $"{collection}/{Guid.NewGuid()}";
            Assert.Equal(201, (await Send(HttpMethod.Put, cancelled + "/prepare", title)).Status);
            var revoked = Token((await Send(HttpMethod.Get, cancelled + "/invitation")).Data);
            var end = await Send(HttpMethod.Put, cancelled + "/end");
            Assert.Equal(200, end.Status);
            Assert.Equal("ended", end.Data.GetProperty("state").GetString());
            Assert.Equal(JsonValueKind.Null, end.Data.GetProperty("startedAt").ValueKind);
            Assert.Equal(200, (await Send(HttpMethod.Put, cancelled + "/end")).Status);
            Assert.Equal("ended", (await Send(HttpMethod.Put, cancelled, title)).Data.GetProperty("state").GetString());
            Assert.Equal("invalid_invitation", Code((await Send(HttpMethod.Put, cancelled + "/admissions/" + Guid.NewGuid(), new { token = revoked }, listener: true)).Data));

            await app.StopAsync();
            await app.DisposeAsync();
            app = null;
            await using (var db = new LectureDb(options))
            {
                var error = await Assert.ThrowsAsync<PostgresException>(() =>
                    db.GetService<IMigrator>().MigrateAsync("20261209182601_StateConstraints"));
                Assert.Equal(PostgresErrorCodes.CheckViolation, error.SqlState);
                Assert.Equal("CK_Downgrade_Requires_No_Prepared_Lessons", error.ConstraintName);
                Assert.Empty(await db.Database.GetPendingMigrationsAsync());
                Assert.NotNull((await db.LiveRooms.SingleAsync(r => r.Id == Guid.Parse(cancelled.Split('/').Last()))).PreparedAt);
            }

            async Task WaitEnded(string path)
            {
                for (int i = 0; i < 50; i++)
                {
                    if ((await Send(HttpMethod.Get, path)).Data.GetProperty("state").GetString() == "ended") return;
                    await Task.Delay(100);
                }
                Assert.Fail("Room did not end.");
            }
        }
        finally
        {
            if (app != null) { await app.StopAsync(); await app.DisposeAsync(); }
            await using var db = new LectureDb(options);
            await db.Database.EnsureDeletedAsync();
        }
    }
}
