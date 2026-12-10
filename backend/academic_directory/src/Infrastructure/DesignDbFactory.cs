using Microsoft.EntityFrameworkCore.Design;

namespace AcademicDirectory.Infrastructure;

public sealed class DesignDbFactory : IDesignTimeDbContextFactory<DirectoryDb>
{
    public DirectoryDb CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__Database")
            ?? throw new InvalidOperationException("Set ConnectionStrings__Database.");
        return new DirectoryDb(new DbContextOptionsBuilder<DirectoryDb>().UseNpgsql(connection).Options);
    }
}
