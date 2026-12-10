using System.Security.Cryptography;

namespace AcademicDirectory.Application;

public sealed class GradeRegister(DirectoryDb db, Actor actor, DirectoryAccess access, EventJournal journal, TimeProvider time)
{
    internal static GradeView View(Grade x) => new(x.Id, x.StudentProfileId, x.OfferingId, x.AssessmentId, x.Value, x.Scale, x.AssessedAt, x.Revision, x.UpdatedBy, x.LessonId, x.AssessmentKind);

    public async Task<object> MineAsync(string? offeringId, CancellationToken ct)
    {
        var items = await (from grade in db.Grades.AsNoTracking()
                           join offering in db.Offerings on grade.OfferingId equals offering.Id
                           where access.MyStudents.Any(s => s.Id == grade.StudentProfileId) &&
                               (offeringId == null || offeringId == grade.OfferingId)
                           orderby grade.AssessedAt descending, grade.Id
                           select new
                           {
                               gradeId = grade.Id,
                               grade.OfferingId,
                               subject = offering.Name,
                               offering.TermId,
                               grade.AssessmentId,
                               grade.AssessmentKind,
                               grade.LessonId,
                               grade.Value,
                               grade.Scale,
                               grade.AssessedAt
                           }).ToListAsync(ct);
        return new { items, nextCursor = (string?)null };
    }

    public async Task<object> ListAsync(string? studentProfileId, string? offeringId, string? cursor, int? limit, CancellationToken ct)
    {
        var count = limit ?? 50;
        if (count is < 1 or > 100) throw DirectoryError.Invalid("limit");
        var grades = await db.Grades.AsNoTracking().Where(x => (cursor == null || string.Compare(x.Id, cursor) > 0) &&
            (studentProfileId == null || x.StudentProfileId == studentProfileId) && (offeringId == null || x.OfferingId == offeringId))
            .OrderBy(x => x.Id).Take(count + 1).ToListAsync(ct);
        return new { items = grades.Take(count).Select(View).ToArray(), nextCursor = grades.Count > count ? grades[count - 1].Id : null };
    }

    private async Task<Grade> GetAsync(string id, CancellationToken ct) =>
        await db.Grades.FindAsync([id], ct) ?? throw DirectoryError.Missing();

    public async Task<GradeView> SingleAsync(string id, CancellationToken ct) => View(await GetAsync(id, ct));

    private async Task CheckRefsAsync(List<GradeLine> lines, CancellationToken ct)
    {
        var profiles = lines.Select(x => x.StudentProfileId).Distinct().ToArray();
        var offerings = lines.Select(x => x.OfferingId).Distinct().ToArray();
        var foundProfiles = await db.Students.Where(x => profiles.Contains(x.Id)).Select(x => x.Id).ToHashSetAsync(ct);
        var foundOfferings = await db.Offerings.Where(x => offerings.Contains(x.Id)).Select(x => x.Id).ToHashSetAsync(ct);
        foreach (var line in lines)
        {
            long? row = line.Row > 0 ? line.Row : null;
            if (!foundProfiles.Contains(line.StudentProfileId)) throw DirectoryError.Invalid("studentProfileId", row);
            if (!foundOfferings.Contains(line.OfferingId)) throw DirectoryError.Invalid("offeringId", row);
        }
    }

    internal async Task<Grade> AddAsync(GradeLine line, CancellationToken ct, string? lessonId = null, string? assessmentKind = null)
    {
        var grade = new Grade(Guid.NewGuid().ToString(), line.StudentProfileId, line.OfferingId, line.AssessmentId, line.Value, line.Scale, line.AssessedAt, 1, actor.Id, lessonId, assessmentKind);
        db.Grades.Add(grade);
        await ChangedAsync("GradeCreated", grade, ct);
        return grade;
    }

    private async Task ChangedAsync(string type, Grade grade, CancellationToken ct)
    {
        var deleted = type == "GradeDeleted";
        await journal.AppendAsync(type, "grade", grade.Id, new { removed = deleted }, ct);
        var recipient = await (from student in db.Students
                               join person in db.People on student.PersonId equals person.Id
                               where student.Id == grade.StudentProfileId
                               select person.AccountId).SingleOrDefaultAsync(ct);
        if (recipient.HasValue)
            journal.GradeNotice(grade.Id, deleted ? (long)grade.Revision + 1 : grade.Revision, recipient.Value);
    }

    public async Task<GradeView> CreateAsync(GradeInput input, CancellationToken ct)
    {
        var line = GradeCsv.Validate(input, 0);
        await CheckRefsAsync([line], ct);
        if (await db.Grades.AnyAsync(x => x.StudentProfileId == line.StudentProfileId && x.OfferingId == line.OfferingId && x.AssessmentId == line.AssessmentId, ct))
            throw DirectoryError.Conflict();
        return View(await AddAsync(line, ct));
    }

    internal async Task<Grade> UpdateAsync(Grade grade, string value, string scale, DateTimeOffset assessed, CancellationToken ct)
    {
        var updated = grade with { Value = value, Scale = scale, AssessedAt = assessed, Revision = grade.Revision + 1, UpdatedBy = actor.Id };
        db.Entry(grade).CurrentValues.SetValues(updated);
        await ChangedAsync("GradeUpdated", updated, ct);
        return updated;
    }

    public async Task<GradeView> PatchAsync(string id, GradePatch patch, CancellationToken ct)
    {
        var grade = await GetAsync(id, ct);
        if (grade.Revision != patch.Revision) throw DirectoryError.Conflict();
        if (patch.Value == null && patch.Scale == null && patch.AssessedAt == null) throw DirectoryError.Invalid("patch");
        var value = Rules.Text(patch.Value ?? grade.Value, "value");
        var scale = Rules.Text(patch.Scale ?? grade.Scale, "scale");
        if (grade.LessonId != null)
        {
            if (patch.AssessedAt != null) throw DirectoryError.Invalid("assessedAt");
            (value, scale) = LessonPoints.FromText(value, scale);
        }
        return View(await UpdateAsync(grade, value, scale, patch.AssessedAt == null ? grade.AssessedAt : GradeCsv.Timestamp(patch.AssessedAt), ct));
    }

    public async Task DeleteAsync(string id, int revision, CancellationToken ct)
    {
        var grade = await GetAsync(id, ct);
        if (grade.Revision != revision) throw DirectoryError.Conflict();
        db.Grades.Remove(grade);
        await ChangedAsync("GradeDeleted", grade, ct);
    }

    public async Task<object> ImportAsync(HttpContext http, CancellationToken ct)
    {
        var key = Rules.Id(http.Request.Headers["Idempotency-Key"].ToString(), "Idempotency-Key");
        if (!http.Request.HasFormContentType) throw DirectoryError.Invalid("file");
        var form = await http.Request.ReadFormAsync(ct);
        var file = form.Files.GetFile("file");
        if (file == null || form.Files.Count != 1 || file.Length is <= 0 or > GradeCsv.MaxBytes) throw DirectoryError.Invalid("file");
        using var buffer = new MemoryStream((int)file.Length);
        await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        var digest = Convert.ToHexString(SHA256.HashData(bytes));
        var existing = await db.Imports.SingleOrDefaultAsync(x => x.Key == key && x.AccountId == actor.Id, ct);
        if (existing != null)
        {
            if (existing.Digest != digest) throw DirectoryError.Conflict();
            return Receipt(existing);
        }
        List<GradeLine> lines;
        try
        {
            lines = GradeCsv.Read(bytes);
            await CheckRefsAsync(lines, ct);
        }
        catch (DirectoryError e)
        {
            if (e.Row >= 2) ImportMetrics.Count("rejected", 1);
            throw;
        }
        var created = 0;
        var updated = 0;
        foreach (var line in lines)
        {
            var grade = await db.Grades.SingleOrDefaultAsync(x => x.AssessmentId == line.AssessmentId && x.StudentProfileId == line.StudentProfileId && x.OfferingId == line.OfferingId, ct);
            if (grade == null) { await AddAsync(line, ct); created++; }
            else if (grade.Value != line.Value || grade.Scale != line.Scale || grade.AssessedAt != line.AssessedAt)
            {
                if (grade.LessonId != null) throw DirectoryError.Invalid("assessmentId", line.Row);
                await UpdateAsync(grade, line.Value, line.Scale, line.AssessedAt, ct);
                updated++;
            }
        }
        var result = new GradeImport(Guid.NewGuid(), actor.Id, key, digest, time.GetUtcNow(), created, updated, lines.Count - created - updated);
        db.Imports.Add(result);
        http.Items[typeof(GradeImport)] = result;
        return Receipt(result);
    }

    private static object Receipt(GradeImport result) => new { importId = result.Id, result.Created, result.Updated, result.Unchanged };
}
