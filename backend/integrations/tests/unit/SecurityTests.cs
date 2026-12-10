using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Integrations.Infrastructure.Security;
using Xunit;

namespace Integrations.Unit.Tests;

public sealed class SecurityTests
{
    [Fact]
    public void Protect_WhenRecordOwnerOrVersionChanges_FailsAuthentication()
    {
        var protector = new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(Keys("key1"), "key1"));
        var envelope = protector.Protect("demo"u8, "credential:owner1:version1");

        Assert.Throws<AuthenticationTagMismatchException>(() => protector.Unprotect(envelope, "credential:owner2:version1"));
        Assert.Throws<AuthenticationTagMismatchException>(() => protector.Unprotect(envelope, "credential:owner1:version2"));
        Assert.Equal("demo", Encoding.UTF8.GetString(protector.Unprotect(envelope, "credential:owner1:version1")));
    }

    [Fact]
    public void Rewrap_WhenKeyChanges_PreservesPayloadAndUsesTheNewKey()
    {
        var keys = KeyMap("original", "replacement");
        var old = new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(JsonSerializer.Serialize(keys), "original"));
        var rotated = new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(JsonSerializer.Serialize(keys), "replacement"));
        var originalEnvelope = old.Protect("synthetic"u8, "credential:record");
        var rewrapped = rotated.Rewrap(originalEnvelope, "credential:record");
        var upgradedOnly = new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(
            JsonSerializer.Serialize(new Dictionary<string, string> { ["replacement"] = keys["replacement"] }), "replacement"));

        Assert.Equal(originalEnvelope.CiphertextPayload, rewrapped.CiphertextPayload);
        Assert.NotEqual(originalEnvelope.EncryptedDek, rewrapped.EncryptedDek);
        Assert.Equal("replacement", rewrapped.MasterKeyId);
        Assert.Equal("synthetic", Encoding.UTF8.GetString(upgradedOnly.Unprotect(rewrapped, "credential:record")));
    }

    [Fact]
    public void Challenge_WhenGivenTheRfc7636Verifier_MatchesTheS256Vector()
    {
        Assert.Equal("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
            OAuthProof.Challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"));
    }

    private static string Keys(params string[] ids) => JsonSerializer.Serialize(KeyMap(ids));

    private static Dictionary<string, string> KeyMap(params string[] ids) =>
        ids.ToDictionary(id => id, _ => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));
}
