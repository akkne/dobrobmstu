using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace PersonalPlanner;

public sealed class ReminderWorker(IServiceScopeFactory scopes, TimeProvider clock, ILogger<ReminderWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<PlannerDb>();
                if (await db.Entries.AnyAsync(e => e.Kind == Types.Reminder && !e.Removed && e.DueAt <= clock.GetUtcNow(), ct))
                {
                    var reminders = scope.ServiceProvider.GetRequiredService<Reminders>();
                    await scope.ServiceProvider.GetRequiredService<IPlannerTransaction>().WriteAsync(() => reminders.DispatchDueAsync(ct), ct);
                }
            }
            catch (Exception e) when (e is DbUpdateException or NpgsqlException)
            {
                log.LogWarning("Reminder polling deferred ({Category})", e.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(2), clock, ct);
        }
    }
}
