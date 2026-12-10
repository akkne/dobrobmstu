namespace AiContext.Events;

public interface IEventSink
{
    Task StoreAsync(Delivery delivery, CancellationToken ct);
}
