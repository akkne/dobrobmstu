using System.Text;
using AcademicDirectory.Application;
using AcademicDirectory.Domain;
using Xunit;

namespace AcademicDirectory.Tests;

public sealed class DirectoryRulesTests
{
    private const string Header = "studentProfileId,offeringId,assessmentId,value,scale,assessedAt\n";

    [Fact]
    public void Transfer_OnEffectiveDate_ClosesOldPeriodAndOpensNewOne()
    {
        var day = new DateOnly(2026, 12, 10);
        Assert.True(Rules.Active(day.AddYears(-1), day, day.AddDays(-1)));
        Assert.False(Rules.Active(day.AddYears(-1), day, day));
        Assert.True(Rules.Active(day, null, day));
    }

    [Fact]
    public void Import_QuotedCommaAndOffset_ProducesNormalizedGrade()
    {
        var row = Assert.Single(GradeCsv.Read(Encoding.UTF8.GetBytes(Header + "s,o,a,\"8,5\",points,2026-12-10T10:00:00+03:00\n")));
        Assert.Equal("8,5", row.Value);
        Assert.Equal(DateTimeOffset.Parse("2026-12-10T07:00:00Z"), row.AssessedAt);
    }

    [Fact]
    public void Import_DuplicateAttempt_ReportsSecondPhysicalRow()
    {
        const string row = "s,o,a,8,points,2026-12-10T10:00:00Z\n";
        var e = Assert.Throws<DirectoryError>(() => GradeCsv.Read(Encoding.UTF8.GetBytes(Header + row + row)));
        Assert.Equal(3, e.Row);
        Assert.Equal("assessmentId", e.Field);
    }

    [Theory]
    [InlineData("2026-12-10T08:00:00")]
    [InlineData("2026-02-31T08:00:00Z")]
    public void Import_InvalidTimestamp_RejectsField(string value) =>
        Assert.Equal("assessedAt", Assert.Throws<DirectoryError>(() => GradeCsv.Timestamp(value)).Field);
}
