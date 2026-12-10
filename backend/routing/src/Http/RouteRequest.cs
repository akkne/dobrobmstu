namespace Routing.Http;

internal sealed record RouteRequest(Guid RevisionId, Guid FromPlaceId, Guid ToPlaceId, string? Profile);
