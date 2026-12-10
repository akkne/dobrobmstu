using System.Text.Json;
using Routing.Domain;

namespace Routing.Application;

internal sealed record FeatureContent(Guid Id, string Kind, JsonElement Geometry, Guid? BuildingId,
    Guid? PlaceId, Localized? Label, RoutePoint? LabelPoint, PlaceSummary? Place);
