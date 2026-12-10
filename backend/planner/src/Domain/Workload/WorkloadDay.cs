namespace PersonalPlanner;

public sealed class WorkloadDay(DateOnly day, int capacityMinutes)
{
    public DateOnly Day { get; } = day;
    public int CapacityMinutes { get; } = capacityMinutes;
    public int LectureMin => Minutes.GetValueOrDefault("lecture");
    public int SeminarMin => Minutes.GetValueOrDefault("seminar");
    public int PracticeMin => Minutes.GetValueOrDefault("practice");
    public int OnlineMin => Minutes.GetValueOrDefault("online");
    public int UnknownMin => Minutes.GetValueOrDefault("unknown");
    public int PersonalMin => Minutes.GetValueOrDefault("personal");
    public int ScheduledTaskMinutes { get; private set; }
    public int ForecastTaskMinutes { get; private set; }
    public int TaskMin => ScheduledTaskMinutes + ForecastTaskMinutes;
    public int ClassesCount { get; private set; }
    public int TasksCount => _taskIds.Count;
    public int TotalMin => Minutes.Values.Sum();
    public string Intensity => WorkloadRules.Intensity(TotalMin);
    internal Dictionary<string, int> Minutes { get; } = [];
    private readonly HashSet<Guid> _taskIds = [];

    internal void Add(string kind, int minutes, Guid? taskId, bool forecast = false)
    {
        if (minutes <= 0) return;
        Minutes[kind] = Minutes.GetValueOrDefault(kind) + minutes;
        if (taskId is { } id)
        {
            _taskIds.Add(id);
            if (forecast) ForecastTaskMinutes += minutes;
            else ScheduledTaskMinutes += minutes;
        }
        else if (kind != "personal") ClassesCount++;
    }
}
