using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;
using Xunit;

namespace LiveLectures.Tests;

public sealed class AdmissionTests
{
    [Fact]
    public async Task Room_WhenRequestsRaceAndControllerRestarts_EnforcesAdmissionsAndResumesRevocation()
    {
        var testConnection = Environment.GetEnvironmentVariable("LIVE_TEST_CONNECTION")
            ?? throw new InvalidOperationException("Set LIVE_TEST_CONNECTION to a test PostgreSQL server with CREATE DATABASE.");
        var cs = new NpgsqlConnectionStringBuilder(testConnection) { Database = $"lectures_test_{Guid.NewGuid():N}", Pooling = false };
        var options = new DbContextOptionsBuilder<LectureDb>().UseNpgsql(cs.ConnectionString).Options;
        var clock = new TestClock();
        var dependencies = new TestDependencies();
        WebApplication? app = null;
        try
        {
            await using (var db = new LectureDb(options))
            {
                await db.Database.MigrateAsync();
                await db.Database.MigrateAsync();
                Assert.Empty(await db.Database.GetPendingMigrationsAsync());
                Assert.False(db.Database.HasPendingModelChanges());
            }
            app = await StartAsync(cs.ConnectionString, clock, dependencies);
            using var client = new HttpClient();
            var host = Guid.NewGuid();
            var student = Guid.NewGuid();
            var roomId = Guid.NewGuid();
            var room = $"/api/v1/live-rooms/{roomId}";
            async Task<(int Status, JsonElement Data)> Send(HttpMethod method, string path, bool owner = true, object? body = null, string? admission = null, string? serviceKey = null)
            {
                using var req = new HttpRequestMessage(method, app.Urls.Single() + path);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", owner ? $"teacher.{host}" : $"student.{student}");
                if (owner) req.Headers.AcceptLanguage.ParseAdd("ru;q=0.1, en-GB;q=0.9");
                if (body != null) req.Content = JsonContent.Create(body);
                if (serviceKey != null) req.Headers.Add("X-Chat-Service-Key", serviceKey);
                if (admission != null) req.Headers.Add("X-Live-Admission", admission);
                using var response = await client.SendAsync(req);
                var content = await response.Content.ReadAsStringAsync();
                var data = string.IsNullOrEmpty(content) ? default : JsonSerializer.Deserialize<JsonElement>(content);
                if (!response.IsSuccessStatusCode)
                {
                    Assert.Equal(owner ? "en" : "ru", response.Content.Headers.ContentLanguage.Single());
                    Assert.False(string.IsNullOrWhiteSpace(data.GetProperty("requestId").GetString()));
                    Assert.False(string.IsNullOrWhiteSpace(data.GetProperty("message").GetString()));
                }
                return ((int)response.StatusCode, data);
            }
            async Task Until(Func<Task<bool>> condition)
            {
                for (int i = 0; i < 80; i++) { if (await condition()) return; await Task.Delay(100); }
                Assert.Fail("Timed out waiting for access changes");
            }
            Assert.Equal(201, (await Send(HttpMethod.Put, room, body: new { title = " Lecture " })).Status);
            Assert.Equal(200, (await Send(HttpMethod.Put, room, body: new { title = "Lecture" })).Status);
            Assert.Equal(409, (await Send(HttpMethod.Put, room, body: new { title = "Changed" })).Status);
            Assert.Equal(404, (await Send(HttpMethod.Get, room, false)).Status);
            string Invitation(JsonElement data) => new Uri(data.GetProperty("url").GetString()!).Fragment.Split('=')[1];
            var shared = Invitation((await Send(HttpMethod.Get, room + "/invitation")).Data);
            var ids = new[] { Guid.NewGuid(), Guid.NewGuid() };
            var race = await Task.WhenAll(ids.Select(id => Send(HttpMethod.Put, $"{room}/admissions/{id}", false, new { token = shared })));
            Assert.Equal(new[] { 201, 409 }, race.Select(x => x.Status).OrderBy(x => x));
            var winner = Array.FindIndex(race, x => x.Status == 201);
            var admission = race[winner].Data.GetProperty("admissionToken").GetString();
            Assert.Equal(200, (await Send(HttpMethod.Put, $"{room}/admissions/{ids[winner]}", false, new { token = shared })).Status);
            var roster = await Send(HttpMethod.Get, room + "/participants", false, admission: admission);
            Assert.Equal(2, roster.Data.GetProperty("count").GetInt32());
            string internalPath = "/internal/chat-access/" + roomId;
            Assert.Equal(403, (await Send(HttpMethod.Get, internalPath, false, admission: admission)).Status);
            Assert.Equal(403, (await Send(HttpMethod.Post, internalPath, false, admission: admission, serviceKey: "wrong")).Status);
            Assert.Equal(404, (await Send(HttpMethod.Get, internalPath, false, serviceKey: "local-integration-key")).Status);
            var access = await Send(HttpMethod.Post, internalPath, false, admission: admission, serviceKey: "local-integration-key");
            Assert.Equal(200, access.Status);
            Assert.Equal(student, access.Data.GetProperty("userId").GetGuid());
            Assert.Equal(0, access.Data.GetProperty("revision").GetInt64());
            async Task<int> ChatWithCookie(HttpMethod method, string? origin)
            {
                using var req = new HttpRequestMessage(method, app.Urls.Single() + internalPath);
                req.Headers.Add("X-Chat-Service-Key", "local-integration-key");
                req.Headers.Add("X-Live-Admission", admission);
                req.Headers.Add("Cookie", $"__Host-sso=student.{student}");
                if (origin != null) req.Headers.Add("Origin", origin);
                using var response = await client.SendAsync(req);
                return (int)response.StatusCode;
            }
            Assert.Equal(200, await ChatWithCookie(HttpMethod.Get, null));
            Assert.Equal(403, await ChatWithCookie(HttpMethod.Post, null));
            Assert.Equal(403, await ChatWithCookie(HttpMethod.Post, "https://other.example.test"));
            Assert.Equal(200, await ChatWithCookie(HttpMethod.Post, "https://portal.example.test"));
            Assert.Equal("host", roster.Data.GetProperty("items")[0].GetProperty("role").GetString());
            dependencies.BlockChat = true;
            Assert.Equal(202, (await Send(HttpMethod.Delete, $"{room}/participants/{student}")).Status);
            Assert.Equal(403, (await Send(HttpMethod.Get, room, false, admission: admission)).Status);
            Assert.Equal(202, (await Send(HttpMethod.Put, $"{room}/removals/{student}/invitation")).Status);
            var successor = StartAsync(cs.ConnectionString, clock, dependencies);
            await Task.Delay(250);
            Assert.False(successor.IsCompleted);
            Assert.Equal(1, dependencies.RecoveryCount);
            await app.StopAsync();
            await app.DisposeAsync();
            app = null;
            dependencies.BlockChat = false;
            app = await successor;
            Assert.Equal(2, dependencies.RecoveryCount);
            await Until(async () => (await Send(HttpMethod.Delete, $"{room}/participants/{student}")).Status == 204);
            Assert.Equal(403, (await Send(HttpMethod.Put, $"{room}/admissions/{Guid.NewGuid()}", false, new { token = shared })).Status);
            var personal = Invitation((await Send(HttpMethod.Put, $"{room}/removals/{student}/invitation")).Data);
            var returnId = Guid.NewGuid();
            var returned = await Send(HttpMethod.Put, $"{room}/admissions/{returnId}", false, new { token = personal });
            Assert.Equal(201, returned.Status);
            var newAdmission = returned.Data.GetProperty("admissionToken").GetString();
            Assert.Equal(404, (await Send(HttpMethod.Get, room, false, admission: admission)).Status);
            Assert.Equal(404, (await Send(HttpMethod.Put, $"{room}/admissions/{Guid.NewGuid()}", false, new { token = personal })).Status);
            Assert.Equal(202, (await Send(HttpMethod.Delete, room + "/presence", false, admission: newAdmission)).Status);
            await Until(async () => (await Send(HttpMethod.Delete, room + "/presence", false, admission: newAdmission)).Status == 204);
            var rotated = await Send(HttpMethod.Post, room + "/invitation/rotate", body: new { expectedVersion = 1 });
            Assert.Equal(200, rotated.Status);
            Assert.Equal(409, (await Send(HttpMethod.Post, room + "/invitation/rotate", body: new { expectedVersion = 1 })).Status);
            Assert.Equal(404, (await Send(HttpMethod.Put, $"{room}/admissions/{Guid.NewGuid()}", false, new { token = shared })).Status);
            var active = await Send(HttpMethod.Put, $"{room}/admissions/{Guid.NewGuid()}", false, new { token = Invitation(rotated.Data) });
            Assert.Equal(201, active.Status);
            newAdmission = active.Data.GetProperty("admissionToken").GetString();
            clock.Advance(TimeSpan.FromSeconds(46));
            Assert.Equal(410, (await Send(HttpMethod.Put, room + "/presence", false, admission: newAdmission)).Status);
            Assert.Equal(200, (await Send(HttpMethod.Put, room + "/presence")).Status);
            clock.Advance(TimeSpan.FromMinutes(3));
            await Until(async () => (await Send(HttpMethod.Get, room)).Data.GetProperty("state").GetString() == "ended");
        }
        finally
        {
            if (app != null) { await app.StopAsync(); await app.DisposeAsync(); }
            await using var db = new LectureDb(options);
            await db.Database.EnsureDeletedAsync();
        }
    }

    internal static async Task<WebApplication> StartAsync(string connection, TestClock clock, TestDependencies dependencies)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["CHAT_SERVICE_ORIGIN"] = "http://localhost",
            ["CHAT_SERVICE_KEY"] = "local-integration-key",
            ["LIVE_DB_CONNECTION"] = connection,
            ["LIVE_SSO_ORIGIN"] = "http://localhost",
            ["LIVE_PORTAL_ORIGIN"] = "https://portal.example.test",
            ["LIVE_SIGNING_KEY"] = Convert.ToBase64String(new byte[32])
        });
        builder.Services.AddRooms(builder.Configuration);
        builder.Services.AddSingleton<TimeProvider>(clock);
        builder.Services.AddSingleton<IMediaControl>(dependencies);
        builder.Services.AddSingleton<IChatBarrier>(dependencies);
        builder.Services.AddHttpClient<LiveIdentity>().ConfigurePrimaryHttpMessageHandler(() => new ProfileHandler());
        var app = builder.Build();
        app.UseMiddleware<LiveMiddleware>();
        app.MapRooms();
        app.MapChatAccess();
        await app.StartAsync();
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        while (!app.Services.GetRequiredService<LectureLifecycle>().Ready) await Task.Delay(30, limit.Token);
        return app;
    }
}
