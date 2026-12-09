namespace Integrations.Domain;

public enum ConflictPolicy
{
    ExternalWinsWithBackup,
    FieldMerge,
    InternalWins,
    ExternalWins,
    Manual
}
