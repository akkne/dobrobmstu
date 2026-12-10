using SupportService.Domain;

namespace SupportService.Application;

internal interface IAdviceClient
{
    Task<Advice?> GetAsync(string service, string description, CancellationToken ct);
}
