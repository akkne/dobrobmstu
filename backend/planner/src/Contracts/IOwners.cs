using System.Text.Json.Nodes;

namespace PersonalPlanner;

public interface IOwners
{
    string? Role { get; }
    Task<Guid> UserAsync(CancellationToken ct);
    Task<GroupAccess> AccessAsync(string group, CancellationToken ct);
    Task<OfferingAccess> OfferingAccessAsync(string offeringId, CancellationToken ct);
    Task<string[]> OfferingsAsync(CancellationToken ct);
    Task<IReadOnlyDictionary<string, string>> OfferingNamesAsync(CancellationToken ct);
    Task<string[]> GroupsAsync(CancellationToken ct);
    Task<JsonObject[]> LessonsAsync(string group, Period period, CancellationToken ct, bool includeCatalog = false);
    Task<TeachingLesson[]> TeachingLessonsAsync(Period period, CancellationToken ct);
    Task<HomeworkAudience> HomeworkAudienceAsync(string lessonId, CancellationToken ct);
    Task CheckTeachingLessonAsync(string lessonId, CancellationToken ct);
    Task<Dictionary<string, string>> GroupNamesAsync(CancellationToken ct);
    Task<bool> CanReadLessonChangeAsync(string lesson, long revision, CancellationToken ct);
    Task CheckLinksAsync(JsonObject fields, CancellationToken ct);
}
