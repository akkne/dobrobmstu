namespace Routing.Application;

internal sealed record MapContent(Guid Id, Guid RevisionId, string Kind, Guid? FloorId, string Quality,
    decimal Width, decimal Height, FeatureContent[] Features);
