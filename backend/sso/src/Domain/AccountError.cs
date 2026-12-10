namespace Sso.Domain;

public sealed class AccountError(Failure reason) : Exception(reason.ToString())
{
    public Failure Reason { get; } = reason;
}
