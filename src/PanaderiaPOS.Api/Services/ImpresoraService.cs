using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

public sealed class ImpresoraService
{
    private static readonly HashSet<string> ValidModes = new(StringComparer.OrdinalIgnoreCase)
    {
        "local-bridge",
        "remote-agent",
        "browser-only"
    };

    private readonly SqlConnectionFactory _connectionFactory;

    public ImpresoraService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task<ImpresoraConfigDto> GetConfigAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT TOP 1 [Id], [ModoImpresion], [IpImpresora], [Puerto], [AnchoPapelMm],
                   [CorteParcial], [ImprimirComandas], [RemoteAgentUrl], [FechaActualizacion]
            FROM [pos].[ImpresoraConfig]
            WHERE [Id] = 1;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (await r.ReadAsync(ct))
        {
            return new ImpresoraConfigDto(
                r.GetInt32(0),
                r.GetString(1),
                r.GetString(2),
                r.GetInt32(3),
                r.GetInt32(4),
                r.GetBoolean(5),
                r.GetBoolean(6),
                r.IsDBNull(7) ? null : r.GetString(7),
                r.GetDateTime(8));
        }

        return new ImpresoraConfigDto(
            1,
            "local-bridge",
            "192.168.1.200",
            9100,
            80,
            true,
            true,
            "http://localhost:5155",
            DateTime.UtcNow);
    }

    public async Task<ImpresoraConfigDto> UpdateConfigAsync(UpdateImpresoraConfigRequest req, CancellationToken ct = default)
    {
        string modo = ValidModes.Contains(req.ModoImpresion?.Trim() ?? string.Empty)
            ? req.ModoImpresion!.Trim().ToLowerInvariant()
            : "local-bridge";
        string ip = string.IsNullOrWhiteSpace(req.IpImpresora) ? "192.168.1.200" : req.IpImpresora.Trim();
        int puerto = req.Puerto is > 0 and <= 65535 ? req.Puerto : 9100;
        int ancho = req.AnchoPapelMm is 58 or 80 ? req.AnchoPapelMm : 80;
        string? remoteUrl = string.IsNullOrWhiteSpace(req.RemoteAgentUrl) ? null : req.RemoteAgentUrl.Trim();

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            IF EXISTS (SELECT 1 FROM [pos].[ImpresoraConfig] WHERE [Id] = 1)
            BEGIN
                UPDATE [pos].[ImpresoraConfig]
                SET [ModoImpresion] = @Modo,
                    [IpImpresora] = @Ip,
                    [Puerto] = @Puerto,
                    [AnchoPapelMm] = @Ancho,
                    [CorteParcial] = @CorteParcial,
                    [ImprimirComandas] = @ImprimirComandas,
                    [RemoteAgentUrl] = @RemoteUrl,
                    [FechaActualizacion] = GETUTCDATE()
                WHERE [Id] = 1;
            END
            ELSE
            BEGIN
                INSERT INTO [pos].[ImpresoraConfig] (
                    [Id], [ModoImpresion], [IpImpresora], [Puerto], [AnchoPapelMm],
                    [CorteParcial], [ImprimirComandas], [RemoteAgentUrl], [FechaActualizacion]
                )
                VALUES (1, @Modo, @Ip, @Puerto, @Ancho, @CorteParcial, @ImprimirComandas, @RemoteUrl, GETUTCDATE());
            END
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Modo", modo);
        cmd.Parameters.AddWithValue("@Ip", ip);
        cmd.Parameters.AddWithValue("@Puerto", puerto);
        cmd.Parameters.AddWithValue("@Ancho", ancho);
        cmd.Parameters.AddWithValue("@CorteParcial", req.CorteParcial);
        cmd.Parameters.AddWithValue("@ImprimirComandas", req.ImprimirComandas);
        cmd.Parameters.AddWithValue("@RemoteUrl", (object?)remoteUrl ?? DBNull.Value);
        await cmd.ExecuteNonQueryAsync(ct);

        return await GetConfigAsync(ct);
    }

    public async Task<(FolioDto Folio, string CajeraNombre)?> GetFolioWithCashierAsync(int folioId, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[ClienteUuid], f.[TipoCanal], f.[Estado],
                   f.[Subtotal], f.[Anticipo], f.[SaldoPendiente], f.[MetodoPago],
                   f.[FechaCreacion], f.[FechaCierre], f.[CajeraId],
                   f.[ClienteId], f.[ClienteNombre], f.[ClienteTelefono], f.[ClienteDireccion],
                   f.[BancoTransferencia], f.[ReferenciaTransferencia], f.[TitularTransferencia], f.[TransferenciaVerificada],
                   f.[EstadoPago], f.[FechaLiquidacion], f.[MetodoPagoLiquidacion],
                   f.[BancoLiquidacion], f.[ReferenciaLiquidacion], f.[UsuarioLiquidacion],
                   f.[EfectivoRecibido], f.[Cambio], f.[ClientRequestId], f.[Notas],
                   ISNULL(u.[Nombre], N'Cajera') AS CajeraNombre,
                   ISNULL(f.[CasoOperativo], N'Mostrador'), ISNULL(f.[OrigenPedido], N'Mostrador'),
                   ISNULL(f.[EsProgramado], 0), f.[FechaHoraEntrega], f.[NumeroMesa],
                   f.[PagoConEfectivo], f.[VueltoDomicilio], ISNULL(f.[RequiereFactura], 0),
                   f.[CondicionPago], f.[DetallesPastelJson], f.[AutorizadoPorUsuarioId],
                   f.[AutorizadoPorNombre], f.[TomadoPorUsuarioId], f.[TomadoPorNombre],
                   ISNULL(f.[Entregado], 0), f.[FechaHoraConfirmacionEntrega],
                   f.[EntregadoPorUsuarioId], f.[EntregadoPorNombre],
                   f.[NombreClienteOrden], f.[UsuarioVendedorId],
                   ISNULL(uv.[Nombre], ISNULL(u.[Nombre], N'Cajera')) AS VendedorNombre
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = ISNULL(f.[UsuarioVendedorId], f.[CajeraId])
            WHERE f.[Id] = @Id;
            """;

        FolioDto? head = null;
        string cajera = "Cajera";
        await using (var cmd = new SqlCommand(sql, conn))
        {
            cmd.Parameters.AddWithValue("@Id", folioId);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return null;

            cajera = r.GetString(30);
            head = new FolioDto(
                r.GetInt32(0),
                r.GetInt32(1),
                r.IsDBNull(2) ? null : r.GetString(2),
                r.GetString(3),
                r.GetString(4),
                r.GetDecimal(5),
                r.GetDecimal(6),
                r.GetDecimal(7),
                r.IsDBNull(8) ? null : r.GetString(8),
                r.GetDateTime(9),
                r.IsDBNull(10) ? null : r.GetDateTime(10),
                r.GetInt32(11),
                r.IsDBNull(12) ? null : r.GetInt32(12),
                r.IsDBNull(13) ? null : r.GetString(13),
                r.IsDBNull(14) ? null : r.GetString(14),
                r.IsDBNull(15) ? null : r.GetString(15),
                Array.Empty<FolioDetalleDto>(),
                r.IsDBNull(16) ? null : r.GetString(16),
                r.IsDBNull(17) ? null : r.GetString(17),
                r.IsDBNull(18) ? null : r.GetString(18),
                r.IsDBNull(19) || r.GetBoolean(19),
                r.IsDBNull(20) ? "Pagado" : r.GetString(20),
                r.IsDBNull(21) ? null : r.GetDateTime(21),
                r.IsDBNull(22) ? null : r.GetString(22),
                r.IsDBNull(23) ? null : r.GetString(23),
                r.IsDBNull(24) ? null : r.GetString(24),
                r.IsDBNull(25) ? null : r.GetString(25),
                r.IsDBNull(26) ? null : r.GetDecimal(26),
                r.IsDBNull(27) ? null : r.GetDecimal(27),
                r.IsDBNull(28) ? null : r.GetString(28),
                r.IsDBNull(29) ? null : r.GetString(29),
                r.GetString(31),
                r.GetString(32),
                r.GetBoolean(33),
                r.IsDBNull(34) ? null : r.GetDateTime(34),
                r.IsDBNull(35) ? null : r.GetString(35),
                r.IsDBNull(36) ? null : r.GetDecimal(36),
                r.IsDBNull(37) ? null : r.GetDecimal(37),
                r.GetBoolean(38),
                r.IsDBNull(39) ? null : r.GetString(39),
                r.IsDBNull(40) ? null : r.GetString(40),
                r.IsDBNull(41) ? null : r.GetInt32(41),
                r.IsDBNull(42) ? null : r.GetString(42),
                r.IsDBNull(43) ? null : r.GetInt32(43),
                r.IsDBNull(44) ? null : r.GetString(44),
                r.GetBoolean(45),
                r.IsDBNull(46) ? null : r.GetDateTime(46),
                r.IsDBNull(47) ? null : r.GetInt32(47),
                r.IsDBNull(48) ? null : r.GetString(48),
                NombreClienteOrden: r.IsDBNull(49) ? null : r.GetString(49),
                UsuarioVendedorId: r.IsDBNull(50) ? null : r.GetInt32(50),
                VendedorNombre: r.IsDBNull(51) ? null : r.GetString(51));
        }

        const string detSql = """
            SELECT d.[Id], d.[FolioId], d.[ProductoId], p.[Nombre], c.[DestinoImpresion],
                   d.[DescripcionLibre], d.[Cantidad], d.[PrecioUnitario], d.[Importe]
            FROM [pos].[FolioDetalles] d
            LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
            LEFT JOIN [pos].[Categorias] c ON c.[Id] = p.[CategoriaId]
            WHERE d.[FolioId] = @FolioId
            ORDER BY d.[Id];
            """;

        var detalles = new List<FolioDetalleDto>();
        await using (var cmd = new SqlCommand(detSql, conn))
        {
            cmd.Parameters.AddWithValue("@FolioId", folioId);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                detalles.Add(new FolioDetalleDto(
                    r.GetInt32(0),
                    r.GetInt32(1),
                    r.IsDBNull(2) ? null : r.GetInt32(2),
                    r.IsDBNull(3) ? null : r.GetString(3),
                    r.IsDBNull(4) ? "Cocina" : r.GetString(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.GetDecimal(6),
                    r.GetDecimal(7),
                    r.GetDecimal(8)));
            }
        }

        return (head with { Detalles = detalles }, cajera);
    }

    public async Task<CorteResumenDto?> GetCorteByIdAsync(int corteId, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id], [TipoCorte], [FolioInicial], [FolioFinal],
                   [TotalMostrador], [TotalDomicilio],
                   [TotalEfectivo], [TotalTransferencia], [TotalTarjeta], [TotalPrecioAbierto],
                   [FoliosPagadosCount], [FoliosPendientesCount], [FoliosCanceladosCount],
                   [Usuario], [FechaCorte], [Notas],
                   ISNULL([TotalMesa], 0) AS TotalMesa,
                   ISNULL([FacturasPedidas], 0) AS FacturasPedidas,
                   ISNULL([TotalFacturado], 0) AS TotalFacturado,
                   ISNULL([FoliosConSaldoPendienteCount], 0) AS FoliosConSaldoPendienteCount,
                   ISNULL([SaldosPendientesPorCobrar], 0) AS SaldosPendientesPorCobrar,
                   ISNULL([FondoInicial], 0) AS FondoInicial,
                   [FondoSalidaContado]
            FROM [pos].[CortesCaja]
            WHERE [Id] = @Id;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Id", corteId);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;

        decimal totalMost = r.GetDecimal(4);
        decimal totalDom = r.GetDecimal(5);
        decimal totalMesa = r.GetDecimal(16);
        int facturasCount = r.GetInt32(17);
        decimal totalFacturado = r.GetDecimal(18);
        int foliosSaldoCount = r.GetInt32(19);
        decimal saldosPendientes = r.GetDecimal(20);
        decimal fondoIni = r.GetDecimal(21);
        decimal? fondoSalida = r.IsDBNull(22) ? null : r.GetDecimal(22);

        return new CorteResumenDto(
            r.GetInt32(0),
            r.GetString(1),
            r.GetInt32(2),
            r.GetInt32(3),
            totalMost,
            totalDom,
            r.GetDecimal(6),
            r.GetDecimal(7),
            r.GetDecimal(8),
            r.GetDecimal(9),
            r.GetInt32(10),
            r.GetInt32(11),
            r.GetInt32(12),
            r.GetString(13),
            r.GetDateTime(14),
            r.IsDBNull(15) ? null : r.GetString(15),
            FondoInicial: fondoIni,
            FondoSalidaContado: fondoSalida,
            SaldosPendientesPorCobrar: saldosPendientes,
            TotalFacturacionDescontada: totalFacturado,
            TotalMesa: totalMesa,
            TotalFacturasExcluidas: totalFacturado,
            TotalGeneralConFacturas: totalMost + totalDom + totalMesa + totalFacturado,
            FoliosConSaldoPendienteCount: foliosSaldoCount);
    }
}
