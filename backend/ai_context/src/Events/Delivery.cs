namespace AiContext.Events;

public sealed record Delivery(string Topic, int Partition, long Offset, byte[]? Key, byte[]? Value);
