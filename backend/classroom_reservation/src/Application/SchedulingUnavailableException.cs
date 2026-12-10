namespace ClassroomReservation.Application;

public sealed class SchedulingUnavailableException(Exception? cause = null) : Exception("Scheduling is unavailable.", cause);
