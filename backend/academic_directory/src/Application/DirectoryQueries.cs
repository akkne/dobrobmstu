namespace AcademicDirectory.Application;

public sealed class DirectoryQueries(DirectoryDb db, DirectoryAccess access, Actor actor, EventJournal journal, RoomCache rooms)
{
    public async Task<object> MeAsync(CancellationToken ct)
    {
        var person = await access.MyPeople.Select(x => new { x.Id, x.Name }).SingleOrDefaultAsync(ct);
        var students = await access.MyStudents.Select(x => new { x.Id }).ToListAsync(ct);
        var teachers = await access.MyTeachers.Select(x => new { x.Id, x.Department }).ToListAsync(ct);
        var groups = await access.ReadableGroups().Where(x => access.MyMemberships.Any(m => m.GroupId == x.Id))
            .Select(x => new { x.Id, x.Name }).ToListAsync(ct);
        var subgroups = await access.ReadableSubgroups().Select(x => new { x.Id, x.GroupId, x.OfferingId, x.Name }).ToListAsync(ct);
        var roles = await access.MyRoles.Select(x => new { x.Id, x.Role, x.GroupId, x.ValidFrom, x.ValidToExclusive }).ToListAsync(ct);
        return new
        {
            linkStatus = person == null ? "unlinked" : "linked",
            personId = person?.Id,
            person?.Name,
            studentProfiles = students,
            teacherProfiles = teachers,
            groups,
            subgroups = person == null ? [] : subgroups,
            roles
        };
    }

    public async Task<object> GroupsAsync(CancellationToken ct) =>
        await access.ReadableGroups().OrderBy(x => x.Id).Select(x => new { x.Id, x.Name }).ToListAsync(ct);

    public async Task<object> ScheduleGroupsAsync(string query, CancellationToken ct)
    {
        var term = query.Trim().ToLowerInvariant();
        if (term.Length is 0 or > 200) throw DirectoryError.Invalid("query");
        return await db.Groups.Where(x => x.Id.ToLower() == term || x.Name.ToLower() == term)
            .OrderByDescending(x => x.Id.ToLower() == term).ThenBy(x => x.Id)
            .Take(10).Select(x => new { x.Id, x.Name }).ToListAsync(ct);
    }

    public async Task<object> GroupAsync(string id, CancellationToken ct) =>
        await access.ReadableGroups().Where(x => x.Id == id).Select(x => new { x.Id, x.Name, x.Program, x.Unit }).SingleOrDefaultAsync(ct) ?? throw DirectoryError.Missing();

    public async Task<object> MembersAsync(string id, DateOnly? on, CancellationToken ct)
    {
        var scope = await access.GroupAsync(id, ct);
        if (!scope.CanPublish) throw DirectoryError.Missing();
        var day = on ?? access.Today;
        return await (from m in db.Memberships
                      join s in db.Students on m.StudentProfileId equals s.Id
                      join p in db.People on s.PersonId equals p.Id
                      where m.GroupId == id && m.ValidFrom <= day && (m.ValidToExclusive == null || day < m.ValidToExclusive)
                      orderby p.Name, s.Id
                      select new { studentProfileId = s.Id, p.Name }).ToListAsync(ct);
    }

    public async Task<object> OfferingsAsync(string? termId, CancellationToken ct)
    {
        var allowed = access.ReadableOfferings();
        return await allowed.Where(x => termId == null || x.TermId == termId).OrderBy(x => x.Id)
            .Select(x => new
            {
                offeringId = x.Id,
                x.Name,
                x.TermId,
                groupIds = db.OfferingGroups.Where(g => g.OfferingId == x.Id && access.ReadableGroups().Any(gr => gr.Id == g.GroupId)).Select(g => g.GroupId).ToArray(),
                teacherIds = db.Assignments.Where(a => a.OfferingId == x.Id && a.ValidFrom <= access.Today && (a.ValidToExclusive == null || a.ValidToExclusive > access.Today)
                    && (a.SubgroupId == null || access.ReadableSubgroups().Any(s => s.Id == a.SubgroupId))).Select(a => a.TeacherId).Distinct().ToArray()
            }).ToListAsync(ct);
    }

    public async Task<object> OfferingAsync(string id, CancellationToken ct)
    {
        var card = await access.ReadableOfferings().Where(x => x.Id == id).Select(x => new { x.Id, x.Name, x.TermId }).SingleOrDefaultAsync(ct) ?? throw DirectoryError.Missing();
        var groups = await access.ReadableGroups().Where(g => db.OfferingGroups.Any(og => og.GroupId == g.Id && og.OfferingId == id))
            .Select(x => new { x.Id, x.Name }).ToListAsync(ct);
        var subgroups = await access.ReadableSubgroups().Where(x => x.OfferingId == id).Select(x => new { x.Id, x.GroupId, x.Name }).ToListAsync(ct);
        var allowedSubgroups = subgroups.Select(x => x.Id).ToArray();
        var teachers = await db.Assignments.Where(x => x.OfferingId == id && x.ValidFrom <= access.Today && (x.ValidToExclusive == null || x.ValidToExclusive > access.Today)
            && (x.SubgroupId == null || allowedSubgroups.Contains(x.SubgroupId))).Select(x => new { x.TeacherId, x.SubgroupId }).ToListAsync(ct);
        return new { offeringId = card.Id, card.Name, card.TermId, groups, subgroups, teachers };
    }

    public async Task<object> TeachersAsync(string? query, CancellationToken ct) =>
        await (from t in db.Teachers
               join p in db.People on t.PersonId equals p.Id
               where query == null || p.Name.ToLower().Contains(query.ToLower())
               orderby p.Name, t.Id
               select new { t.Id, p.Name, t.Department }).Take(100).ToListAsync(ct);

    public async Task<object> TeacherAsync(string id, CancellationToken ct)
    {
        var card = await (from t in db.Teachers
                          join p in db.People on t.PersonId equals p.Id
                          where t.Id == id
                          select new { t.Id, p.Name, t.Department, t.OfficeRoomId, t.PublicContact }).SingleOrDefaultAsync(ct) ?? throw DirectoryError.Missing();
        var subgroups = access.ReadableSubgroups();
        var offerings = await access.ReadableOfferings().Where(o => db.Assignments.Any(a => a.TeacherId == id && a.OfferingId == o.Id &&
            a.ValidFrom <= access.Today && (a.ValidToExclusive == null || access.Today < a.ValidToExclusive) &&
            (a.SubgroupId == null || subgroups.Any(s => s.Id == a.SubgroupId))))
            .Select(x => new { x.Id, x.Name }).ToListAsync(ct);
        return new { card.Id, card.Name, card.Department, card.OfficeRoomId, card.PublicContact, offerings };
    }

    public async Task<object> LessonTeacherAsync(Guid accountId, CancellationToken ct)
    {
        var cards = await (from person in db.People
                           join teacher in db.Teachers on person.Id equals teacher.PersonId
                           where person.AccountId == accountId
                           select new { teacher.Id, person.Name }).Take(2).ToListAsync(ct);
        if (cards.Count != 1) throw DirectoryError.Missing();
        var card = cards[0];
        var entityVersion = await journal.VersionAsync("teacher", card.Id, ct);
        return new { entityType = "teacher", entityId = card.Id, entityVersion, data = card };
    }

    public async Task<object> RoomAsync(string id, CancellationToken ct)
    {
        var version = await journal.VersionAsync("room", id, ct);
        if (version == 0) throw DirectoryError.Missing();
        return await rooms.GetAsync(id, version, db, ct);
    }

    public async Task<object> ContextAsync(string entityType, string entityId, CancellationToken ct)
    {
        var id = entityId;
        object? data = entityType switch
        {
            "group" => await GroupAsync(id, ct),
            "room" => await db.Rooms.Where(x => x.Id == id).Select(x => new RoomCard(x.Id, x.Number, x.Building, x.Capacity, x.Equipment)).SingleOrDefaultAsync(ct),
            "teacher" => await TeacherAsync(id, ct),
            "offering" => await OfferingAsync(id, ct),
            "subgroup" => await access.ReadableSubgroups().Where(x => x.Id == id).Select(x => new { x.Name, x.GroupId, x.OfferingId }).SingleOrDefaultAsync(ct),
            "profile" => await db.Students.Where(x => x.Id == id && (actor.IsAdmin || access.MyPeople.Any(p => p.Id == x.PersonId)))
                .Select(x => new { studentProfileId = x.Id }).SingleOrDefaultAsync(ct),
            "grade" => await db.Grades.Where(x => x.Id == id && (actor.IsAdmin || access.MyStudents.Any(s => s.Id == x.StudentProfileId)))
                .Select(x => new { x.AssessmentId, x.OfferingId, x.Value, x.Scale, x.AssessedAt }).SingleOrDefaultAsync(ct),
            "membership" => await db.Memberships.Where(x => x.Id == id && (actor.IsAdmin || access.MyMemberships.Any(m => m.Id == x.Id)) &&
                x.ValidFrom <= access.Today && (x.ValidToExclusive == null || access.Today < x.ValidToExclusive)).Select(x => new { x.GroupId, x.ValidFrom }).SingleOrDefaultAsync(ct),
            "subgroupMembership" => await db.SubgroupMemberships.Where(x => x.Id == id && (actor.IsAdmin ||
                access.MyStudents.Any(s => s.Id == x.StudentProfileId) && access.ReadableSubgroups().Any(s => s.Id == x.SubgroupId)) &&
                x.ValidFrom <= access.Today && (x.ValidToExclusive == null || access.Today < x.ValidToExclusive)).Select(x => new { x.SubgroupId, x.ValidFrom }).SingleOrDefaultAsync(ct),
            "groupRole" => await db.Roles.Where(x => x.Id == id && (actor.IsAdmin || access.MyRoles.Any(r => r.Id == x.Id)) &&
                x.ValidFrom <= access.Today && (x.ValidToExclusive == null || access.Today < x.ValidToExclusive)).Select(x => new { x.GroupId, x.Role }).SingleOrDefaultAsync(ct),
            "teachingAssignment" => await db.Assignments.Where(x => x.Id == id && (actor.IsAdmin || access.MyAssignments.Any(a => a.Id == x.Id)) &&
                x.ValidFrom <= access.Today && (x.ValidToExclusive == null || access.Today < x.ValidToExclusive)).Select(x => new { x.TeacherId, x.OfferingId, x.SubgroupId }).SingleOrDefaultAsync(ct),
            _ => null
        };
        if (data == null) throw DirectoryError.Missing();
        var entityVersion = await journal.VersionAsync(entityType, entityId, ct);
        return new { entityType, entityId, entityVersion, data };
    }
}
