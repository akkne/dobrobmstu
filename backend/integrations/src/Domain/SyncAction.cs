namespace Integrations.Domain;

internal enum SyncAction
{
    None,
    Import,
    Export,
    ImportWithBackup,
    ExportWithBackup,
    Merge,
    Conflict
}
