using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class CatalogoEndpoints
{
    public static IEndpointRouteBuilder MapCatalogoEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/catalogo").WithTags("Catalogo");

        group.MapGet("/plantilla-excel", (ExcelImportService excelService) =>
        {
            byte[] bytes = excelService.GenerateTemplate();
            return Results.File(
                bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "plantilla_catalogo_panaderia.xlsx");
        })
        .RequireAuthorization("AdminAccess");

        group.MapGet("/exportar-excel", async (ExcelImportService excelService, CancellationToken ct) =>
        {
            byte[] bytes = await excelService.ExportCatalogExcelAsync(ct);
            return Results.File(
                bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "catalogo_vigente_incontro.xlsx");
        })
        .RequireAuthorization("AdminAccess");

        group.MapPost("/importar-excel", async (
            IFormFile archivo,
            ClaimsPrincipal user,
            ExcelImportService excelService,
            CancellationToken ct) =>
        {
            if (archivo is null || archivo.Length == 0)
            {
                return Results.BadRequest(new { message = "Debes seleccionar un archivo .xlsx válido." });
            }

            if (!archivo.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
            {
                return Results.BadRequest(new { message = "Solo se permiten archivos con extensión .xlsx." });
            }

            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Maestro";
            await using Stream stream = archivo.OpenReadStream();
            ExcelImportSummary summary = await excelService.ImportExcelAsync(stream, operatorName, ct);
            return Results.Ok(summary);
        })
        .RequireAuthorization("AdminAccess")
        .DisableAntiforgery();

        group.MapGet("/sync", async (
            SqlConnectionFactory dbFactory,
            HttpContext httpContext,
            ClaimsPrincipal principal,
            LicenciaOfflineService licenciaService,
            CancellationToken ct) =>
        {
            string? terminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            int? userId = int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out int parsedId)
                ? parsedId
                : null;
            (bool leaseOk, string? leaseCode, string? leaseMsg, OfflineLeaseDto? offlineLease) =
                await licenciaService.IssueLeaseAsync(terminalToken, userId, ct);
            if (!leaseOk)
            {
                return Results.Json(
                    new { code = leaseCode, message = leaseMsg },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            var categorias = new List<CategoriaDto>();
            const string catSql = """
                SELECT [Id], [Nombre], [DestinoImpresion], [Activo], [Orden]
                FROM [pos].[Categorias]
                WHERE [Activo] = 1
                ORDER BY [Orden] ASC, [Nombre] ASC;
                """;
            await using (var cmd = new SqlCommand(catSql, conn))
            await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
            {
                while (await r.ReadAsync(ct))
                {
                    categorias.Add(new CategoriaDto(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetBoolean(3), r.GetInt32(4)));
                }
            }

            var productos = new List<ProductoDto>();
            const string prodSql = """
                SELECT p.[Id], p.[Codigo], p.[Nombre], p.[Precio], p.[CategoriaId],
                       c.[Nombre] AS CategoriaNombre, c.[DestinoImpresion], p.[EsPrecioAbierto], p.[Activo], p.[Icono]
                FROM [pos].[Productos] p
                INNER JOIN [pos].[Categorias] c ON c.[Id] = p.[CategoriaId]
                WHERE p.[Activo] = 1
                ORDER BY c.[Orden] ASC, c.[Nombre] ASC, p.[Nombre] ASC;
                """;
            await using (var cmd = new SqlCommand(prodSql, conn))
            await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
            {
                while (await r.ReadAsync(ct))
                {
                    productos.Add(new ProductoDto(
                        r.GetInt32(0),
                        r.GetString(1),
                        r.GetString(2),
                        r.GetDecimal(3),
                        r.GetInt32(4),
                        r.GetString(5),
                        r.GetString(6),
                        r.GetBoolean(7),
                        r.GetBoolean(8),
                        r.IsDBNull(9) ? null : r.GetString(9)));
                }
            }

            var clientes = new List<ClienteDto>();
            const string cliSql = """
                SELECT [Id], [Nombre], [Telefono], [Direccion], [Notas],
                       [ReferenciasEntrega], [Email], [RFC], [Activo],
                       [TipoCliente], [PorcentajeDescuento], [UsaPrecioEspecial], [CondicionPago], [EfectoFiscal]
                FROM [pos].[Clientes]
                WHERE [Activo] = 1
                ORDER BY [TipoCliente] DESC, [Nombre] ASC;
                """;
            await using (var cmd = new SqlCommand(cliSql, conn))
            await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
            {
                while (await r.ReadAsync(ct))
                {
                    clientes.Add(new ClienteDto(
                        r.GetInt32(0),
                        r.GetString(1),
                        r.IsDBNull(2) ? null : r.GetString(2),
                        r.IsDBNull(3) ? null : r.GetString(3),
                        r.IsDBNull(4) ? null : r.GetString(4),
                        r.IsDBNull(5) ? null : r.GetString(5),
                        r.IsDBNull(6) ? null : r.GetString(6),
                        r.IsDBNull(7) ? null : r.GetString(7),
                        r.IsDBNull(8) || r.GetBoolean(8),
                        0,
                        r.IsDBNull(9) ? "General" : r.GetString(9),
                        r.IsDBNull(10) ? 0m : r.GetDecimal(10),
                        !r.IsDBNull(11) && r.GetBoolean(11),
                        r.IsDBNull(12) ? null : r.GetString(12),
                        !r.IsDBNull(13) && r.GetBoolean(13)));
                }
            }

            return Results.Ok(new CatalogoSyncResponse(categorias, productos, clientes, DateTime.UtcNow, offlineLease));
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/historial-precios/{productoId:int}", async (
            int productoId,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [ProductoId], [PrecioAnterior], [PrecioNuevo], [FechaCambio], [Usuario]
                FROM [pos].[HistorialPrecios]
                WHERE [ProductoId] = @ProductoId
                ORDER BY [FechaCambio] DESC, [Id] DESC;
                """;

            var history = new List<HistorialPrecioDto>();
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@ProductoId", productoId);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                history.Add(new HistorialPrecioDto(
                    r.GetInt32(0),
                    r.GetInt32(1),
                    r.GetDecimal(2),
                    r.GetDecimal(3),
                    r.GetDateTime(4),
                    r.GetString(5)));
            }

            return Results.Ok(history);
        })
        .RequireAuthorization("AdminAccess");

        app.MapGet("/api/productos", async (
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            var productos = new List<ProductoDto>();
            const string prodSql = """
                SELECT p.[Id], p.[Codigo], p.[Nombre], p.[Precio], p.[CategoriaId],
                       c.[Nombre] AS CategoriaNombre, c.[DestinoImpresion], p.[EsPrecioAbierto], p.[Activo], p.[Icono]
                FROM [pos].[Productos] p
                INNER JOIN [pos].[Categorias] c ON c.[Id] = p.[CategoriaId]
                WHERE p.[Activo] = 1
                ORDER BY c.[Nombre], p.[Nombre];
                """;
            await using var cmd = new SqlCommand(prodSql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                productos.Add(new ProductoDto(
                    r.GetInt32(0),
                    r.GetString(1),
                    r.GetString(2),
                    r.GetDecimal(3),
                    r.GetInt32(4),
                    r.GetString(5),
                    r.GetString(6),
                    r.GetBoolean(7),
                    r.GetBoolean(8),
                    r.IsDBNull(9) ? null : r.GetString(9)));
            }

            return Results.Ok(productos);
        })
        .WithTags("Catalogo")
        .RequireAuthorization("PosAccess");

        group.MapPost("/productos", async (
            UpsertProductoRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre) || req.Precio < 0)
            {
                return Results.BadRequest(new { message = "Nombre válido y Precio >= 0 son requeridos." });
            }

            string codigo = string.IsNullOrWhiteSpace(req.Codigo)
                ? $"PRD-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}"
                : req.Codigo.Trim();
            string? icono = string.IsNullOrWhiteSpace(req.Icono) ? null : req.Icono.Trim().ToLowerInvariant();

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo], [Icono])
                OUTPUT INSERTED.[Id]
                VALUES (@Codigo, @Nombre, @Precio, @CategoriaId, @EsPrecioAbierto, @Activo, @Icono);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Codigo", codigo);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Precio", req.Precio);
            cmd.Parameters.AddWithValue("@CategoriaId", req.CategoriaId);
            cmd.Parameters.AddWithValue("@EsPrecioAbierto", req.EsPrecioAbierto);
            cmd.Parameters.AddWithValue("@Activo", req.Activo);
            cmd.Parameters.AddWithValue("@Icono", (object?)icono ?? DBNull.Value);

            int newId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            return Results.Created($"/api/catalogo/productos/{newId}", new { id = newId, codigo, icono });
        })
        .RequireAuthorization("AdminAccess");

        group.MapPut("/productos/{id:int}", async (
            int id,
            UpsertProductoRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre) || req.Precio < 0)
            {
                return Results.BadRequest(new { message = "Nombre válido y Precio >= 0 son requeridos." });
            }

            string? icono = string.IsNullOrWhiteSpace(req.Icono) ? null : req.Icono.Trim().ToLowerInvariant();

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);
            await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

            try
            {
                decimal? previousPrice = null;
                await using (var selCmd = new SqlCommand("SELECT [Precio] FROM [pos].[Productos] WHERE [Id] = @Id;", conn, tx))
                {
                    selCmd.Parameters.AddWithValue("@Id", id);
                    object? scalar = await selCmd.ExecuteScalarAsync(ct);
                    if (scalar is null || scalar == DBNull.Value)
                    {
                        await tx.RollbackAsync(ct);
                        return Results.NotFound(new { message = "Producto no encontrado." });
                    }
                    previousPrice = Convert.ToDecimal(scalar);
                }

                string cleanNombre = req.Nombre.Trim();
                string cleanCodigo = (req.Codigo ?? string.Empty).Trim();

                if (req.Activo)
                {
                    const string dupSql = """
                        SELECT TOP 1 [Id]
                        FROM [pos].[Productos]
                        WHERE [Id] <> @Id
                          AND [Activo] = 1
                          AND (LOWER([Nombre]) = LOWER(@Nombre)
                               OR (@Codigo <> N'' AND LOWER([Codigo]) = LOWER(@Codigo)));
                        """;
                    await using var dupCmd = new SqlCommand(dupSql, conn, tx);
                    dupCmd.Parameters.AddWithValue("@Id", id);
                    dupCmd.Parameters.AddWithValue("@Nombre", cleanNombre);
                    dupCmd.Parameters.AddWithValue("@Codigo", cleanCodigo);
                    object? dupObj = await dupCmd.ExecuteScalarAsync(ct);
                    if (dupObj is not null && dupObj != DBNull.Value)
                    {
                        await tx.RollbackAsync(ct);
                        return Results.Conflict(new { message = "Ya existe otro producto activo con ese mismo nombre o código." });
                    }
                }

                const string updSql = """
                    UPDATE [pos].[Productos]
                    SET [Codigo] = CASE WHEN @Codigo <> N'' THEN @Codigo ELSE [Codigo] END,
                        [Nombre] = @Nombre,
                        [Precio] = @Precio,
                        [CategoriaId] = @CategoriaId,
                        [EsPrecioAbierto] = @EsPrecioAbierto,
                        [Activo] = @Activo,
                        [Icono] = COALESCE(@Icono, [Icono])
                    WHERE [Id] = @Id;
                    """;

                await using (var updCmd = new SqlCommand(updSql, conn, tx))
                {
                    updCmd.Parameters.AddWithValue("@Id", id);
                    updCmd.Parameters.AddWithValue("@Codigo", cleanCodigo);
                    updCmd.Parameters.AddWithValue("@Nombre", cleanNombre);
                    updCmd.Parameters.AddWithValue("@Precio", req.Precio);
                    updCmd.Parameters.AddWithValue("@CategoriaId", req.CategoriaId);
                    updCmd.Parameters.AddWithValue("@EsPrecioAbierto", req.EsPrecioAbierto);
                    updCmd.Parameters.AddWithValue("@Activo", req.Activo);
                    updCmd.Parameters.AddWithValue("@Icono", (object?)icono ?? DBNull.Value);
                    await updCmd.ExecuteNonQueryAsync(ct);
                }

                if (string.Equals(req.AreaImpresion, "Cocina", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(req.AreaImpresion, "Barra", StringComparison.OrdinalIgnoreCase))
                {
                    string areaNorm = string.Equals(req.AreaImpresion, "Barra", StringComparison.OrdinalIgnoreCase)
                        ? "Barra"
                        : "Cocina";
                    const string catUpdSql = "UPDATE [pos].[Categorias] SET [DestinoImpresion] = @Area WHERE [Id] = @CatId;";
                    await using var catCmd = new SqlCommand(catUpdSql, conn, tx);
                    catCmd.Parameters.AddWithValue("@Area", areaNorm);
                    catCmd.Parameters.AddWithValue("@CatId", req.CategoriaId);
                    await catCmd.ExecuteNonQueryAsync(ct);
                }

                if (previousPrice.Value != req.Precio)
                {
                    string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Maestro";
                    await ExcelImportService.InsertHistorialPrecioAsync(
                        conn, tx, id, previousPrice.Value, req.Precio, operatorName, ct);
                }

                await tx.CommitAsync(ct);
                return Results.Ok(new { id, updated = true, priceChanged = previousPrice.Value != req.Precio });
            }
            catch
            {
                await tx.RollbackAsync(ct);
                throw;
            }
        })
        .RequireAuthorization("AdminAccess");

        group.MapPost("/clientes", async (
            UpsertClienteRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
            {
                return Results.BadRequest(new { message = "El nombre del cliente es obligatorio." });
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                INSERT INTO [pos].[Clientes] ([Nombre], [Telefono], [Direccion], [Notas])
                OUTPUT INSERTED.[Id]
                VALUES (@Nombre, @Telefono, @Direccion, @Notas);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Telefono", (object?)req.Telefono?.Trim() ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Direccion", (object?)req.Direccion?.Trim() ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Notas", (object?)req.Notas?.Trim() ?? DBNull.Value);

            int newId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            return Results.Created($"/api/catalogo/clientes/{newId}", new { id = newId });
        })
        .RequireAuthorization("AdminAccess");

        group.MapPut("/clientes/{id:int}", async (
            int id,
            UpsertClienteRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
            {
                return Results.BadRequest(new { message = "El nombre del cliente es obligatorio." });
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                UPDATE [pos].[Clientes]
                SET [Nombre] = @Nombre,
                    [Telefono] = @Telefono,
                    [Direccion] = @Direccion,
                    [Notas] = @Notas
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Telefono", (object?)req.Telefono?.Trim() ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Direccion", (object?)req.Direccion?.Trim() ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Notas", (object?)req.Notas?.Trim() ?? DBNull.Value);

            int rows = await cmd.ExecuteNonQueryAsync(ct);
            return rows > 0 ? Results.Ok(new { id, updated = true }) : Results.NotFound();
        })
        .RequireAuthorization("AdminAccess");

        group.MapPut("/categorias/{id:int}/orden", async (
            int id,
            UpdateCategoriaOrdenRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = "UPDATE [pos].[Categorias] SET [Orden] = @Orden WHERE [Id] = @Id;";
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Orden", req.Orden);
            int rows = await cmd.ExecuteNonQueryAsync(ct);
            return rows > 0 ? Results.Ok(new { id, orden = req.Orden }) : Results.NotFound();
        })
        .RequireAuthorization("AdminAccess");

        return app;
    }
}
