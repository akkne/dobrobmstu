using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Sso.Domain;

namespace Sso.Application;

internal sealed class TelegramLinks(ITelegramLinks links, IAccounts accounts, ITokens tokens,
    IDataProtectionProvider protection, MailSettings email, TimeProvider clock)
{
    private readonly IDataProtector _access = protection.CreateProtector("Sso.Telegram.Calendar.v1");

    public async Task<bool> IsLinkedAsync(Guid id, CancellationToken ct) =>
        (await links.FindAsync(id, ct))?.ChatId is not null;

    public async Task<TelegramChallenge> IssueAsync(Guid id, CancellationToken ct)
    {
        var link = await links.FindAsync(id, ct);
        if (link is null)
        {
            link = new TelegramLink { AccountId = id };
            links.Add(link);
        }
        var token = tokens.Issue();
        var expires = clock.GetUtcNow().AddMinutes(10);
        link.ChallengeHash = tokens.Digest(token);
        link.ChallengeExpiresAt = expires;
        return new(token, expires);
    }

    public async Task UnlinkAsync(Guid id, CancellationToken ct)
    {
        if (await links.FindAsync(id, ct) is { } link)
            links.Remove(link);
    }

    public async Task<bool> RedeemAsync(string token, long chatId, string language, CancellationToken ct)
    {
        if (!tokens.IsValid(token) || chatId <= 0 ||
            await links.FindChallengeAsync(tokens.Digest(token), ct) is not { } link ||
            link.ChallengeExpiresAt is not DateTimeOffset expires || expires <= clock.GetUtcNow() || await ActiveAsync(link.AccountId, ct) is null)
            return false;
        if (link.ChatId is long existing && existing != chatId ||
            await links.FindByChatAsync(chatId, ct) is { } occupied && occupied.AccountId != link.AccountId)
            return false;
        link.ChatId = chatId;
        link.Language = language == "en" ? "en" : "ru";
        link.LinkId = Guid.NewGuid();
        link.ChallengeHash = null;
        link.ChallengeExpiresAt = null;
        link.ClearPasswordReset();
        return true;
    }

    public async Task<bool> ImportAsync(Guid id, long chatId, string language, CancellationToken ct)
    {
        if (chatId <= 0 || await accounts.FindByIdAsync(id, ct) is null ||
            await links.FindByChatAsync(chatId, ct) is not null)
            return false;
        var link = await links.FindAsync(id, ct);
        if (link is { ChatId: not null }) return false;
        if (link is null)
        {
            link = new TelegramLink { AccountId = id };
            links.Add(link);
        }
        link.ChatId = chatId;
        link.LinkId = Guid.NewGuid();
        link.Language = language == "en" ? "en" : "ru";
        link.ChallengeHash = null;
        link.ChallengeExpiresAt = null;
        return true;
    }

    public async Task<TelegramIdentity?> ResolveAsync(Guid? accountId, long? chatId, CancellationToken ct)
    {
        var link = accountId is Guid id ? await links.FindAsync(id, ct) :
            chatId is long chat && chat > 0 ? await links.FindByChatAsync(chat, ct) : null;
        if (link?.ChatId is not long destination || await ActiveAsync(link.AccountId, ct) is not { } account)
            return null;
        var expires = clock.GetUtcNow().AddMinutes(10).ToUnixTimeSeconds();
        var token = _access.Protect(FormattableString.Invariant($"{account.Id:D}|{link.LinkId:D}|{expires}"));
        return new(account.Id, account.Role, destination, link.Language, token);
    }

    public async Task<Profile?> AuthenticateAsync(string? token, CancellationToken ct)
    {
        if (token is not { Length: > 0 and <= 1024 }) return null;
        string[] fields;
        try { fields = _access.Unprotect(token).Split('|'); }
        catch (CryptographicException) { return null; }
        if (fields.Length != 3 || !Guid.TryParse(fields[0], out var id) ||
            !Guid.TryParse(fields[1], out var generation) ||
            !long.TryParse(fields[2], out var expires) || expires <= clock.GetUtcNow().ToUnixTimeSeconds())
            return null;
        if (await links.FindAsync(id, ct) is not { ChatId: not null } link || link.LinkId != generation)
            return null;
        var account = await ActiveAsync(id, ct);
        return account is null ? null : Profile.From(account);
    }

    private async Task<Account?> ActiveAsync(Guid id, CancellationToken ct)
    {
        var account = await accounts.FindByIdAsync(id, ct);
        return account is { Disabled: false } && (!email.Enabled || account.EmailVerified) ? account : null;
    }
}
