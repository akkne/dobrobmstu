namespace PersonalPlanner;

public sealed class LessonMaterials
{
    public required string LessonId { get; set; }
    public string? Topic { get; set; }
    public string? Description { get; set; }
    public string? Homework { get; set; }
    public long Revision { get; set; }
}
