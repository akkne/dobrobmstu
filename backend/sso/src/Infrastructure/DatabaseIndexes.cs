namespace Sso.Infrastructure;

internal static class DatabaseIndexes
{
    internal const string TelegramAccount = "PK_TelegramLinks";
    internal const string TelegramChat = "IX_TelegramLinks_ChatId";
    internal const string AccountEmail = "IX_Accounts_Email";
    internal const string AccountMailPurpose = "IX_EmailActions_AccountId_Purpose";
}
