using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

public sealed class LiquidadosCorteXService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public LiquidadosCorteXService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task<LiquidadosCorteXResponse> GetLiquidadosCorteXAsync(
        int? corteId,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        var cortesX = new List<CorteXOptionDto>
        {
            new(0, "Corte X Actual (En curso)", null, 0, 0)
        };

        const string cortesSql = """
            SELECT TOP 20 [Id], [FechaCorte], [FolioInicial], [FolioFinal], [Usuario]
            FROM [pos].[CortesCaja]
            WHERE [TipoCorte] = N'X'
            ORDER BY [FechaCorte] DESC, [Id] DESC;
            """;

        await using (var cmd = new SqlCommand(cortesSql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                int id = r.GetInt32(0);
                DateTime fecha = r.GetDateTime(1);
                int fIni = r.GetInt32(2);
                int fFin = r.GetInt32(3);
                string usuario = r.GetString(4);
                string label = $"Corte X #{id} · {fecha:dd/MM/yyyy HH:mm} · #{fIni}-#{fFin} ({usuario})";
                cortesX.Add(new CorteXOptionDto(id, label, fecha, fIni, fFin));
            }
        }

        int selectedId = corteId is > 0 ? corteId.Value : 0;
        var folios = new List<LiquidadoCorteXFolioDto>();

        if (selectedId > 0)
        {
            CorteXOptionDto? target = cortesX.FirstOrDefault(c => c.Id == selectedId);
            if (target is null)
            {
                const string oneSql = """
                    SELECT [Id], [FechaCorte], [FolioInicial], [FolioFinal], [Usuario]
                    FROM [pos].[CortesCaja]
                    WHERE [Id] = @Id AND [TipoCorte] = N'X';
                    """;
                await using var oneCmd = new SqlCommand(oneSql, conn);
                oneCmd.Parameters.AddWithValue("@Id", selectedId);
                await using SqlDataReader r = await oneCmd.ExecuteReaderAsync(ct);
                if (await r.ReadAsync(ct))
                {
                    DateTime fecha = r.GetDateTime(1);
                    int fIni = r.GetInt32(2);
                    int fFin = r.GetInt32(3);
                    target = new CorteXOptionDto(selectedId, $"Corte X #{selectedId}", fecha, fIni, fFin);
                    cortesX.Add(target);
                }
            }

            if (target is null)
            {
                return new LiquidadosCorteXResponse(selectedId, cortesX, folios);
            }

            const string histSql = """
                SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion], f.[FechaLiquidacion],
                       f.[TipoCanal], f.[CasoOperativo], c.[Nombre], f.[NombreClienteOrden],
                       f.[Subtotal], f.[MetodoPago], f.[MetodoPagoLiquidacion],
                       ISNULL(f.[Entregado], 0) AS Entregado, f.[FechaEntrega],
                       ue.[Nombre] AS UsuarioEntregaNombre,
                       ISNULL(uv.[Nombre], ISNULL(uc.[Nombre], N'Cajera')) AS CajeraNombre
                FROM [pos].[Folios] f
                LEFT JOIN [pos].[Clientes] c ON c.[Id] = f.[ClienteId]
                LEFT JOIN [admin].[Usuarios] ue ON ue.[Id] = f.[UsuarioEntregaId]
                LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = f.[UsuarioVendedorId]
                LEFT JOIN [admin].[Usuarios] uc ON uc.[Id] = f.[CajeraId]
                WHERE f.[Estado] = N'Pagada'
                  AND f.[SaldoPendiente] <= 0
                  AND f.[NumeroFolioConsecutivo] BETWEEN @FolioIni AND @FolioFin
                  AND f.[FechaCreacion] <= @FechaCorte
                ORDER BY ISNULL(f.[Entregado], 0) ASC, f.[NumeroFolioConsecutivo] DESC;
                """;

            await using var cmd = new SqlCommand(histSql, conn);
            cmd.Parameters.AddWithValue("@FolioIni", target.FolioInicial);
            cmd.Parameters.AddWithValue("@FolioFin", target.FolioFinal);
            cmd.Parameters.AddWithValue("@FechaCorte", target.FechaCorte ?? DateTime.Now);
            await ReadFoliosAsync(cmd, folios, ct);
        }
        else
        {
            DateTime since = new(2000, 1, 1);
            const string lastZSql = """
                SELECT TOP 1 [FechaCorte]
                FROM [pos].[CortesCaja]
                WHERE [TipoCorte] = N'Z'
                ORDER BY [FechaCorte] DESC, [Id] DESC;
                """;
            await using (var zCmd = new SqlCommand(lastZSql, conn))
            {
                object? zObj = await zCmd.ExecuteScalarAsync(ct);
                if (zObj is not null && zObj != DBNull.Value)
                {
                    since = Convert.ToDateTime(zObj);
                }
            }

            const string activeSql = """
                SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion], f.[FechaLiquidacion],
                       f.[TipoCanal], f.[CasoOperativo], c.[Nombre], f.[NombreClienteOrden],
                       f.[Subtotal], f.[MetodoPago], f.[MetodoPagoLiquidacion],
                       ISNULL(f.[Entregado], 0) AS Entregado, f.[FechaEntrega],
                       ue.[Nombre] AS UsuarioEntregaNombre,
                       ISNULL(uv.[Nombre], ISNULL(uc.[Nombre], N'Cajera')) AS CajeraNombre
                FROM [pos].[Folios] f
                LEFT JOIN [pos].[Clientes] c ON c.[Id] = f.[ClienteId]
                LEFT JOIN [admin].[Usuarios] ue ON ue.[Id] = f.[UsuarioEntregaId]
                LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = f.[UsuarioVendedorId]
                LEFT JOIN [admin].[Usuarios] uc ON uc.[Id] = f.[CajeraId]
                WHERE f.[Estado] = N'Pagada'
                  AND f.[SaldoPendiente] <= 0
                  AND (
                    f.[FechaCreacion] >= @Since
                    OR (f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since)
                  )
                ORDER BY ISNULL(f.[Entregado], 0) ASC, f.[NumeroFolioConsecutivo] DESC;
                """;

            await using var cmd = new SqlCommand(activeSql, conn);
            cmd.Parameters.AddWithValue("@Since", since);
            await ReadFoliosAsync(cmd, folios, ct);
        }

        return new LiquidadosCorteXResponse(selectedId, cortesX, folios);
    }

    private static async Task ReadFoliosAsync(
        SqlCommand cmd,
        List<LiquidadoCorteXFolioDto> target,
        CancellationToken ct)
    {
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            target.Add(new LiquidadoCorteXFolioDto(
                r.GetInt32(0),
                r.GetInt32(1),
                r.GetDateTime(2),
                r.IsDBNull(3) ? null : r.GetDateTime(3),
                r.GetString(4),
                r.IsDBNull(5) ? null : r.GetString(5),
                r.IsDBNull(6) ? null : r.GetString(6),
                r.IsDBNull(7) ? null : r.GetString(7),
                r.GetDecimal(8),
                r.GetString(9),
                r.IsDBNull(10) ? null : r.GetString(10),
                r.GetBoolean(11),
                r.IsDBNull(12) ? null : r.GetDateTime(12),
                r.IsDBNull(13) ? null : r.GetString(13),
                r.GetString(14)));
        }
    }
}
