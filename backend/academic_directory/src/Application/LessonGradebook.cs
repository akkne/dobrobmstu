namespace AcademicDirectory.Application;

public sealed class LessonGradebook(DirectoryDb db, Actor actor, DirectoryAccess access, IGradebookSchedule schedule, GradeRegister register)
{
    private async Task<GradebookLesson> LessonAsync(string lessonId, CancellationToken ct)
    {
        if (!actor.IsAdmin && actor.Role != "teacher") throw new DirectoryError(403, "forbidden");
        if (lessonId.Length is 0 or > 128 || !lessonId.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'))
            throw DirectoryError.Invalid("lessonId");
        var lesson = await schedule.ReadAsync(lessonId, ct);
        if (lesson.OfferingId == null || !await db.Offerings.AnyAsync(x => x.Id == lesson.OfferingId, ct))
            throw new DirectoryError(409, "lesson_offering_missing");
        if (!actor.IsAdmin && !await access.MyAssignments.AnyAsync(a => a.OfferingId == lesson.OfferingId &&
            (a.SubgroupId == null || lesson.SubgroupIds.Length == 0 || lesson.SubgroupIds.Contains(a.SubgroupId)), ct))
            throw DirectoryError.Missing();
        return lesson;
    }

    public async Task<object> HomeworkAudienceAsync(string lessonId, CancellationToken ct)
    {
        if (actor.Role != "teacher") throw new DirectoryError(403, "forbidden");
        // Scheduling restricts this read to the teacher assigned to the lesson.
        var lesson = await schedule.ReadAsync(lessonId, ct);
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(lesson.StartsAt, "Europe/Moscow").DateTime);
        var accounts = from membership in db.Memberships
                       join student in db.Students on membership.StudentProfileId equals student.Id
                       join person in db.People on student.PersonId equals person.Id
                       where lesson.GroupIds.Contains(membership.GroupId) && person.AccountId != null &&
                           membership.ValidFrom <= day && (membership.ValidToExclusive == null || day < membership.ValidToExclusive) &&
                           (lesson.SubgroupIds.Length == 0 || db.SubgroupMemberships.Any(sm =>
                               sm.StudentProfileId == student.Id && lesson.SubgroupIds.Contains(sm.SubgroupId) &&
                               sm.ValidFrom <= day && (sm.ValidToExclusive == null || day < sm.ValidToExclusive) &&
                               db.Subgroups.Any(s => s.Id == sm.SubgroupId && s.GroupId == membership.GroupId)))
                       select person.AccountId!.Value;
        return new { lesson.Id, lesson.Title, lesson.OfferingId, accountIds = await accounts.Distinct().ToArrayAsync(ct) };
    }

    private IQueryable<Student> Roster(GradebookLesson lesson)
    {
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(lesson.StartsAt, "Europe/Moscow").DateTime);
        var offeringGroups = db.OfferingGroups.Where(g => g.OfferingId == lesson.OfferingId && lesson.GroupIds.Contains(g.GroupId));
        var subgroups = db.Subgroups.Where(s => s.OfferingId == lesson.OfferingId);
        var assignments = access.MyAssignments.Where(a => a.OfferingId == lesson.OfferingId);
        var covered = subgroups.Where(s => (lesson.SubgroupIds.Length == 0 || lesson.SubgroupIds.Contains(s.Id)) &&
            (actor.IsAdmin || assignments.Any(a => a.SubgroupId == null || a.SubgroupId == s.Id)));
        var subgroupMembers = db.SubgroupMemberships.Where(m => m.ValidFrom <= day && (m.ValidToExclusive == null || day < m.ValidToExclusive));

        return db.Students.Where(s => db.Memberships.Any(m => m.StudentProfileId == s.Id &&
            m.ValidFrom <= day && (m.ValidToExclusive == null || day < m.ValidToExclusive) &&
            offeringGroups.Any(g => g.GroupId == m.GroupId) &&
            (lesson.SubgroupIds.Length == 0 && (actor.IsAdmin || assignments.Any(a => a.SubgroupId == null)) ||
             covered.Any(g => g.GroupId == m.GroupId && subgroupMembers.Any(sm => sm.SubgroupId == g.Id && sm.StudentProfileId == s.Id)))));
    }

    private IQueryable<Grade> Grades(GradebookLesson lesson) =>
        db.Grades.Where(x => x.LessonId == lesson.Id && x.OfferingId == lesson.OfferingId);

    public async Task<object> ReadAsync(string lessonId, CancellationToken ct)
    {
        var lesson = await LessonAsync(lessonId, ct);
        var roster = Roster(lesson);
        var students = await (from student in roster
                              join person in db.People on student.PersonId equals person.Id
                              orderby person.Name, student.Id
                              select new { studentProfileId = student.Id, person.Name }).ToListAsync(ct);
        var grades = await Grades(lesson).Where(x => roster.Any(s => s.Id == x.StudentProfileId))
            .OrderBy(x => x.AssessmentKind).ToListAsync(ct);
        return new { lesson, students, grades = grades.Select(GradeRegister.View) };
    }

    public async Task<GradeView> SaveAsync(string lessonId, string studentId, string kind, LessonGradeInput input, CancellationToken ct)
    {
        var lesson = await LessonAsync(lessonId, ct);
        if (lesson.Revision != input.LessonRevision) throw DirectoryError.Conflict();
        var student = Rules.Id(studentId, "studentProfileId");
        var assessment = LessonPoints.Kind(kind);
        if (!await Roster(lesson).AnyAsync(s => s.Id == student, ct)) throw DirectoryError.Missing();
        var (value, scale) = LessonPoints.Format(input.Points ?? throw DirectoryError.Invalid("points"),
            input.MaxPoints ?? throw DirectoryError.Invalid("maxPoints"));
        var existing = await Grades(lesson).SingleOrDefaultAsync(x => x.StudentProfileId == student && x.AssessmentKind == assessment, ct);
        if (input.Revision != (existing?.Revision ?? 0)) throw DirectoryError.Conflict();
        if (existing != null)
            return GradeRegister.View(existing.Value == value && existing.Scale == scale ? existing :
                await register.UpdateAsync(existing, value, scale, existing.AssessedAt, ct));
        var line = new GradeLine(0, student, lesson.OfferingId!, Guid.NewGuid().ToString(), value, scale, lesson.StartsAt.ToUniversalTime());
        return GradeRegister.View(await register.AddAsync(line, ct, lesson.Id, assessment));
    }

    public async Task DeleteAsync(string lessonId, string id, long lessonRevision, int revision, CancellationToken ct)
    {
        if (!actor.IsAdmin) throw new DirectoryError(403, "forbidden");
        var lesson = await LessonAsync(lessonId, ct);
        if (lesson.Revision != lessonRevision) throw DirectoryError.Conflict();
        var grade = await Grades(lesson).SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw DirectoryError.Missing();
        if (!await Roster(lesson).AnyAsync(s => s.Id == grade.StudentProfileId, ct)) throw DirectoryError.Missing();
        await register.DeleteAsync(grade.Id, revision, ct);
    }
}
