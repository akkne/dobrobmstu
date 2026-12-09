using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace PersonalPlanner;

public sealed class PlannerDbFactory : IDesignTimeDbContextFactory<PlannerDb>
{
    public PlannerDb CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__Database") ?? throw new InvalidOperationException("Set ConnectionStrings__Database");
        return new PlannerDb(new DbContextOptionsBuilder<PlannerDb>().UseNpgsql(connection).Options);
    }
}
