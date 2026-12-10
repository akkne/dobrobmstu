namespace Sso.Application;

internal static class TokenLifetimes
{
    internal static readonly TimeSpan Access = TimeSpan.FromMinutes(15);
    internal static readonly TimeSpan Session = TimeSpan.FromDays(30);
    internal static readonly TimeSpan EmailAction = TimeSpan.FromMinutes(30);
    internal static readonly TimeSpan TelegramPasswordReset = TimeSpan.FromMinutes(10);
}
