using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Sso.Application;
using Sso.Domain;
using Sso.Http;
using Sso.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 16_384);
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<Role>(JsonNamingPolicy.CamelCase, allowIntegerValues: false));
    options.SerializerOptions.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow;
});
builder.Services.AddDbContext<IdentityDatabase>(options =>
    options.UseNpgsql(config.GetConnectionString("Sso") ?? new NpgsqlConnectionStringBuilder
    {
        Host = config["SSO_DB_HOST"] ?? "localhost",
        Port = config.GetValue("SSO_DB_PORT", 5432),
        Database = config["SSO_DB_NAME"] ?? "sso",
        Username = config["SSO_DB_USER"] ?? "sso",
        Password = config["SSO_DB_PASSWORD"]
    }.ConnectionString));
builder.Services.AddSingleton(new MailSettings(config.GetValue("SSO_EMAIL_ENABLED", false)));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IPasswords, Passwords>();
builder.Services.AddScoped<IAccounts, AccountStore>();
builder.Services.AddScoped<IPaymentMail, MockPaymentService>();
builder.Services.AddScoped<AccountService>();
builder.Services.AddScoped<Transaction>();
builder.Services.AddScoped<Caller>();
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy("public", http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) }));
    options.OnRejected = async (rejection, _) =>
        await Errors.WriteAsync(rejection.HttpContext, 429, "rate_limited", "Повторите запрос через минуту.", "Try again in one minute.");
});

var app = builder.Build();
if (args is ["migrate"] or ["create-admin"])
{
    await using var scope = app.Services.CreateAsyncScope();
    var services = scope.ServiceProvider;
    if (args[0] == "migrate")
        await services.GetRequiredService<IdentityDatabase>().Database.MigrateAsync();
    else
    {
        var service = services.GetRequiredService<AccountService>();
        await services.GetRequiredService<Transaction>().RunAsync(() => Task.FromResult(
            service.Register(config["SSO_ADMIN_EMAIL"], config["SSO_ADMIN_NAME"] ?? "Administrator",
                config["SSO_ADMIN_PASSWORD"], Role.Admin)), CancellationToken.None);
    }
    return;
}

app.Use(Errors.HandleAsync);
app.UseRateLimiter();
app.MapGet("/health/ready", async (IdentityDatabase db, CancellationToken ct) =>
{
    await db.Accounts.Select(a => a.Id).Take(1).ToListAsync(ct);
    return Results.Ok(new { status = "ready" });
});
app.MapSso();
await app.RunAsync();

public partial class Program;
