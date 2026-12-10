namespace AcademicDirectory.Application;

public sealed record Actor(Guid Id, string Role)
{
    public bool IsAdmin => Role == "admin";
}
