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
        "Cajera", "Administrador", "SuperAdmin"
    };

    private static readonly HashSet<string> TrivialPins = new(StringComparer.Ordinal)
    {
        "123456", "654321", "000000", "111111"
    };

    public static IEndpointRouteBuilder MapUsuariosEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/superadmin/usuarios")
            .RequireAuthorization("SuperAdminAccess")
            .WithTags("SuperAdmin");

        group.MapGet("/", async (SqlConnectionFactory dbFactory, CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Nombre], [Rol], [Activo], [Username],
                       CASE WHEN [PasswordHash] IS NOT NULL THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END
                FROM [admin].[Usuarios]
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
                    r.GetBoolean(5)));
            }

            return Results.Ok(users);
        });

        group.MapPost("/", async (
            CreateUsuarioRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
                return Results.BadRequest(new { message = "El nombre es obligatorio." });

            if (!IsValidPinFormat(req.Pin, out string? pinError))
                return Results.BadRequest(new { message = pinError });

            string? rol = NormalizeRole(req.Rol);
            if (rol is null)
                return Results.BadRequest(new { message = "Rol inválido. Usa Cajera, Administrador o SuperAdmin." });

            string? cleanUsername = NormalizeUsername(req.Username);
            if ((cleanUsername is not null || !string.IsNullOrWhiteSpace(req.Password)) &&
                !IsAdminRole(rol))
            {
                return Results.BadRequest(new { message = "Solo Administrador o SuperAdmin pueden tener usuario/contraseña remota." });
            }

            if (!string.IsNullOrWhiteSpace(req.Password) && req.Password.Length < 8)
                return Results.BadRequest(new { message = "La contraseña remota debe tener al menos 8 caracteres." });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            if (await IsPinInUseByActiveUserAsync(conn, req.Pin.Trim(), excludeUserId: null, ct))
                return Results.Conflict(new { message = "Ese PIN ya está asignado a otro usuario activo." });

            if (cleanUsername is not null && await IsUsernameInUseAsync(conn, cleanUsername, null, ct))
                return Results.Conflict(new { message = "Ese nombre de usuario remoto ya está en uso." });

            const string sql = """
                INSERT INTO [admin].[Usuarios] ([Nombre], [PinHash], [Rol], [Activo], [Username], [PasswordHash])
                OUTPUT INSERTED.[Id]
                VALUES (@Nombre, @PinHash, @Rol, 1, @Username, @PasswordHash);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(req.Pin.Trim()));
            cmd.Parameters.AddWithValue("@Rol", rol);
            cmd.Parameters.AddWithValue("@Username", (object?)cleanUsername ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@PasswordHash",
                string.IsNullOrWhiteSpace(req.Password) ? DBNull.Value : PinHasher.HashPin(req.Password));

            int id = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            return Results.Created($"/api/superadmin/usuarios/{id}",
                new UsuarioPublicDto(id, req.Nombre.Trim(), rol, true, cleanUsername, !string.IsNullOrWhiteSpace(req.Password)));
        });

        group.MapPut("/{id:int}", async (
            int id,
            UpdateUsuarioRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Nombre))
                return Results.BadRequest(new { message = "El nombre es obligatorio." });

            string? rol = NormalizeRole(req.Rol);
            if (rol is null)
                return Results.BadRequest(new { message = "Rol inválido. Usa Cajera, Administrador o SuperAdmin." });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (current.Rol == "SuperAdmin" && current.Activo && rol != "SuperAdmin")
            {
                if (await CountActiveSuperAdminsAsync(conn, ct) <= 1)
                    return Results.Conflict(new { message = "No se puede cambiar el rol del último SuperAdmin activo." });
            }

            string? cleanUsername = req.Username is null ? current.Username : NormalizeUsername(req.Username);
            if (!IsAdminRole(rol))
            {
                cleanUsername = null;
            }
            else if (cleanUsername is not null && await IsUsernameInUseAsync(conn, cleanUsername, id, ct))
            {
                return Results.Conflict(new { message = "Ese nombre de usuario remoto ya está en uso." });
            }

            if (!string.IsNullOrWhiteSpace(req.Password) && req.Password.Length < 8)
                return Results.BadRequest(new { message = "La contraseña remota debe tener al menos 8 caracteres." });

            const string sql = """
                UPDATE [admin].[Usuarios]
                SET [Nombre] = @Nombre,
                    [Rol] = @Rol,
                    [Username] = @Username,
                    [PasswordHash] = CASE
                        WHEN @ClearRemote = 1 THEN NULL
                        WHEN @PasswordHash IS NOT NULL THEN @PasswordHash
                        ELSE [PasswordHash]
                    END
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Rol", rol);
            cmd.Parameters.AddWithValue("@Username", (object?)cleanUsername ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@ClearRemote", IsAdminRole(rol) ? 0 : 1);
            cmd.Parameters.AddWithValue("@PasswordHash",
                string.IsNullOrWhiteSpace(req.Password) ? DBNull.Value : PinHasher.HashPin(req.Password));
            await cmd.ExecuteNonQueryAsync(ct);

            bool hasPass = IsAdminRole(rol) && (current.TienePassword || !string.IsNullOrWhiteSpace(req.Password));
            return Results.Ok(new UsuarioPublicDto(id, req.Nombre.Trim(), rol, current.Activo, cleanUsername, hasPass));
        });

        group.MapPatch("/{id:int}/credenciales", async (
            int id,
            ChangeCredencialesRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (!IsAdminRole(current.Rol))
                return Results.BadRequest(new { message = "Solo Administrador o SuperAdmin pueden tener acceso remoto." });

            string? cleanUsername = NormalizeUsername(req.Username);
            if (cleanUsername is not null && await IsUsernameInUseAsync(conn, cleanUsername, id, ct))
                return Results.Conflict(new { message = "Ese nombre de usuario remoto ya está en uso." });

            if (!string.IsNullOrWhiteSpace(req.Password) && req.Password.Length < 8)
                return Results.BadRequest(new { message = "La contraseña debe tener al menos 8 caracteres." });

            const string sql = """
                UPDATE [admin].[Usuarios]
                SET [Username] = COALESCE(@Username, [Username]),
                    [PasswordHash] = COALESCE(@PasswordHash, [PasswordHash])
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Username", (object?)cleanUsername ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@PasswordHash",
                string.IsNullOrWhiteSpace(req.Password) ? DBNull.Value : PinHasher.HashPin(req.Password));
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(new { id, updated = true, username = cleanUsername ?? current.Username });
        });

        group.MapPatch("/{id:int}/pin", async (
            int id,
            ChangePinRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (!IsValidPinFormat(req.Pin, out string? pinError))
                return Results.BadRequest(new { message = pinError });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (await IsPinInUseByActiveUserAsync(conn, req.Pin.Trim(), excludeUserId: id, ct))
                return Results.Conflict(new { message = "Ese PIN ya está asignado a otro usuario activo." });

            const string sql = "UPDATE [admin].[Usuarios] SET [PinHash] = @PinHash WHERE [Id] = @Id;";
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(req.Pin.Trim()));
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(new { id, updated = true });
        });

        group.MapPatch("/{id:int}/estado", async (
            int id,
            ChangeEstadoRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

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

        RouteGroupBuilder terminalesGroup = app.MapGroup("/api/superadmin/terminales")
            .RequireAuthorization("SuperAdminAccess")
            .WithTags("SuperAdminTerminales");

        terminalesGroup.MapGet("/", async (SqlConnectionFactory dbFactory, CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [NombreTerminal], [UserAgentResumen], [IpRegistro], [Activa], [FechaRegistro], [UltimoAcceso]
                FROM [admin].[TerminalesAutorizadas]
                ORDER BY [Activa] DESC, [FechaRegistro] DESC;
                """;

            var list = new List<TerminalAutorizadaDto>();
            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                list.Add(new TerminalAutorizadaDto(
                    r.GetInt32(0),
                    r.GetString(1),
                    r.GetString(2),
                    r.GetString(3),
                    r.GetBoolean(4),
                    r.GetDateTime(5),
                    r.IsDBNull(6) ? null : r.GetDateTime(6)));
            }

            return Results.Ok(list);
        });

        terminalesGroup.MapPost("/generar-codigo", async (
            GenerarCodigoTerminalRequest req,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            string nombre = string.IsNullOrWhiteSpace(req.NombreTerminalSugerido)
                ? "Terminal Incontro"
                : req.NombreTerminalSugerido.Trim();
            if (nombre.Length > 100) nombre = nombre[..100];

            string codigo = TerminalAuthService.GeneratePairingCode();
            string codigoHash = TerminalAuthService.HashSecret(codigo);
            DateTime expiraEn = DateTime.UtcNow.AddMinutes(30);
            string creadoPor = user.FindFirstValue(ClaimTypes.Name) ?? "SuperAdmin";

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                INSERT INTO [admin].[CodigosVinculacion]
                    ([CodigoHash], [NombreTerminalSugerido], [ExpiraEn], [Usado], [CreadoPor])
                OUTPUT INSERTED.[Id]
                VALUES (@CodigoHash, @Nombre, @ExpiraEn, 0, @CreadoPor);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@CodigoHash", codigoHash);
            cmd.Parameters.AddWithValue("@Nombre", nombre);
            cmd.Parameters.AddWithValue("@ExpiraEn", expiraEn);
            cmd.Parameters.AddWithValue("@CreadoPor", creadoPor);

            int codigoId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            return Results.Ok(new { codigoId, codigo, expiraEn, nombreTerminalSugerido = nombre });
        });

        terminalesGroup.MapGet("/codigo-estado/{codigoId:int}", async (
            int codigoId,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT c.[Usado], c.[ExpiraEn], COALESCE(t.[NombreTerminal], c.[NombreTerminalSugerido])
                FROM [admin].[CodigosVinculacion] c
                LEFT JOIN [admin].[TerminalesAutorizadas] t ON t.[Id] = c.[TerminalIdVinculada]
                WHERE c.[Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", codigoId);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct))
                return Results.NotFound(new { message = "Código no encontrado." });

            return Results.Ok(new
            {
                usado = r.GetBoolean(0),
                expiraEn = r.GetDateTime(1),
                nombreTerminal = r.GetString(2)
            });
        });

        terminalesGroup.MapPatch("/{id:int}/revocar", async (
            int id,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                UPDATE [admin].[TerminalesAutorizadas]
                SET [Activa] = 0
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            int affected = await cmd.ExecuteNonQueryAsync(ct);
            if (affected == 0)
                return Results.NotFound(new { message = "Terminal no encontrada." });

            return Results.Ok(new { id, revocada = true });
        });

        return app;
    }

    private static bool IsValidPinFormat(string? pin, out string? error)
    {
        if (string.IsNullOrWhiteSpace(pin))
        {
            error = "El PIN es obligatorio.";
            return false;
        }

        string trimmed = pin.Trim();
        if (trimmed.Length is < 6 or > 8 || !trimmed.All(char.IsDigit))
        {
            error = "El PIN debe tener entre 6 y 8 dígitos numéricos.";
            return false;
        }

        if (TrivialPins.Contains(trimmed))
        {
            error = "El PIN no puede ser una secuencia trivial (ej. 123456, 654321, 000000, 111111).";
            return false;
        }

        error = null;
        return true;
    }

    private static bool IsAdminRole(string rol) =>
        string.Equals(rol, "Administrador", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase);

    private static string? NormalizeUsername(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        string trimmed = raw.Trim();
        return trimmed.Length > 60 ? trimmed[..60] : trimmed;
    }

    private static string? NormalizeRole(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        return ValidRoles.FirstOrDefault(r => string.Equals(r, raw.Trim(), StringComparison.OrdinalIgnoreCase));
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
            string hash = r.GetString(1);
            if (PinHasher.VerifyPin(pin, hash))
                return true;
        }
        return false;
    }

    private static async Task<bool> IsUsernameInUseAsync(
        SqlConnection conn,
        string username,
        int? excludeUserId,
        CancellationToken ct)
    {
        const string sql = """
            SELECT COUNT(1)
            FROM [admin].[Usuarios]
            WHERE [Username] = @Username
              AND (@ExcludeId IS NULL OR [Id] <> @ExcludeId);
            """;
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Username", username);
        cmd.Parameters.AddWithValue("@ExcludeId", (object?)excludeUserId ?? DBNull.Value);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct)) > 0;
    }

    private static async Task<UsuarioPublicDto?> GetByIdAsync(SqlConnection conn, int id, CancellationToken ct)
    {
        const string sql = """
            SELECT [Id], [Nombre], [Rol], [Activo], [Username],
                   CASE WHEN [PasswordHash] IS NOT NULL THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END
            FROM [admin].[Usuarios]
            WHERE [Id] = @Id;
            """;
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Id", id);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new UsuarioPublicDto(
            r.GetInt32(0),
            r.GetString(1),
            r.GetString(2),
            r.GetBoolean(3),
            r.IsDBNull(4) ? null : r.GetString(4),
            r.GetBoolean(5));
    }

    private static async Task<int> CountActiveSuperAdminsAsync(SqlConnection conn, CancellationToken ct)
    {
        const string sql = "SELECT COUNT(1) FROM [admin].[Usuarios] WHERE [Rol] = N'SuperAdmin' AND [Activo] = 1;";
        await using var cmd = new SqlCommand(sql, conn);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
    }
}
