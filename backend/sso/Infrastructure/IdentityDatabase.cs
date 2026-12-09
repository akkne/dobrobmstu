using Microsoft.EntityFrameworkCore;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class MockPaymentMail
{
    public Guid EmailActionId { get; init; }
    public required string Recipient { get; init; }
    public required string Token { get; init; }
}

public sealed class IdentityDatabase(DbContextOptions<IdentityDatabase> options) : DbContext(options)
{
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<EmailAction> EmailActions => Set<EmailAction>();
    public DbSet<MockPaymentMail> MockPaymentMailbox => Set<MockPaymentMail>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var account = model.Entity<Account>();
        account.HasIndex(a => a.Email).IsUnique();
        account.Property(a => a.Email).HasMaxLength(254);
        account.Property(a => a.DisplayName).HasMaxLength(100);
        account.Property(a => a.Role).HasConversion<string>();

        var session = model.Entity<Session>();
        session.HasOne<Account>().WithMany().HasForeignKey(s => s.AccountId);
        session.HasIndex(s => s.AccessHash).IsUnique();
        session.HasIndex(s => s.RefreshHash).IsUnique();

        var action = model.Entity<EmailAction>();
        action.HasOne<Account>().WithMany().HasForeignKey(a => a.AccountId);
        action.Property(a => a.Purpose).HasConversion<string>();
        action.HasIndex(a => new { a.AccountId, a.Purpose }).IsUnique();
        action.HasIndex(a => a.TokenHash).IsUnique();

        var mail = model.Entity<MockPaymentMail>();
        mail.HasKey(m => m.EmailActionId);
        mail.HasOne<EmailAction>().WithOne().HasForeignKey<MockPaymentMail>(m => m.EmailActionId);
    }
}
