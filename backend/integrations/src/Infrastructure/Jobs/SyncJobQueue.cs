using System.Text.Json;
using Integrations.Application;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Jobs;

internal sealed class SyncJobQueue(IntegrationsDatabase database, TimeProvider timeProvider)
{
    internal static readonly TimeSpan LeaseDuration = TimeSpan.FromMinutes(3);

    internal async Task<IntegrationSyncJob> EnqueueAsync(Guid owner, Guid connectionId, Guid? configId, string kind,
        CancellationToken cancellationToken, string? idempotencyKey = null)
    {
        var now = timeProvider.GetUtcNow();
        var key = kind == JobKinds.Renew ? $"renew:{configId:D}"
            : configId is null ? $"{kind}:{connectionId:D}" : $"sync:{configId:D}";
        if (idempotencyKey is not null)
        {
            var replay = await database.IntegrationSyncJobs.AsNoTracking().SingleOrDefaultAsync(row =>
                row.OwnerAccountId == owner && row.IdempotencyKey == idempotencyKey, cancellationToken);
            if (replay is not null)
            {
                return replay.DeduplicationKey == key && replay.JobKind == kind ? replay
                    : throw new IntegrationException(new(IntegrationErrorCategory.Conflict));
            }
        }

        var existing = await database.IntegrationSyncJobs.SingleOrDefaultAsync(row =>
            row.DeduplicationKey == key && JobStatuses.Active.Contains(row.Status), cancellationToken);
        if (existing is not null)
        {
            if (existing.Status == JobStatuses.Running)
            {
                existing.FollowUpKind = kind == JobKinds.Full || existing.FollowUpKind == JobKinds.Full ? JobKinds.Full : kind;
            }
            if (existing.Status != JobStatuses.Running && kind == JobKinds.Full)
            {
                existing.JobKind = kind;
            }

            return existing;
        }

        var job = new IntegrationSyncJob
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = owner,
            ConnectionId = connectionId,
            SyncConfigId = configId,
            JobKind = kind,
            Status = JobStatuses.Pending,
            DeduplicationKey = key,
            IdempotencyKey = idempotencyKey,
            Priority = kind is JobKinds.Disconnect or JobKinds.Manual ? (short)10 : kind is JobKinds.Webhook or JobKinds.Outbound ? (short)20 : (short)50,
            CreatedAt = now,
            NextRunAt = now,
            CorrelationId = Guid.NewGuid()
        };
        database.IntegrationSyncJobs.Add(job);
        return job;
    }

    internal async Task<IntegrationSyncJob?> ClaimAsync(Guid worker, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var candidate = await database.ReadJobCandidate(now).SingleOrDefaultAsync(cancellationToken);
        if (candidate is null)
        {
            return null;
        }

        var job = await database.IntegrationSyncJobs.SingleAsync(row => row.Id == candidate.Id, cancellationToken);
        if (job.Attempt >= job.MaxAttempts)
        {
            job.Status = JobStatuses.Dead;
            job.CompletedAt = now;
            job.ErrorCode = "worker_interrupted";
            job.LockedByWorker = null;
            job.LockedUntil = null;
        }
        else
        {
            job.Status = JobStatuses.Running;
            job.Attempt++;
            job.LockedByWorker = worker;
            job.LockedUntil = now.Add(LeaseDuration);
            job.StartedAt = now;
        }
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return job.Status == JobStatuses.Running ? job : null;
    }

    internal async Task FinishAsync(Guid id, Guid worker, IntegrationError? error, bool cancelled,
        CancellationToken cancellationToken)
    {
        var job = await database.IntegrationSyncJobs.SingleOrDefaultAsync(row => row.Id == id && row.LockedByWorker == worker,
            cancellationToken);
        if (job is null)
        {
            return;
        }

        var now = timeProvider.GetUtcNow();
        job.LockedByWorker = null;
        job.LockedUntil = null;
        job.ErrorCode = error is null ? null : JsonNamingPolicy.SnakeCaseLower.ConvertName(error.Category.ToString());
        var retry = !cancelled && error?.IsRetryable == true && job.Attempt < job.MaxAttempts;
        job.Status = cancelled ? JobStatuses.Cancelled : retry ? JobStatuses.Retry
            : error is null ? JobStatuses.Succeeded : JobStatuses.Dead;
        if (retry)
        {
            var backoff = TimeSpan.FromSeconds(Random.Shared.NextDouble() * Math.Min(900, 5 * Math.Pow(2, job.Attempt)));
            job.NextRunAt = now.Add(error?.RetryAfter is { } retryAfter && retryAfter > backoff ? retryAfter : backoff);
        }
        else
        {
            job.CompletedAt = now;
        }

        if (!cancelled && !retry && error is null && job.FollowUpKind is { } followUp)
        {
            await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
            job.FollowUpKind = null;
            await database.SaveChangesAsync(cancellationToken);
            await EnqueueAsync(job.OwnerAccountId, job.ConnectionId, job.SyncConfigId, followUp, cancellationToken);
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return;
        }

        await database.SaveChangesAsync(cancellationToken);
    }
}
