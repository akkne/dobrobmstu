namespace AcademicDirectory.Tests;

internal sealed class TestClock : TimeProvider
{
    public override DateTimeOffset GetUtcNow() => DateTimeOffset.Parse("2026-12-10T10:00:00Z");
}
