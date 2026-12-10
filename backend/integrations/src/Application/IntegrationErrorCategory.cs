namespace Integrations.Application;

public enum IntegrationErrorCategory
{
    InvalidInput,
    InvalidOAuthState,
    Unauthenticated,
    InvalidProviderCredentials,
    NotFound,
    PermissionDenied,
    ReauthorizationRequired,
    RateLimited,
    Transient,
    CursorExpired,
    Conflict,
    IdempotencyConflict,
    ProviderUnavailable,
    Unsupported,
    InvalidProviderResponse
}
