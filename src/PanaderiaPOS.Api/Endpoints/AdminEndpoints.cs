using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Endpoints;

public static class AdminEndpoints
{
    private static readonly HashSet<string> ValidTipos = new(StringComparer.OrdinalIgnoreCase)
    {
        "Bono", "HoraExtra", "PagoSocio", "Otro"
    };

    public static IEndpointRouteBuilder MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/admin")
            .RequireAuthorization("AdminAccess")
            .WithTags("Admin");

        group.MapGet("/status", (ClaimsPrincipal user) => Results.Ok(new
        {
            schema = "admin",
            operatorName = user.FindFirstValue(ClaimTypes.Name),
            role = user.FindFirstValue(ClaimTypes.Role),
            message = "Acceso Maestro autorizado al esquema admin."
        }));

        group.MapGet("/movimientos", async (
            DateOnly? desde,
            DateOnly? hasta,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            DateOnly d1 = desde ?? DateOnly.FromDateTime(DateTime.Today.AddDays(-30));
            DateOnly d2 = hasta ?? DateOnly.FromDateTime(DateTime.Today);

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Concepto], [Tipo], [Monto], [Beneficiario], [FechaHora], [Notas]
                FROM [admin].[MovimientosInternos]
                WHERE CAST([FechaHora] AS DATE) BETWEEN @Desde AND @Hasta
                ORDER BY [FechaHora] DESC, [Id] DESC;
                """;

            var movimientos = new List<MovimientoInternoDto>();
            await using (var cmd = new SqlCommand(sql, conn))
            {
                cmd.Parameters.AddWithValue("@Desde", d1.ToDateTime(TimeOnly.MinValue));
                cmd.Parameters.AddWithValue("@Hasta", d2.ToDateTime(TimeOnly.MinValue));
                await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
                while (await r.ReadAsync(ct))
                {
                    movimientos.Add(new MovimientoInternoDto(
                        r.GetInt32(0),
                        r.GetString(1),
                        r.GetString(2),
                        r.GetDecimal(3),
                        r.GetString(4),
                        r.GetDateTime(5),
                        r.IsDBNull(6) ? null : r.GetString(6)));
                }
            }

            var totales = movimientos
                .GroupBy(m => m.Tipo)
                .Select(g => new MovimientoTipoTotalDto(g.Key, g.Sum(x => x.Monto)))
                .OrderBy(t => t.Tipo)
                .ToList();

            return Results.Ok(new MovimientoResumenResponse(movimientos, totales));
        });

        group.MapPost("/movimientos", async (
            CreateMovimientoRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Concepto) ||
                string.IsNullOrWhiteSpace(req.Beneficiario) ||
                req.Monto < 0 ||
                !ValidTipos.Contains(req.Tipo))
            {
                return Results.BadRequest(new { message = "Concepto, Beneficiario, Monto >= 0 y Tipo válido (Bono, HoraExtra, PagoSocio, Otro) son obligatorios." });
            }

            string normalizedTipo = ValidTipos.First(t => string.Equals(t, req.Tipo, StringComparison.OrdinalIgnoreCase));

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                INSERT INTO [admin].[MovimientosInternos] ([Concepto], [Tipo], [Monto], [Beneficiario], [Notas])
                OUTPUT INSERTED.[Id], INSERTED.[FechaHora]
                VALUES (@Concepto, @Tipo, @Monto, @Beneficiario, @Notas);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Concepto", req.Concepto.Trim());
            cmd.Parameters.AddWithValue("@Tipo", normalizedTipo);
            cmd.Parameters.AddWithValue("@Monto", req.Monto);
            cmd.Parameters.AddWithValue("@Beneficiario", req.Beneficiario.Trim());
            cmd.Parameters.AddWithValue("@Notas", (object?)req.Notas?.Trim() ?? DBNull.Value);

            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            await r.ReadAsync(ct);

            var created = new MovimientoInternoDto(
                r.GetInt32(0),
                req.Concepto.Trim(),
                normalizedTipo,
                req.Monto,
                req.Beneficiario.Trim(),
                r.GetDateTime(1),
                req.Notas?.Trim());

            return Results.Created($"/api/admin/movimientos/{created.Id}", created);
        });

        return app;
    }
}
