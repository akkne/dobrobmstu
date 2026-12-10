namespace Sso.Application;

public interface IReadinessCheck
{
    Task CheckAsync(CancellationToken ct);
}
