using System.Diagnostics;

namespace ApiGateway.Operations;

internal sealed class OperationsTelemetry(RequestDelegate next, OperationsMetrics metrics)
{
    private const string AnswerSourceHeader = "X-Portal-Answer-Source";

    public async Task InvokeAsync(HttpContext context)
    {
        var operation = OperationRoutes.Match(context.Request);
        if (operation is null)
        {
            await next(context);
            return;
        }

        string? source = null;
        if (operation == "assistant")
        {
            context.Response.OnStarting(() =>
            {
                if (context.Response.Headers.TryGetValue(AnswerSourceHeader, out var values))
                {
                    if (values.Count == 1 && values[0] is "with_source" or "without_source") source = values[0];
                    context.Response.Headers.Remove(AnswerSourceHeader);
                }
                return Task.CompletedTask;
            });
        }

        var started = Stopwatch.GetTimestamp();
        var completed = false;
        try
        {
            await next(context);
            completed = true;
        }
        finally
        {
            if (!context.RequestAborted.IsCancellationRequested)
                metrics.Record(operation, completed ? context.Response.StatusCode : 500, source,
                    Stopwatch.GetElapsedTime(started).TotalMilliseconds, context.TraceIdentifier);
        }
    }
}
