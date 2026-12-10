using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Sso.Application;
using Sso.Http;
using Sso.Infrastructure;

namespace Sso.Configuration;

internal static class ServiceRegistration
{
    internal static void AddSso(this WebApplicationBuilder builder)
    {
        var services = builder.Services;
        var config = builder.Configuration;
        services.AddOptions<DatabaseOptions>()
            .Configure(options =>
            {
                options.ConnectionString = config.GetConnectionString(DatabaseOptions.ConnectionName);
                if (options.ConnectionString is null)
                    config.Bind(options);
            })
            .Validate(options => options.IsValid(), "Configure the SSO database connection or all SSO_DB_* settings.")
            .ValidateOnStart();
        services.AddDbContext<IdentityDatabase>((provider, options) => options.UseNpgsql(
            provider.GetRequiredService<IOptions<DatabaseOptions>>().Value.GetConnectionString()));
        services.AddOptions<MailOptions>()
            .Bind(config)
            .ValidateOnStart();
        services.AddSingleton(provider => new MailSettings(provider.GetRequiredService<IOptions<MailOptions>>().Value.Enabled));
        services.AddOptions<AdminOptions>().Bind(config);
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<ITokens, Tokens>();
        services.AddSingleton<IPasswords, Passwords>();
        services.AddOptions<StudyGroupCatalogOptions>().Bind(config.GetSection("StudyGroupCatalog"))
            .Validate(options => options.IsValid(), "Set StudyGroupCatalog__BaseUrl to an HTTP(S) origin.")
            .ValidateOnStart();
        services.AddHttpClient<IStudyGroupCatalog, StudyGroupCatalogClient>((provider, client) =>
        {
            var options = provider.GetRequiredService<IOptions<StudyGroupCatalogOptions>>().Value;
            if (options.BaseUrl.Length != 0) client.BaseAddress = new Uri(options.BaseUrl);
            client.Timeout = TimeSpan.FromSeconds(4);
            client.MaxResponseContentBufferSize = 4096;
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddScoped<IAccounts, AccountStore>();
        services.AddScoped<IPaymentMail, MockPaymentService>();
        services.AddScoped<IAccountService, AccountService>();
        services.AddScoped<IAccountRecovery, AccountRecovery>();
        services.AddScoped<ISessionService, SessionService>();
        services.AddScoped<ITransaction, Transaction>();
        services.AddScoped<IReadinessCheck, DatabaseReadinessCheck>();
        services.AddScoped<Caller>();
        services.AddDataProtection();
        services.AddOptions<TelegramOptions>().Bind(config.GetSection("Telegram"))
            .Validate(options => options.IsValid(), "Configure Telegram:BotName and Telegram:ServiceKey together.")
            .ValidateOnStart();
        services.AddScoped<ITelegramLinks, TelegramLinkStore>();
        services.AddScoped<TelegramLinks>();
    }
}
