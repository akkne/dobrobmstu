using Microsoft.EntityFrameworkCore;
using News.Domain;

namespace News.Infrastructure;

public sealed class NewsDb(DbContextOptions<NewsDb> options) : DbContext(options)
{
    public DbSet<Article> Articles => Set<Article>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var article = model.Entity<Article>();
        article.ToTable("news", table =>
        {
            table.HasCheckConstraint("ck_news_status", "status IN ('draft', 'published')");
            table.HasCheckConstraint("ck_news_published_at", "(status = 'published') = (published_at IS NOT NULL)");
            table.HasCheckConstraint("ck_news_revision", "revision >= 1");
        });
        article.HasKey(x => x.Id);
        article.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        article.Property(x => x.Title).HasColumnName("title").HasMaxLength(Article.TitleLimit);
        article.Property(x => x.Body).HasColumnName("body");
        article.Property(x => x.Status).HasColumnName("status").HasMaxLength(16)
            .HasConversion(x => x == NewsStatus.Published ? "published" : "draft",
                x => x == "published" ? NewsStatus.Published : NewsStatus.Draft);
        article.Property(x => x.AuthorId).HasColumnName("author_id");
        article.Property(x => x.CreatedAt).HasColumnName("created_at");
        article.Property(x => x.UpdatedAt).HasColumnName("updated_at");
        article.Property(x => x.PublishedAt).HasColumnName("published_at");
        article.Property(x => x.DeletedAt).HasColumnName("deleted_at");
        article.Property(x => x.Revision).HasColumnName("revision").IsConcurrencyToken();

        article.HasIndex(x => new { x.PublishedAt, x.Id }).IsDescending()
            .HasDatabaseName("ix_news_public_feed").HasFilter("deleted_at IS NULL AND status = 'published'");
        article.HasIndex(x => new { x.UpdatedAt, x.Id }).IsDescending()
            .HasDatabaseName("ix_news_admin_feed").HasFilter("deleted_at IS NULL");
        article.HasIndex(x => new { x.Status, x.UpdatedAt, x.Id }).IsDescending(false, true, true)
            .HasDatabaseName("ix_news_admin_status").HasFilter("deleted_at IS NULL");
    }
}
