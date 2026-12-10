namespace PersonalPlanner;

public sealed record LessonMaterialsView(string? Topic, string? Description, string? Homework, long Revision)
{
    public static LessonMaterialsView From(LessonMaterials? row) =>
        new(row?.Topic, row?.Description, row?.Homework, row?.Revision ?? 0);
}
