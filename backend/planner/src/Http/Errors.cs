using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace PersonalPlanner;

public static class Errors
{
    public static void UsePlannerErrors(this WebApplication app)
    {
        app.Use(async (http, next) =>
        {
            try { await next(); }
            catch (Exception ex) when (ex is PlannerError or BadHttpRequestException or JsonException or NpgsqlException or DbUpdateException)
            {
                var error = ex switch
                {
                    PlannerError domain => domain,
                    DbUpdateConcurrencyException => PlannerError.Stale(),
                    DbUpdateException or NpgsqlException => new PlannerError(503, "database_unavailable", "Planner database unavailable.", "База планировщика недоступна."),
                    _ => PlannerError.Invalid("request")
                };
                var english = http.Request.Headers.AcceptLanguage.ToString().StartsWith("en", StringComparison.OrdinalIgnoreCase);
                app.Logger.LogInformation("Planner request {RequestId} returned {Code}", http.TraceIdentifier, error.Code);
                http.Response.StatusCode = error.Status;
                await http.Response.WriteAsJsonAsync(new
                {
                    code = error.Code,
                    message = english ? error.Message : error.Russian,
                    requestId = http.TraceIdentifier,
                    fields = error.Details
                }, http.RequestAborted);
            }
        });
    }
}
