using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Routing.Application;
using Routing.Domain;

namespace Routing.Infrastructure;

internal sealed class RoutingStore(RoutingDb db) : IRoutingStore
{
    public Task<Campus?> CampusAsync(Guid id, CancellationToken cancellation) =>
        db.Campuses.SingleOrDefaultAsync(row => row.Id == id, cancellation);

    public Task<MapRevision?> RevisionAsync(Guid campusId, Guid revisionId, CancellationToken cancellation) =>
        db.Revisions.SingleOrDefaultAsync(row => row.CampusId == campusId && row.Id == revisionId, cancellation);

    public Task<MapRevision?> ImportedAsync(Guid campusId, Guid importId, CancellationToken cancellation) =>
        db.Revisions.AsNoTracking().SingleOrDefaultAsync(row => row.CampusId == campusId && row.ImportId == importId, cancellation);

    public Task<CampusSummary[]> PublishedAsync(CancellationToken cancellation) =>
        (from campus in db.Campuses
         join revision in db.Revisions on campus.ActiveRevisionId equals (Guid?)revision.Id
         orderby campus.Slug
         select new CampusSummary(campus.Id, campus.Slug, new Localized(revision.NameRu, revision.NameEn), revision.Id))
         .ToArrayAsync(cancellation);

    public async Task<RoutingData> DataAsync(Guid id, CancellationToken cancellation) => new(
        await RowsAsync<Source>(id, cancellation),
        await RowsAsync<Building>(id, cancellation),
        await RowsAsync<Floor>(id, cancellation),
        await RowsAsync<MapView>(id, cancellation),
        await RowsAsync<Place>(id, cancellation),
        await RowsAsync<MapFeature>(id, cancellation),
        await RowsAsync<RouteNode>(id, cancellation),
        await db.Set<PlaceNode>().AsNoTracking().Where(row => row.RevisionId == id).ToArrayAsync(cancellation),
        await RowsAsync<RouteEdge>(id, cancellation));

    private Task<T[]> RowsAsync<T>(Guid id, CancellationToken cancellation) where T : class, IRevisionRow =>
        db.Set<T>().AsNoTracking().Where(row => row.RevisionId == id).ToArrayAsync(cancellation);

    public async Task<T> WriteAsync<T>(Func<Task<T>> operation, CancellationToken cancellation)
    {
        for (var attempt = 1; ; attempt++)
        {
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellation);
            try
            {
                var result = await operation();
                await db.SaveChangesAsync(cancellation);
                await transaction.CommitAsync(cancellation);
                return result;
            }
            catch (Exception error) when (IsWriteConflict(error))
            {
                db.ChangeTracker.Clear();
                if (attempt == 3)
                    throw new RoutingFailure(409, "write_conflict", "Concurrent import or a duplicate identifier. Retry with current data.");
            }
        }
    }

    private static bool IsWriteConflict(Exception error)
    {
        for (Exception? cause = error; cause is not null; cause = cause.InnerException)
        {
            if (cause is PostgresException postgres)
                return postgres.SqlState is PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.UniqueViolation
                    or PostgresErrorCodes.DeadlockDetected;
        }
        return false;
    }

    public void AddCampus(Campus campus) => db.Campuses.Add(campus);

    public void AddRevision(MapRevision revision, RoutingData data)
    {
        db.Revisions.Add(revision);
        AddRows(revision.Id, data.Sources);
        AddRows(revision.Id, data.Buildings);
        AddRows(revision.Id, data.Floors);
        AddRows(revision.Id, data.Maps);
        AddRows(revision.Id, data.Places);
        AddRows(revision.Id, data.Features);
        AddRows(revision.Id, data.Nodes);
        AddRows(revision.Id, data.Edges);
        foreach (var row in data.PlaceNodes)
            row.RevisionId = revision.Id;
        db.AddRange(data.PlaceNodes);
    }

    private void AddRows<T>(Guid revisionId, T[] rows) where T : class, IRevisionRow
    {
        foreach (var row in rows)
            row.RevisionId = revisionId;
        db.AddRange(rows);
    }
}
