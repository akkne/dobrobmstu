namespace Sso.Infrastructure;

public sealed class MockPaymentMail
{
    public Guid EmailActionId { get; init; }
    public required string Recipient { get; init; }
    public required string Token { get; init; }
}
