using ClosedXML.Excel;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Computes X/Z cash register cuts, persists cut snapshots, and exports multi-sheet Excel reports.
/// </summary>
public sealed class CorteService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public CorteService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task<CorteResumenDto> PreviewCorteXAsync(string usuario, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        return await ComputeCutSummaryAsync(conn, null, "X", usuario, notas: null, ct);
    }

    public async Task<EjecutarCorteResponse> EjecutarCorteAsync(
        EjecutarCorteRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        string tipo = string.Equals(req.TipoCorte, "Z", StringComparison.OrdinalIgnoreCase) ? "Z" : "X";
        if (!string.Equals(req.TipoCorte, "X", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(req.TipoCorte, "Z", StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("TipoCorte debe ser 'X' o 'Z'.");
        }

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(System.Data.IsolationLevel.ReadCommitted, ct);

        CorteResumenDto summary;
        decimal? fondoContado = req.FondoSalidaContado;
        decimal diferencia;
        string turnoEtiqueta = !string.IsNullOrWhiteSpace(req.TurnoEtiqueta)
            ? req.TurnoEtiqueta.Trim()
            : (tipo == "Z" ? "Cierre del Día" : (DateTime.Now.Hour < 15 ? "Matutino" : "Vespertino"));
        int id;
        DateTime fecha;

        try
        {
            summary = await ComputeCutSummaryAsync(conn, tx, tipo, usuario, req.Notas, ct);
            diferencia = fondoContado.HasValue
                ? (fondoContado.Value - summary.EfectivoEsperado)
                : 0m;

            const string insertSql = """
                INSERT INTO [pos].[CortesCaja] (
                    [TipoCorte], [FolioInicial], [FolioFinal],
                    [TotalMostrador], [TotalDomicilio], [TotalMesa],
                    [TotalEfectivo], [TotalTransferencia], [TotalTarjeta], [TotalPrecioAbierto],
                    [FoliosPagadosCount], [FoliosPendientesCount], [FoliosCanceladosCount],
                    [Usuario], [Notas], [TurnoId], [FondoInicial], [FondoSalidaContado], [TurnoEtiqueta],
                    [FacturasPedidas], [TotalFacturado],
                    [FoliosConSaldoPendienteCount], [SaldosPendientesPorCobrar]
                )
                OUTPUT INSERTED.[Id], INSERTED.[FechaCorte]
                VALUES (
                    @TipoCorte, @FolioInicial, @FolioFinal,
                    @TotalMostrador, @TotalDomicilio, @TotalMesa,
                    @TotalEfectivo, @TotalTransferencia, @TotalTarjeta, @TotalPrecioAbierto,
                    @FoliosPagadosCount, @FoliosPendientesCount, @FoliosCanceladosCount,
                    @Usuario, @Notas, @TurnoId, @FondoInicial, @FondoSalidaContado, @TurnoEtiqueta,
                    @FacturasPedidas, @TotalFacturado,
                    @FoliosConSaldoPendienteCount, @SaldosPendientesPorCobrar
                );
                """;

            await using var cmd = new SqlCommand(insertSql, conn, tx);
            cmd.Parameters.AddWithValue("@TipoCorte", summary.TipoCorte);
            cmd.Parameters.AddWithValue("@FolioInicial", summary.FolioInicial);
            cmd.Parameters.AddWithValue("@FolioFinal", summary.FolioFinal);
            cmd.Parameters.AddWithValue("@TotalMostrador", summary.TotalMostrador);
            cmd.Parameters.AddWithValue("@TotalDomicilio", summary.TotalDomicilio);
            cmd.Parameters.AddWithValue("@TotalMesa", summary.TotalMesa);
            cmd.Parameters.AddWithValue("@TotalEfectivo", summary.TotalEfectivo);
            cmd.Parameters.AddWithValue("@TotalTransferencia", summary.TotalTransferencia);
            cmd.Parameters.AddWithValue("@TotalTarjeta", summary.TotalTarjeta);
            cmd.Parameters.AddWithValue("@TotalPrecioAbierto", summary.TotalPrecioAbierto);
            cmd.Parameters.AddWithValue("@FoliosPagadosCount", summary.FoliosPagadosCount);
            cmd.Parameters.AddWithValue("@FoliosPendientesCount", summary.FoliosPendientesCount);
            cmd.Parameters.AddWithValue("@FoliosCanceladosCount", summary.FoliosCanceladosCount);
            cmd.Parameters.AddWithValue("@Usuario", usuario);
            cmd.Parameters.AddWithValue("@Notas", (object?)req.Notas?.Trim() ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@TurnoId", (object?)summary.TurnoId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@FondoInicial", summary.FondoInicial);
            cmd.Parameters.AddWithValue("@FondoSalidaContado", (object?)fondoContado ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@TurnoEtiqueta", turnoEtiqueta);
            cmd.Parameters.AddWithValue("@FacturasPedidas", summary.FacturasPedidas?.Count ?? 0);
            cmd.Parameters.AddWithValue("@TotalFacturado", summary.TotalFacturasExcluidas);
            cmd.Parameters.AddWithValue("@FoliosConSaldoPendienteCount", summary.FoliosConSaldoPendienteCount);
            cmd.Parameters.AddWithValue("@SaldosPendientesPorCobrar", summary.SaldosPendientesPorCobrar);

            await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
            {
                await r.ReadAsync(ct);
                id = r.GetInt32(0);
                fecha = r.GetDateTime(1);
            }

            if (tipo == "Z" && summary.TurnoId.HasValue)
            {
                const string closeShiftSql = """
                    UPDATE [pos].[TurnosCaja]
                    SET [Estado] = N'Cerrado',
                        [FechaCierre] = GETUTCDATE(),
                        [FondoSalidaContado] = @FondoContado,
                        [DesgloseCierreJson] = @DesgloseCierre,
                        [EfectivoEsperado] = @EfectivoEsperado,
                        [Diferencia] = @Diferencia,
                        [CorteZId] = @CorteZId
                    WHERE [Id] = @TurnoId;
                    """;
                await using var closeCmd = new SqlCommand(closeShiftSql, conn, tx);
                closeCmd.Parameters.AddWithValue("@FondoContado", (object?)fondoContado ?? DBNull.Value);
                closeCmd.Parameters.AddWithValue("@DesgloseCierre", (object?)req.DesgloseCierreJson ?? DBNull.Value);
                closeCmd.Parameters.AddWithValue("@EfectivoEsperado", summary.EfectivoEsperado);
                closeCmd.Parameters.AddWithValue("@Diferencia", diferencia);
                closeCmd.Parameters.AddWithValue("@CorteZId", id);
                closeCmd.Parameters.AddWithValue("@TurnoId", summary.TurnoId.Value);
                await closeCmd.ExecuteNonQueryAsync(ct);
            }

            await tx.CommitAsync(ct);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }

        CorteResumenDto saved = summary with
        {
            Id = id,
            FechaCorte = fecha,
            FondoSalidaContado = fondoContado,
            Diferencia = diferencia,
            TurnoEtiqueta = turnoEtiqueta
        };
        string? warning = tipo == "Z" && saved.FoliosPendientesCount > 0
            ? $"Atención: quedaron {saved.FoliosPendientesCount} folio(s) pendientes (EnRuta/Abierta) sin liquidar."
            : null;

        return new EjecutarCorteResponse(saved, warning, EscPosPayloadBuilder.BuildCorteTicketDocument(saved));
    }

    public async Task<IReadOnlyList<CorteResumenDto>> GetHistorialAsync(
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT c.[Id], c.[TipoCorte], c.[FolioInicial], c.[FolioFinal],
                   c.[TotalMostrador], c.[TotalDomicilio],
                   c.[TotalEfectivo], c.[TotalTransferencia], c.[TotalTarjeta], c.[TotalPrecioAbierto],
                   c.[FoliosPagadosCount], c.[FoliosPendientesCount], c.[FoliosCanceladosCount],
                   c.[Usuario], c.[FechaCorte], c.[Notas],
                   c.[TurnoId], c.[FondoInicial], c.[FondoSalidaContado],
                   c.[TurnoEtiqueta], t.[EfectivoEsperado], t.[Diferencia],
                   ISNULL(c.[FacturasPedidas], 0) AS FacturasPedidas,
                   ISNULL(c.[TotalFacturado], 0) AS TotalFacturado,
                   ISNULL(c.[TotalMesa], 0) AS TotalMesa,
                   ISNULL(c.[FoliosConSaldoPendienteCount], 0) AS FoliosConSaldoPendienteCount,
                   ISNULL(c.[SaldosPendientesPorCobrar], 0) AS SaldosPendientesPorCobrar
            FROM [pos].[CortesCaja] c
            LEFT JOIN [pos].[TurnosCaja] t ON t.[Id] = c.[TurnoId]
            WHERE CAST(c.[FechaCorte] AS DATE) BETWEEN @Desde AND @Hasta
            ORDER BY c.[FechaCorte] DESC, c.[Id] DESC;
            """;

        var list = new List<CorteResumenDto>();
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Desde", desde.ToDateTime(TimeOnly.MinValue));
        cmd.Parameters.AddWithValue("@Hasta", hasta.ToDateTime(TimeOnly.MinValue));

        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            string tipo = r.GetString(1);
            DateTime fecha = r.GetDateTime(14);
            decimal fi = r.IsDBNull(17) ? 0m : r.GetDecimal(17);
            decimal? fsc = r.IsDBNull(18) ? null : r.GetDecimal(18);
            string turnoEt = !r.IsDBNull(19) && !string.IsNullOrWhiteSpace(r.GetString(19))
                ? r.GetString(19)
                : (tipo == "Z" ? "Cierre del Día" : (fecha.Hour < 15 ? "Matutino" : "Vespertino"));
            decimal efEsp = r.IsDBNull(20) ? (fi + r.GetDecimal(6)) : r.GetDecimal(20);
            decimal diff = r.IsDBNull(21) ? (fsc.HasValue ? fsc.Value - efEsp : 0m) : r.GetDecimal(21);
            int facturasCount = r.IsDBNull(22) ? 0 : r.GetInt32(22);
            decimal totalFacturado = r.IsDBNull(23) ? 0m : r.GetDecimal(23);
            decimal totalMost = r.GetDecimal(4);
            decimal totalDom = r.GetDecimal(5);
            decimal totalMesa = r.IsDBNull(24) ? 0m : r.GetDecimal(24);
            int foliosSaldoCount = r.IsDBNull(25) ? 0 : r.GetInt32(25);
            decimal saldosPendientes = r.IsDBNull(26) ? 0m : r.GetDecimal(26);

            list.Add(new CorteResumenDto(
                r.GetInt32(0),
                tipo,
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
                fecha,
                r.IsDBNull(15) ? null : r.GetString(15),
                0m, 0m, 0m, saldosPendientes, foliosSaldoCount, null,
                r.IsDBNull(16) ? null : r.GetInt32(16),
                fi, 0m, 0m, efEsp, fsc, diff, null, 0, turnoEt,
                totalFacturado, null, null, facturasCount, totalMesa, 0m, totalFacturado, totalMost + totalDom + totalMesa + totalFacturado));
        }

        return list;
    }

    public async Task<byte[]> ExportarExcelAsync(
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        using var wb = new XLWorkbook();

        IReadOnlyList<CorteResumenDto> cortes = await GetHistorialAsync(desde, hasta, ct);
        IXLWorksheet s1 = wb.Worksheets.Add("Resumen_Cortes");
        WriteHeaders(s1, ["Id", "Tipo", "FolioIni", "FolioFin", "Mostrador", "Domicilio", "Efectivo", "Transferencia", "Tarjeta", "PrecioAbierto", "Pagados", "Pendientes", "Cancelados", "Usuario", "FechaCorte", "Notas"]);
        int row = 2;
        foreach (CorteResumenDto c in cortes)
        {
            s1.Cell(row, 1).Value = c.Id;
            s1.Cell(row, 2).Value = c.TipoCorte;
            s1.Cell(row, 3).Value = c.FolioInicial;
            s1.Cell(row, 4).Value = c.FolioFinal;
            s1.Cell(row, 5).Value = c.TotalMostrador;
            s1.Cell(row, 6).Value = c.TotalDomicilio;
            s1.Cell(row, 7).Value = c.TotalEfectivo;
            s1.Cell(row, 8).Value = c.TotalTransferencia;
            s1.Cell(row, 9).Value = c.TotalTarjeta;
            s1.Cell(row, 10).Value = c.TotalPrecioAbierto;
            s1.Cell(row, 11).Value = c.FoliosPagadosCount;
            s1.Cell(row, 12).Value = c.FoliosPendientesCount;
            s1.Cell(row, 13).Value = c.FoliosCanceladosCount;
            s1.Cell(row, 14).Value = c.Usuario;
            s1.Cell(row, 15).Value = c.FechaCorte;
            s1.Cell(row, 16).Value = c.Notas ?? "";
            row++;
        }
        s1.Columns().AdjustToContents();

        IXLWorksheet s2 = wb.Worksheets.Add("Detalle_Folios");
        WriteHeaders(s2, ["Folio", "Canal", "Estado", "MetodoPago", "Subtotal", "Anticipo", "SaldoPendiente", "Cajera", "FechaCreacion"]);
        const string foliosSql = """
            SELECT f.[NumeroFolioConsecutivo], f.[TipoCanal], f.[Estado], f.[MetodoPago],
                   f.[Subtotal], f.[Anticipo], f.[SaldoPendiente], u.[Nombre], f.[FechaCreacion]
            FROM [pos].[Folios] f
            INNER JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            WHERE CAST(f.[FechaCreacion] AS DATE) BETWEEN @Desde AND @Hasta
            ORDER BY f.[NumeroFolioConsecutivo] DESC;
            """;
        await using (var cmd = new SqlCommand(foliosSql, conn))
        {
            cmd.Parameters.AddWithValue("@Desde", desde.ToDateTime(TimeOnly.MinValue));
            cmd.Parameters.AddWithValue("@Hasta", hasta.ToDateTime(TimeOnly.MinValue));
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            row = 2;
            while (await r.ReadAsync(ct))
            {
                s2.Cell(row, 1).Value = r.GetInt32(0);
                s2.Cell(row, 2).Value = r.GetString(1);
                s2.Cell(row, 3).Value = r.GetString(2);
                s2.Cell(row, 4).Value = r.IsDBNull(3) ? "" : r.GetString(3);
                s2.Cell(row, 5).Value = r.GetDecimal(4);
                s2.Cell(row, 6).Value = r.GetDecimal(5);
                s2.Cell(row, 7).Value = r.GetDecimal(6);
                s2.Cell(row, 8).Value = r.GetString(7);
                s2.Cell(row, 9).Value = r.GetDateTime(8);
                row++;
            }
        }
        s2.Columns().AdjustToContents();

        IXLWorksheet s3 = wb.Worksheets.Add("Auditoria_Cambios");
        WriteHeaders(s3, ["Id", "FolioId", "Accion", "Motivo", "Usuario", "FechaHora"]);
        const string auditSql = """
            SELECT [Id], [FolioId], [Accion], [Motivo], [Usuario], [FechaHora]
            FROM [pos].[AuditoriaFolios]
            WHERE CAST([FechaHora] AS DATE) BETWEEN @Desde AND @Hasta
            ORDER BY [FechaHora] DESC, [Id] DESC;
            """;
        await using (var cmd = new SqlCommand(auditSql, conn))
        {
            cmd.Parameters.AddWithValue("@Desde", desde.ToDateTime(TimeOnly.MinValue));
            cmd.Parameters.AddWithValue("@Hasta", hasta.ToDateTime(TimeOnly.MinValue));
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            row = 2;
            while (await r.ReadAsync(ct))
            {
                s3.Cell(row, 1).Value = r.GetInt32(0);
                s3.Cell(row, 2).Value = r.GetInt32(1);
                s3.Cell(row, 3).Value = r.GetString(2);
                s3.Cell(row, 4).Value = r.IsDBNull(3) ? "" : r.GetString(3);
                s3.Cell(row, 5).Value = r.GetString(4);
                s3.Cell(row, 6).Value = r.GetDateTime(5);
                row++;
            }
        }
        s3.Columns().AdjustToContents();

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    private static async Task<CorteResumenDto> ComputeCutSummaryAsync(
        SqlConnection conn,
        SqlTransaction? tx,
        string tipoCorte,
        string usuario,
        string? notas,
        CancellationToken ct)
    {
        DateTime sinceUtcOrLocal = DateTime.Today;
        const string lastZSql = "SELECT TOP 1 [FechaCorte] FROM [pos].[CortesCaja] WHERE [TipoCorte] = 'Z' ORDER BY [FechaCorte] DESC, [Id] DESC;";
        await using (var zCmd = new SqlCommand(lastZSql, conn, tx))
        {
            object? zObj = await zCmd.ExecuteScalarAsync(ct);
            if (zObj is not null && zObj != DBNull.Value)
            {
                sinceUtcOrLocal = Convert.ToDateTime(zObj);
            }
        }

        const string aggSql = """
            SELECT
                ISNULL(MIN(f.[NumeroFolioConsecutivo]), 0) AS FolioIni,
                ISNULL(MAX(f.[NumeroFolioConsecutivo]), 0) AS FolioFin,
                ISNULL(SUM(CASE WHEN f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND NOT (f.[TipoCanal] = N'Mesa' OR f.[CasoOperativo] = N'MesaEspecial') AND NOT (f.[TipoCanal] IN (N'Domicilio', N'Para Llevar') OR f.[CasoOperativo] = N'Domicilio') AND fpAny.[FolioId] IS NULL THEN f.[Anticipo] ELSE 0 END), 0) AS TotalMostrador,
                ISNULL(SUM(CASE WHEN f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND NOT (f.[TipoCanal] = N'Mesa' OR f.[CasoOperativo] = N'MesaEspecial') AND (f.[TipoCanal] IN (N'Domicilio', N'Para Llevar') OR f.[CasoOperativo] = N'Domicilio') AND fpAny.[FolioId] IS NULL THEN f.[Anticipo] ELSE 0 END), 0) AS TotalDomicilio,
                ISNULL(SUM(CASE WHEN f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND f.[MetodoPago] = N'Efectivo' AND fpAnt.[FolioId] IS NULL THEN f.[Anticipo] ELSE 0 END), 0) AS TotalEfectivo,
                ISNULL(SUM(CASE WHEN f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND f.[MetodoPago] = N'Transferencia' AND fpAnt.[FolioId] IS NULL THEN f.[Anticipo] ELSE 0 END), 0) AS TotalTransferencia,
                ISNULL(SUM(CASE WHEN f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND f.[MetodoPago] = N'Tarjeta' AND fpAnt.[FolioId] IS NULL THEN f.[Anticipo] ELSE 0 END), 0) AS TotalTarjeta,
                ISNULL(SUM(CASE WHEN f.[Estado] = N'Pagada' THEN 1 ELSE 0 END), 0) AS Pagados,
                ISNULL(SUM(CASE WHEN f.[Estado] IN (N'EnRuta', N'Abierta') THEN 1 ELSE 0 END), 0) AS Pendientes,
                ISNULL(SUM(CASE WHEN f.[Estado] IN (N'Cancelada', N'Reemplazada') THEN 1 ELSE 0 END), 0) AS Cancelados,
                ISNULL(SUM(CASE WHEN f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND (f.[TipoCanal] = N'Mesa' OR f.[CasoOperativo] = N'MesaEspecial') AND fpAny.[FolioId] IS NULL THEN f.[Anticipo] ELSE 0 END), 0) AS TotalMesa,
                CAST(0 AS DECIMAL(12,2)) AS TotalProgramados
            FROM [pos].[Folios] f
            LEFT JOIN (
                SELECT DISTINCT [FolioId]
                FROM [pos].[FolioPagos]
                WHERE [EsAnticipo] = 1
            ) fpAnt ON fpAnt.[FolioId] = f.[Id]
            LEFT JOIN (
                SELECT DISTINCT [FolioId]
                FROM [pos].[FolioPagos]
            ) fpAny ON fpAny.[FolioId] = f.[Id]
            WHERE f.[FechaCreacion] >= @Since;
            """;

        int folioIni = 0, folioFin = 0, pagados = 0, pendientes = 0, cancelados = 0;
        decimal totalMostrador = 0, totalDomicilio = 0, totalEfectivo = 0, totalTransferencia = 0, totalTarjeta = 0;
        decimal totalMesa = 0, totalProgramados = 0;

        await using (var cmd = new SqlCommand(aggSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("@Since", sinceUtcOrLocal);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct))
            {
                folioIni = r.GetInt32(0);
                folioFin = r.GetInt32(1);
                totalMostrador = r.GetDecimal(2);
                totalDomicilio = r.GetDecimal(3);
                totalEfectivo = r.GetDecimal(4);
                totalTransferencia = r.GetDecimal(5);
                totalTarjeta = r.GetDecimal(6);
                pagados = r.GetInt32(7);
                pendientes = r.GetInt32(8);
                cancelados = r.GetInt32(9);
                totalMesa = r.GetDecimal(10);
                totalProgramados = r.GetDecimal(11);
            }
        }

        const string openPriceSql = """
            SELECT ISNULL(SUM(d.[Importe]), 0)
            FROM [pos].[FolioDetalles] d
            INNER JOIN [pos].[Folios] f ON f.[Id] = d.[FolioId]
            LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
            WHERE f.[FechaCreacion] >= @Since
              AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada')
              AND (d.[ProductoId] IS NULL OR p.[EsPrecioAbierto] = 1);
            """;

        decimal totalPrecioAbierto = 0;
        await using (var opCmd = new SqlCommand(openPriceSql, conn, tx))
        {
            opCmd.Parameters.AddWithValue("@Since", sinceUtcOrLocal);
            totalPrecioAbierto = Convert.ToDecimal(await opCmd.ExecuteScalarAsync(ct));
        }

        const string extraSql = """
            SELECT
                ISNULL(SUM(CASE WHEN f.[FechaCreacion] >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND f.[EstadoPago] = N'Pagado' AND f.[FechaLiquidacion] IS NULL THEN f.[Subtotal] ELSE 0 END), 0) AS VentasLiquidadasHoy,
                ISNULL(SUM(CASE WHEN f.[FechaCreacion] >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND f.[EstadoPago] = N'Anticipo' THEN f.[Anticipo] ELSE 0 END), 0) AS AnticiposRecibidosHoy,
                ISNULL(SUM(CASE WHEN f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') THEN (f.[Subtotal] - f.[Anticipo]) ELSE 0 END), 0) AS LiquidacionesCobradasHoy,
                ISNULL(SUM(CASE WHEN f.[EstadoPago] <> N'AbiertaMesa' AND f.[SaldoPendiente] > 0 AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') THEN f.[SaldoPendiente] ELSE 0 END), 0) AS SaldosPendientesPorCobrar,
                ISNULL(SUM(CASE WHEN f.[EstadoPago] <> N'AbiertaMesa' AND f.[SaldoPendiente] > 0 AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') THEN 1 ELSE 0 END), 0) AS FoliosConSaldoPendienteCount,
                ISNULL(SUM(CASE WHEN f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND f.[MetodoPagoLiquidacion] = N'Efectivo' AND fpLiq.[FolioId] IS NULL THEN (f.[Subtotal] - f.[Anticipo]) ELSE 0 END), 0)
                  + ISNULL((SELECT SUM(fp.[Monto]) FROM [pos].[FolioPagos] fp INNER JOIN [pos].[Folios] f2 ON f2.[Id] = fp.[FolioId] WHERE fp.[MetodoPago] = N'Efectivo' AND CAST((fp.[FechaPago] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f2.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f2.[RequiereFactura], 0) = 0), 0) AS LiqEfectivo,
                ISNULL(SUM(CASE WHEN f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND f.[MetodoPagoLiquidacion] = N'Transferencia' AND fpLiq.[FolioId] IS NULL THEN (f.[Subtotal] - f.[Anticipo]) ELSE 0 END), 0)
                  + ISNULL((SELECT SUM(fp.[Monto]) FROM [pos].[FolioPagos] fp INNER JOIN [pos].[Folios] f2 ON f2.[Id] = fp.[FolioId] WHERE fp.[MetodoPago] = N'Transferencia' AND CAST((fp.[FechaPago] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f2.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f2.[RequiereFactura], 0) = 0), 0) AS LiqTransferencia,
                ISNULL(SUM(CASE WHEN f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND f.[MetodoPagoLiquidacion] = N'Tarjeta' AND fpLiq.[FolioId] IS NULL THEN (f.[Subtotal] - f.[Anticipo]) ELSE 0 END), 0)
                  + ISNULL((SELECT SUM(fp.[Monto]) FROM [pos].[FolioPagos] fp INNER JOIN [pos].[Folios] f2 ON f2.[Id] = fp.[FolioId] WHERE fp.[MetodoPago] = N'Tarjeta' AND CAST((fp.[FechaPago] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f2.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f2.[RequiereFactura], 0) = 0), 0) AS LiqTarjeta,
                ISNULL(SUM(CASE WHEN f.[EstadoPago] <> N'AbiertaMesa' AND f.[SaldoPendiente] > 0 AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND f.[CasoOperativo] = N'Domicilio' THEN 1 ELSE 0 END), 0) AS PendientesDomicilioCount,
                ISNULL(SUM(CASE WHEN f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND NOT (f.[TipoCanal] = N'Mesa' OR f.[CasoOperativo] = N'MesaEspecial') AND NOT (f.[TipoCanal] IN (N'Domicilio', N'Para Llevar') OR f.[CasoOperativo] = N'Domicilio') AND fpLiq.[FolioId] IS NULL THEN (f.[Subtotal] - f.[Anticipo]) ELSE 0 END), 0)
                  + ISNULL((SELECT SUM(fp.[Monto]) FROM [pos].[FolioPagos] fp INNER JOIN [pos].[Folios] f2 ON f2.[Id] = fp.[FolioId] WHERE CAST((fp.[FechaPago] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f2.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f2.[RequiereFactura], 0) = 0 AND NOT (f2.[TipoCanal] = N'Mesa' OR f2.[CasoOperativo] = N'MesaEspecial') AND NOT (f2.[TipoCanal] IN (N'Domicilio', N'Para Llevar') OR f2.[CasoOperativo] = N'Domicilio')), 0) AS LiqMostrador,
                ISNULL(SUM(CASE WHEN f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND NOT (f.[TipoCanal] = N'Mesa' OR f.[CasoOperativo] = N'MesaEspecial') AND (f.[TipoCanal] IN (N'Domicilio', N'Para Llevar') OR f.[CasoOperativo] = N'Domicilio') AND fpLiq.[FolioId] IS NULL THEN (f.[Subtotal] - f.[Anticipo]) ELSE 0 END), 0)
                  + ISNULL((SELECT SUM(fp.[Monto]) FROM [pos].[FolioPagos] fp INNER JOIN [pos].[Folios] f2 ON f2.[Id] = fp.[FolioId] WHERE CAST((fp.[FechaPago] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f2.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f2.[RequiereFactura], 0) = 0 AND NOT (f2.[TipoCanal] = N'Mesa' OR f2.[CasoOperativo] = N'MesaEspecial') AND (f2.[TipoCanal] IN (N'Domicilio', N'Para Llevar') OR f2.[CasoOperativo] = N'Domicilio')), 0) AS LiqDomicilio,
                ISNULL(SUM(CASE WHEN f.[FechaLiquidacion] IS NOT NULL AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f.[RequiereFactura], 0) = 0 AND (f.[TipoCanal] = N'Mesa' OR f.[CasoOperativo] = N'MesaEspecial') AND fpLiq.[FolioId] IS NULL THEN (f.[Subtotal] - f.[Anticipo]) ELSE 0 END), 0)
                  + ISNULL((SELECT SUM(fp.[Monto]) FROM [pos].[FolioPagos] fp INNER JOIN [pos].[Folios] f2 ON f2.[Id] = fp.[FolioId] WHERE CAST((fp.[FechaPago] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @Since AND f2.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada') AND ISNULL(f2.[RequiereFactura], 0) = 0 AND (f2.[TipoCanal] = N'Mesa' OR f2.[CasoOperativo] = N'MesaEspecial')), 0) AS LiqMesa
            FROM [pos].[Folios] f
            LEFT JOIN (
                SELECT DISTINCT [FolioId]
                FROM [pos].[FolioPagos]
                WHERE [EsAnticipo] = 0
            ) fpLiq ON fpLiq.[FolioId] = f.[Id];
            """;

        decimal ventasLiquidadasHoy = 0, anticiposRecibidosHoy = 0, liquidacionesCobradasHoy = 0, saldosPendientesPorCobrar = 0;
        int foliosConSaldoPendienteCount = 0, pendientesDomicilioCount = 0;

        await using (var exCmd = new SqlCommand(extraSql, conn, tx))
        {
            exCmd.Parameters.AddWithValue("@Since", sinceUtcOrLocal);
            await using SqlDataReader er = await exCmd.ExecuteReaderAsync(ct);
            if (await er.ReadAsync(ct))
            {
                ventasLiquidadasHoy = er.GetDecimal(0);
                anticiposRecibidosHoy = er.GetDecimal(1);
                liquidacionesCobradasHoy = er.GetDecimal(2);
                saldosPendientesPorCobrar = er.GetDecimal(3);
                foliosConSaldoPendienteCount = er.GetInt32(4);
                totalEfectivo += er.GetDecimal(5);
                totalTransferencia += er.GetDecimal(6);
                totalTarjeta += er.GetDecimal(7);
                pendientesDomicilioCount = er.GetInt32(8);
                totalMostrador += er.GetDecimal(9);
                totalDomicilio += er.GetDecimal(10);
                totalMesa += er.GetDecimal(11);
            }
        }

        AuditoriaFoliosRangoDto auditoriaHoy = await ComputeAuditoriaFoliosRangoAsync(
            conn,
            tx,
            DateOnly.FromDateTime(DateTime.Today),
            DateOnly.FromDateTime(DateTime.Today),
            ct);

        TurnoCajaDto? openTurno = await CajaService.GetOpenTurnoAsync(conn, tx, ct);
        IReadOnlyList<MovimientoCajaDto> movsCaja = await CajaService.GetMovimientosForShiftAsync(
            conn,
            tx,
            openTurno?.Id,
            sinceUtcOrLocal,
            ct);
        decimal fondoInicial = openTurno?.FondoInicial ?? 0m;
        decimal entradasEfectivo = movsCaja.Where(m => m.Tipo == "Entrada").Sum(m => m.Monto);
        decimal salidasEfectivo = movsCaja.Where(m => m.Tipo == "Salida").Sum(m => m.Monto);
        decimal efectivoEsperado = fondoInicial + totalEfectivo + entradasEfectivo - salidasEfectivo;

        const string facturasSql = """
            SELECT [Id], [NumeroFolioConsecutivo],
                   CASE
                     WHEN [CasoOperativo] = N'MesaEspecial' THEN N'Mesa'
                     WHEN [CasoOperativo] = N'Domicilio' OR [TipoCanal] = N'Domicilio' THEN N'Domicilio'
                     ELSE N'Mostrador'
                   END AS Origen,
                   [Subtotal]
            FROM [pos].[Folios]
            WHERE [Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada')
              AND ISNULL([RequiereFactura], 0) = 1
              AND ([FechaCreacion] >= @Since OR ([FechaSolicitudFactura] IS NOT NULL AND [FechaSolicitudFactura] >= @Since))
            ORDER BY [NumeroFolioConsecutivo] ASC;
            """;

        var facturasPedidas = new List<FacturaCorteItemDto>();
        await using (var fCmd = new SqlCommand(facturasSql, conn, tx))
        {
            fCmd.Parameters.AddWithValue("@Since", sinceUtcOrLocal);
            await using SqlDataReader fr = await fCmd.ExecuteReaderAsync(ct);
            while (await fr.ReadAsync(ct))
            {
                facturasPedidas.Add(new FacturaCorteItemDto(
                    fr.GetInt32(0),
                    fr.GetInt32(1),
                    fr.GetString(2),
                    fr.GetDecimal(3)));
            }
        }
        decimal totalFacturacionDescontada = facturasPedidas.Sum(x => x.Monto);

        const string vendedoresSql = """
            SELECT uv.[Id], uv.[Nombre], uv.[Rol],
                   COUNT(1) AS CantidadFolios,
                   ISNULL(SUM(f.[Subtotal]), 0) AS TotalVendido
            FROM [pos].[Folios] f
            INNER JOIN [admin].[Usuarios] uv ON uv.[Id] = ISNULL(f.[UsuarioVendedorId], f.[CajeraId])
            WHERE f.[Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada')
              AND f.[FechaCreacion] >= @Since
            GROUP BY uv.[Id], uv.[Nombre], uv.[Rol]
            ORDER BY TotalVendido DESC, uv.[Nombre] ASC;
            """;

        var ventasPorVendedor = new List<VentaPorVendedorDto>();
        await using (var vCmd = new SqlCommand(vendedoresSql, conn, tx))
        {
            vCmd.Parameters.AddWithValue("@Since", sinceUtcOrLocal);
            await using SqlDataReader vr = await vCmd.ExecuteReaderAsync(ct);
            while (await vr.ReadAsync(ct))
            {
                ventasPorVendedor.Add(new VentaPorVendedorDto(
                    vr.GetInt32(0),
                    vr.GetString(1),
                    vr.GetString(2),
                    vr.GetInt32(3),
                    vr.GetDecimal(4)));
            }
        }

        int foliosPendientesValidacion = 0;
        const string pendValSql = "SELECT COUNT(1) FROM [pos].[Folios] WHERE [Estado] = N'PendienteValidacionCaja';";
        await using (var pvCmd = new SqlCommand(pendValSql, conn, tx))
        {
            foliosPendientesValidacion = Convert.ToInt32(await pvCmd.ExecuteScalarAsync(ct));
        }

        return new CorteResumenDto(
            0,
            tipoCorte,
            folioIni,
            folioFin,
            totalMostrador,
            totalDomicilio,
            totalEfectivo,
            totalTransferencia,
            totalTarjeta,
            totalPrecioAbierto,
            pagados,
            pendientes,
            cancelados,
            usuario,
            DateTime.Now,
            notas,
            ventasLiquidadasHoy,
            anticiposRecibidosHoy,
            liquidacionesCobradasHoy,
            saldosPendientesPorCobrar,
            foliosConSaldoPendienteCount,
            auditoriaHoy,
            openTurno?.Id,
            fondoInicial,
            entradasEfectivo,
            salidasEfectivo,
            efectivoEsperado,
            null,
            0m,
            movsCaja,
            pendientesDomicilioCount,
            null,
            totalFacturacionDescontada,
            facturasPedidas,
            ventasPorVendedor,
            foliosPendientesValidacion,
            totalMesa,
            totalProgramados,
            totalFacturacionDescontada,
            totalMostrador + totalMesa + totalDomicilio + totalProgramados + totalFacturacionDescontada);
    }

    public async Task<AuditoriaFoliosRangoDto> GetAuditoriaFoliosRangoAsync(
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        return await ComputeAuditoriaFoliosRangoAsync(conn, null, desde, hasta, ct);
    }

    private static async Task<AuditoriaFoliosRangoDto> ComputeAuditoriaFoliosRangoAsync(
        SqlConnection conn,
        SqlTransaction? tx,
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct)
    {
        const string foliosSql = """
            SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion],
                   ISNULL(u.[Nombre], ISNULL(uv.[Nombre], N'Cajera')) AS Cajera,
                   f.[ClienteNombre], f.[TipoCanal], f.[MetodoPago],
                   f.[Estado], f.[EstadoPago],
                   f.[Anticipo], f.[SaldoPendiente], f.[Subtotal],
                   ca.[Motivo] AS MotivoCancelacion,
                   ca.[Usuario] AS AutorizadoPor,
                   CASE
                     WHEN f.[EstadoPago] IN (N'Pendiente', N'AbiertaMesa') THEN NULLIF(LTRIM(RTRIM(uv.[Nombre])), N'')
                     ELSE COALESCE(
                       NULLIF(LTRIM(RTRIM(f.[UsuarioLiquidacion])), N''),
                       (SELECT TOP 1 fp.[UsuarioNombre] FROM [pos].[FolioPagos] fp WHERE fp.[FolioId] = f.[Id] ORDER BY fp.[FechaPago] DESC, fp.[FolioPagoId] DESC),
                       uv.[Nombre],
                       u.[Nombre]
                     )
                   END AS CobroPor
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = f.[UsuarioVendedorId]
            OUTER APPLY (
                SELECT TOP 1 a.[Motivo], a.[Usuario]
                FROM [pos].[AuditoriaFolios] a
                WHERE a.[FolioId] = f.[Id] AND a.[Accion] = N'CANCELACION'
                ORDER BY a.[FechaHora] DESC, a.[Id] DESC
            ) ca
            WHERE CAST(f.[FechaCreacion] AS DATE) BETWEEN @Desde AND @Hasta
            ORDER BY f.[NumeroFolioConsecutivo] ASC, f.[Id] ASC;
            """;

        var rawItems = new List<FolioAuditoriaItemDto>();
        var idToIndex = new Dictionary<int, int>();

        await using (var cmd = new SqlCommand(foliosSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("@Desde", desde.ToDateTime(TimeOnly.MinValue));
            cmd.Parameters.AddWithValue("@Hasta", hasta.ToDateTime(TimeOnly.MinValue));
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                int id = r.GetInt32(0);
                var item = new FolioAuditoriaItemDto(
                    id,
                    r.GetInt32(1),
                    r.GetDateTime(2),
                    r.GetString(3),
                    r.IsDBNull(4) ? null : r.GetString(4),
                    r.GetString(5),
                    r.IsDBNull(6) ? null : r.GetString(6),
                    r.GetString(7),
                    r.IsDBNull(8) ? "Pagado" : r.GetString(8),
                    r.GetDecimal(9),
                    r.GetDecimal(10),
                    r.GetDecimal(11),
                    r.IsDBNull(12) ? null : r.GetString(12),
                    r.IsDBNull(13) ? null : r.GetString(13),
                    Array.Empty<FolioDetalleAuditoriaDto>(),
                    r.IsDBNull(14) ? null : r.GetString(14));
                idToIndex[id] = rawItems.Count;
                rawItems.Add(item);
            }
        }

        if (rawItems.Count == 0)
        {
            return new AuditoriaFoliosRangoDto(
                null,
                null,
                0,
                0,
                0,
                0m,
                true,
                Array.Empty<int>(),
                Array.Empty<FolioAuditoriaItemDto>());
        }

        // Cargar detalles de productos para cada folio del periodo
        var detailsByFolio = new Dictionary<int, List<FolioDetalleAuditoriaDto>>();
        const string detSql = """
            SELECT d.[FolioId],
                   COALESCE(NULLIF(d.[DescripcionLibre], N''), p.[Nombre], N'Producto') AS Descripcion,
                   d.[Cantidad], d.[PrecioUnitario], d.[Importe]
            FROM [pos].[FolioDetalles] d
            INNER JOIN [pos].[Folios] f ON f.[Id] = d.[FolioId]
            LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
            WHERE CAST(f.[FechaCreacion] AS DATE) BETWEEN @Desde AND @Hasta
            ORDER BY d.[Id] ASC;
            """;

        await using (var dCmd = new SqlCommand(detSql, conn, tx))
        {
            dCmd.Parameters.AddWithValue("@Desde", desde.ToDateTime(TimeOnly.MinValue));
            dCmd.Parameters.AddWithValue("@Hasta", hasta.ToDateTime(TimeOnly.MinValue));
            await using SqlDataReader dr = await dCmd.ExecuteReaderAsync(ct);
            while (await dr.ReadAsync(ct))
            {
                int fid = dr.GetInt32(0);
                if (!detailsByFolio.TryGetValue(fid, out List<FolioDetalleAuditoriaDto>? list))
                {
                    list = new List<FolioDetalleAuditoriaDto>();
                    detailsByFolio[fid] = list;
                }
                list.Add(new FolioDetalleAuditoriaDto(
                    dr.GetString(1),
                    dr.GetDecimal(2),
                    dr.GetDecimal(3),
                    dr.GetDecimal(4)));
            }
        }

        for (int i = 0; i < rawItems.Count; i++)
        {
            FolioAuditoriaItemDto item = rawItems[i];
            if (detailsByFolio.TryGetValue(item.Id, out List<FolioDetalleAuditoriaDto>? dets))
            {
                rawItems[i] = item with { Detalles = dets };
            }
        }

        int folioInicial = rawItems[0].Consecutivo;
        int folioFinal = rawItems[^1].Consecutivo;
        int totalEmitidos = rawItems.Count;
        int activos = rawItems.Count(x => x.Estado != "Cancelada" && x.Estado != "Reemplazada");
        int cancelados = totalEmitidos - activos;
        decimal montoCancelado = rawItems.Where(x => x.Estado == "Cancelada" || x.Estado == "Reemplazada").Sum(x => x.Total);

        // Verificar integridad de secuencia contra todos los consecutivos existentes en [folioInicial..folioFinal]
        var existingSet = new HashSet<int>();
        const string seqSql = """
            SELECT [NumeroFolioConsecutivo]
            FROM [pos].[Folios]
            WHERE [NumeroFolioConsecutivo] BETWEEN @FolioIni AND @FolioFin;
            """;
        await using (var sCmd = new SqlCommand(seqSql, conn, tx))
        {
            sCmd.Parameters.AddWithValue("@FolioIni", folioInicial);
            sCmd.Parameters.AddWithValue("@FolioFin", folioFinal);
            await using SqlDataReader sr = await sCmd.ExecuteReaderAsync(ct);
            while (await sr.ReadAsync(ct))
            {
                existingSet.Add(sr.GetInt32(0));
            }
        }

        var faltantes = new List<int>();
        for (int num = folioInicial; num <= folioFinal; num++)
        {
            if (!existingSet.Contains(num))
            {
                faltantes.Add(num);
            }
        }

        return new AuditoriaFoliosRangoDto(
            folioInicial,
            folioFinal,
            totalEmitidos,
            activos,
            cancelados,
            montoCancelado,
            faltantes.Count == 0,
            faltantes,
            rawItems);
    }

    public async Task<IReadOnlyList<TransferenciaDetalleDto>> GetTransferenciasAsync(
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion],
                   ISNULL(u.[Nombre], N'Cajera') AS Cajera,
                   f.[BancoTransferencia], f.[ReferenciaTransferencia], f.[TitularTransferencia],
                   CASE WHEN f.[Estado] = N'Pagada' THEN f.[Subtotal] ELSE f.[Anticipo] END AS Monto,
                   f.[TransferenciaVerificada]
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            WHERE f.[Estado] <> N'Cancelada'
              AND f.[MetodoPago] = N'Transferencia'
              AND CAST(f.[FechaCreacion] AS DATE) BETWEEN @Desde AND @Hasta
            ORDER BY f.[FechaCreacion] DESC, f.[Id] DESC;
            """;

        var list = new List<TransferenciaDetalleDto>();
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Desde", desde.ToDateTime(TimeOnly.MinValue));
        cmd.Parameters.AddWithValue("@Hasta", hasta.ToDateTime(TimeOnly.MinValue));

        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new TransferenciaDetalleDto(
                r.GetInt32(0),
                r.GetInt32(1),
                r.GetDateTime(2),
                r.GetString(3),
                r.IsDBNull(4) ? null : r.GetString(4),
                r.IsDBNull(5) ? null : r.GetString(5),
                r.IsDBNull(6) ? null : r.GetString(6),
                r.GetDecimal(7),
                r.IsDBNull(8) || r.GetBoolean(8)));
        }

        return list;
    }

    private static void WriteHeaders(IXLWorksheet sheet, string[] headers)
    {
        for (int i = 0; i < headers.Length; i++)
        {
            IXLCell cell = sheet.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F3ECE2");
        }
    }
}
