namespace LiveLectures;

public sealed class RoomMember
{
    public Guid RoomId { get; set; }
    public Guid UserId { get; set; }
    public required string DisplayName { get; set; }
    public required string Role { get; set; }
    public string State { get; set; } = "present";
    public Guid AdmissionId { get; set; }
    public string? AcceptedInviteHash { get; set; }
    public DateTimeOffset JoinedAt { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RemovedAt { get; set; }
    public long PersonalInviteVersion { get; set; }
    public DateTimeOffset? PersonalInviteUntil { get; set; }
}
