namespace Integrations.Infrastructure.Providers.Apple;

internal sealed record IcsEventBlock(int Start, int End, IReadOnlyList<IcsProperty> Properties)
{
    internal IcsProperty? Find(string key) => Properties.FirstOrDefault(property => property.Name == key);
}
