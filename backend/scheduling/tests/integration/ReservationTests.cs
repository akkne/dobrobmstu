using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scheduling.Infrastructure;
using Xunit;

namespace Scheduling.Integration.Tests;

public sealed class ReservationTests
{
    [Fact]
    public async Task Reserve_WithLessonAndCompetingCommands_RecordsOnlyOneReservationAndExposesOccupancy()
    {
        await using var app = new SchedulingApp();
        using var client = app.CreateClient();
        var api = new Api(client);
        var roomId = $"reservation-{Guid.NewGuid():N}";
        var start = DateTimeOffset.UtcNow.Date.AddDays(2);
        string At(int hour) => start.AddHours(hour).ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        string Period(int from, int to) => $"?from={At(from)}&to={At(to)}";
        var calendar = $"/internal/v1/classroom-reservations/rooms/{roomId}/schedule";
        const string command = "/internal/v1/classroom-reservations";
        object Booking(int from, int to) => new { roomId, startsAt = At(from), endsAt = At(to) };

        object Lesson(int from, int to) => new
        {
            roomId,
            title = "Restricted lesson",
            groupIds = new[] { roomId },
            revision = 0,
            startsAt = At(from),
            endsAt = At(to)
        };
        await api.CallAsync(HttpMethod.Put, $"/api/v1/admin/scheduling/lessons/{roomId}", "admin", 201, Lesson(9, 10));
        await api.CallAsync(HttpMethod.Post, command, "student", 403, Booking(10, 11));
        await api.CallAsync(HttpMethod.Post, command, "teacher", 400, Booking(11, 10));
        var conflict = await api.CallAsync(HttpMethod.Post, command, "teacher", 409, Booking(9, 10));
        Assert.Equal("room_unavailable", conflict.GetProperty("code").GetString());
        var available = "/api/v1/rooms" + Period(10, 11) + "&equipment=" + roomId;
        Assert.Single((await api.CallAsync(HttpMethod.Get, available, "teacher", 200)).GetProperty("items").EnumerateArray());

        async Task<(int Status, string Role, string Key)> Reserve(string role)
        {
            var key = Guid.NewGuid().ToString();
            using var request = new HttpRequestMessage(HttpMethod.Post, command) { Content = JsonContent.Create(Booking(10, 11)) };
            request.Headers.Add("Authorization", "Bearer " + role);
            request.Headers.Add("Idempotency-Key", key);
            using var response = await client.SendAsync(request);
            return ((int)response.StatusCode, role, key);
        }
        var results = await Task.WhenAll(Reserve("teacher"), Reserve("admin"));
        Assert.Equal(new[] { 201, 409 }, results.Select(x => x.Status).Order());
        var winner = results.Single(x => x.Status == 201);
        var repeat = await api.CallAsync(HttpMethod.Post, command, winner.Role, 201, Booking(10, 11), winner.Key);
        Assert.Equal("approved", repeat.GetProperty("status").GetString());
        var reuse = await api.CallAsync(HttpMethod.Post, command, winner.Role, 409, Booking(11, 12), winner.Key);
        Assert.Equal("idempotency_conflict", reuse.GetProperty("code").GetString());
        await api.CallAsync(HttpMethod.Put, $"/api/v1/admin/scheduling/lessons/{roomId}-later", "admin", 409, Lesson(10, 11));

        Assert.Empty((await api.CallAsync(HttpMethod.Get, available, "teacher", 200)).GetProperty("items").EnumerateArray());
        await api.CallAsync(HttpMethod.Get, calendar + Period(9, 12), "student", 403);
        var rows = (await api.CallAsync(HttpMethod.Get, calendar + Period(9, 12), "teacher", 200)).GetProperty("items");
        Assert.Equal(new[] { "lesson", "reservation" }, rows.EnumerateArray().Select(x => x.GetProperty("kind").GetString()));
        Assert.All(rows.EnumerateArray(), slot => Assert.Equal(3, slot.EnumerateObject().Count()));

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SchedulingDb>();
        var id = repeat.GetProperty("id").GetGuid();
        Assert.Equal(id, await db.Requests.Where(x => x.RoomId == roomId).Select(x => x.Id).SingleAsync());
        var entityId = id.ToString();
        var payload = await db.Outbox.Where(x => x.EntityId == entityId).Select(x => x.Payload).SingleAsync();
        using var envelope = JsonDocument.Parse(payload);
        Assert.Equal("BookingApproved", envelope.RootElement.GetProperty("type").GetString());
    }
}
