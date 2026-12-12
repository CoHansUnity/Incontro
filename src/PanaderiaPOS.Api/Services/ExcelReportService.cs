using System.Globalization;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

public sealed record PedidoProduccionRowDto(
    int Id,
    int NumeroFolio,
    string Dia,
    string Horario,
    string NombrePedido,
    decimal Minis,
    decimal Grandes,
    decimal VirginiaMini,
    decimal MiniBollos,
    string Otros,
    string Pago,
    string TomadoPor,
    bool Entregado,
    DateTime? FechaHoraConfirmacionEntrega,
    string EntregaLabel,
    decimal SaldoPendiente,
    string Estado,
    string CasoOperativo);

public sealed record FueraConsecutivoRowDto(
    int NumeroFolio,
    string Tipo,
    string MotivoDetalle,
    string Fecha);

public sealed record PedidosProduccionReportResponse(
    IReadOnlyList<PedidoProduccionRowDto> Pedidos,
    IReadOnlyList<FueraConsecutivoRowDto> FueraConsecutivo);

public sealed class ExcelReportService
{
    private readonly SqlConnectionFactory _connectionFactory;
    private readonly CorteService _corteService;

    public ExcelReportService(SqlConnectionFactory connectionFactory, CorteService corteService)
    {
        _connectionFactory = connectionFactory;
        _corteService = corteService;
    }

    public async Task<PedidosProduccionReportResponse> GetPedidosProduccionAsync(
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string foliosSql = """
            SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion], f.[FechaHoraEntrega],
                   f.[ClienteNombre], f.[CasoOperativo], f.[Estado], f.[EstadoPago],
                   f.[SaldoPendiente], f.[MetodoPago], f.[Notas], f.[DetallesPastelJson],
                   ISNULL(NULLIF(LTRIM(RTRIM(f.[TomadoPorNombre])), N''), ISNULL(u.[Nombre], N'Mostrador')) AS TomadoPor,
                   f.[Entregado], f.[FechaHoraConfirmacionEntrega], f.[NumeroMesa]
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            WHERE (
                    f.[FechaHoraEntrega] IS NOT NULL
                    OR f.[CasoOperativo] IN (N'Domicilio', N'PasteleriaEspecial', N'Especial')
                    OR NULLIF(LTRIM(RTRIM(f.[DetallesPastelJson])), N'') IS NOT NULL
                  )
              AND (
                    CAST(f.[FechaCreacion] AS DATE) BETWEEN @Desde AND @Hasta
                    OR (f.[FechaHoraEntrega] IS NOT NULL AND CAST(f.[FechaHoraEntrega] AS DATE) BETWEEN @Desde AND @Hasta)
                  )
            ORDER BY f.[NumeroFolioConsecutivo] ASC, f.[Id] ASC;
            """;

        var folios = new List<(
            int Id, int Numero, DateTime FechaCreacion, DateTime? FechaEntrega,
            string? ClienteNombre, string Caso, string Estado, string EstadoPago,
            decimal Saldo, string? Metodo, string? Notas, string? PastelJson,
            string TomadoPor, bool Entregado, DateTime? FechaConfirmEntrega, string? NumeroMesa)>();

        await using (var cmd = new SqlCommand(foliosSql, conn))
        {
            cmd.Parameters.AddWithValue("@Desde", desde.ToDateTime(TimeOnly.MinValue));
            cmd.Parameters.AddWithValue("@Hasta", hasta.ToDateTime(TimeOnly.MinValue));
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                folios.Add((
                    r.GetInt32(0),
                    r.GetInt32(1),
                    r.GetDateTime(2),
                    r.IsDBNull(3) ? null : r.GetDateTime(3),
                    r.IsDBNull(4) ? null : r.GetString(4),
                    r.IsDBNull(5) ? "Mostrador" : r.GetString(5),
                    r.GetString(6),
                    r.IsDBNull(7) ? "Pagado" : r.GetString(7),
                    r.GetDecimal(8),
                    r.IsDBNull(9) ? null : r.GetString(9),
                    r.IsDBNull(10) ? null : r.GetString(10),
                    r.IsDBNull(11) ? null : r.GetString(11),
                    r.GetString(12),
                    !r.IsDBNull(13) && r.GetBoolean(13),
                    r.IsDBNull(14) ? null : r.GetDateTime(14),
                    r.IsDBNull(15) ? null : r.GetString(15)));
            }
        }

        var detallesPorFolio = new Dictionary<int, List<(string Nombre, decimal Cantidad)>>();
        if (folios.Count > 0)
        {
            string idList = string.Join(",", folios.Select(f => f.Id));
            string detSql = $"""
                SELECT d.[FolioId], COALESCE(p.[Nombre], d.[DescripcionLibre], N'Producto') AS Nombre, d.[Cantidad]
                FROM [pos].[FolioDetalles] d
                LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
                WHERE d.[FolioId] IN ({idList})
                ORDER BY d.[Id] ASC;
                """;
            await using var dCmd = new SqlCommand(detSql, conn);
            await using SqlDataReader dr = await dCmd.ExecuteReaderAsync(ct);
            while (await dr.ReadAsync(ct))
            {
                int fid = dr.GetInt32(0);
                string nom = dr.GetString(1);
                decimal cant = dr.GetDecimal(2);
                if (!detallesPorFolio.TryGetValue(fid, out var list))
                {
                    list = new List<(string, decimal)>();
                    detallesPorFolio[fid] = list;
                }
                list.Add((nom, cant));
            }
        }

        CultureInfo esMx = CultureInfo.GetCultureInfo("es-MX");
        var rows = new List<PedidoProduccionRowDto>(folios.Count);
        var fuera = new List<FueraConsecutivoRowDto>();

        foreach (var f in folios)
        {
            DateTime refDt = f.FechaEntrega ?? f.FechaCreacion;
            string dia = refDt.ToString("dd-MMM", esMx).Replace(".", "");
            string horario = refDt.ToString("HH:mm", CultureInfo.InvariantCulture);
            string nombrePedido = !string.IsNullOrWhiteSpace(f.ClienteNombre)
                ? f.ClienteNombre.Trim()
                : (!string.IsNullOrWhiteSpace(f.NumeroMesa) ? $"Mesa #{f.NumeroMesa}" : "Público General");

            decimal minis = 0m, grandes = 0m, virginiaMini = 0m, miniBollos = 0m;
            var otrosList = new List<string>();

            if (detallesPorFolio.TryGetValue(f.Id, out var dets))
            {
                foreach (var (nom, cant) in dets)
                {
                    string u = nom.ToUpperInvariant();
                    string qtyStr = cant % 1m == 0m
                        ? ((int)cant).ToString(CultureInfo.InvariantCulture)
                        : cant.ToString("0.##", CultureInfo.InvariantCulture);

                    if (u.Contains("VIRGINIA") && u.Contains("MINI"))
                    {
                        virginiaMini += cant;
                    }
                    else if (u.Contains("BOLLO") && u.Contains("MINI"))
                    {
                        miniBollos += cant;
                    }
                    else if (u.Contains("MINI") && !u.Contains("PRENSA") && !u.Contains("DOMO"))
                    {
                        minis += cant;
                    }
                    else if (u.Contains("GRANDE") && !u.Contains("JUGO") && !u.Contains("CAFE") && !u.Contains("TE "))
                    {
                        grandes += cant;
                    }
                    else
                    {
                        otrosList.Add($"{qtyStr}x {nom}");
                    }
                }
            }

            if (!string.IsNullOrWhiteSpace(f.PastelJson))
            {
                string? pastelSummary = FormatPastelSummary(f.PastelJson);
                if (!string.IsNullOrWhiteSpace(pastelSummary)) otrosList.Add(pastelSummary);
            }
            if (!string.IsNullOrWhiteSpace(f.Notas))
            {
                otrosList.Add($"Nota: {f.Notas.Trim()}");
            }

            string pagoLabel;
            if (string.Equals(f.Estado, "Cancelada", StringComparison.OrdinalIgnoreCase))
            {
                pagoLabel = "CANCELADA";
                fuera.Add(new FueraConsecutivoRowDto(
                    f.Numero,
                    "CANCELADA",
                    string.IsNullOrWhiteSpace(f.Notas) ? "Folio cancelado" : f.Notas.Trim(),
                    f.FechaCreacion.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)));
            }
            else if (string.Equals(f.Caso, "Consumos", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(f.Metodo, "Cargo a Nómina", StringComparison.OrdinalIgnoreCase))
            {
                pagoLabel = "CONSUMO";
            }
            else if (f.Saldo <= 0m || string.Equals(f.EstadoPago, "Pagado", StringComparison.OrdinalIgnoreCase))
            {
                pagoLabel = "PAGADO";
            }
            else if (string.Equals(f.EstadoPago, "Anticipo", StringComparison.OrdinalIgnoreCase))
            {
                pagoLabel = "ANTICIPO";
            }
            else
            {
                pagoLabel = "PENDIENTE";
            }

            string entregaLabel = f.Entregado
                ? $"ENTREGADO · {(f.FechaConfirmEntrega ?? f.FechaCreacion):dd/MM HH:mm}"
                : "PENDIENTE";

            rows.Add(new PedidoProduccionRowDto(
                f.Id,
                f.Numero,
                dia,
                horario,
                nombrePedido,
                minis,
                grandes,
                virginiaMini,
                miniBollos,
                string.Join(" | ", otrosList),
                pagoLabel,
                f.TomadoPor,
                f.Entregado,
                f.FechaConfirmEntrega,
                entregaLabel,
                f.Saldo,
                f.Estado,
                f.Caso));
        }

        if (folios.Count > 1)
        {
            var present = new HashSet<int>(folios.Select(x => x.Numero));
            int minN = folios.Min(x => x.Numero);
            int maxN = folios.Max(x => x.Numero);
            for (int n = minN; n <= maxN; n++)
            {
                if (!present.Contains(n))
                {
                    fuera.Add(new FueraConsecutivoRowDto(
                        n,
                        "SALTO CONSECUTIVO",
                        "Folio no encontrado en rango",
                        "-"));
                }
            }
        }

        return new PedidosProduccionReportResponse(rows, fuera.OrderBy(x => x.NumeroFolio).ToList());
    }

    public async Task<byte[]> GenerateAdministrativeExcelAsync(
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct = default)
    {
        PedidosProduccionReportResponse report = await GetPedidosProduccionAsync(desde, hasta, ct);
        IReadOnlyList<CorteResumenDto> cortes = await _corteService.GetHistorialAsync(desde, hasta, ct);

        using var wb = new XLWorkbook();

        // ============================================================
        // HOJA 1: Pedidos y Produccion
        // ============================================================
        IXLWorksheet ws1 = wb.Worksheets.Add("Pedidos y Produccion");
        ws1.Style.Font.FontName = "Calibri";
        ws1.Style.Font.FontSize = 10;

        // Banner Institucional Panadería Incontro
        ws1.Range("A1:L1").Merge();
        ws1.Cell("A1").Value = "PANADERÍA INCONTRO — CONTROL DE PEDIDOS Y PRODUCCIÓN";
        ws1.Cell("A1").Style.Font.Bold = true;
        ws1.Cell("A1").Style.Font.FontSize = 14;
        ws1.Cell("A1").Style.Font.FontColor = XLColor.White;
        ws1.Cell("A1").Style.Fill.BackgroundColor = XLColor.FromHtml("#4A3525");
        ws1.Cell("A1").Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws1.Cell("A1").Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws1.Row(1).Height = 28;

        ws1.Range("A2:L2").Merge();
        ws1.Cell("A2").Value = $"Periodo: {desde:dd/MM/yyyy} al {hasta:dd/MM/yyyy}   |   Generado: {DateTime.Now:dd/MM/yyyy HH:mm} hrs";
        ws1.Cell("A2").Style.Font.FontColor = XLColor.FromHtml("#4A3525");
        ws1.Cell("A2").Style.Fill.BackgroundColor = XLColor.FromHtml("#F5EFE6");
        ws1.Cell("A2").Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws1.Row(2).Height = 20;

        int totalPed = report.Pedidos.Count;
        int entregados = report.Pedidos.Count(p => p.Entregado);
        int pendientesEnt = report.Pedidos.Count(p => !p.Entregado && !string.Equals(p.Estado, "Cancelada", StringComparison.OrdinalIgnoreCase));

        ws1.Range("A3:D3").Merge().Value = $"Total Pedidos: {totalPed}";
        ws1.Range("E3:H3").Merge().Value = $"Entregados: {entregados}";
        ws1.Range("I3:L3").Merge().Value = $"Pendientes de Entrega: {pendientesEnt}";
        ws1.Range("A3:L3").Style.Font.Bold = true;
        ws1.Range("A3:L3").Style.Fill.BackgroundColor = XLColor.FromHtml("#FAF7F2");
        ws1.Range("A3:L3").Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws1.Row(3).Height = 20;

        string[] h1 =
        [
            "#FOLIO", "DÍA", "HORARIO", "NOMBRE DEL PEDIDO",
            "MINIS", "GRANDES", "VIRGINIA MINI", "MINI BOLLOS",
            "OTROS", "PAGO", "TOMADO POR", "ENTREGA (DÍA Y HORA)"
        ];
        for (int c = 0; c < h1.Length; c++)
        {
            IXLCell cell = ws1.Cell(5, c + 1);
            cell.Value = h1[c];
            cell.Style.Font.Bold = true;
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#6B4F3A");
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cell.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        }
        ws1.Row(5).Height = 22;
        ws1.SheetView.FreezeRows(5);

        int rIdx = 6;
        foreach (PedidoProduccionRowDto p in report.Pedidos)
        {
            ws1.Cell(rIdx, 1).Value = p.NumeroFolio;
            ws1.Cell(rIdx, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws1.Cell(rIdx, 2).Value = p.Dia;
            ws1.Cell(rIdx, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws1.Cell(rIdx, 3).Value = p.Horario;
            ws1.Cell(rIdx, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws1.Cell(rIdx, 4).Value = p.NombrePedido;
            ws1.Cell(rIdx, 5).Value = p.Minis;
            ws1.Cell(rIdx, 6).Value = p.Grandes;
            ws1.Cell(rIdx, 7).Value = p.VirginiaMini;
            ws1.Cell(rIdx, 8).Value = p.MiniBollos;
            ws1.Cell(rIdx, 9).Value = p.Otros;
            ws1.Cell(rIdx, 9).Style.Alignment.WrapText = true;

            IXLCell pagoCell = ws1.Cell(rIdx, 10);
            pagoCell.Value = p.Pago;
            pagoCell.Style.Font.Bold = true;
            pagoCell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            (XLColor bg, XLColor fg) = p.Pago switch
            {
                "PAGADO" => (XLColor.FromHtml("#E8F5E9"), XLColor.FromHtml("#1B5E20")),
                "CONSUMO" => (XLColor.FromHtml("#E3F2FD"), XLColor.FromHtml("#0D47A1")),
                "CANCELADA" => (XLColor.FromHtml("#FFEBEE"), XLColor.FromHtml("#B71C1C")),
                _ => (XLColor.FromHtml("#FFF8E1"), XLColor.FromHtml("#B45309"))
            };
            pagoCell.Style.Fill.BackgroundColor = bg;
            pagoCell.Style.Font.FontColor = fg;

            ws1.Cell(rIdx, 11).Value = p.TomadoPor;
            ws1.Cell(rIdx, 12).Value = p.EntregaLabel;
            ws1.Cell(rIdx, 12).Style.Font.Bold = p.Entregado;

            IXLRange rowRng = ws1.Range(rIdx, 1, rIdx, 12);
            rowRng.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
            rowRng.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
            rowRng.Style.Border.InsideBorderColor = XLColor.FromHtml("#D8CFC4");
            rowRng.Style.Border.OutsideBorderColor = XLColor.FromHtml("#D8CFC4");
            rIdx++;
        }

        int lastDataRow = Math.Max(6, rIdx - 1);
        if (report.Pedidos.Count > 0)
        {
            ws1.Range(5, 1, lastDataRow, 12).SetAutoFilter();
        }

        int totRow = rIdx;
        ws1.Range(totRow, 1, totRow, 4).Merge().Value = "TOTALES";
        ws1.Cell(totRow, 5).FormulaA1 = report.Pedidos.Count > 0 ? $"=SUM(E6:E{lastDataRow})" : "0";
        ws1.Cell(totRow, 6).FormulaA1 = report.Pedidos.Count > 0 ? $"=SUM(F6:F{lastDataRow})" : "0";
        ws1.Cell(totRow, 7).FormulaA1 = report.Pedidos.Count > 0 ? $"=SUM(G6:G{lastDataRow})" : "0";
        ws1.Cell(totRow, 8).FormulaA1 = report.Pedidos.Count > 0 ? $"=SUM(H6:H{lastDataRow})" : "0";
        ws1.Range(totRow, 1, totRow, 12).Style.Font.Bold = true;
        ws1.Range(totRow, 1, totRow, 12).Style.Fill.BackgroundColor = XLColor.FromHtml("#EFE6DA");
        ws1.Range(totRow, 1, totRow, 12).Style.Border.OutsideBorder = XLBorderStyleValues.Medium;

        // Bloque Fuera de Consecutivo / Cancelados
        int fcStart = totRow + 2;
        ws1.Range(fcStart, 1, fcStart, 5).Merge().Value = "FUERA DE CONSECUTIVO / CANCELADOS";
        ws1.Cell(fcStart, 1).Style.Font.Bold = true;
        ws1.Cell(fcStart, 1).Style.Font.FontColor = XLColor.White;
        ws1.Cell(fcStart, 1).Style.Fill.BackgroundColor = XLColor.FromHtml("#8B2635");

        int fcHead = fcStart + 1;
        ws1.Cell(fcHead, 1).Value = "#FOLIO";
        ws1.Cell(fcHead, 2).Value = "TIPO";
        ws1.Range(fcHead, 3, fcHead, 4).Merge().Value = "DETALLE / MOTIVO";
        ws1.Cell(fcHead, 5).Value = "FECHA";
        ws1.Range(fcHead, 1, fcHead, 5).Style.Font.Bold = true;
        ws1.Range(fcHead, 1, fcHead, 5).Style.Fill.BackgroundColor = XLColor.FromHtml("#FDECEC");

        int fcRow = fcHead + 1;
        if (report.FueraConsecutivo.Count == 0)
        {
            ws1.Range(fcRow, 1, fcRow, 5).Merge().Value = "Sin folios cancelados ni saltos de consecutivo en el periodo.";
        }
        else
        {
            foreach (FueraConsecutivoRowDto fc in report.FueraConsecutivo)
            {
                ws1.Cell(fcRow, 1).Value = fc.NumeroFolio;
                ws1.Cell(fcRow, 2).Value = fc.Tipo;
                ws1.Range(fcRow, 3, fcRow, 4).Merge().Value = fc.MotivoDetalle;
                ws1.Cell(fcRow, 5).Value = fc.Fecha;
                fcRow++;
            }
        }
        ws1.Columns().AdjustToContents();
        ws1.Column(9).Width = Math.Max(ws1.Column(9).Width, 28);

        // ============================================================
        // HOJA 2: Cortes X y Z
        // ============================================================
        IXLWorksheet ws2 = wb.Worksheets.Add("Cortes X y Z");
        ws2.Style.Font.FontName = "Calibri";
        ws2.Style.Font.FontSize = 10;

        ws2.Range("A1:M1").Merge().Value = $"PANADERÍA INCONTRO — CORTES DE CAJA X Y Z ({desde:dd/MM/yyyy} al {hasta:dd/MM/yyyy})";
        ws2.Cell("A1").Style.Font.Bold = true;
        ws2.Cell("A1").Style.Font.FontSize = 13;
        ws2.Cell("A1").Style.Font.FontColor = XLColor.White;
        ws2.Cell("A1").Style.Fill.BackgroundColor = XLColor.FromHtml("#4A3525");
        ws2.Cell("A1").Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws2.Row(1).Height = 26;

        string[] h2 =
        [
            "# CORTE", "TIPO", "TURNO", "FECHA Y HORA", "RESPONSABLE",
            "FOLIO INI", "FOLIO FIN", "FONDO INICIAL", "EFECTIVO",
            "TRANSFERENCIA", "TARJETA", "DIFERENCIA", "TOTAL VENTAS"
        ];
        for (int c = 0; c < h2.Length; c++)
        {
            IXLCell cell = ws2.Cell(3, c + 1);
            cell.Value = h2[c];
            cell.Style.Font.Bold = true;
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#6B4F3A");
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        }
        ws2.SheetView.FreezeRows(3);

        int cRow = 4;
        foreach (CorteResumenDto c in cortes)
        {
            decimal totalVentas = c.TotalEfectivo + c.TotalTransferencia + c.TotalTarjeta;
            ws2.Cell(cRow, 1).Value = c.Id;
            ws2.Cell(cRow, 2).Value = c.TipoCorte;
            ws2.Cell(cRow, 3).Value = c.TurnoEtiqueta ?? "-";
            ws2.Cell(cRow, 4).Value = c.FechaCorte.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture);
            ws2.Cell(cRow, 5).Value = c.Usuario;
            ws2.Cell(cRow, 6).Value = c.FolioInicial;
            ws2.Cell(cRow, 7).Value = c.FolioFinal;
            ws2.Cell(cRow, 8).Value = c.FondoInicial;
            ws2.Cell(cRow, 9).Value = c.TotalEfectivo;
            ws2.Cell(cRow, 10).Value = c.TotalTransferencia;
            ws2.Cell(cRow, 11).Value = c.TotalTarjeta;
            ws2.Cell(cRow, 12).Value = c.Diferencia;
            ws2.Cell(cRow, 13).Value = totalVentas;
            ws2.Range(cRow, 8, cRow, 13).Style.NumberFormat.Format = "$#,##0.00";
            cRow++;
        }

        int lastCorteRow = Math.Max(4, cRow - 1);
        ws2.Range(cRow, 1, cRow, 7).Merge().Value = "TOTALES";
        for (int col = 8; col <= 13; col++)
        {
            string colLet = XLHelper.GetColumnLetterFromNumber(col);
            ws2.Cell(cRow, col).FormulaA1 = cortes.Count > 0 ? $"=SUM({colLet}4:{colLet}{lastCorteRow})" : "0";
        }
        ws2.Range(cRow, 8, cRow, 13).Style.NumberFormat.Format = "$#,##0.00";
        ws2.Range(cRow, 1, cRow, 13).Style.Font.Bold = true;
        ws2.Range(cRow, 1, cRow, 13).Style.Fill.BackgroundColor = XLColor.FromHtml("#EFE6DA");
        ws2.Columns().AdjustToContents();

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    private static string? FormatPastelSummary(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var parts = new List<string>();
            foreach (JsonProperty prop in doc.RootElement.EnumerateObject())
            {
                string? val = prop.Value.GetString();
                if (!string.IsNullOrWhiteSpace(val))
                {
                    parts.Add($"{prop.Name}: {val.Trim()}");
                }
            }
            return parts.Count > 0 ? $"Pastel ({string.Join(", ", parts)})" : null;
        }
        catch
        {
            return null;
        }
    }
}
