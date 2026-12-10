namespace News.Domain;

public sealed class CleanupJob
{
    private CleanupJob() { }

    public CleanupJob(string key, DateTimeOffset due)
    {
        Id = Guid.NewGuid();
        ObjectKey = key;
        DueAt = due;
    }

    public Guid Id { get; private set; }
    public string ObjectKey { get; private set; } = "";
    public DateTimeOffset DueAt { get; set; }
    public int Attempts { get; set; }
    public string? LastError { get; set; }
}
