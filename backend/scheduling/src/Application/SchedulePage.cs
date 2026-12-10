namespace Scheduling.Application;

public sealed record SchedulePage(LessonView[] Items, string? NextCursor);
