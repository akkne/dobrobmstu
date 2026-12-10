namespace AcademicDirectory.Http;

public static class DirectoryRoutes
{
    public static void MapDirectory(this WebApplication app)
    {
        app.MapGet("/health/ready", async (DirectoryDb db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));
        var api = app.MapGroup("/api/v1").AddEndpointFilter<TransactionFilter>();
        var internalApi = app.MapGroup("/internal/v1").AddEndpointFilter<TransactionFilter>();
        internalApi.MapGet("/lessons/{lessonId}/homework-audience", (string lessonId, LessonGradebook grades, CancellationToken ct) =>
            grades.HomeworkAudienceAsync(lessonId, ct));
        internalApi.MapGet("/telegram/groups", (DirectoryQueries q, CancellationToken ct) => q.GroupsAsync(ct));
        internalApi.MapGet("/telegram/schedule-groups", (string query, DirectoryQueries q, CancellationToken ct) => q.ScheduleGroupsAsync(query, ct));
        internalApi.MapGet("/telegram/groups/{id}/access", (string id, DirectoryAccess access, CancellationToken ct) => access.GroupAsync(id, ct));
        internalApi.MapGet("/groups/{id}/access", (string id, DirectoryAccess access, CancellationToken ct) => access.GroupAsync(id, ct));
        internalApi.MapGet("/offerings/{id}/access", (string id, DirectoryAccess access, CancellationToken ct) => access.OfferingAsync(id, ct));
        internalApi.MapGet("/context/{entityType}/{entityId}", (string entityType, string entityId, DirectoryQueries q, CancellationToken ct) => q.ContextAsync(entityType, entityId, ct));
        internalApi.MapGet("/context/lesson-teacher/{accountId:guid}", (Guid accountId, DirectoryQueries q, CancellationToken ct) =>
            q.LessonTeacherAsync(accountId, ct));
        api.MapGet("/academic/me", (DirectoryQueries q, CancellationToken ct) => q.MeAsync(ct));
        api.MapGet("/groups", (DirectoryQueries q, CancellationToken ct) => q.GroupsAsync(ct));
        api.MapGet("/groups/{id}", (string id, DirectoryQueries q, CancellationToken ct) => q.GroupAsync(id, ct));
        api.MapGet("/groups/{id}/members", (string id, DateOnly? on, DirectoryQueries q, CancellationToken ct) => q.MembersAsync(id, on, ct));
        api.MapGet("/academic/me/offerings", (string? termId, DirectoryQueries q, CancellationToken ct) => q.OfferingsAsync(termId, ct));
        api.MapGet("/offerings/{id}", (string id, DirectoryQueries q, CancellationToken ct) => q.OfferingAsync(id, ct));
        api.MapGet("/teachers", (string? query, DirectoryQueries q, CancellationToken ct) => q.TeachersAsync(query, ct));
        api.MapGet("/teachers/{id}", (string id, DirectoryQueries q, CancellationToken ct) => q.TeacherAsync(id, ct));
        api.MapGet("/directory/rooms/{id}", (string id, DirectoryQueries q, CancellationToken ct) => q.RoomAsync(id, ct));
        api.MapGet("/academic/me/grades", (string? offeringId, GradeRegister grades, CancellationToken ct) => grades.MineAsync(offeringId, ct));

        var gradebook = api.MapGroup("/academic/gradebook/lessons/{lessonId}");
        gradebook.MapGet("/", (string lessonId, LessonGradebook grades, CancellationToken ct) => grades.ReadAsync(lessonId, ct));
        gradebook.MapPut("/students/{studentId}/assessments/{kind}", (string lessonId, string studentId, string kind,
            LessonGradeInput input, LessonGradebook grades, CancellationToken ct) => grades.SaveAsync(lessonId, studentId, kind, input, ct));
        gradebook.MapDelete("/grades/{id}", async (string lessonId, string id, long lessonRevision, HttpRequest http, LessonGradebook grades, CancellationToken ct) =>
        {
            await grades.DeleteAsync(lessonId, id, lessonRevision, Revision(http), ct);
            return Results.NoContent();
        });

        var admin = api.MapGroup("/admin/academic");
        admin.MapPost("/groups", async (GroupInput input, CatalogCommands commands, CancellationToken ct) =>
            Created(await commands.CreateGroupAsync(input, ct)));
        admin.MapPost("/profiles", async (ProfileInput input, CatalogCommands commands, CancellationToken ct) =>
            Created(await commands.CreateProfileAsync(input, ct)));
        admin.MapPost("/teachers", async (TeacherInput input, CatalogCommands commands, CancellationToken ct) =>
            Created(await commands.CreateTeacherAsync(input, ct)));
        admin.MapPost("/offerings", async (OfferingInput input, CatalogCommands commands, CancellationToken ct) =>
            Created(await commands.CreateOfferingAsync(input, ct)));
        admin.MapPost("/subgroups", async (SubgroupInput input, CatalogCommands commands, CancellationToken ct) =>
            Created(await commands.CreateSubgroupAsync(input, ct)));
        admin.MapPost("/teaching-assignments", async (AssignmentInput input, CatalogCommands commands, CancellationToken ct) =>
            Created(await commands.AssignTeacherAsync(input, ct)));
        admin.MapPost("/memberships", async (MembershipInput input, MembershipCommands commands, CancellationToken ct) =>
            Created(await commands.JoinAsync(input, ct)));
        admin.MapPost("/subgroup-memberships", async (SubgroupMembershipInput input, MembershipCommands commands, CancellationToken ct) =>
            Created(await commands.JoinSubgroupAsync(input, ct)));
        admin.MapPost("/group-role-assignments", async (RoleInput input, MembershipCommands commands, CancellationToken ct) =>
            Created(await commands.GrantAsync(input, ct)));
        admin.MapPost("/group-transfers", async (TransferInput input, MembershipCommands commands, CancellationToken ct) =>
            Created(await commands.TransferAsync(input, ct)));
        admin.MapPost("/rooms", async (RoomInput input, CatalogCommands commands, CancellationToken ct) => Created(await commands.SaveRoomAsync(input, false, ct)));
        admin.MapPut("/rooms/{id}", async (string id, RoomInput input, CatalogCommands commands, CancellationToken ct) =>
        {
            if (id != input.Id) throw DirectoryError.Invalid("id");
            return Results.Ok(new { id = await commands.SaveRoomAsync(input, true, ct) });
        });
        admin.MapDelete("/subgroup-memberships/{id}", async (string id, DateOnly? effectiveOn, DirectoryAccess access, MembershipCommands commands, CancellationToken ct) =>
        {
            await commands.LeaveSubgroupAsync(id, effectiveOn ?? access.Today, ct);
            return Results.NoContent();
        });
        admin.MapDelete("/teaching-assignments/{id}", async (string id, DateOnly? effectiveOn, DirectoryAccess access, CatalogCommands commands, CancellationToken ct) =>
        {
            await commands.EndAssignmentAsync(id, effectiveOn ?? access.Today, ct);
            return Results.NoContent();
        });
        admin.MapDelete("/group-role-assignments/{id}", async (string id, DateOnly? effectiveOn, DirectoryAccess access, MembershipCommands commands, CancellationToken ct) =>
        {
            await commands.RevokeAsync(id, effectiveOn ?? access.Today, ct);
            return Results.NoContent();
        });
        admin.MapGet("/grades", (string? studentProfileId, string? offeringId, string? cursor, int? limit, GradeRegister grades, CancellationToken ct) =>
            grades.ListAsync(studentProfileId, offeringId, cursor, limit, ct));
        admin.MapGet("/grades/{id}", (string id, GradeRegister grades, CancellationToken ct) => grades.SingleAsync(id, ct));
        admin.MapPost("/grades", async (GradeInput input, GradeRegister grades, CancellationToken ct) =>
        {
            var grade = await grades.CreateAsync(input, ct);
            return Results.Created($"/api/v1/admin/academic/grades/{grade.GradeId}", grade);
        });
        admin.MapPatch("/grades/{id}", (string id, GradePatch patch, GradeRegister grades, CancellationToken ct) => grades.PatchAsync(id, patch, ct));
        admin.MapDelete("/grades/{id}", async (string id, HttpRequest request, GradeRegister grades, CancellationToken ct) =>
        {
            await grades.DeleteAsync(id, Revision(request), ct);
            return Results.NoContent();
        });
        admin.MapGet("/grades/import/overview", GradeImportOverview.ReadAsync);
        admin.MapPost("/grades/import", (HttpContext http, GradeRegister grades, CancellationToken ct) => grades.ImportAsync(http, ct));
    }

    private static int Revision(HttpRequest request) =>
        int.TryParse(request.Headers.IfMatch.ToString().Trim('"'), out var revision) && revision > 0
            ? revision : throw DirectoryError.Invalid("If-Match");

    private static IResult Created(string id) => Results.Json(new { id }, statusCode: 201);
}
