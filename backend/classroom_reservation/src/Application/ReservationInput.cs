namespace ClassroomReservation.Application;

public sealed record ReservationInput(string? RoomId, string? StartsAt, string? EndsAt);
