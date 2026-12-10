using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace News.Infrastructure;

public sealed class NewsDesignTime : IDesignTimeDbContextFactory<NewsDb>
{
    public NewsDb CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("NEWS_DB_CONNECTION")
            ?? throw new InvalidOperationException("Set NEWS_DB_CONNECTION.");
        return new NewsDb(new DbContextOptionsBuilder<NewsDb>().UseNpgsql(connection).Options);
    }
}
