using Sso.Domain;

namespace Sso.Http;

public sealed class Caller
{
    public Account Account { get; set; } = null!;
    public Session Session { get; set; } = null!;
}
