using System.Net;
using System.Text.Json;

namespace AcademicDirectory.Infrastructure;

public sealed class GradebookScheduleClient(HttpClient client, IHttpContextAccessor http) : IGradebookSchedule
{
    public async Task<GradebookLesson> ReadAsync(string lessonId, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/internal/v1/gradebook/lessons/{Uri.EscapeDataString(lessonId)}");
        SsoClient.CopySession(http.HttpContext!.Request, request, false);
        try
        {
            using var response = await client.SendAsync(request, ct);
            if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden)
                throw DirectoryError.Missing();
            if (response.StatusCode == HttpStatusCode.Unauthorized)
                throw new DirectoryError(401, "invalid_session");
            if (!response.IsSuccessStatusCode) throw DirectoryError.Unavailable();
            var lesson = await response.Content.ReadFromJsonAsync<GradebookLesson>(ct);
            if (lesson == null || lesson.Id != lessonId || lesson.GroupIds is not { Length: > 0 } ||
                lesson.SubgroupIds == null || lesson.StartsAt == default || lesson.Revision < 1)
                throw DirectoryError.Unavailable();
            return lesson;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw DirectoryError.Unavailable();
        }
    }
}
