using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Applies idempotent schema extensions at startup without altering existing data.
/// </summary>
public sealed class SchemaMigrationService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public SchemaMigrationService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task EnsureSchemaUpgradesAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            IF COL_LENGTH('pos.Folios', 'BancoTransferencia') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [BancoTransferencia] NVARCHAR(40) NULL;');

            IF COL_LENGTH('pos.Folios', 'ReferenciaTransferencia') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [ReferenciaTransferencia] NVARCHAR(60) NULL;');

            IF COL_LENGTH('pos.Folios', 'TitularTransferencia') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [TitularTransferencia] NVARCHAR(120) NULL;');

            IF COL_LENGTH('pos.Folios', 'TransferenciaVerificada') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [TransferenciaVerificada] BIT NOT NULL CONSTRAINT [DF_Folios_TransferenciaVerificada] DEFAULT (1);');

            IF COL_LENGTH('pos.Clientes', 'ReferenciasEntrega') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [ReferenciasEntrega] NVARCHAR(250) NULL;');

            IF COL_LENGTH('pos.Clientes', 'Email') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [Email] NVARCHAR(120) NULL;');

            IF COL_LENGTH('pos.Clientes', 'RFC') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [RFC] NVARCHAR(20) NULL;');

            IF COL_LENGTH('pos.Clientes', 'Activo') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [Activo] BIT NOT NULL CONSTRAINT [DF_Clientes_Activo] DEFAULT (1);');
            """;

        await using var cmd = new SqlCommand(sql, conn);
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
