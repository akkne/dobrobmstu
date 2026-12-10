namespace News.Http;

internal sealed class UploadSlots : IDisposable
{
    private readonly SemaphoreSlim _slots = new(2);
    internal bool TryAcquire() => _slots.Wait(0);
    internal void Release() => _slots.Release();
    public void Dispose() => _slots.Dispose();
}
