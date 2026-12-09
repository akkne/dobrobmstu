namespace Sso.Application;

public interface ITransaction
{
    Task<T> RunAsync<T>(Func<Task<T>> work, CancellationToken ct);
}
