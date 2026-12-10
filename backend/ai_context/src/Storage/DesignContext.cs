using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace AiContext.Storage;

public sealed class DesignContext : IDesignTimeDbContextFactory<ContextDb>
{
    public ContextDb CreateDbContext(string[] args) => new(new DbContextOptionsBuilder<ContextDb>()
        .UseNpgsql(Environment.GetEnvironmentVariable("ConnectionStrings__Database")
            ?? throw new InvalidOperationException("Set ConnectionStrings__Database")).Options);
}
