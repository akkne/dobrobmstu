namespace Integrations.Domain;

public sealed record EventTimeSpec(
    DateOnly? StartDate,
    DateOnly? EndDateExclusive,
    DateTimeOffset? StartDateTime,
    DateTimeOffset? EndDateTime,
    DateTime? FloatingStart,
    DateTime? FloatingEnd,
    string? IanaTimeZone)
{
    public bool IsAllDay => StartDate.HasValue;

    public bool IsFloatingTime => FloatingStart.HasValue;

    public bool IsValid()
    {
        if (IsAllDay)
        {
            return EndDateExclusive > StartDate && StartDateTime is null && EndDateTime is null
                && FloatingStart is null && FloatingEnd is null && IanaTimeZone is null;
        }

        if (IsFloatingTime)
        {
            return EndDateExclusive is null && StartDateTime is null && EndDateTime is null
                && FloatingStart?.Kind == DateTimeKind.Unspecified && FloatingEnd?.Kind == DateTimeKind.Unspecified
                && FloatingEnd >= FloatingStart && IanaTimeZone is null;
        }

        return EndDateExclusive is null && FloatingEnd is null
            && StartDateTime.HasValue && EndDateTime >= StartDateTime
            && (IanaTimeZone is null || TimeZoneInfo.TryFindSystemTimeZoneById(IanaTimeZone, out _));
    }
}
