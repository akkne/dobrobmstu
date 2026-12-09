namespace Scheduling.Application;

public interface ICommands
{
    Task<CommandResult> RunAsync(Actor actor, string key, string operation, object input, Func<Task<CommandResult>> change, CancellationToken ct);
}
