namespace Sso.Http;

internal static class ErrorCodes
{
    internal const string StudyGroupNotFound = "study_group_not_found";
    internal const string StudyGroupCatalogUnavailable = "study_group_catalog_unavailable";
    internal const string InvalidInput = "invalid_input";
    internal const string InvalidToken = "invalid_token";
    internal const string InvalidCredentials = "invalid_credentials";
    internal const string Unauthorized = "unauthorized";
    internal const string EmailUnconfirmed = "email_unconfirmed";
    internal const string Forbidden = "forbidden";
    internal const string EmailInUse = "email_in_use";
    internal const string NotFound = "not_found";
    internal const string ConcurrentUpdate = "concurrent_update";
    internal const string InvalidRequest = "invalid_request";
    internal const string DatabaseUnavailable = "database_unavailable";
    internal const string TelegramUnavailable = "telegram_unavailable";
    internal const string InternalError = "internal_error";
    internal const string RateLimited = "rate_limited";
}
