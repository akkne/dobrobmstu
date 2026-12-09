namespace AcademicDirectory.Application;

public sealed record TransferInput(string StudentProfileId, string FromGroupId, string ToGroupId, DateOnly EffectiveOn);
