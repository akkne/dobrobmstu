using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace LiveLectures;

public sealed class DbDesign : IDesignTimeDbContextFactory<LectureDb>
{
    public LectureDb CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<LectureDb>().UseNpgsql(Environment.GetEnvironmentVariable("LIVE_DB_CONNECTION") ?? "Host=localhost;Database=live_lectures").Options);
}
