namespace LiveLectures;

public sealed record RoomAccess(Guid RoomId, Guid UserId, string DisplayName, Guid AdmissionId, bool IsHost, long Revision, DateTimeOffset ExpiresAt);
