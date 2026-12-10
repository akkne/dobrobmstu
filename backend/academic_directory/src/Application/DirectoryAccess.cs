namespace AcademicDirectory.Application;

public sealed class DirectoryAccess(DirectoryDb db, Actor actor, TimeProvider time)
{
    public DateOnly Today { get; } = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(time.GetUtcNow(), "Europe/Moscow").DateTime);
    public IQueryable<Person> MyPeople => db.People.Where(x => x.AccountId == actor.Id);
    public IQueryable<Student> MyStudents => db.Students.Where(x => MyPeople.Select(p => p.Id).Contains(x.PersonId));
    public IQueryable<Teacher> MyTeachers => db.Teachers.Where(x => MyPeople.Select(p => p.Id).Contains(x.PersonId));

    public IQueryable<Membership> MyMemberships => db.Memberships.Where(x => MyStudents.Select(s => s.Id).Contains(x.StudentProfileId)
        && x.ValidFrom <= Today && (x.ValidToExclusive == null || Today < x.ValidToExclusive));

    public IQueryable<GroupRole> MyRoles => db.Roles.Where(x => MyPeople.Select(p => p.Id).Contains(x.PersonId) &&
        MyMemberships.Select(m => m.GroupId).Contains(x.GroupId) &&
        x.ValidFrom <= Today && (x.ValidToExclusive == null || Today < x.ValidToExclusive));

    public IQueryable<TeachingAssignment> MyAssignments => db.Assignments.Where(x => actor.Role == "teacher" &&
        MyTeachers.Select(t => t.Id).Contains(x.TeacherId) && x.ValidFrom <= Today && (x.ValidToExclusive == null || Today < x.ValidToExclusive));

    public IQueryable<string> TeachingGroups(bool wholeGroup)
    {
        var whole = db.OfferingGroups.Where(g => MyAssignments.Any(a => a.OfferingId == g.OfferingId && a.SubgroupId == null)).Select(g => g.GroupId);
        return wholeGroup ? whole : whole.Union(db.Subgroups.Where(s => MyAssignments.Any(a => a.SubgroupId == s.Id)).Select(s => s.GroupId));
    }

    public IQueryable<StudyGroup> ReadableGroups()
    {
        var taught = TeachingGroups(false);
        return db.Groups.Where(g => actor.IsAdmin || MyMemberships.Any(m => m.GroupId == g.Id) || taught.Contains(g.Id));
    }

    public IQueryable<Subgroup> ReadableSubgroups()
    {
        return db.Subgroups.Where(s => actor.IsAdmin ||
            db.SubgroupMemberships.Any(m => m.SubgroupId == s.Id && m.ValidFrom <= Today && (m.ValidToExclusive == null || Today < m.ValidToExclusive) &&
                MyMemberships.Any(g => g.StudentProfileId == m.StudentProfileId && g.GroupId == s.GroupId)) ||
            MyAssignments.Any(a => a.OfferingId == s.OfferingId && (a.SubgroupId == null || a.SubgroupId == s.Id)));
    }

    public IQueryable<Offering> ReadableOfferings()
    {
        return db.Offerings.Where(o => actor.IsAdmin || MyAssignments.Any(a => a.OfferingId == o.Id) ||
            db.Enrollments.Any(e => e.OfferingId == o.Id && MyStudents.Any(s => s.Id == e.StudentProfileId)) ||
            db.OfferingGroups.Any(g => g.OfferingId == o.Id && MyMemberships.Any(m => m.GroupId == g.GroupId)));
    }

    public async Task<OfferingAccess> OfferingAsync(string offeringId, CancellationToken ct)
    {
        var readable = ReadableOfferings();
        var assignments = MyAssignments;
        return await db.Offerings.Where(o => o.Id == offeringId)
            .Select(o => new OfferingAccess(readable.Any(r => r.Id == o.Id),
                actor.IsAdmin || assignments.Any(a => a.OfferingId == o.Id && a.SubgroupId == null)))
            .SingleOrDefaultAsync(ct) ?? throw DirectoryError.Missing();
    }

    public async Task<GroupAccess> GroupAsync(string groupId, CancellationToken ct)
    {
        if (!await db.Groups.AnyAsync(x => x.Id == groupId, ct)) throw DirectoryError.Missing();
        var canRead = await ReadableGroups().AnyAsync(x => x.Id == groupId, ct);
        var canPublish = canRead && (actor.IsAdmin || await MyRoles.AnyAsync(x => x.GroupId == groupId, ct) ||
            await TeachingGroups(true).ContainsAsync(groupId, ct));
        var subgroups = canRead ? await ReadableSubgroups().Where(x => x.GroupId == groupId).Select(x => x.Id).Order().ToArrayAsync(ct) : [];
        return new(canRead, canPublish, subgroups);
    }
}
