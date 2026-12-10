using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Sso.Domain;

namespace Sso.Infrastructure.Mapping;

internal sealed class TelegramLinkConfiguration : IEntityTypeConfiguration<TelegramLink>
{
    public void Configure(EntityTypeBuilder<TelegramLink> link)
    {
        link.HasKey(x => x.AccountId);
        link.HasOne<Account>().WithOne().HasForeignKey<TelegramLink>(x => x.AccountId);
        link.Property(x => x.Language).HasMaxLength(2);
        link.Property(x => x.SetupStep).HasMaxLength(8);
        link.Property(x => x.ScheduleGroupId).HasMaxLength(128);
        link.Property(x => x.ChallengeHash).HasMaxLength(64);
        link.HasIndex(x => x.ChatId).IsUnique().HasDatabaseName(DatabaseIndexes.TelegramChat);
        link.HasIndex(x => x.ChallengeHash).IsUnique();
        link.Property(x => x.PasswordResetHash).HasMaxLength(64);
        link.HasIndex(x => x.PasswordResetHash).IsUnique();
    }
}
