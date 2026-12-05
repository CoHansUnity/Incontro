using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Seeds default Cajera and Maestro PIN users when admin.Usuarios is empty.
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
        if (count > 0)
        {
            return;
        }

        const string insertSql = """
            INSERT INTO [admin].[Usuarios] ([Nombre], [PinHash], [Rol], [Activo])
            VALUES (@Nombre, @PinHash, @Rol, 1);
            """;

        var defaults = new[]
        {
            (Nombre: "Cajera Mostrador", Pin: "1234", Rol: "Cajera"),
            (Nombre: "Maestro Panadero", Pin: "9999", Rol: "Maestro")
        };

        foreach (var item in defaults)
        {
            await using var cmd = new SqlCommand(insertSql, connection);
            cmd.Parameters.AddWithValue("@Nombre", item.Nombre);
            cmd.Parameters.AddWithValue("@PinHash", PinHasher.HashPin(item.Pin));
            cmd.Parameters.AddWithValue("@Rol", item.Rol);
            await cmd.ExecuteNonQueryAsync(cancellationToken);
        }
    }
}
