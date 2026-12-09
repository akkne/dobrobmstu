namespace Integrations.Application;

public enum IntegrationErrorCategory
{
    InvalidInput,
    NotFound,
    PermissionDenied,
    ReauthorizationRequired,
    RateLimited,
    Transient,
    CursorExpired,
    Conflict,
    ProviderUnavailable,
    Unsupported,
    InvalidProviderResponse
}
