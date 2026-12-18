using System.Net.NetworkInformation;
using System.Net.Sockets;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Endpoints;

public static class HealthEndpoints
{
    private static string ResolveNodeName(IConfiguration config)
    {
        string? envNode = Environment.GetEnvironmentVariable("INCONTRO_NODE_NAME");
        if (string.IsNullOrWhiteSpace(envNode))
        {
            envNode = Environment.GetEnvironmentVariable("POS__NodeName");
        }
        if (!string.IsNullOrWhiteSpace(envNode) &&
            !envNode.Contains("Servidor Local", StringComparison.OrdinalIgnoreCase) &&
            !envNode.Contains("NODO-LOCAL", StringComparison.OrdinalIgnoreCase))
        {
            return envNode.Trim();
        }

        string? cfgNode = config["NodeName"];
        if (!string.IsNullOrWhiteSpace(cfgNode) &&
            !cfgNode.Contains("Servidor Local", StringComparison.OrdinalIgnoreCase) &&
            !cfgNode.Contains("NODO-LOCAL", StringComparison.OrdinalIgnoreCase))
        {
            return cfgNode.Trim();
        }

        try
        {
            var ipv4s = NetworkInterface.GetAllNetworkInterfaces()
                .SelectMany(ni => ni.GetIPProperties().UnicastAddresses)
                .Where(ua => ua.Address.AddressFamily == AddressFamily.InterNetwork)
                .Select(ua => ua.Address.ToString())
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (ipv4s.Contains("100.127.7.44") ||
                string.Equals(Environment.MachineName, "WIN-BLRTHT848G5", StringComparison.OrdinalIgnoreCase))
            {
                return "NODO-A (Principal)";
            }

            if (ipv4s.Contains("100.89.70.21"))
            {
                return "NODO-B (Respaldo)";
            }
        }
        catch
        {
            // Ignore network enumeration error and fall through to machine name / default
        }

        if (string.Equals(Environment.MachineName, "WIN-BLRTHT848G5", StringComparison.OrdinalIgnoreCase))
        {
            return "NODO-A (Principal)";
        }

        return "NODO-A (Principal)";
    }

    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/health", async (
            SqlConnectionFactory dbFactory,
            IConfiguration config,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT
                    DB_NAME() AS DbName,
                    CAST(ISNULL((SELECT SUM(CAST(size AS BIGINT)) * 8.0 / 1024.0 FROM sys.database_files), 0) AS DECIMAL(10, 2)) AS DbSizeMb,
                    (SELECT COUNT(*) FROM [pos].[Folios]) AS TotalFolios;
                """;

            string? dbName = null;
            decimal dbSizeMb = 0m;
            int totalFolios = 0;

            await using (var cmd = new SqlCommand(sql, conn))
            await using (SqlDataReader reader = await cmd.ExecuteReaderAsync(ct))
            {
                if (await reader.ReadAsync(ct))
                {
                    dbName = reader.IsDBNull(0) ? null : reader.GetString(0);
                    dbSizeMb = reader.IsDBNull(1) ? 0m : reader.GetDecimal(1);
                    totalFolios = reader.IsDBNull(2) ? 0 : reader.GetInt32(2);
                }
            }

            const decimal dbMaxMb = 10240m;
            decimal dbUsagePercent = Math.Round((dbSizeMb / dbMaxMb) * 100m, 2);

            double diskFreeGb = 0;
            try
            {
                string root = Path.GetPathRoot(AppContext.BaseDirectory) ?? "C:\\";
                var drive = new DriveInfo(root);
                diskFreeGb = Math.Round(drive.AvailableFreeSpace / (1024.0 * 1024.0 * 1024.0), 2);
            }
            catch
            {
                diskFreeGb = 0;
            }

            DateTime utcNow = DateTime.UtcNow;
            string clientResetEpoch = config["ClientResetEpoch"]?.Trim() ?? string.Empty;
            return Results.Ok(new
            {
                status = "ok",
                node = ResolveNodeName(config),
                database = dbName,
                dbSizeMb,
                dbMaxMb,
                dbUsagePercent,
                diskFreeGb,
                totalFolios,
                clientResetEpoch,
                utc = utcNow,
                timestampUtc = utcNow
            });
        })
        .AllowAnonymous()
        .WithTags("Health");

        return app;
    }
}
