namespace Routing.Application;

internal sealed record CampusOverview(Guid Id, string Slug, Localized Name, Guid RevisionId, Guid? MapId, BuildingSummary[] Buildings);
