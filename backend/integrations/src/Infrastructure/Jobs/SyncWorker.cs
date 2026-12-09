using Integrations.Application;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Integrations.Infrastructure.Jobs;

internal sealed class SyncWorker(IServiceScopeFactory scopeFactory, TimeProvider timeProvider, ILogger<SyncWorker> logger,
    IOptions<IntegrationSettings> settings)
    : BackgroundService
{
    private readonly Guid _worker = Guid.NewGuid();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (settings.Value.RunMode == "api")
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<PeriodicSyncScheduler>().ScheduleAsync(stoppingToken);
                var queue = scope.ServiceProvider.GetRequiredService<SyncJobQueue>();
                var job = await queue.ClaimAsync(_worker, stoppingToken);
                if (job is null)
                {
                    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
                    continue;
                }

                await RunJobAsync(job, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                logger.LogWarning("Integration worker iteration failed ({ErrorType}).", exception.GetType().Name);
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
        }
    }

    private async Task RunJobAsync(IntegrationSyncJob job, CancellationToken stoppingToken)
    {
        IntegrationError? error = null;
        var cancelled = false;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        limit.CancelAfter(TimeSpan.FromMinutes(2));
        try
        {
            await using var runScope = scopeFactory.CreateAsyncScope();
            var services = runScope.ServiceProvider;
            switch (job.JobKind)
            {
                case JobKinds.Disconnect:
                    await services.GetRequiredService<DisconnectProcessor>().RunAsync(job, limit.Token);
                    break;
                case JobKinds.Discover:
                    await services.GetRequiredService<CalendarDiscovery>().RunAsync(job, limit.Token);
                    break;
                case JobKinds.Renew:
                    await services.GetRequiredService<WebhookManager>().RenewAsync(job, limit.Token);
                    break;
                default:
                    await services.GetRequiredService<SynchronizationEngine>().RunAsync(job, limit.Token);
                    break;
            }
        }
        catch (IntegrationException exception)
        {
            error = exception.Error;
        }
        catch (OperationCanceledException) when (!limit.IsCancellationRequested)
        {
            cancelled = true;
        }
        catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
        {
            error = new IntegrationError(IntegrationErrorCategory.Transient);
            logger.LogWarning("Integration job {JobId} failed ({ErrorType}).", job.Id, exception.GetType().Name);
        }

        if (stoppingToken.IsCancellationRequested)
        {
            return;
        }
        await using var finishScope = scopeFactory.CreateAsyncScope();
        var database = finishScope.ServiceProvider.GetRequiredService<IntegrationsDatabase>();
        var now = timeProvider.GetUtcNow();
        if (error is not null && job.SyncConfigId is { } configId)
        {
            await database.IntegrationSyncStates.Where(row => row.SyncConfigId == configId)
                .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.LastAttemptAt, now)
                    .SetProperty(row => row.ConsecutiveFailures, row => row.ConsecutiveFailures + 1)
                    .SetProperty(row => row.NextScheduledSyncAt, now.AddHours(1)), stoppingToken);
        }
        if (error?.Category == IntegrationErrorCategory.ReauthorizationRequired)
        {
            await database.IntegrationConnections.Where(row => row.Id == job.ConnectionId && row.Status == ConnectionStatus.Connected)
                .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.Status, ConnectionStatus.ReauthorizationRequired)
                    .SetProperty(row => row.LastErrorCode, "reauthorization_required"), stoppingToken);
        }
        await finishScope.ServiceProvider.GetRequiredService<SyncJobQueue>().FinishAsync(job.Id, _worker, error, cancelled, stoppingToken);
    }
}
