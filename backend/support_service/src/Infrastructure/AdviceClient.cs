using System.Text.Json;
using Microsoft.Extensions.Options;
using SupportService.Application;
using SupportService.Domain;

namespace SupportService.Infrastructure;

internal sealed class AdviceClient(HttpClient client, IOptions<SupportOptions> options) : IAdviceClient
{
    public async Task<Advice?> GetAsync(string service, string description, CancellationToken ct)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/internal/v1/support/advice");
            request.Headers.Add("X-Support-Key", options.Value.AiKey);
            request.Content = JsonContent.Create(new { service, description });
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode) return null;
            var advice = await response.Content.ReadFromJsonAsync<Advice>(ct);
            return advice is not null && ValidText(advice.TextRu) && ValidText(advice.TextEn) &&
                (advice.DocumentId is null && advice.DocumentVersion is null && advice.TitleRu is null && advice.TitleEn is null ||
                 advice.DocumentId is { Length: > 0 and <= 80 } && advice.DocumentVersion is { Length: > 0 and <= 40 } &&
                 advice.TitleRu is { Length: > 0 and <= 160 } && advice.TitleEn is { Length: > 0 and <= 160 })
                ? advice : null;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return null;
        }
    }

    private static bool ValidText(string? value) =>
        !string.IsNullOrWhiteSpace(value) && value.Length <= 2000 && !value.Contains('\0');
}
