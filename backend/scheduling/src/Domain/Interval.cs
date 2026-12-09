using System.Globalization;

namespace Scheduling.Domain;

public readonly record struct Interval(DateTimeOffset Start, DateTimeOffset End)
{
    public static Interval Create(DateTimeOffset start, DateTimeOffset end, int maxDays = 1)
    {
        if (start == default || end <= start || end - start > TimeSpan.FromDays(maxDays))
            throw Fault.Invalid();
        return new(start.ToUniversalTime(), end.ToUniversalTime());
    }

    public static DateTimeOffset Parse(string? value)
    {
        // Require an explicit offset and at most PostgreSQL's microsecond precision.
        string[] formats = ["yyyy-MM-dd'T'HH:mmK", "yyyy-MM-dd'T'HH:mm:ssK", "yyyy-MM-dd'T'HH:mm:ss.FFFFFFK"];
        if (value is null || !(value.EndsWith('Z') || value.Length >= 6 && value[^6] is '+' or '-')
            || !DateTimeOffset.TryParseExact(value, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var instant))
            throw Fault.Invalid();
        return instant.ToUniversalTime();
    }

    public bool Overlaps(Interval other) => Start < other.End && other.Start < End;
}
