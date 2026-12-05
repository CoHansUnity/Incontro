using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Endpoints;

public static class SoporteEndpoints
{
    public static IEndpointRouteBuilder MapSoporteEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/soporte").WithTags("Soporte");

        group.MapGet("/tickets", async (SqlConnectionFactory dbFactory, CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Titulo], [Descripcion], [FolioRelacionado], [Estado],
                       [RespuestaSoporte], [CreadoPor], [FechaCreacion], [FechaRespuesta]
                FROM [admin].[TicketsSoporte]
                ORDER BY [FechaCreacion] DESC, [Id] DESC;
                """;

            var tickets = new List<TicketSoporteDto>();
            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                tickets.Add(new TicketSoporteDto(
                    r.GetInt32(0),
                    r.GetString(1),
                    r.GetString(2),
                    r.IsDBNull(3) ? null : r.GetInt32(3),
                    r.GetString(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.GetString(6),
                    r.GetDateTime(7),
                    r.IsDBNull(8) ? null : r.GetDateTime(8)));
            }

            return Results.Ok(tickets);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/tickets", async (
            CreateTicketSoporteRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Titulo) || string.IsNullOrWhiteSpace(req.Descripcion))
            {
                return Results.BadRequest(new { message = "Título y descripción son obligatorios." });
            }

            string creadoPor = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                INSERT INTO [admin].[TicketsSoporte] ([Titulo], [Descripcion], [FolioRelacionado], [CreadoPor])
                OUTPUT INSERTED.[Id], INSERTED.[FechaCreacion]
                VALUES (@Titulo, @Descripcion, @FolioRelacionado, @CreadoPor);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Titulo", req.Titulo.Trim());
            cmd.Parameters.AddWithValue("@Descripcion", req.Descripcion.Trim());
            cmd.Parameters.AddWithValue("@FolioRelacionado", (object?)req.FolioRelacionado ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@CreadoPor", creadoPor);

            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            await r.ReadAsync(ct);
            int id = r.GetInt32(0);
            DateTime fecha = r.GetDateTime(1);

            return Results.Created($"/api/soporte/tickets/{id}", new TicketSoporteDto(
                id,
                req.Titulo.Trim(),
                req.Descripcion.Trim(),
                req.FolioRelacionado,
                "Abierto",
                null,
                creadoPor,
                fecha,
                null));
        })
        .RequireAuthorization("PosAccess");

        group.MapPatch("/tickets/{id:int}/responder", async (
            int id,
            ResponderTicketRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.RespuestaSoporte))
            {
                return Results.BadRequest(new { message = "La respuesta técnica es obligatoria." });
            }

            string estado = req.Estado is "EnRevision" or "Resuelto" ? req.Estado : "Resuelto";

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                UPDATE [admin].[TicketsSoporte]
                SET [RespuestaSoporte] = @Respuesta,
                    [Estado] = @Estado,
                    [FechaRespuesta] = SYSDATETIME()
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Respuesta", req.RespuestaSoporte.Trim());
            cmd.Parameters.AddWithValue("@Estado", estado);

            int rows = await cmd.ExecuteNonQueryAsync(ct);
            return rows > 0 ? Results.Ok(new { id, estado, updated = true }) : Results.NotFound();
        })
        .RequireAuthorization("AdminAccess");

        return app;
    }
}
