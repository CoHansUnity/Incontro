using Microsoft.Data.SqlClient;

namespace PanaderiaPOS.Api.Data;

public sealed class SqlConnectionFactory
{
    private readonly string _connectionString;

    public SqlConnectionFactory(IConfiguration configuration)
    {
        _connectionString = configuration.GetConnectionString("PanaderiaPosDb")
            ?? throw new InvalidOperationException("Connection string 'PanaderiaPosDb' is missing.");
    }

    public SqlConnection CreateConnection() => new(_connectionString);
}
