using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Endpoints;

public static class HealthEndpoints
{
    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/health", async (
            SqlConnectionFactory dbFactory,
            IConfiguration config,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);
            await using var cmd = new SqlCommand("SELECT DB_NAME();", conn);
            string? dbName = (await cmd.ExecuteScalarAsync(ct))?.ToString();

            DateTime utcNow = DateTime.UtcNow;
            return Results.Ok(new
            {
                status = "ok",
                node = config["NodeName"] ?? "NODO-LOCAL",
                database = dbName,
                utc = utcNow,
                timestampUtc = utcNow
            });
        })
        .AllowAnonymous()
        .WithTags("Health");

        return app;
    }
}
