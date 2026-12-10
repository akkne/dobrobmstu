namespace Routing.Application;

internal sealed record Changes<TRow, TKey>(TRow[]? Upsert, TKey[]? Remove);
