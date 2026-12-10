using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Notifications.Http;
using Notifications.Infrastructure;
using Npgsql;
using Xunit;

namespace Notifications.Integration.Tests;

public sealed class DeliveryOverviewTests
{
    [Fact]
    public async Task Overview_WhenNotificationsExpire_MatchesDiagnosticRowsAndRestrictsAccess()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("NOTIFICATIONS_TEST_DATABASE")
            ?? throw new InvalidOperationException("Set NOTIFICATIONS_TEST_DATABASE to a test server with CREATEDB privileges."))
        {
            Database = $"delivery_test_{Guid.NewGuid():N}"
        };
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<NotificationDatabase>(options => options.UseNpgsql(connection.ConnectionString));
        var now = new DateTimeOffset(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
        builder.Services.AddSingleton<TimeProvider>(new FixedClock(now));
        builder.Services.AddHttpClient("sso", client => client.BaseAddress = new Uri("http://sso.test"))
            .ConfigurePrimaryHttpMessageHandler(() => new SsoStub());
        await using var app = builder.Build();
        app.MapDeliveryOverview();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<NotificationDatabase>();
        try
        {
            await db.Database.MigrateAsync();
            Assert.False(db.Database.HasPendingModelChanges());
            await app.StartAsync();
            var expired = Fixture("sending", now.AddMinutes(-20), now.AddMinutes(-1), deliveredAt: null, attempts: 2);
            var pending = Fixture("pending", now.AddMinutes(-10), now.AddMinutes(10), deliveredAt: null, attempts: 0);
            var sent = Fixture("sent", now.AddMinutes(-8), now.AddMinutes(10), now.AddMinutes(-7), attempts: 1);
            db.Notices.AddRange(expired, pending, sent);
            await db.SaveChangesAsync();

            using var client = app.GetTestClient();
            using var anon = await client.GetAsync("/api/v1/admin/delivery/overview");
            Assert.Equal(HttpStatusCode.Unauthorized, anon.StatusCode);
            client.DefaultRequestHeaders.Add("Authorization", "Bearer student");
            using var forbidden = await client.GetAsync("/api/v1/admin/delivery/overview");
            Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
            client.DefaultRequestHeaders.Remove("Authorization");
            client.DefaultRequestHeaders.Add("Authorization", "Bearer admin");

            var summary = await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/delivery/overview");
            Assert.Equal(1, summary.GetProperty("pending").GetInt32());
            Assert.Equal(1, summary.GetProperty("failures").GetInt32());
            Assert.Equal(pending.DueAt, summary.GetProperty("oldestDueAt").GetDateTimeOffset());
            var timing = Assert.Single(summary.GetProperty("timing").EnumerateArray());
            Assert.Equal(60, timing.GetProperty("meanSeconds").GetDouble());

            var issues = await client.GetFromJsonAsync<JsonElement>("/api/v1/admin/delivery/issues?state=expired");
            var issue = Assert.Single(issues.GetProperty("items").EnumerateArray());
            Assert.Equal(expired.Id, issue.GetProperty("noticeId").GetGuid());
            Assert.Equal(2, issue.GetProperty("attempts").GetInt32());
            Assert.False(issue.TryGetProperty("recipientId", out _));
            Assert.False(issue.TryGetProperty("text", out _));
        }
        finally
        {
            await db.Database.EnsureDeletedAsync();
        }

        Notice Fixture(string state, DateTimeOffset due, DateTimeOffset expires, DateTimeOffset? deliveredAt, int attempts) =>
            new()
            {
                Id = Guid.NewGuid(),
                EventId = Guid.NewGuid(),
                RecipientId = Guid.NewGuid(),
                Type = "classStart",
                Text = "Private test notice",
                CreatedAt = now.AddHours(-1),
                DueAt = due,
                ExpiresAt = expires,
                DeliveredAt = deliveredAt,
                State = state,
                Attempts = attempts
            };
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class SsoStub : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new { id = Guid.NewGuid(), role = request.Headers.Authorization?.Parameter })
            });
    }
}
