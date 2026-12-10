namespace Routing.Application;

internal sealed record PlacePage(Guid RevisionId, PlaceSummary[] Items, string? NextCursor);
