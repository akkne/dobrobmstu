namespace AcademicDirectory.Application;

public static class GradeImportOverview
{
    public static async Task<object> ReadAsync(int? days, DirectoryDb db, Actor actor, TimeProvider clock, CancellationToken ct)
    {
        if (!actor.IsAdmin) throw new DirectoryError(403, "forbidden");
        if (days is not (null or 1 or 7 or 30)) throw DirectoryError.Invalid("days");
        var now = clock.GetUtcNow();
        var from = now.AddDays(-(days ?? 1));
        var previousFrom = now.AddDays(-2 * (days ?? 1));
        var imports = db.Imports.AsNoTracking();
        var lastImportAt = await imports.MaxAsync(x => (DateTimeOffset?)x.CreatedAt, ct);
        var rows = await imports.Where(x => x.CreatedAt >= previousFrom && x.CreatedAt < now)
            .GroupBy(x => x.CreatedAt < from)
            .Select(g => new
            {
                Previous = g.Key,
                Files = g.Count(),
                Created = g.Sum(x => (long)x.Created),
                Updated = g.Sum(x => (long)x.Updated),
                Unchanged = g.Sum(x => (long)x.Unchanged)
            }).ToArrayAsync(ct);
        return new { updatedAt = now, lastImportAt, rows };
    }
}
