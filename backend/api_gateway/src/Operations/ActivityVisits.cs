namespace ApiGateway.Operations;

internal sealed class ActivityVisits(string role, int day, ulong[] sections)
{
    internal string Role { get; set; } = role;
    internal int Day { get; private set; } = day;
    internal ulong[] Sections { get; } = sections;

    internal void Advance(int day)
    {
        var elapsed = day - Day;
        if (elapsed <= 0) return;
        for (var index = 0; index < Sections.Length; index++)
            Sections[index] = elapsed >= 60 ? 0 : Sections[index] << elapsed;
        Day = day;
    }
}
