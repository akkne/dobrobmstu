using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Sso.Domain;

namespace Sso.Infrastructure.Mapping;

internal sealed class AccountConfiguration : IEntityTypeConfiguration<Account>
{
    public void Configure(EntityTypeBuilder<Account> account)
    {
        account.HasIndex(a => a.Email).HasDatabaseName(DatabaseIndexes.AccountEmail).IsUnique();
        account.Property(a => a.Email).HasMaxLength(AccountLimits.EmailLength);
        account.Property(a => a.DisplayName).HasMaxLength(AccountLimits.DisplayNameLength);
        account.Property(a => a.Role).HasConversion<string>();
        account.Property(a => a.LeadGroupId).HasMaxLength(AccountLimits.GroupIdLength);
        account.Property(a => a.StudentFullName).HasMaxLength(AccountLimits.DisplayNameLength);
        account.Property(a => a.StudentGroupId).HasMaxLength(AccountLimits.GroupIdLength);
        account.Property(a => a.StudentGroupName).HasMaxLength(AccountLimits.GroupIdLength);
        account.Property(a => a.StudentIdNumber).HasMaxLength(AccountLimits.StudentIdNumberLength);
        account.Property(a => a.StudyMode).HasMaxLength(AccountLimits.StudyModeLength);
        account.Property(a => a.ContactEmail).HasMaxLength(AccountLimits.EmailLength);
        account.Property(a => a.Avatar).HasMaxLength(AccountLimits.AvatarLength);
    }
}
