using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Scheduling.Infrastructure;

public sealed class DbDesign : IDesignTimeDbContextFactory<SchedulingDb>
{
    public SchedulingDb CreateDbContext(string[] args) => new(new DbContextOptionsBuilder<SchedulingDb>()
        .UseNpgsql(Environment.GetEnvironmentVariable("ConnectionStrings__Database") ?? throw new InvalidOperationException("Set ConnectionStrings__Database.")).Options);
}
