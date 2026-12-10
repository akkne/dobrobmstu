namespace Scheduling.Application;

public sealed record RoomOccupancy(string Kind, DateTimeOffset StartsAt, DateTimeOffset EndsAt);
