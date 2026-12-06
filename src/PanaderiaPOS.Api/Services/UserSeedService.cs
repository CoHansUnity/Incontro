using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Seeds default Cajera, Administrador, and SuperAdmin users with 6-digit PINs and admin remote credentials.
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
            var defaults = new (string Nombre, string Pin, string Rol, string? Username, string? Password)[]
            {
                ("Cajera Demo", "147258", "Cajera", null, null),
                ("Administrador Panadería", "951753", "Administrador", "admin.incontro", "Incontro2026!"),
                ("Super Usuario (Soporte/Dueño)", "777777", "SuperAdmin", "soporte.incontro", "Reactor5#2026")
            };

            foreach (var item in defaults)
            {
                await using var cmd = new SqlCommand(insertSql, connection);
                cmd.Parameters.AddWithValue("@Nombre", item.Nombre);
                cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(item.Pin));
                cmd.Parameters.AddWithValue("@Rol", item.Rol);
                cmd.Parameters.AddWithValue("@Username", (object?)item.Username ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@PasswordHash",
                    item.Password is null ? DBNull.Value : PinHasher.HashPin(item.Password));
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
            return;
        }

        // Actualizar usuarios semilla existentes si aún conservan PINs legacy de 4 dígitos o les falta Username/PasswordHash
        await UpgradeLegacySeedAsync(connection, "Cajera", "1234", "147258", null, null, cancellationToken);
        await UpgradeLegacySeedAsync(connection, "Administrador", "9999", "951753", "admin.incontro", "Incontro2026!", cancellationToken);
        await EnsureRemoteCredentialsForRoleAsync(connection, "SuperAdmin", "soporte.incontro", "Reactor5#2026", cancellationToken);

        await using var superCmd = new SqlCommand(
            "SELECT COUNT(1) FROM [admin].[Usuarios] WHERE [Rol] = N'SuperAdmin';",
            connection);
        int superCount = Convert.ToInt32(await superCmd.ExecuteScalarAsync(cancellationToken));
        if (superCount == 0)
        {
            await using var cmd = new SqlCommand(insertSql, connection);
            cmd.Parameters.AddWithValue("@Nombre", "Super Usuario (Soporte/Dueño)");
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin("777777"));
            cmd.Parameters.AddWithValue("@Rol", "SuperAdmin");
            cmd.Parameters.AddWithValue("@Username", "soporte.incontro");
            cmd.Parameters.AddWithValue("@PasswordHash", PinHasher.HashPin("Reactor5#2026"));
            await cmd.ExecuteNonQueryAsync(cancellationToken);
        }
    }

    private static async Task UpgradeLegacySeedAsync(
        SqlConnection connection,
        string rol,
        string legacyPin,
        string newPin,
        string? defaultUsername,
        string? defaultPassword,
        CancellationToken ct)
    {
        const string selectSql = """
            SELECT [Id], [PinHash], [Username], [PasswordHash]
            FROM [admin].[Usuarios]
            WHERE [Rol] = @Rol AND [Activo] = 1;
            """;

        var targets = new List<(int Id, bool NeedsPinUpgrade, bool NeedsCreds)>();
        await using (var cmd = new SqlCommand(selectSql, connection))
        {
            cmd.Parameters.AddWithValue("@Rol", rol);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                int id = r.GetInt32(0);
                string pinHash = r.GetString(1);
                bool hasUsername = !r.IsDBNull(2) && !string.IsNullOrWhiteSpace(r.GetString(2));
                bool hasPassword = !r.IsDBNull(3) && !string.IsNullOrWhiteSpace(r.GetString(3));
                bool isLegacyPin = PinHasher.VerifyPin(legacyPin, pinHash);
                bool needsCreds = defaultUsername is not null && (!hasUsername || !hasPassword);
                if (isLegacyPin || needsCreds)
                {
                    targets.Add((id, isLegacyPin, needsCreds));
                }
            }
        }

        foreach (var t in targets)
        {
            if (t.NeedsPinUpgrade)
            {
                await using var upPin = new SqlCommand(
                    "UPDATE [admin].[Usuarios] SET [PinHash] = @PinHash WHERE [Id] = @Id;",
                    connection);
                upPin.Parameters.AddWithValue("@Id", t.Id);
                upPin.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(newPin));
                await upPin.ExecuteNonQueryAsync(ct);
            }

            if (t.NeedsCreds && defaultUsername is not null && defaultPassword is not null)
            {
                await using var upCred = new SqlCommand(
                    """
                    UPDATE [admin].[Usuarios]
                    SET [Username] = COALESCE([Username], @Username),
                        [PasswordHash] = COALESCE([PasswordHash], @PasswordHash)
                    WHERE [Id] = @Id
                      AND NOT EXISTS (SELECT 1 FROM [admin].[Usuarios] WHERE [Username] = @Username AND [Id] <> @Id);
                    """,
                    connection);
                upCred.Parameters.AddWithValue("@Id", t.Id);
                upCred.Parameters.AddWithValue("@Username", defaultUsername);
                upCred.Parameters.AddWithValue("@PasswordHash", PinHasher.HashPin(defaultPassword));
                await upCred.ExecuteNonQueryAsync(ct);
            }
        }
    }

    private static async Task EnsureRemoteCredentialsForRoleAsync(
        SqlConnection connection,
        string rol,
        string defaultUsername,
        string defaultPassword,
        CancellationToken ct)
    {
        const string selectSql = """
            SELECT TOP 1 [Id], [Username], [PasswordHash]
            FROM [admin].[Usuarios]
            WHERE [Rol] = @Rol AND [Activo] = 1
            ORDER BY [Id];
            """;

        int? targetId = null;
        await using (var cmd = new SqlCommand(selectSql, connection))
        {
            cmd.Parameters.AddWithValue("@Rol", rol);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct))
            {
                bool hasUser = !r.IsDBNull(1) && !string.IsNullOrWhiteSpace(r.GetString(1));
                bool hasPass = !r.IsDBNull(2) && !string.IsNullOrWhiteSpace(r.GetString(2));
                if (!hasUser || !hasPass)
                {
                    targetId = r.GetInt32(0);
                }
            }
        }

        if (targetId.HasValue)
        {
            await using var up = new SqlCommand(
                """
                UPDATE [admin].[Usuarios]
                SET [Username] = COALESCE([Username], @Username),
                    [PasswordHash] = COALESCE([PasswordHash], @PasswordHash)
                WHERE [Id] = @Id
                  AND NOT EXISTS (SELECT 1 FROM [admin].[Usuarios] WHERE [Username] = @Username AND [Id] <> @Id);
                """,
                connection);
            up.Parameters.AddWithValue("@Id", targetId.Value);
            up.Parameters.AddWithValue("@Username", defaultUsername);
            up.Parameters.AddWithValue("@PasswordHash", PinHasher.HashPin(defaultPassword));
            await up.ExecuteNonQueryAsync(ct);
        }
    }
}
