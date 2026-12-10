namespace Sso.Application;

public interface ITokens
{
    string Issue();
    bool IsValid(string? token);
    string Digest(string? token);
}
