using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Seeds default Cajera, Administrador, and SuperAdmin users with 6-digit PINs and remote credentials.
/// </summary>
public sealed class UserSeedService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public UserSeedService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task EnsureDefaultUsersAsync(CancellationToken cancellationToken = default)
    {
        await using SqlConnection connection = _connectionFactory.CreateConnection();
        await connection.OpenAsync(cancellationToken);

        await using var countCmd = new SqlCommand("SELECT COUNT(1) FROM [admin].[Usuarios];", connection);
        int count = Convert.ToInt32(await countCmd.ExecuteScalarAsync(cancellationToken));

        const string insertSql = """
            INSERT INTO [admin].[Usuarios] ([Nombre], [PinHash], [Rol], [Activo], [Username], [PasswordHash])
            VALUES (@Nombre, @PinHash, @Rol, 1, @Username, @PasswordHash);
            """;

        if (count == 0)
        {
            var defaults = new[]
            {
                (Nombre: "Cajera Demo", Pin: "147258", Rol: "Cajera", User: (string?)null, Pass: (string?)null),
                (Nombre: "Administrador Panadería", Pin: "951753", Rol: "Administrador", User: (string?)"admin.incontro", Pass: (string?)"Incontro2026!"),
                (Nombre: "Super Usuario", Pin: "777777", Rol: "SuperAdmin", User: (string?)"soporte.incontro", Pass: (string?)"Reactor5#2026")
            };

            foreach (var item in defaults)
            {
                await using var cmd = new SqlCommand(insertSql, connection);
                cmd.Parameters.AddWithValue("@Nombre", item.Nombre);
                cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(item.Pin));
                cmd.Parameters.AddWithValue("@Rol", item.Rol);
                cmd.Parameters.AddWithValue("@Username", (object?)item.User ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@PasswordHash", item.Pass is not null ? PinHasher.HashPin(item.Pass) : DBNull.Value);
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
            return;
        }

        // Ensure remote credentials & 6-digit default PINs exist on upgraded DBs
        await EnsureRemoteCredentialAsync(connection, "Administrador", "admin.incontro", "Incontro2026!", "951753", cancellationToken);
        await EnsureRemoteCredentialAsync(connection, "SuperAdmin", "soporte.incontro", "Reactor5#2026", "777777", cancellationToken);
        await UpgradeLegacyCajeraPinAsync(connection, cancellationToken);
    }

    private static async Task EnsureRemoteCredentialAsync(
        SqlConnection conn,
        string rol,
        string username,
        string password,
        string sixDigitPin,
        CancellationToken ct)
    {
        const string checkSql = "SELECT TOP 1 [Id], [PinHash], [Username] FROM [admin].[Usuarios] WHERE [Rol] = @Rol AND [Activo] = 1 ORDER BY [Id];";
        int? id = null;
        string? existingPinHash = null;
        string? existingUser = null;

        await using (var cmd = new SqlCommand(checkSql, conn))
        {
            cmd.Parameters.AddWithValue("@Rol", rol);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct))
            {
                id = r.GetInt32(0);
                existingPinHash = r.GetString(1);
                existingUser = r.IsDBNull(2) ? null : r.GetString(2);
            }
        }

        if (id is null)
        {
            const string insertSql = """
                INSERT INTO [admin].[Usuarios] ([Nombre], [PinHash], [Rol], [Activo], [Username], [PasswordHash])
                VALUES (@Nombre, @PinHash, @Rol, 1, @Username, @PasswordHash);
                """;
            await using var cmd = new SqlCommand(insertSql, conn);
            cmd.Parameters.AddWithValue("@Nombre", rol == "SuperAdmin" ? "Super Usuario" : "Administrador Panadería");
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(sixDigitPin));
            cmd.Parameters.AddWithValue("@Rol", rol);
            cmd.Parameters.AddWithValue("@Username", username);
            cmd.Parameters.AddWithValue("@PasswordHash", PinHasher.HashPin(password));
            await cmd.ExecuteNonQueryAsync(ct);
            return;
        }

        if (string.IsNullOrWhiteSpace(existingUser))
        {
            bool hasLegacy9999 = PinHasher.VerifyPin("9999", existingPinHash!);
            const string updSql = """
                UPDATE [admin].[Usuarios]
                SET [Username] = @Username,
                    [PasswordHash] = @PasswordHash,
                    [PinHash] = CASE WHEN @ReplacePin = 1 THEN @NewPinHash ELSE [PinHash] END
                WHERE [Id] = @Id;
                """;
            await using var cmd = new SqlCommand(updSql, conn);
            cmd.Parameters.AddWithValue("@Id", id.Value);
            cmd.Parameters.AddWithValue("@Username", username);
            cmd.Parameters.AddWithValue("@PasswordHash", PinHasher.HashPin(password));
            cmd.Parameters.AddWithValue("@ReplacePin", hasLegacy9999 ? 1 : 0);
            cmd.Parameters.AddWithValue("@NewPinHash", PinHasher.HashPin(sixDigitPin));
            await cmd.ExecuteNonQueryAsync(ct);
        }
    }

    private static async Task UpgradeLegacyCajeraPinAsync(SqlConnection conn, CancellationToken ct)
    {
        const string sql = "SELECT [Id], [PinHash] FROM [admin].[Usuarios] WHERE [Rol] = N'Cajera' AND [Activo] = 1;";
        int? legacyId = null;
        await using (var cmd = new SqlCommand(sql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                if (PinHasher.VerifyPin("1234", r.GetString(1)))
                {
                    legacyId = r.GetInt32(0);
                    break;
                }
            }
        }

        if (legacyId is int id)
        {
            await using var upd = new SqlCommand("UPDATE [admin].[Usuarios] SET [PinHash] = @PinHash WHERE [Id] = @Id;", conn);
            upd.Parameters.AddWithValue("@Id", id);
            upd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin("147258"));
            await upd.ExecuteNonQueryAsync(ct);
        }
    }
}
