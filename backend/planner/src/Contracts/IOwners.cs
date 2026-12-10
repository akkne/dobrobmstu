using System.Text.Json.Nodes;

namespace PersonalPlanner;

public interface IOwners
{
    string? Role { get; }
    Task<Guid> UserAsync(CancellationToken ct);
    Task<GroupAccess> AccessAsync(string group, CancellationToken ct);
    Task<OfferingAccess> OfferingAccessAsync(string offeringId, CancellationToken ct);
    Task<string[]> OfferingsAsync(CancellationToken ct);
    Task<string[]> GroupsAsync(CancellationToken ct);
    Task<JsonObject[]> LessonsAsync(string group, Period period, CancellationToken ct);
    Task<bool> CanReadLessonChangeAsync(string lesson, long revision, CancellationToken ct);
    Task CheckLinksAsync(JsonObject fields, CancellationToken ct);
}
