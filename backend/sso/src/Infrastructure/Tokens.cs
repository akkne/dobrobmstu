using System.Security.Cryptography;
using System.Text;
using Sso.Application;
using Sso.Domain;

namespace Sso.Infrastructure;

public sealed class Tokens : ITokens
{
    private const int TokenBytes = 32;

    public string Issue() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(TokenBytes));

    public bool IsValid(string? token) =>
        token is { Length: TokenBytes * 2 } && token.All(char.IsAsciiHexDigit);

    public string Digest(string? token)
    {
        if (token is null || !IsValid(token))
            throw new AccountError(Failure.InvalidToken);
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.ASCII.GetBytes(token)));
    }
}
