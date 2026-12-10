namespace Integrations.Domain;

internal static class CalendarTime
{
    internal static DateTimeOffset ToOffset(DateTime wallTime, TimeZoneInfo zone)
    {
        var local = DateTime.SpecifyKind(wallTime, DateTimeKind.Unspecified);
        if (zone.IsInvalidTime(local))
        {
            // RFC 5545 uses the UTC offset before the spring gap, which yields the first valid instant with the same minutes.
            var before = local;
            do
            {
                before = before.AddMinutes(-1);
            }
            while (zone.IsInvalidTime(before));

            return new DateTimeOffset(local, zone.GetUtcOffset(before));
        }

        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset);
    }
}
