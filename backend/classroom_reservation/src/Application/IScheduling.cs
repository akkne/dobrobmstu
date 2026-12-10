namespace ClassroomReservation.Application;

public interface IScheduling
{
    Task<bool> IsReadyAsync(CancellationToken ct);
    Task<SchedulingResult> FindRoomsAsync(string query, SessionHeaders session, CancellationToken ct);
    Task<SchedulingResult> RoomScheduleAsync(string roomId, string query, SessionHeaders session, CancellationToken ct);
    Task<SchedulingResult> ReserveAsync(ReservationInput input, string key, SessionHeaders session, CancellationToken ct);
}
