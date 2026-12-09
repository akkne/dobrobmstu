using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;

namespace Integrations.Infrastructure.Security;

internal sealed class AuthenticationManager(ProviderRegistry providers, ProviderAvailability availability,
    ConnectionManager connections, OAuthStateStore states, ConnectionAuthorizationStore authorization, IConfiguration configuration)
{
    internal const string ReturnPath = "/settings/integrations";

    internal async Task<OAuthStart> BeginAsync(Guid owner, string providerKey, SyncDirection direction,
        string binding, Guid? reconnect, CancellationToken cancellationToken, Action<OAuthStart>? beforeSave = null)
    {
        var provider = Require<IOAuth2InteractiveProvider>(providerKey);
        if (reconnect is { } id)
        {
            var connection = await connections.GetAsync(owner, id, cancellationToken);
            if (connection.ProviderKey != providerKey || connection.Status is ConnectionStatus.Disconnected or ConnectionStatus.Disconnecting)
            {
                throw Error(IntegrationErrorCategory.Conflict);
            }
        }

        var state = OAuthProof.Generate();
        var verifier = OAuthProof.Generate();
        var url = provider.BuildAuthorizationUrl(new(CallbackUri(providerKey), state, OAuthProof.Challenge(verifier), direction));
        var expiry = await states.CreateAsync(owner, providerKey, state, binding, verifier, direction, reconnect, ReturnPath,
            cancellationToken, expires => beforeSave?.Invoke(new OAuthStart(url, expires)));
        return new OAuthStart(url, expiry);
    }

    internal async Task<OAuthResult> CompleteAsync(string providerKey, string state, string binding,
        string? code, CancellationToken cancellationToken)
    {
        var provider = Require<IOAuth2InteractiveProvider>(providerKey);
        if (code?.Length > 4096)
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }

        var pending = await states.ConsumeAsync(providerKey, state, binding, string.IsNullOrEmpty(code), cancellationToken);
        if (string.IsNullOrEmpty(code))
        {
            return new OAuthResult(pending.RedirectPath, null);
        }

        var external = await provider.ExchangeCodeAsync(
            new(CallbackUri(providerKey), code, states.ReadVerifier(pending)), cancellationToken);
        var id = await authorization.CompleteAsync(pending.OwnerAccountId, provider, external, pending.ReconnectConnectionId,
            cancellationToken);
        return new OAuthResult(pending.RedirectPath, id);
    }

    internal async Task<Guid> ConnectAsync(Guid owner, string providerKey, InteractiveCredentialInput credentials,
        Guid? reconnect, CancellationToken cancellationToken, Action<IntegrationConnection>? beforeSave = null)
    {
        var provider = Require<ICredentialInteractiveProvider>(providerKey);
        if (reconnect is { } id)
        {
            var connection = await connections.GetAsync(owner, id, cancellationToken);
            if (connection.ProviderKey != providerKey || connection.Status is ConnectionStatus.Disconnected or ConnectionStatus.Disconnecting)
            {
                throw Error(IntegrationErrorCategory.Conflict);
            }
        }

        var external = await provider.AuthenticateAndDiscoverAsync(credentials, cancellationToken);
        return await authorization.CompleteAsync(owner, provider, external, reconnect, cancellationToken, beforeSave);
    }

    private T Require<T>(string providerKey) where T : class, IIntegrationProvider
    {
        var provider = providers.Find(providerKey) ?? throw Error(IntegrationErrorCategory.NotFound);
        if (!availability.IsEnabled(provider))
        {
            throw Error(IntegrationErrorCategory.ProviderUnavailable);
        }

        return provider as T ?? throw Error(IntegrationErrorCategory.Unsupported);
    }

    private Uri CallbackUri(string providerKey)
    {
        var url = configuration["INTEGRATIONS_PUBLIC_BASE_URL"];
        if (!Uri.TryCreate(url, UriKind.Absolute, out var origin) || origin.UserInfo.Length != 0
            || origin.PathAndQuery != "/" || origin.Fragment.Length != 0
            || (origin.Scheme != "https" && !(origin.IsLoopback && origin.Scheme == "http")))
        {
            throw Error(IntegrationErrorCategory.ProviderUnavailable);
        }

        return new Uri(origin, $"/api/v1/integrations/oauth/{providerKey}/callback");
    }

    private static IntegrationException Error(IntegrationErrorCategory error) => new(new(error));
}
