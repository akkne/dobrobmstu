using System.Text.Json;

namespace Routing.Domain;

internal static class Geometry
{
    internal static IReadOnlyList<RoutePoint> Line(JsonElement geometry) =>
        geometry.GetProperty("coordinates").EnumerateArray().Select(Point).ToArray();

    internal static RoutePoint Point(JsonElement coordinates) =>
        new(coordinates[0].GetDecimal(), coordinates[1].GetDecimal());

    internal static bool Fits(JsonElement value, MapView map)
    {
        if (value.ValueKind != JsonValueKind.Object ||
            !value.TryGetProperty("type", out var type) || type.ValueKind != JsonValueKind.String ||
            !value.TryGetProperty("coordinates", out var coordinates))
            return false;

        return type.GetString() switch
        {
            "point" => FitsPoint(coordinates, map),
            "line" => FitsLine(coordinates, map, 2),
            "polygon" => coordinates.ValueKind == JsonValueKind.Array && coordinates.GetArrayLength() > 0 &&
                coordinates.EnumerateArray().All(ring => FitsLine(ring, map, 4) &&
                    Point(ring[0]) == Point(ring[ring.GetArrayLength() - 1])),
            _ => false
        };
    }

    private static bool FitsLine(JsonElement coordinates, MapView map, int minimum) =>
        coordinates.ValueKind == JsonValueKind.Array && coordinates.GetArrayLength() >= minimum &&
        coordinates.EnumerateArray().All(point => FitsPoint(point, map));

    private static bool FitsPoint(JsonElement coordinates, MapView map) =>
        coordinates.ValueKind == JsonValueKind.Array && coordinates.GetArrayLength() == 2 &&
        coordinates[0].ValueKind == JsonValueKind.Number && coordinates[0].TryGetDecimal(out var x) &&
        coordinates[1].ValueKind == JsonValueKind.Number && coordinates[1].TryGetDecimal(out var y) &&
        Fits(x, y, map);

    internal static bool Fits(decimal x, decimal y, MapView map) =>
        x >= 0 && x <= map.Width && y >= 0 && y <= map.Height;
}
