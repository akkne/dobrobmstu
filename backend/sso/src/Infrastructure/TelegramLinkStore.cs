using Microsoft.EntityFrameworkCore;
using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

internal sealed class TelegramLinkStore(IdentityDatabase db, MailSettings email) : ITelegramLinks
{
    public Task<TelegramLink?> FindAsync(Guid accountId, CancellationToken ct) =>
        db.TelegramLinks.SingleOrDefaultAsync(x => x.AccountId == accountId, ct);

    public Task<TelegramLink?> FindByChatAsync(long chatId, CancellationToken ct) =>
        db.TelegramLinks.SingleOrDefaultAsync(x => x.ChatId == chatId, ct);

    public Task<TelegramLink?> FindChallengeAsync(string digest, CancellationToken ct) =>
        db.TelegramLinks.SingleOrDefaultAsync(x => x.ChallengeHash == digest, ct);

    public Task<TelegramLink?> FindPasswordResetAsync(string digest, CancellationToken ct) =>
        db.TelegramLinks.SingleOrDefaultAsync(x => x.PasswordResetHash == digest, ct);

    public Task<Guid[]> RecipientsAsync(Guid after, CancellationToken ct) =>
        (from link in db.TelegramLinks
         join account in db.Accounts on link.AccountId equals account.Id
         where link.ChatId != null && link.AccountId.CompareTo(after) > 0 &&
            !account.Disabled && (!email.Enabled || account.EmailVerified)
         orderby link.AccountId
         select link.AccountId).Take(100).ToArrayAsync(ct);

    public void Add(TelegramLink link) => db.TelegramLinks.Add(link);
    public void Remove(TelegramLink link) => db.TelegramLinks.Remove(link);
}
