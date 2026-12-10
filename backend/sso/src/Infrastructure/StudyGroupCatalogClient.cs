using System.Net;
using System.Text.Json;
using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

internal sealed class StudyGroupCatalogClient(HttpClient client) : IStudyGroupCatalog
{
    public async Task<StudyGroup?> ResolveAsync(string group, CancellationToken ct)
    {
        if (client.BaseAddress is null) throw new AccountError(Failure.StudyGroupCatalogUnavailable);
        try
        {
            using var response = await client.PostAsJsonAsync("/internal/v1/study-groups/resolve", new { group }, ct);
            if (response.StatusCode == HttpStatusCode.NoContent) return null;
            response.EnsureSuccessStatusCode();
            var result = await response.Content.ReadFromJsonAsync<StudyGroup>(ct);
            if (result?.Id is not { Length: > 0 and <= AccountLimits.GroupIdLength } ||
                result.Name is not { Length: > 0 and <= AccountLimits.GroupIdLength })
                throw new AccountError(Failure.StudyGroupCatalogUnavailable);
            return result;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new AccountError(Failure.StudyGroupCatalogUnavailable);
        }
    }
}
