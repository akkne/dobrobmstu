using Routing.Domain;

namespace Routing.Application;

internal interface IRoutingStore
{
    Task<Campus?> CampusAsync(Guid id, CancellationToken cancellation);
    Task<MapRevision?> RevisionAsync(Guid campusId, Guid revisionId, CancellationToken cancellation);
    Task<MapRevision?> ImportedAsync(Guid campusId, Guid importId, CancellationToken cancellation);
    Task<CampusSummary[]> PublishedAsync(CancellationToken cancellation);
    Task<RoutingData> DataAsync(Guid revisionId, CancellationToken cancellation);
    Task<T> WriteAsync<T>(Func<Task<T>> operation, CancellationToken cancellation);
    void AddCampus(Campus campus);
    void AddRevision(MapRevision revision, RoutingData data);
}
