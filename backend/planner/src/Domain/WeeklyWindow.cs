namespace PersonalPlanner;

public sealed record WeeklyWindow(int DayOfWeek, TimeOnly Start, TimeOnly End);
