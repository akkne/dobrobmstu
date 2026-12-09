namespace PersonalPlanner;

public interface IPlannerTransaction
{
    Task<T> WriteAsync<T>(Func<Task<T>> action, CancellationToken ct);
}
