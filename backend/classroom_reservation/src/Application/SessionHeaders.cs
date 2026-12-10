namespace ClassroomReservation.Application;

public sealed record SessionHeaders(string? Authorization, string? SsoCookie, string Language);
