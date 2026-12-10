namespace Integrations.Application.Abstractions;

public interface IMasterKeyProvider
{
    string ActiveKeyId { get; }

    ReadOnlyMemory<byte> GetKey(string id);
}
