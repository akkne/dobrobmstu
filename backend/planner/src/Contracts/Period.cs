namespace PersonalPlanner;

public readonly record struct Period(DateTimeOffset Start, DateTimeOffset End)
{
    public bool Intersects(Period other) => Start < other.End && other.Start < End;
}
