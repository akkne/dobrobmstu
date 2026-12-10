using Integrations.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Integrations.Infrastructure.Storage;

public sealed class DesignTimeDatabaseFactory : IDesignTimeDbContextFactory<IntegrationsDatabase>
{
    public IntegrationsDatabase CreateDbContext(string[] args)
    {
        var connectionString = IntegrationSettings.GetConnectionString(Environment.GetEnvironmentVariable);
        return new IntegrationsDatabase(new DbContextOptionsBuilder<IntegrationsDatabase>()
            .UseNpgsql(connectionString).Options);
    }
}
