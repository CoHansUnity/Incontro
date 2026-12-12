using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class ClientesEndpoints
{
    public static IEndpointRouteBuilder MapClientesEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/clientes").WithTags("Clientes");

        group.MapGet("/", async (
            string? q,
            bool? incluirInactivos,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            string search = (q ?? string.Empty).Trim();
            bool showInactive = incluirInactivos ?? false;

            const string sql = """
                SELECT c.[Id], c.[Nombre], c.[Telefono], c.[Direccion], c.[Notas],
                       c.[ReferenciasEntrega], c.[Email], c.[RFC], c.[Activo],
                       (
                           SELECT COUNT(1)
                           FROM [pos].[Folios] f
                           WHERE f.[Estado] <> N'Cancelada'
                             AND (f.[ClienteId] = c.[Id] OR (c.[Telefono] IS NOT NULL AND f.[ClienteTelefono] = c.[Telefono]))
                       ) AS PedidosCount,
                       c.[TipoCliente], c.[PorcentajeDescuento], c.[UsaPrecioEspecial], c.[CondicionPago], c.[EfectoFiscal]
                FROM [pos].[Clientes] c
                WHERE (@ShowInactive = 1 OR c.[Activo] = 1)
                  AND (
                      @Search = N''
                      OR c.[Nombre] LIKE N'%' + @Search + N'%'
                      OR ISNULL(c.[Telefono], N'') LIKE N'%' + @Search + N'%'
                  )
                ORDER BY c.[Activo] DESC, c.[Nombre];
                """;

            var list = new List<ClienteDto>();
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@ShowInactive", showInactive ? 1 : 0);
            cmd.Parameters.AddWithValue("@Search", search);

            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                list.Add(new ClienteDto(
                    r.GetInt32(0),
                    r.GetString(1),
                    r.IsDBNull(2) ? null : r.GetString(2),
                    r.IsDBNull(3) ? null : r.GetString(3),
                    r.IsDBNull(4) ? null : r.GetString(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.IsDBNull(6) ? null : r.GetString(6),
                    r.IsDBNull(7) ? null : r.GetString(7),
                    r.IsDBNull(8) || r.GetBoolean(8),
                    r.GetInt32(9),
                    r.IsDBNull(10) ? "General" : r.GetString(10),
                    r.IsDBNull(11) ? 0m : r.GetDecimal(11),
                    !r.IsDBNull(12) && r.GetBoolean(12),
                    r.IsDBNull(13) ? null : r.GetString(13),
                    !r.IsDBNull(14) && r.GetBoolean(14)));
            }

            return Results.Ok(list);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/", async (
            UpsertClienteRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
                return Results.BadRequest(new { message = "El nombre del cliente es obligatorio." });

            string? telefono = NullIfEmpty(req.Telefono);

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            if (telefono is not null)
            {
                const string dupSql = "SELECT COUNT(1) FROM [pos].[Clientes] WHERE [Telefono] = @Tel AND [Activo] = 1;";
                await using var dupCmd = new SqlCommand(dupSql, conn);
                dupCmd.Parameters.AddWithValue("@Tel", telefono);
                if (Convert.ToInt32(await dupCmd.ExecuteScalarAsync(ct)) > 0)
                {
                    return Results.Conflict(new { message = $"Ya existe un cliente activo con el teléfono '{telefono}'." });
                }
            }

            const string insertSql = """
                INSERT INTO [pos].[Clientes] ([Nombre], [Telefono], [Direccion], [Notas], [ReferenciasEntrega], [Email], [RFC], [Activo])
                OUTPUT INSERTED.[Id]
                VALUES (@Nombre, @Telefono, @Direccion, @Notas, @Referencias, @Email, @RFC, @Activo);
                """;

            await using var cmd = new SqlCommand(insertSql, conn);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Telefono", (object?)telefono ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Direccion", (object?)NullIfEmpty(req.Direccion) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Notas", (object?)NullIfEmpty(req.Notas) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Referencias", (object?)NullIfEmpty(req.ReferenciasEntrega) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Email", (object?)NullIfEmpty(req.Email) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@RFC", (object?)NullIfEmpty(req.Rfc) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Activo", req.Activo);

            int id = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            var created = new ClienteDto(
                id,
                req.Nombre.Trim(),
                telefono,
                NullIfEmpty(req.Direccion),
                NullIfEmpty(req.Notas),
                NullIfEmpty(req.ReferenciasEntrega),
                NullIfEmpty(req.Email),
                NullIfEmpty(req.Rfc),
                req.Activo,
                0);

            return Results.Created($"/api/clientes/{id}", created);
        })
        .RequireAuthorization("PosAccess");

        group.MapPut("/{id:int}", async (
            int id,
            UpsertClienteRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
                return Results.BadRequest(new { message = "El nombre del cliente es obligatorio." });

            string? telefono = NullIfEmpty(req.Telefono);

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            if (telefono is not null)
            {
                const string dupSql = "SELECT COUNT(1) FROM [pos].[Clientes] WHERE [Telefono] = @Tel AND [Activo] = 1 AND [Id] <> @Id;";
                await using var dupCmd = new SqlCommand(dupSql, conn);
                dupCmd.Parameters.AddWithValue("@Tel", telefono);
                dupCmd.Parameters.AddWithValue("@Id", id);
                if (Convert.ToInt32(await dupCmd.ExecuteScalarAsync(ct)) > 0)
                {
                    return Results.Conflict(new { message = $"Ya existe otro cliente activo con el teléfono '{telefono}'." });
                }
            }

            const string updSql = """
                UPDATE [pos].[Clientes]
                SET [Nombre] = @Nombre,
                    [Telefono] = @Telefono,
                    [Direccion] = @Direccion,
                    [Notas] = @Notas,
                    [ReferenciasEntrega] = @Referencias,
                    [Email] = @Email,
                    [RFC] = @RFC,
                    [Activo] = @Activo
                OUTPUT INSERTED.[TipoCliente], INSERTED.[PorcentajeDescuento], INSERTED.[UsaPrecioEspecial], INSERTED.[CondicionPago], INSERTED.[EfectoFiscal]
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(updSql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Telefono", (object?)telefono ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Direccion", (object?)NullIfEmpty(req.Direccion) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Notas", (object?)NullIfEmpty(req.Notas) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Referencias", (object?)NullIfEmpty(req.ReferenciasEntrega) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Email", (object?)NullIfEmpty(req.Email) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@RFC", (object?)NullIfEmpty(req.Rfc) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Activo", req.Activo);

            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return Results.NotFound(new { message = "Cliente no encontrado." });

            return Results.Ok(new ClienteDto(
                id,
                req.Nombre.Trim(),
                telefono,
                NullIfEmpty(req.Direccion),
                NullIfEmpty(req.Notas),
                NullIfEmpty(req.ReferenciasEntrega),
                NullIfEmpty(req.Email),
                NullIfEmpty(req.Rfc),
                req.Activo,
                0,
                r.IsDBNull(0) ? "General" : r.GetString(0),
                r.IsDBNull(1) ? 0m : r.GetDecimal(1),
                !r.IsDBNull(2) && r.GetBoolean(2),
                r.IsDBNull(3) ? null : r.GetString(3),
                !r.IsDBNull(4) && r.GetBoolean(4)));
        })
        .RequireAuthorization("AdminAccess");

        RouteGroupBuilder adminClients = app.MapGroup("/api/admin/clientes")
            .RequireAuthorization("AdminAccess")
            .WithTags("AdminClientes");

        adminClients.MapGet("/plantilla-excel", (ClienteExcelService excelService) =>
        {
            byte[] bytes = excelService.GenerateTemplate();
            return Results.File(
                bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "plantilla_clientes_incontro.xlsx");
        });

        adminClients.MapPost("/importar-excel", async (
            IFormFile archivo,
            ClienteExcelService excelService,
            CancellationToken ct) =>
        {
            if (archivo is null || archivo.Length == 0)
                return Results.BadRequest(new { message = "Debes seleccionar un archivo .xlsx válido." });

            if (!archivo.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
                return Results.BadRequest(new { message = "Solo se permiten archivos .xlsx." });

            await using Stream stream = archivo.OpenReadStream();
            return Results.Ok(await excelService.ImportExcelAsync(stream, ct));
        })
        .DisableAntiforgery();

        return app;
    }

    private static string? NullIfEmpty(string? val)
    {
        string trimmed = val?.Trim() ?? string.Empty;
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }
}
