using News.Application;
using News.Domain;

namespace News.Infrastructure;

internal sealed class CleanupWorker(IServiceScopeFactory scopes, IMediaObjects objects, TimeProvider time,
    ILogger<CleanupWorker> log, NewsMetrics metrics) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5), time);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var store = scope.ServiceProvider.GetRequiredService<IMediaStore>();
                for (var index = 0; index < 20; index++)
                {
                    if (await store.ClaimAsync(time.GetUtcNow(), stoppingToken) is not { } claim)
                        break;
                    await RemoveAsync(store, claim, stoppingToken);
                }
                metrics.SetPending(await store.PendingAsync(stoppingToken));
            }
            catch (Exception ex) when (ex is Npgsql.NpgsqlException or Microsoft.EntityFrameworkCore.DbUpdateException)
            {
                log.LogWarning("News media cleanup paused because PostgreSQL is unavailable");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RemoveAsync(IMediaStore store, CleanupClaim claim, CancellationToken ct)
    {
        using var operation = CancellationTokenSource.CreateLinkedTokenSource(ct);
        operation.CancelAfter(TimeSpan.FromSeconds(30));
        string? error = null;
        try
        {
            await objects.DeleteAsync(claim.Key, operation.Token);
        }
        catch (Exception ex) when (ex is NewsException { Error: NewsError.MediaUnavailable } ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            error = "media_unavailable";
            metrics.RecordCleanupFailure();
            log.LogWarning("News media cleanup will retry after an object storage failure");
        }

        var delay = TimeSpan.FromSeconds(Math.Min(600, 5 << Math.Min(claim.Attempts, 7)));
        await store.CompleteAsync(claim, error, time.GetUtcNow() + delay, ct);
    }
}
