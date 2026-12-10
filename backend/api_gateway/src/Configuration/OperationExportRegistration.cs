using ApiGateway.Operations;
using OpenTelemetry.Exporter;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;

namespace ApiGateway.Configuration;

internal static class OperationExportRegistration
{
    internal static void AddOperationExport(this WebApplicationBuilder builder)
    {
        if (!builder.Configuration.GetValue<bool>("Telemetry:Enabled")) return;

        var metricsEndpoint = new Uri(builder.Configuration["Telemetry:MetricsEndpoint"]!);
        var logsEndpoint = new Uri(builder.Configuration["Telemetry:LogsEndpoint"]!);
        builder.Services.AddSingleton<OperationExport>();
        builder.Services.AddOpenTelemetry()
            .ConfigureResource(resource => resource.AddService("api-gateway"))
            .WithMetrics(metrics => metrics.AddMeter(OperationExport.MeterName)
                .AddView(OperationExport.DurationName, new ExplicitBucketHistogramConfiguration
                {
                    Boundaries = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 15, 60, 300]
                })
                .AddOtlpExporter(options =>
                {
                    options.Protocol = OtlpExportProtocol.HttpProtobuf;
                    options.Endpoint = metricsEndpoint;
                }));

        builder.Logging.AddFilter<OpenTelemetryLoggerProvider>((category, level) =>
            category == typeof(OperationExport).FullName && level >= LogLevel.Information);
        builder.Logging.AddOpenTelemetry(logs =>
        {
            logs.SetResourceBuilder(ResourceBuilder.CreateEmpty().AddService("api-gateway"));
            logs.IncludeFormattedMessage = true;
            logs.AddOtlpExporter(options =>
            {
                options.Protocol = OtlpExportProtocol.HttpProtobuf;
                options.Endpoint = logsEndpoint;
            });
        });
    }
}
