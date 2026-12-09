using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Sso.Domain;

namespace Sso.Infrastructure.Mapping;

internal sealed class MockPaymentMailConfiguration : IEntityTypeConfiguration<MockPaymentMail>
{
    public void Configure(EntityTypeBuilder<MockPaymentMail> mail)
    {
        mail.HasKey(m => m.EmailActionId);
        mail.HasOne<EmailAction>().WithOne().HasForeignKey<MockPaymentMail>(m => m.EmailActionId);
    }
}
