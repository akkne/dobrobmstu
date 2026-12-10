using Microsoft.EntityFrameworkCore;
using Sso.Domain;
using Sso.Infrastructure.Mapping;

namespace Sso.Infrastructure;

public sealed class IdentityDatabase(DbContextOptions<IdentityDatabase> options) : DbContext(options)
{
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<EmailAction> EmailActions => Set<EmailAction>();
    public DbSet<MockPaymentMail> MockPaymentMailbox => Set<MockPaymentMail>();

    public DbSet<TelegramLink> TelegramLinks => Set<TelegramLink>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.ApplyConfiguration(new AccountConfiguration());
        model.ApplyConfiguration(new TelegramLinkConfiguration());
        model.ApplyConfiguration(new SessionConfiguration());
        model.ApplyConfiguration(new EmailActionConfiguration());
        model.ApplyConfiguration(new MockPaymentMailConfiguration());
    }
}
