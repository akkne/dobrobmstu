using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Sso.Domain;

namespace Sso.Infrastructure.Mapping;

internal sealed class EmailActionConfiguration : IEntityTypeConfiguration<EmailAction>
{
    public void Configure(EntityTypeBuilder<EmailAction> action)
    {
        action.HasOne<Account>().WithMany().HasForeignKey(a => a.AccountId);
        action.Property(a => a.Purpose).HasConversion<string>();
        action.HasIndex(a => new { a.AccountId, a.Purpose }).HasDatabaseName(DatabaseIndexes.AccountMailPurpose).IsUnique();
        action.HasIndex(a => a.TokenHash).IsUnique();
    }
}
