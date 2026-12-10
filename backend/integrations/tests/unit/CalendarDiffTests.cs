using Integrations.Domain;
using Xunit;

namespace Integrations.Unit.Tests;

public sealed class CalendarDiffTests
{
    private static readonly UnifiedCalendarEvent Base =
        new("Lecture", "Notes", "Room", new(new DateOnly(2026, 12, 10), new DateOnly(2026, 12, 11),
            null, null, null, null, null));

    [Fact]
    public void Decide_WhenBothSidesChangedDifferentFields_MergesFields()
    {
        var decision = CalendarDiff.Decide(Base, Base with { Description = "Local" }, Base with { Location = "Remote" },
            SyncDirection.Bidirectional, ConflictPolicy.FieldMerge);
        Assert.Equal(SyncAction.Merge, decision.Action);
        Assert.Equal("Local", decision.Merged?.Description);
        Assert.Equal("Remote", decision.Merged?.Location);
    }

    [Fact]
    public void Decide_WhenEditRacesWithDeletion_RequiresResolution()
    {
        var decision = CalendarDiff.Decide(Base, Base with { Title = "Local" }, null,
            SyncDirection.Bidirectional, ConflictPolicy.ExternalWinsWithBackup);
        Assert.Equal(SyncAction.Conflict, decision.Action);
        Assert.Equal("deletion", Assert.Single(Assert.IsType<string[]>(decision.ConflictingFields)));
    }

    [Fact]
    public void Decide_WhenProviderReturnsOwnWrite_DoesNotEcho()
    {
        var recent = Base with { Location = "Remote" };
        Assert.Equal(SyncAction.None,
            CalendarDiff.Decide(Base, recent, recent, SyncDirection.Bidirectional, ConflictPolicy.Manual).Action);
    }

    [Fact]
    public void Decide_WhenProviderChangesAnExportedItem_ProtectsTheLocalSource()
    {
        var changed = Base with { Title = "External" };
        Assert.Equal(SyncAction.Conflict,
            CalendarDiff.Decide(Base, Base, changed, SyncDirection.ExportOnly, ConflictPolicy.InternalWins).Action);
    }
}
