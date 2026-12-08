using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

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
                       [RespuestaSoporte], [CreadoPor], [FechaCreacion], [FechaRespuesta],
                       [Folio], [Tipo], [Modulo], [Prioridad], [EvidenciaUrl],
                       [UsuarioNombre], [UsuarioRol], [FechaVista], [VistoPorNombre],
                       [Dictamen], [RespuestaEvaluacion], [EvaluadoPorNombre], [FechaEvaluacion],
                       [SincronizadoHub]
                FROM [admin].[TicketsSoporte]
                ORDER BY [FechaCreacion] DESC, [Id] DESC;
                """;

            var tickets = new List<TicketSoporteDto>();
            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                int id = r.GetInt32(0);
                string creadoPor = r.GetString(6);
                tickets.Add(new TicketSoporteDto(
                    id,
                    r.GetString(1),
                    r.GetString(2),
                    r.IsDBNull(3) ? null : r.GetInt32(3),
                    r.GetString(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    creadoPor,
                    r.GetDateTime(7),
                    r.IsDBNull(8) ? null : r.GetDateTime(8),
                    r.IsDBNull(9) ? $"INC-{id}" : r.GetString(9),
                    r.IsDBNull(10) ? "Error" : r.GetString(10),
                    r.IsDBNull(11) ? "Caja POS" : r.GetString(11),
                    r.IsDBNull(12) ? "Media" : r.GetString(12),
                    r.IsDBNull(13) ? null : r.GetString(13),
                    r.IsDBNull(14) ? creadoPor : r.GetString(14),
                    r.IsDBNull(15) ? null : r.GetString(15),
                    r.IsDBNull(16) ? null : r.GetDateTime(16),
                    r.IsDBNull(17) ? null : r.GetString(17),
                    r.IsDBNull(18) ? null : r.GetString(18),
                    r.IsDBNull(19) ? (r.IsDBNull(5) ? null : r.GetString(5)) : r.GetString(19),
                    r.IsDBNull(20) ? null : r.GetString(20),
                    r.IsDBNull(21) ? (r.IsDBNull(8) ? null : r.GetDateTime(8)) : r.GetDateTime(21),
                    !r.IsDBNull(22) && r.GetBoolean(22)));
            }

            return Results.Ok(tickets);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/tickets", async (
            CreateTicketSoporteRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            HubNegocioSyncService hubSync,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Titulo) || string.IsNullOrWhiteSpace(req.Descripcion))
            {
                return Results.BadRequest(new { message = "Título y descripción son obligatorios." });
            }

            string creadoPor = user.FindFirstValue(ClaimTypes.Name) ?? "Administrador";
            string usuarioRol = user.FindFirstValue(ClaimTypes.Role) ?? "Administrador";
            string tipo = string.IsNullOrWhiteSpace(req.Tipo) ? "Error" : req.Tipo.Trim();
            string modulo = string.IsNullOrWhiteSpace(req.Modulo) ? "Caja POS" : req.Modulo.Trim();
            string prioridad = string.IsNullOrWhiteSpace(req.Prioridad) ? "Media" : req.Prioridad.Trim();
            string? evidencia = string.IsNullOrWhiteSpace(req.EvidenciaUrl) ? null : req.EvidenciaUrl.Trim();

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string countSql = "SELECT COUNT(1) FROM [admin].[TicketsSoporte] WHERE CAST([FechaCreacion] AS DATE) = CAST(SYSDATETIME() AS DATE);";
            await using var countCmd = new SqlCommand(countSql, conn);
            int hoyCount = Convert.ToInt32(await countCmd.ExecuteScalarAsync(ct));
            string folio = $"INC-{DateTime.Now:yyMMdd}-{(hoyCount + 1):D3}";

            const string sql = """
                INSERT INTO [admin].[TicketsSoporte]
                    ([Titulo], [Descripcion], [FolioRelacionado], [Estado], [CreadoPor],
                     [Folio], [Tipo], [Modulo], [Prioridad], [EvidenciaUrl], [UsuarioNombre], [UsuarioRol], [SincronizadoHub])
                OUTPUT INSERTED.[Id], INSERTED.[FechaCreacion]
                VALUES
                    (@Titulo, @Descripcion, @FolioRelacionado, N'Pendiente', @CreadoPor,
                     @Folio, @Tipo, @Modulo, @Prioridad, @EvidenciaUrl, @UsuarioNombre, @UsuarioRol, 0);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Titulo", req.Titulo.Trim());
            cmd.Parameters.AddWithValue("@Descripcion", req.Descripcion.Trim());
            cmd.Parameters.AddWithValue("@FolioRelacionado", (object?)req.FolioRelacionado ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@CreadoPor", creadoPor);
            cmd.Parameters.AddWithValue("@Folio", folio);
            cmd.Parameters.AddWithValue("@Tipo", tipo);
            cmd.Parameters.AddWithValue("@Modulo", modulo);
            cmd.Parameters.AddWithValue("@Prioridad", prioridad);
            cmd.Parameters.AddWithValue("@EvidenciaUrl", (object?)evidencia ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@UsuarioNombre", creadoPor);
            cmd.Parameters.AddWithValue("@UsuarioRol", usuarioRol);

            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            await r.ReadAsync(ct);
            int id = r.GetInt32(0);
            DateTime fecha = r.GetDateTime(1);

            _ = Task.Run(() => hubSync.PushTicketByIdAsync(id, CancellationToken.None));

            return Results.Created($"/api/soporte/tickets/{id}", new TicketSoporteDto(
                id,
                req.Titulo.Trim(),
                req.Descripcion.Trim(),
                req.FolioRelacionado,
                "Pendiente",
                null,
                creadoPor,
                fecha,
                null,
                folio,
                tipo,
                modulo,
                prioridad,
                evidencia,
                creadoPor,
                usuarioRol));
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/tickets/{id:int}/marcar-vista", async (
            int id,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            HubNegocioSyncService hubSync,
            CancellationToken ct) =>
        {
            string rol = user.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
            if (!string.Equals(rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            {
                return Results.Ok(new { updated = false });
            }

            string vistoPor = user.FindFirstValue(ClaimTypes.Name) ?? "SuperAdmin";

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                UPDATE [admin].[TicketsSoporte]
                SET [FechaVista] = COALESCE([FechaVista], SYSDATETIME()),
                    [VistoPorNombre] = COALESCE([VistoPorNombre], @VistoPor),
                    [Estado] = CASE WHEN [Estado] IN (N'Pendiente', N'Abierto') THEN N'Vista' ELSE [Estado] END
                OUTPUT INSERTED.[Folio], INSERTED.[Estado], INSERTED.[VistoPorNombre], INSERTED.[FechaVista]
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@VistoPor", vistoPor);

            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return Results.NotFound();

            string? folio = r.IsDBNull(0) ? null : r.GetString(0);
            string estado = r.GetString(1);
            string? vistoNombre = r.IsDBNull(2) ? vistoPor : r.GetString(2);
            DateTime? fechaVista = r.IsDBNull(3) ? null : r.GetDateTime(3);

            _ = Task.Run(() => hubSync.PushTicketStatusAsync(
                folio, id, estado, null, null, vistoNombre, fechaVista, null, null, CancellationToken.None));

            return Results.Ok(new { id, estado, vistoPorNombre = vistoNombre, fechaVista });
        })
        .RequireAuthorization("PosAccess");

        group.MapPatch("/tickets/{id:int}/responder", async (
            int id,
            ResponderTicketRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            HubNegocioSyncService hubSync,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.RespuestaSoporte))
            {
                return Results.BadRequest(new { message = "La respuesta técnica es obligatoria." });
            }

            string evaluador = user.FindFirstValue(ClaimTypes.Name) ?? "SuperAdmin";
            string dictamen = string.IsNullOrWhiteSpace(req.Dictamen) ? "Aprobada" : req.Dictamen.Trim();
            string estado = string.IsNullOrWhiteSpace(req.Estado) ? "Evaluada" : req.Estado.Trim();

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                UPDATE [admin].[TicketsSoporte]
                SET [RespuestaSoporte] = @Respuesta,
                    [RespuestaEvaluacion] = @Respuesta,
                    [Dictamen] = @Dictamen,
                    [Estado] = @Estado,
                    [EvaluadoPorNombre] = @Evaluador,
                    [FechaRespuesta] = SYSDATETIME(),
                    [FechaEvaluacion] = SYSDATETIME(),
                    [FechaVista] = COALESCE([FechaVista], SYSDATETIME()),
                    [VistoPorNombre] = COALESCE([VistoPorNombre], @Evaluador)
                OUTPUT INSERTED.[Folio], INSERTED.[FechaVista], INSERTED.[FechaEvaluacion]
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Respuesta", req.RespuestaSoporte.Trim());
            cmd.Parameters.AddWithValue("@Dictamen", dictamen);
            cmd.Parameters.AddWithValue("@Estado", estado);
            cmd.Parameters.AddWithValue("@Evaluador", evaluador);

            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return Results.NotFound();

            string? folio = r.IsDBNull(0) ? null : r.GetString(0);
            DateTime? fechaVista = r.IsDBNull(1) ? null : r.GetDateTime(1);
            DateTime? fechaEval = r.IsDBNull(2) ? null : r.GetDateTime(2);

            _ = Task.Run(() => hubSync.PushTicketStatusAsync(
                folio, id, estado, dictamen, req.RespuestaSoporte.Trim(), evaluador, fechaVista, evaluador, fechaEval, CancellationToken.None));

            return Results.Ok(new
            {
                id,
                folio,
                estado,
                dictamen,
                evaluadoPorNombre = evaluador,
                fechaEvaluacion = fechaEval,
                updated = true
            });
        })
        .RequireAuthorization("AdminAccess");

        group.MapPost("/sincronizar-hub", async (HubNegocioSyncService hubSync, CancellationToken ct) =>
        {
            HubSyncSummary summary = await hubSync.SyncNowAsync(ct);
            return Results.Ok(summary);
        })
        .RequireAuthorization("AdminAccess");

        return app;
    }
}
