namespace Sso.Domain;

public enum Failure
{
    InvalidInput,
    InvalidCredentials,
    Unauthorized,
    Forbidden,
    DuplicateEmail,
    InvalidToken,
    NotFound,
    Conflict,
    EmailUnconfirmed,
    StudyGroupNotFound,
    StudyGroupCatalogUnavailable
}
