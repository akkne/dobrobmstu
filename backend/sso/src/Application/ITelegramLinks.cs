using Sso.Domain;

namespace Sso.Application;

internal interface ITelegramLinks
{
    Task<TelegramLink?> FindAsync(Guid accountId, CancellationToken ct);
    Task<TelegramLink?> FindByChatAsync(long chatId, CancellationToken ct);
    Task<TelegramLink?> FindChallengeAsync(string digest, CancellationToken ct);
    Task<TelegramLink?> FindPasswordResetAsync(string digest, CancellationToken ct);
    Task<Guid[]> RecipientsAsync(Guid after, CancellationToken ct);
    void Add(TelegramLink link);
    void Remove(TelegramLink link);
}
