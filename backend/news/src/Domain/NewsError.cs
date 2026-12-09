namespace News.Domain;

public enum NewsError
{
    InvalidInput,
    NotFound,
    ConcurrentUpdate,
    Unauthorized,
    Forbidden,
    IdentityUnavailable
}
