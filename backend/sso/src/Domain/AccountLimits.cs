namespace Sso.Domain;

public static class AccountLimits
{
    public const int GroupIdLength = 128;
    public const int AvatarLength = 350000;
    public const int EmailLength = 254;
    public const int DisplayNameLength = 100;
    public const int MinimumPasswordLength = 12;
    public const int MaximumPasswordLength = 128;
    public const int MaximumPageSize = 100;
    public const int DefaultPageSize = 50;
}
