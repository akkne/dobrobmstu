using Microsoft.EntityFrameworkCore;
using News.Domain;

namespace News.Infrastructure;

public sealed class NewsDb(DbContextOptions<NewsDb> options) : DbContext(options)
{
    public DbSet<Article> Articles => Set<Article>();
    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<CleanupJob> CleanupJobs => Set<CleanupJob>();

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
        article.Property(x => x.CoverAttachmentId).HasColumnName("cover_attachment_id");
        article.Property(x => x.Revision).HasColumnName("revision").IsConcurrencyToken();

        article.HasIndex(x => new { x.PublishedAt, x.Id }).IsDescending()
            .HasDatabaseName("ix_news_public_feed").HasFilter("deleted_at IS NULL AND status = 'published'");
        article.HasIndex(x => new { x.UpdatedAt, x.Id }).IsDescending()
            .HasDatabaseName("ix_news_admin_feed").HasFilter("deleted_at IS NULL");
        article.HasIndex(x => new { x.Status, x.UpdatedAt, x.Id }).IsDescending(false, true, true)
            .HasDatabaseName("ix_news_admin_status").HasFilter("deleted_at IS NULL");
        var media = model.Entity<Attachment>();
        media.ToTable("news_attachments", table =>
        {
            table.HasCheckConstraint("ck_news_attachments_size", "size_bytes > 0");
            table.HasCheckConstraint("ck_news_attachments_order", "sort_order >= 0");
        });
        media.HasKey(x => x.Id);
        media.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        media.Property(x => x.NewsId).HasColumnName("news_id");
        media.Property(x => x.ObjectKey).HasColumnName("object_key").HasMaxLength(200);
        media.Property(x => x.DisplayName).HasColumnName("display_name").HasMaxLength(160);
        media.Property(x => x.MediaType).HasColumnName("media_type").HasMaxLength(40);
        media.Property(x => x.SizeBytes).HasColumnName("size_bytes");
        media.Property(x => x.SortOrder).HasColumnName("sort_order");
        media.Property(x => x.AltText).HasColumnName("alt_text").HasMaxLength(500);
        media.Property(x => x.CreatedAt).HasColumnName("created_at");
        media.Property(x => x.Checksum).HasColumnName("checksum").HasMaxLength(64);
        media.HasIndex(x => x.ObjectKey).IsUnique();
        media.HasIndex(x => new { x.NewsId, x.SortOrder });
        media.HasOne<Article>().WithMany(x => x.Attachments).HasForeignKey(x => x.NewsId).IsRequired();

        var job = model.Entity<CleanupJob>();
        job.ToTable("media_cleanup_jobs");
        job.HasKey(x => x.Id);
        job.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        job.Property(x => x.ObjectKey).HasColumnName("object_key").HasMaxLength(200);
        job.Property(x => x.DueAt).HasColumnName("due_at");
        job.Property(x => x.Attempts).HasColumnName("attempts").IsConcurrencyToken();
        job.Property(x => x.LastError).HasColumnName("last_error").HasMaxLength(64);
        job.HasIndex(x => x.ObjectKey).IsUnique();
        job.HasIndex(x => new { x.DueAt, x.Id });
    }
}
