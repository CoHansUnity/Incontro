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
                SELECT [Id], [Nombre], [Rol], [Activo]
                FROM [admin].[Usuarios]
                ORDER BY [Rol] DESC, [Nombre];
                """;

            var users = new List<UsuarioPublicDto>();
            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                users.Add(new UsuarioPublicDto(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetBoolean(3)));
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

            if (!IsValidPinFormat(req.Pin))
                return Results.BadRequest(new { message = "El PIN debe tener entre 4 y 8 dígitos numéricos." });

            string? rol = NormalizeRole(req.Rol);
            if (rol is null)
                return Results.BadRequest(new { message = "Rol inválido. Usa Cajera, Administrador o SuperAdmin." });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            if (await IsPinInUseByActiveUserAsync(conn, req.Pin, excludeUserId: null, ct))
            {
                return Results.Conflict(new { message = "Ese PIN ya está asignado a otro usuario activo." });
            }

            const string sql = """
                INSERT INTO [admin].[Usuarios] ([Nombre], [PinHash], [Rol], [Activo])
                OUTPUT INSERTED.[Id]
                VALUES (@Nombre, @PinHash, @Rol, 1);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(req.Pin));
            cmd.Parameters.AddWithValue("@Rol", rol);

            int id = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            return Results.Created($"/api/superadmin/usuarios/{id}", new UsuarioPublicDto(id, req.Nombre.Trim(), rol, true));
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
                {
                    return Results.Conflict(new { message = "No se puede cambiar el rol del último SuperAdmin activo." });
                }
            }

            const string sql = """
                UPDATE [admin].[Usuarios]
                SET [Nombre] = @Nombre, [Rol] = @Rol
                WHERE [Id] = @Id;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Nombre", req.Nombre.Trim());
            cmd.Parameters.AddWithValue("@Rol", rol);
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(new UsuarioPublicDto(id, req.Nombre.Trim(), rol, current.Activo));
        });

        group.MapPatch("/{id:int}/pin", async (
            int id,
            ChangePinRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (!IsValidPinFormat(req.Pin))
                return Results.BadRequest(new { message = "El PIN debe tener entre 4 y 8 dígitos numéricos." });

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            UsuarioPublicDto? current = await GetByIdAsync(conn, id, ct);
            if (current is null)
                return Results.NotFound(new { message = "Usuario no encontrado." });

            if (await IsPinInUseByActiveUserAsync(conn, req.Pin, excludeUserId: id, ct))
            {
                return Results.Conflict(new { message = "Ese PIN ya está asignado a otro usuario activo." });
            }

            const string sql = "UPDATE [admin].[Usuarios] SET [PinHash] = @PinHash WHERE [Id] = @Id;";
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(req.Pin));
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
                {
                    return Results.Conflict(new { message = "No se puede desactivar al último SuperAdmin activo." });
                }
            }

            const string sql = "UPDATE [admin].[Usuarios] SET [Activo] = @Activo WHERE [Id] = @Id;";
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", id);
            cmd.Parameters.AddWithValue("@Activo", req.Activo);
            await cmd.ExecuteNonQueryAsync(ct);

            return Results.Ok(current with { Activo = req.Activo });
        });

        return app;
    }

    private static bool IsValidPinFormat(string? pin)
    {
        if (string.IsNullOrWhiteSpace(pin)) return false;
        string trimmed = pin.Trim();
        return trimmed.Length is >= 4 and <= 8 && trimmed.All(char.IsDigit);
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

    private static async Task<UsuarioPublicDto?> GetByIdAsync(SqlConnection conn, int id, CancellationToken ct)
    {
        const string sql = "SELECT [Id], [Nombre], [Rol], [Activo] FROM [admin].[Usuarios] WHERE [Id] = @Id;";
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Id", id);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new UsuarioPublicDto(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetBoolean(3));
    }

    private static async Task<int> CountActiveSuperAdminsAsync(SqlConnection conn, CancellationToken ct)
    {
        const string sql = "SELECT COUNT(1) FROM [admin].[Usuarios] WHERE [Rol] = N'SuperAdmin' AND [Activo] = 1;";
        await using var cmd = new SqlCommand(sql, conn);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
    }
}
