namespace Sso.Application;

public interface IPasswords
{
    void RequireMatch(string storedHash, string? password);
    string Hash(string password);
    bool Matches(string? storedHash, string password);
}
