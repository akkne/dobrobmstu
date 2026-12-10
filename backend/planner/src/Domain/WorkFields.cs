using System.Text.Json.Nodes;

namespace PersonalPlanner;

public static class WorkFields
{
    public static void ValidateClassification(JsonObject fields)
    {
        fields["category"] ??= "other";
        fields.Choice("category", "homework", "prep", "other");
        if (fields["subjectLabel"] is not null) fields.Text("subjectLabel", 240);
    }

    public static int AllocatedMinutes(Period block, bool done, DateTimeOffset now, DateTimeOffset? due)
    {
        var start = done || block.Start > now ? block.Start : now;
        var end = !done && due is { } deadline && deadline < block.End ? deadline : block.End;
        return end > start ? (int)Math.Floor((end - start).TotalMinutes) : 0;
    }

    public static void Validate(JsonObject fields)
    {
        fields.Text("title");
        if (fields["description"] is not null) fields.Text("description", 8000);
        if (fields["estimatedMinutes"] is not null) fields.Number("estimatedMinutes", 1, 10080);
        if (fields["priority"] is not null) fields.Choice("priority", "low", "normal", "high");
    }

    public static void Completion(JsonObject fields, DateTimeOffset now)
    {
        var status = fields.Choice("status", "todo", "inProgress", "done");
        if (status != "done") fields["completedAt"] = null;
        else fields["completedAt"] ??= now.Stamp();
    }

    public static DateTimeOffset? Trigger(JsonObject reminder, DateTimeOffset? due)
    {
        if (!reminder.Flag("enabled")) return null;
        return reminder.Text("triggerKind") == "absolute" ? reminder.Instant("at") :
            due?.AddMinutes(-reminder.Number("offsetMinutes", 0, 43200));
    }
}
