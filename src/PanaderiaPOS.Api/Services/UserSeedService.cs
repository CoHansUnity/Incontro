using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Seeds default Cajera, Administrador, and SuperAdmin PIN users.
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
            INSERT INTO [admin].[Usuarios] ([Nombre], [PinHash], [Rol], [Activo])
            VALUES (@Nombre, @PinHash, @Rol, 1);
            """;

        if (count == 0)
        {
            var defaults = new[]
            {
                (Nombre: "Cajera Demo", Pin: "1234", Rol: "Cajera"),
                (Nombre: "Administrador Panadería", Pin: "9999", Rol: "Administrador"),
                (Nombre: "Super Usuario (Soporte/Dueño)", Pin: "777777", Rol: "SuperAdmin")
            };

            foreach (var item in defaults)
            {
                await using var cmd = new SqlCommand(insertSql, connection);
                cmd.Parameters.AddWithValue("@Nombre", item.Nombre);
                cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(item.Pin));
                cmd.Parameters.AddWithValue("@Rol", item.Rol);
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
            return;
        }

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
            await cmd.ExecuteNonQueryAsync(cancellationToken);
        }
    }
}
