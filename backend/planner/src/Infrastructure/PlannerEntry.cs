using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class PlannerEntry
{
    public Guid Id { get; set; }
    public required string Kind { get; set; }
    public Guid OwnerId { get; set; }
    public string? GroupId { get; set; }
    public string? Status { get; set; }
    public string? OfferingId { get; set; }
    public Guid? TargetId { get; set; }
    public DateTimeOffset? StartsAt { get; set; }
    public DateTimeOffset? EndsAt { get; set; }
    public DateTimeOffset? DueAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public long Revision { get; set; }
    public bool Removed { get; set; }
    public string Payload { get; set; } = "{}";

    [NotMapped]
    public JsonObject Fields
    {
        get => JsonNode.Parse(Payload)!.AsObject();
        set => Payload = value.ToJsonString();
    }
}
