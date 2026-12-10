using Scheduling.Domain;

namespace Scheduling.Application;

public sealed record Actor(Guid Id, string Role)
{
    public bool IsAdmin => Role == "admin";

    public void RequireAdmin()
    {
        if (!IsAdmin) throw Fault.Forbidden();
    }

    public void RequireTeacher(bool includeAdmin = false)
    {
        if (Role != "teacher" && !(includeAdmin && IsAdmin)) throw Fault.Forbidden();
    }
}
