using ClassroomReservation.Application;

namespace ClassroomReservation.Infrastructure;

public sealed class SchedulingClient(HttpClient client, ILogger<SchedulingClient> logger) : IScheduling
{
    public async Task<bool> IsReadyAsync(CancellationToken ct)
    {
        try
        {
            using var response = await client.GetAsync("/health/ready", ct);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex) when (IsTransportFailure(ex, ct))
        {
            return false;
        }
    }

    public Task<SchedulingResult> FindRoomsAsync(string query, SessionHeaders session, CancellationToken ct) =>
        SendAsync(new(HttpMethod.Get, "/api/v1/rooms" + query), session, ct);

    public Task<SchedulingResult> RoomScheduleAsync(string roomId, string query, SessionHeaders session, CancellationToken ct) =>
        SendAsync(new(HttpMethod.Get, $"/internal/v1/classroom-reservations/rooms/{Uri.EscapeDataString(roomId)}/schedule{query}"), session, ct);

    public Task<SchedulingResult> ReserveAsync(ReservationInput input, string key, SessionHeaders session, CancellationToken ct)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/internal/v1/classroom-reservations")
        {
            Content = JsonContent.Create(input),
        };
        request.Headers.TryAddWithoutValidation("Idempotency-Key", key);
        return SendAsync(request, session, ct);
    }

    private async Task<SchedulingResult> SendAsync(HttpRequestMessage request, SessionHeaders session, CancellationToken ct)
    {
        using (request)
        {
            request.Headers.TryAddWithoutValidation("Accept-Language", session.Language);
            if (session.Authorization is not null)
                request.Headers.TryAddWithoutValidation("Authorization", session.Authorization);
            if (session.SsoCookie is not null)
                request.Headers.Add("Cookie", $"__Host-sso={Uri.EscapeDataString(session.SsoCookie)}");

            try
            {
                using var response = await client.SendAsync(request, ct);
                var status = (int)response.StatusCode;
                if (status is not (200 or 201 or 400 or 401 or 403 or 404 or 409 or 503)
                    || response.Content.Headers.ContentType?.MediaType != "application/json")
                {
                    logger.LogWarning("Scheduling returned an unexpected HTTP status or content type ({Status}).", status);
                    throw new SchedulingUnavailableException();
                }
                return new(status, await response.Content.ReadAsStringAsync(ct));
            }
            catch (Exception ex) when (IsTransportFailure(ex, ct))
            {
                logger.LogWarning("Scheduling request failed ({ErrorType}).", ex.GetType().Name);
                throw new SchedulingUnavailableException(ex);
            }
        }
    }

    private static bool IsTransportFailure(Exception ex, CancellationToken ct) =>
        ex is HttpRequestException or IOException || ex is OperationCanceledException && !ct.IsCancellationRequested;
}
