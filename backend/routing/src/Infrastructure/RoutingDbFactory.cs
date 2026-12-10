using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Routing.Infrastructure;

internal sealed class RoutingDbFactory : IDesignTimeDbContextFactory<RoutingDb>
{
    public RoutingDb CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__Database")
            ?? throw new InvalidOperationException("Set ConnectionStrings__Database for the migration tooling.");
        return new RoutingDb(new DbContextOptionsBuilder<RoutingDb>().UseNpgsql(connection).Options);
    }
}
