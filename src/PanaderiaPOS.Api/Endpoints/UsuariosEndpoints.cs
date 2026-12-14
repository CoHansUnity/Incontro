using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class UsuariosEndpoints
{
    private static readonly HashSet<string> ValidRoles = new(StringComparer.OrdinalIgnoreCase)
    {
        "Cajera", "TomaOrdenes", "Administrador", "SuperAdmin"
    };

    private static readonly HashSet<string> TrivialPins = new(StringComparer.Ordinal)
    {
        "123456", "654321", "012345", "543210", "000000", "111111", "222222",
        "333333", "444444", "555555", "666666", "888888", "999999"
    };

    public static IEndpointRouteBuilder MapUsuariosEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder licenciaGroup = app.MapGroup("/api/superadmin/licencia")
            .RequireAuthorization("SuperAdminAccess")
            .WithTags("SuperAdmin");

        licenciaGroup.MapGet("/", async (LicenciaOfflineService licenciaService, CancellationToken ct) =>
        {
            LicenciaPolicyDto policy = await licenciaService.GetPolicyAsync(ct);
            return Results.Ok(policy);
        });

        licenciaGroup.MapPut("/", async (
            UpdateLicenciaPolicyRequest request,
            LicenciaOfflineService licenciaService,
            CancellationToken ct) =>
        {
            if (request.DiasVigenciaOffline < 1 || request.DiasVigenciaOffline > 30)
            {
                return Results.BadRequest(new { message = "Los días de vigencia offline deben estar entre 1 y 30." });
            }

            string estadoNorm = (request.EstadoLicencia ?? string.Empty).Trim();
            if (!string.Equals(estadoNorm, "Activa", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(estadoNorm, "Suspendida", StringComparison.OrdinalIgnoreCase))
            {
                return Results.BadRequest(new { message = "EstadoLicencia debe ser 'Activa' o 'Suspendida'." });
            }

            LicenciaPolicyDto updated = await licenciaService.UpdatePolicyAsync(request, ct);
            return Results.Ok(updated);
        });

        RouteGroupBuilder usersGroup = app.MapGroup("/api/superadmin/usuarios")
            .RequireAuthorization("AdminAccess")
            .WithTags("Usuarios");

        usersGroup.MapGet("/", async (ClaimsPrincipal user, SqlConnectionFactory dbFactory, CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            bool isSuperAdmin = user.IsInRole("SuperAdmin");
            string sql = isSuperAdmin
                ? """
                  SELECT [Id], [Nombre], [Rol], [Activo], [Username], [PuedeAutorizarDescuentos]
                  FROM [admin].[Usuarios]
                  ORDER BY [Rol] DESC, [Nombre];
                  """
                : """
                  SELECT [Id], [Nombre], [Rol], [Activo], [Username], [PuedeAutorizarDescuentos]
                  FROM [admin].[Usuarios]
                  WHERE [Rol] <> N'SuperAdmin'
                  ORDER BY [Rol] DESC, [Nombre];
                  """;

            var users = new List<UsuarioPublicDto>();
            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                users.Add(new UsuarioPublicDto(
                    r.GetInt32(0),
                    r.GetString(1),
                    r.GetString(2),
                    r.GetBoolean(3),
                    r.IsDBNull(4) ? null : r.GetString(4),
                    !r.IsDBNull(5) && r.GetBoolean(5)));
            }

            return Results.Ok(users);
        });

        usersGroup.MapPost("/", async (
            CreateUsuarioRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
                return Results.BadRequest(new { message = "El nombre es obligatorio." });

            if (!IsStrongPin(req.Pin, out string? pinErr))
                return Results.BadRequest(new { message = pinErr });

            string? rol = NormalizeRole(req.Rol);
            if (rol is null)
                return Results.BadRequest(new { message = "Rol inválido. Usa Cajera, TomaOrdenes, Administrador o SuperAdmin." });

            if (!user.IsInRole("SuperAdmin") && string.Equals(rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return ForbiddenSuperAdmin();

            string? username = NullIfEmpty(req.Username);
            if (username is not null && (rol == "Cajera" || rol == "TomaOrdenes"))
                return Results.BadRequest(new { message = $"El rol {rol} no admite usuario remoto." });

            if (username is not null && (string.IsNullOrWhiteSpace(req.Password) || req.Password.Length < 8))
                return Results.BadRequest(new { message = "La contraseña remota debe tener al menos 8 caracteres." });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            if (await IsPinInUseByActiveUserAsync(conn, req.Pin.Trim(), excludeUserId: null, ct))
                return Results.Conflict(new { message = "Ese PIN ya está asignado a otro empleado activo." });

            await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);
            int id;
            try
            {
                const string sql = """
                    INSERT INTO [admin].[Usuarios] ([Nombre], [PinHash], [Rol], [Activo], [Username], [PasswordHash])
                    OUTPUT INSERTED.[Id]
                    VALUES (@Nombre, @PinHash, @Rol, 1, @Username, @PasswordHash);
                    """;

                await using (var cmd = new SqlCommand(sql, conn, tx))
                {
                    cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
                    cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(req.Pin.Trim()));
                    cmd.Parameters.AddWithValue("@Rol", rol);
                    cmd.Parameters.AddWithValue("@Username", (object?)username ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@PasswordHash", !string.IsNullOrWhiteSpace(req.Password) ? PinHasher.HashPin(req.Password) : DBNull.Value);
                    id = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
                }

                const string updVerifierSql = "UPDATE [admin].[Usuarios] SET [OfflinePinVerifier] = @Verifier WHERE [Id] = @Id;";
                await using (var vCmd = new SqlCommand(updVerifierSql, conn, tx))
                {
                    vCmd.Parameters.AddWithValue("@Id", id);
                    vCmd.Parameters.AddWithValue("@Verifier", PinHasher.ComputeOfflinePinVerifier(id, req.Pin.Trim()));
                    await vCmd.ExecuteNonQueryAsync(ct);
                }

                await tx.CommitAsync(ct);
            }
            catch
            {
                await tx.RollbackAsync(ct);
                throw;
            }

            return Results.Created($"/api/superadmin/usuarios/{id}", new UsuarioPublicDto(id, req.Nombre.Trim(), rol, true, username));
        });

        usersGroup.MapPut("/{id:int}", async (
            int id,
            UpdateUsuarioRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
                return Results.BadRequest(new { message = "El nombre es obligatorio." });

            string? rol = NormalizeRole(req.Rol);
            if (rol is null)
                return Results.BadRequest(new { message = "Rol inválido. Usa Cajera, TomaOrdenes, Administrador o SuperAdmin." });

            if (!user.IsInRole("SuperAdmin") && string.Equals(rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return ForbiddenSuperAdmin();

            string? username = NullIfEmpty(req.Username);
            if (username is not null && (rol == "Cajera" || rol == "TomaOrdenes"))
                return Results.BadRequest(new { message = $"El rol {rol} no admite usuario remoto." });

            if (!string.IsNullOrWhiteSpace(req.Password) && req.Password.Length < 8)
                return Results.BadRequest(new { message = "La contraseña remota debe tener al menos 8 caracteres." });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (!user.IsInRole("SuperAdmin") && string.Equals(current.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return ForbiddenSuperAdmin();

            if (current.Rol == "SuperAdmin" && current.Activo && rol != "SuperAdmin")
            {
                if (await CountActiveSuperAdminsAsync(conn, ct) <= 1)
                    return Results.Conflict(new { message = "No se puede cambiar el rol del último SuperAdmin activo." });
            }

            const string sql = """
                UPDATE [admin].[Usuarios]
                SET [Nombre] = @Nombre,
                    [Rol] = @Rol,
                    [Username] = COALESCE(@Username, [Username]),
                    [PasswordHash] = COALESCE(@PasswordHash, [PasswordHash])
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Rol", rol);
            cmd.Parameters.AddWithValue("@Username", (object?)username ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@PasswordHash", !string.IsNullOrWhiteSpace(req.Password) ? PinHasher.HashPin(req.Password) : DBNull.Value);
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(new UsuarioPublicDto(id, req.Nombre.Trim(), rol, current.Activo, username ?? current.Username));
        });

        usersGroup.MapPatch("/{id:int}/pin", async (
            int id,
            ChangePinRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (!IsStrongPin(req.Pin, out string? pinErr))
                return Results.BadRequest(new { message = pinErr });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (!user.IsInRole("SuperAdmin") && string.Equals(current.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return ForbiddenSuperAdmin();

            if (await IsPinInUseByActiveUserAsync(conn, req.Pin.Trim(), excludeUserId: id, ct))
                return Results.Conflict(new { message = "Ese PIN ya está asignado a otro empleado activo." });

            const string sql = "UPDATE [admin].[Usuarios] SET [PinHash] = @PinHash, [OfflinePinVerifier] = @OfflinePinVerifier WHERE [Id] = @Id;";
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(req.Pin.Trim()));
            cmd.Parameters.AddWithValue("@OfflinePinVerifier", PinHasher.ComputeOfflinePinVerifier(id, req.Pin.Trim()));
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(new { id, updated = true });
        });

        usersGroup.MapPatch("/{id:int}/estado", async (
            int id,
            ChangeEstadoRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (!user.IsInRole("SuperAdmin") && string.Equals(current.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return ForbiddenSuperAdmin();

            if (!req.Activo && current.Rol == "SuperAdmin" && current.Activo)
            {
                if (await CountActiveSuperAdminsAsync(conn, ct) <= 1)
                    return Results.Conflict(new { message = "No se puede desactivar al último SuperAdmin activo." });
            }

            const string sql = "UPDATE [admin].[Usuarios] SET [Activo] = @Activo WHERE [Id] = @Id;";
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Activo", req.Activo);
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(current with { Activo = req.Activo });
        });

        usersGroup.MapPatch("/{id:int}/autoriza-descuentos", async (
            int id,
            ChangeAutorizaDescuentosRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (!user.IsInRole("SuperAdmin") && string.Equals(current.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return ForbiddenSuperAdmin();

            if (req.PuedeAutorizarDescuentos)
            {
                const string countSql = "SELECT COUNT(1) FROM [admin].[Usuarios] WHERE [Activo] = 1 AND [PuedeAutorizarDescuentos] = 1 AND [Id] <> @Id;";
                await using var cntCmd = new SqlCommand(countSql, conn);
                cntCmd.Parameters.AddWithValue("@Id", id);
                int count = Convert.ToInt32(await cntCmd.ExecuteScalarAsync(ct));
                if (count >= 3)
                {
                    return Results.Conflict(new { message = "Límite alcanzado: solo pueden existir máximo 3 personas autorizadas para descuentos." });
                }
            }

            const string sql = "UPDATE [admin].[Usuarios] SET [PuedeAutorizarDescuentos] = @Permitido WHERE [Id] = @Id;";
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Permitido", req.PuedeAutorizarDescuentos);
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(current with { PuedeAutorizarDescuentos = req.PuedeAutorizarDescuentos });
        });

        app.MapPost("/api/auth/verificar-autorizacion-descuento", async (
            VerifyDiscountAuthRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            string pin = req.Pin?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(pin))
                return Results.BadRequest(new { message = "El PIN de autorización es obligatorio." });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Nombre], [PinHash]
                FROM [admin].[Usuarios]
                WHERE [Activo] = 1 AND [PuedeAutorizarDescuentos] = 1 AND [PinHash] IS NOT NULL;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                int authId = r.GetInt32(0);
                string authName = r.GetString(1);
                string pinHash = r.GetString(2);
                if (PinHasher.VerifyPin(pin, pinHash))
                {
                    return Results.Ok(new { autorizado = true, usuarioId = authId, nombre = authName });
                }
            }

            return Results.Json(new { autorizado = false, message = "PIN inválido o usuario sin permiso para autorizar descuentos." }, statusCode: 403);
        })
        .RequireAuthorization("PosAccess")
        .WithTags("Auth");

        usersGroup.MapDelete("/{id:int}", async (
            int id,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            string? rawUserId = user.FindFirstValue(ClaimTypes.NameIdentifier);
            if (int.TryParse(rawUserId, out int currentUserId) && currentUserId == id)
            {
                return Results.BadRequest(new
                {
                    message = "No puedes eliminar tu propio usuario mientras tienes la sesión activa."
                });
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (!user.IsInRole("SuperAdmin") && string.Equals(current.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return ForbiddenSuperAdmin();

            if (current.Rol == "SuperAdmin" && current.Activo)
            {
                if (await CountActiveSuperAdminsAsync(conn, ct) <= 1)
                {
                    return Results.BadRequest(new
                    {
                        message = "No se puede eliminar al último SuperAdmin activo del sistema."
                    });
                }
            }

            const string historySql = """
                SELECT
                    (SELECT COUNT(1) FROM [pos].[Folios] WHERE [CajeraId] = @Id) +
                    (SELECT COUNT(1) FROM [pos].[CortesCaja] WHERE [Usuario] = @Nombre) +
                    (SELECT COUNT(1) FROM [pos].[AuditoriaFolios] WHERE [Usuario] = @Nombre) +
                    (SELECT COUNT(1) FROM [pos].[HistorialPrecios] WHERE [Usuario] = @Nombre) +
                    (SELECT COUNT(1) FROM [admin].[TicketsSoporte] WHERE [CreadoPor] = @Nombre) +
                    (SELECT COUNT(1) FROM [admin].[CodigosVinculacion] WHERE [CreadoPor] = @Nombre);
                """;

            int historyCount;
            await using (var histCmd = new SqlCommand(historySql, conn))
            {
                histCmd.Parameters.AddWithValue("@Id", id);
                histCmd.Parameters.AddWithValue("@Nombre", current.Nombre);
                historyCount = Convert.ToInt32(await histCmd.ExecuteScalarAsync(ct));
            }

            if (historyCount > 0)
            {
                return Results.Conflict(new
                {
                    message = "Este usuario ya tiene ventas o cortes registrados y no puede eliminarse para conservar el historial contable. Déjalo como Inactivo."
                });
            }

            const string deleteSql = "DELETE FROM [admin].[Usuarios] WHERE [Id] = @Id;";
            await using var delCmd = new SqlCommand(deleteSql, conn);
            delCmd.Parameters.AddWithValue("@Id", id);
            await delCmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(new { id, deleted = true });
        });

        // Endpoints del Wizard y Gestión de Terminales (SuperAdmin y Administrador)
        RouteGroupBuilder sharedTermGroup = app.MapGroup("/api/terminales")
            .RequireAuthorization("AdminAccess")
            .WithTags("Terminales");
        MapTerminalesEndpoints(sharedTermGroup);

        RouteGroupBuilder legacyTermGroup = app.MapGroup("/api/superadmin/terminales")
            .RequireAuthorization("AdminAccess")
            .WithTags("SuperAdminTerminales");
        MapTerminalesEndpoints(legacyTermGroup);

        return app;
    }

    private static void MapTerminalesEndpoints(RouteGroupBuilder termGroup)
    {
        termGroup.MapGet("/", async (TerminalService terminalService, CancellationToken ct) =>
        {
            return Results.Ok(await terminalService.ListTerminalesAsync(ct));
        });

        termGroup.MapPost("/generar-codigo", async (
            GenerarCodigoRequest req,
            ClaimsPrincipal user,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.NombreTerminalSugerido))
                return Results.BadRequest(new { message = "El nombre sugerido del dispositivo es obligatorio." });

            string creadoPor = user.FindFirstValue(ClaimTypes.Name) ?? "Administrador";
            return Results.Ok(await terminalService.GeneratePairingCodeAsync(req.NombreTerminalSugerido, creadoPor, ct));
        });

        termGroup.MapGet("/codigo-estado/{codigoId:int}", async (
            int codigoId,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            CodigoEstadoResponse? estado = await terminalService.GetCodigoEstadoAsync(codigoId, ct);
            return estado is not null ? Results.Ok(estado) : Results.NotFound();
        });

        termGroup.MapPatch("/{id:int}/revocar", async (
            int id,
            HttpContext httpContext,
            ClaimsPrincipal user,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            if (!user.IsInRole("SuperAdmin"))
            {
                string? rawTerminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
                int? currentTerminalId = await terminalService.GetTerminalIdByTokenAsync(rawTerminalToken, ct);
                if (currentTerminalId == id)
                {
                    return Results.BadRequest(new
                    {
                        message = "No puedes revocar la terminal desde la cual estás operando actualmente."
                    });
                }
            }

            bool ok = await terminalService.RevokeTerminalAsync(id, ct);
            return ok ? Results.Ok(new { id, activa = false }) : Results.NotFound();
        });

        termGroup.MapDelete("/{id:int}", async (
            int id,
            HttpContext httpContext,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            string? rawTerminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            int? currentTerminalId = await terminalService.GetTerminalIdByTokenAsync(rawTerminalToken, ct);
            if (currentTerminalId == id)
            {
                return Results.BadRequest(new
                {
                    message = "No puedes eliminar la terminal desde la cual estás operando actualmente."
                });
            }

            (int statusCode, string message) = await terminalService.DeleteTerminalIfUnusedAsync(id, ct);
            if (statusCode == StatusCodes.Status200OK)
            {
                return Results.Ok(new { id, deleted = true });
            }

            return Results.Json(new { message }, statusCode: statusCode);
        });
    }

    private static bool IsStrongPin(string? pin, out string? error)
    {
        string trimmed = pin?.Trim() ?? string.Empty;
        if (trimmed.Length is < 6 or > 8 || !trimmed.All(char.IsDigit))
        {
            error = "El PIN debe tener entre 6 y 8 dígitos numéricos.";
            return false;
        }

        if (TrivialPins.Contains(trimmed))
        {
            error = "Por seguridad, no se permiten secuencias triviales (ej. 123456, 000000).";
            return false;
        }

        error = null;
        return true;
    }

    private static string? NormalizeRole(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        return ValidRoles.FirstOrDefault(r => string.Equals(r, raw.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    private static string? NullIfEmpty(string? val)
    {
        string trimmed = val?.Trim() ?? string.Empty;
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    private static async Task<bool> IsPinInUseByActiveUserAsync(
        SqlConnection conn,
        string pin,
        int? excludeUserId,
        CancellationToken ct)
    {
        const string sql = "SELECT [Id], [PinHash] FROM [admin].[Usuarios] WHERE [Activo] = 1;";
        await using var cmd = new SqlCommand(sql, conn);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            int userId = r.GetInt32(0);
            if (excludeUserId.HasValue && userId == excludeUserId.Value) continue;
            if (PinHasher.VerifyPin(pin, r.GetString(1))) return true;
        }
        return false;
    }

    private static async Task<UsuarioPublicDto?> GetByIdAsync(SqlConnection conn, int id, CancellationToken ct)
    {
        const string sql = "SELECT [Id], [Nombre], [Rol], [Activo], [Username] FROM [admin].[Usuarios] WHERE [Id] = @Id;";
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Id", id);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new UsuarioPublicDto(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetBoolean(3), r.IsDBNull(4) ? null : r.GetString(4));
    }

    private static async Task<int> CountActiveSuperAdminsAsync(SqlConnection conn, CancellationToken ct)
    {
        const string sql = "SELECT COUNT(1) FROM [admin].[Usuarios] WHERE [Rol] = N'SuperAdmin' AND [Activo] = 1;";
        await using var cmd = new SqlCommand(sql, conn);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
    }

    private static IResult ForbiddenSuperAdmin() =>
        Results.Json(
            new { message = "No tienes permisos para consultar o modificar cuentas SuperAdmin." },
            statusCode: StatusCodes.Status403Forbidden);
}
