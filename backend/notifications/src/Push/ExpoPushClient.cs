using System.Net;
using System.Text.Json;
using Notifications.Infrastructure;

namespace Notifications.Push;

internal sealed class ExpoPushClient(HttpClient client)
{
    public async Task<PushResult> SendAsync(PushDevice device, Notice notice, CancellationToken ct)
    {
        try
        {
            using var response = await client.PostAsJsonAsync("api/v2/push/send", new
            {
                to = device.Token,
                title = "burmalstu",
                body = device.Language == "ru" ? "Новое уведомление в портале" : "New portal notification",
                data = new { noticeId = notice.Id, recipientId = notice.RecipientId },
                channelId = device.Sound ? "portal-alerts" : "portal-silent",
                sound = device.Sound ? "notice.wav" : null,
                priority = "high",
                expiration = notice.ExpiresAt.ToUnixTimeSeconds()
            }, ct);
            if (!response.IsSuccessStatusCode)
                return new(response.StatusCode == HttpStatusCode.TooManyRequests ? "throttled" : "rejected");
            var document = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            if (!document.TryGetProperty("data", out var ticket))
                return new("unknown");
            if (ticket.TryGetProperty("status", out var status) && status.GetString() == "ok" &&
                ticket.TryGetProperty("id", out var id) && id.GetString() is { } ticketId)
                return new("accepted", ticketId);
            return new(ErrorCode(ticket));
        }
        catch (Exception error) when (!ct.IsCancellationRequested &&
            error is HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException)
        {
            return new("unknown");
        }
    }

    public async Task<Dictionary<string, string>> ReceiptsAsync(string[] ids, CancellationToken ct)
    {
        try
        {
            using var response = await client.PostAsJsonAsync("api/v2/push/getReceipts", new { ids }, ct);
            if (!response.IsSuccessStatusCode)
                return [];
            var document = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            if (!document.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object)
                return [];
            return data.EnumerateObject().ToDictionary(item => item.Name, item =>
                item.Value.TryGetProperty("status", out var status) && status.GetString() == "ok"
                    ? "delivered" : ErrorCode(item.Value));
        }
        catch (Exception error) when (!ct.IsCancellationRequested &&
            error is HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException)
        {
            return [];
        }
    }

    private static string ErrorCode(JsonElement ticket) =>
        ticket.TryGetProperty("details", out var details) &&
        details.TryGetProperty("error", out var error) && error.GetString() == "DeviceNotRegistered"
            ? "unregistered" : "rejected";
}
