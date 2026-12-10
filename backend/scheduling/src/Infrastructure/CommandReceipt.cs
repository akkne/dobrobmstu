namespace Scheduling.Infrastructure;

public sealed class CommandReceipt
{
    public Guid Actor { get; set; }
    public required string Key { get; set; }
    public required string Fingerprint { get; set; }
    public required string Json { get; set; }
    public int Status { get; set; }
    public bool IsError { get; set; }
}
