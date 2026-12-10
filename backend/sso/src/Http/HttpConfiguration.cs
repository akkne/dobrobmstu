using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Sso.Domain;

namespace Sso.Http;

internal static class HttpConfiguration
{
    internal const string PublicPolicy = "public";
    private const int MaximumBodyBytes = 16_384;
    private const int RequestsPerMinute = 60;

    internal static void ConfigureSsoHttp(this WebApplicationBuilder builder)
    {
        builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = MaximumBodyBytes);
        builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
        builder.Services.ConfigureHttpJsonOptions(options =>
        {
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<Role>(JsonNamingPolicy.CamelCase, allowIntegerValues: false));
            options.SerializerOptions.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow;
        });
        builder.Services.AddRateLimiter(options =>
        {
            options.AddPolicy(PublicPolicy, http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "local",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = RequestsPerMinute, Window = TimeSpan.FromMinutes(1) }));
            options.OnRejected = async (rejection, _) =>
                await Errors.WriteAsync(rejection.HttpContext, StatusCodes.Status429TooManyRequests, ErrorCodes.RateLimited, "Повторите запрос через минуту.", "Try again in one minute.");
        });
    }
}
