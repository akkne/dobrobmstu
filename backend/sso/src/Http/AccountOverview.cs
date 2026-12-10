using Microsoft.EntityFrameworkCore;
using Sso.Application;
using Sso.Infrastructure;

namespace Sso.Http;

internal static class AccountOverview
{
    internal static async Task<object> ReadAsync(IdentityDatabase db, MailSettings email, TimeProvider clock, CancellationToken ct)
    {
        var roles = await db.Accounts.AsNoTracking().GroupBy(x => x.Role)
            .Select(g => new
            {
                Role = g.Key,
                Count = g.Count(),
                Disabled = g.Count(x => x.Disabled),
                Unverified = g.Count(x => !x.Disabled && !x.EmailVerified)
            }).ToArrayAsync(ct);
        var links = await db.TelegramLinks.AsNoTracking().CountAsync(link => link.ChatId != null &&
            db.Accounts.Any(account => account.Id == link.AccountId && !account.Disabled && (!email.Enabled || account.EmailVerified)), ct);
        return new
        {
            updatedAt = clock.GetUtcNow(),
            telegramLinks = links,
            emailVerification = email.Enabled,
            roles = roles.Select(x => new { role = x.Role.ToString().ToLowerInvariant(), x.Count, x.Disabled, x.Unverified })
        };
    }
}
