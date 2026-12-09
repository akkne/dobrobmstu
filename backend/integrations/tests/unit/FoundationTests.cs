using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Xunit;

namespace Integrations.Unit.Tests;

public sealed class FoundationTests
{
    [Fact]
    public void Registry_WhenProviderKeyIsDuplicated_RejectsRegistration()
    {
        Assert.Throws<InvalidOperationException>(() => new ProviderRegistry([new TestProvider(), new TestProvider()]));
    }

    [Fact]
    public void Registry_WhenAdvertisedCapabilityHasNoContract_RejectsRegistration()
    {
        Assert.Throws<InvalidOperationException>(() =>
            new ProviderRegistry([new TestProvider(ProviderCapability.CalendarWrite)]));
    }

    [Fact]
    public void Registry_WhenProviderIsRegistered_FindsOnlyItsSupportedCapabilities()
    {
        var provider = new TestProvider(ProviderCapability.CalendarList);
        ICapabilityRegistry registry = new ProviderRegistry([provider]);

        Assert.Same(provider, registry.Find<ICalendarListProvider>("test", ProviderCapability.CalendarList));
        Assert.Null(registry.Find<ICalendarWriteProvider>("test", ProviderCapability.CalendarWrite));
        Assert.Null(registry.Find<ICalendarListProvider>("missing", ProviderCapability.CalendarList));
    }

    [Fact]
    public void Lifecycle_WhenDisconnectBegins_CannotResumeAndCannotSynchronize()
    {
        Assert.True(ConnectionLifecycle.CanTransition(ConnectionStatus.Connected, ConnectionStatus.Disconnecting));
        Assert.False(ConnectionLifecycle.CanTransition(ConnectionStatus.Disconnecting, ConnectionStatus.Connected));
        Assert.False(ConnectionLifecycle.AllowsSynchronization(ConnectionStatus.Disconnecting));
        Assert.True(ConnectionLifecycle.CanTransition(ConnectionStatus.Disconnecting, ConnectionStatus.Disconnected));
        Assert.False(ConnectionLifecycle.CanTransition(ConnectionStatus.Disconnected, ConnectionStatus.Connected));
    }

    [Fact]
    public void Times_WhenAllDay_RequireAnExclusiveEndWithoutTimestamps()
    {
        var day = new DateOnly(2026, 12, 10);
        var allDay = new EventTimeSpec(day, day.AddDays(1), null, null, null, null, null);

        Assert.True(allDay.IsValid());
        Assert.False((allDay with { EndDateExclusive = day }).IsValid());
        Assert.False((allDay with { StartDateTime = DateTimeOffset.UnixEpoch }).IsValid());
    }

    [Fact]
    public void Credentials_WhenFormatted_OmitSecrets()
    {
        var credentials = new DecryptedCredentials { AccessToken = "test-secret", RefreshToken = "another-secret" };

        Assert.DoesNotContain("secret", credentials.ToString());
    }

    private sealed class TestProvider(params ProviderCapability[] flags) : ICalendarListProvider, ICredentialInteractiveProvider
    {
        public ProviderDescriptor Descriptor { get; } =
            new("test", ProviderCategory.Calendar, AuthKind.AppSpecificPassword, "Тест", "Test");

        public ProviderCapabilities Capabilities { get; } = new(flags, 10);

        public Task<ProviderHealthResult> CheckHealthAsync(DecryptedCredentials credentials,
            CancellationToken cancellationToken) => Task.FromResult(new ProviderHealthResult());

        public Task<CalendarListPage> ListCalendarsAsync(DecryptedCredentials credentials, string? pageToken,
            CancellationToken cancellationToken) => Task.FromResult(new CalendarListPage([]));

        public Task<ProviderAuthorization> AuthenticateAndDiscoverAsync(InteractiveCredentialInput input,
            CancellationToken cancellationToken) => Task.FromResult(new ProviderAuthorization(
                "test-account", "Test", new DecryptedCredentials(), []));
    }
}
