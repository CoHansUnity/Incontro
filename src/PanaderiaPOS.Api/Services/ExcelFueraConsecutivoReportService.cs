using System.Globalization;
using ClosedXML.Excel;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

public sealed class ExcelFueraConsecutivoReportService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public ExcelFueraConsecutivoReportService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    private sealed record RowItem(
        int NumeroFolio,
        string TipoEstado,
        DateTime FechaHoraLocal,
        string CajeroTurno,
        string AutorizoMotivo,
        decimal? Monto);

    public async Task<byte[]> GenerateExcelAsync(
        DateOnly desde,
        DateOnly hasta,
        CancellationToken ct = default)
    {
        DateTime desdeDt = desde.ToDateTime(TimeOnly.MinValue);
        DateTime hastaDt = hasta.ToDateTime(TimeOnly.MaxValue);

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        var items = new List<RowItem>();

        const string cancelSql = """
            SELECT f.[NumeroFolioConsecutivo],
                   f.[FechaCreacion],
                   f.[Subtotal],
                   COALESCE(NULLIF(aud.[Motivo], N''), NULLIF(f.[MotivoEdicion], N''), NULLIF(f.[Notas], N''), N'') AS MotivoCancelacion,
                   COALESCE(NULLIF(aud.[Usuario], N''), NULLIF(f.[AutorizadoPorNombre], N''), N'') AS AutorizadoPorNombre,
                   ISNULL(uv.[Nombre], ISNULL(uc.[Nombre], N'Cajera')) AS CajeraNombre,
                   (
                       SELECT TOP 1 t.[CajeroNombre]
                       FROM [pos].[TurnosCaja] t
                       WHERE (t.[FechaApertura] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') <= f.[FechaCreacion]
                         AND (
                             t.[FechaCierre] IS NULL
                             OR (t.[FechaCierre] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') >= f.[FechaCreacion]
                         )
                       ORDER BY t.[FechaApertura] DESC
                   ) AS CajeroTurno
            FROM [pos].[Folios] f
            OUTER APPLY (
                SELECT TOP 1 a.[Motivo], a.[Usuario]
                FROM [pos].[AuditoriaFolios] a
                WHERE a.[FolioId] = f.[Id]
                  AND a.[Accion] LIKE N'%Cancel%'
                ORDER BY a.[Id] DESC
            ) aud
            LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = f.[UsuarioVendedorId]
            LEFT JOIN [admin].[Usuarios] uc ON uc.[Id] = f.[CajeraId]
            WHERE f.[Estado] IN (N'Cancelada', N'Reemplazada')
              AND f.[FechaCreacion] BETWEEN @Desde AND @Hasta
            ORDER BY f.[NumeroFolioConsecutivo] ASC;
            """;

        await using (var cmd = new SqlCommand(cancelSql, conn))
        {
            cmd.Parameters.AddWithValue("@Desde", desdeDt);
            cmd.Parameters.AddWithValue("@Hasta", hastaDt);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                int num = r.GetInt32(0);
                DateTime fecha = r.GetDateTime(1);
                decimal monto = r.GetDecimal(2);
                string motivo = r.GetString(3).Trim();
                string autorizo = r.GetString(4).Trim();
                string cajera = r.GetString(5).Trim();
                string cajeroTurno = r.IsDBNull(6) || string.IsNullOrWhiteSpace(r.GetString(6))
                    ? cajera
                    : r.GetString(6).Trim();

                string authMotivo = !string.IsNullOrWhiteSpace(autorizo) && !string.IsNullOrWhiteSpace(motivo)
                    ? $"{autorizo} · {motivo}"
                    : (!string.IsNullOrWhiteSpace(autorizo) ? autorizo : (!string.IsNullOrWhiteSpace(motivo) ? motivo : "Folio cancelado"));

                items.Add(new RowItem(
                    num,
                    "Cancelado",
                    fecha,
                    cajeroTurno,
                    authMotivo,
                    monto));
            }
        }

        const string rangeSql = """
            SELECT f.[NumeroFolioConsecutivo], f.[FechaCreacion],
                   ISNULL(uv.[Nombre], ISNULL(uc.[Nombre], N'Cajera')) AS CajeraNombre,
                   (
                       SELECT TOP 1 t.[CajeroNombre]
                       FROM [pos].[TurnosCaja] t
                       WHERE (t.[FechaApertura] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') <= f.[FechaCreacion]
                         AND (
                             t.[FechaCierre] IS NULL
                             OR (t.[FechaCierre] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') >= f.[FechaCreacion]
                         )
                       ORDER BY t.[FechaApertura] DESC
                   ) AS CajeroTurno
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = f.[UsuarioVendedorId]
            LEFT JOIN [admin].[Usuarios] uc ON uc.[Id] = f.[CajeraId]
            WHERE f.[FechaCreacion] BETWEEN @Desde AND @Hasta
            ORDER BY f.[NumeroFolioConsecutivo] ASC;
            """;

        var existingFolios = new List<(int Num, DateTime Fecha, string Cajero)>();
        await using (var rCmd = new SqlCommand(rangeSql, conn))
        {
            rCmd.Parameters.AddWithValue("@Desde", desdeDt);
            rCmd.Parameters.AddWithValue("@Hasta", hastaDt);
            await using SqlDataReader rr = await rCmd.ExecuteReaderAsync(ct);
            while (await rr.ReadAsync(ct))
            {
                int num = rr.GetInt32(0);
                DateTime fecha = rr.GetDateTime(1);
                string cajera = rr.GetString(2).Trim();
                string cajeroTurno = rr.IsDBNull(3) || string.IsNullOrWhiteSpace(rr.GetString(3))
                    ? cajera
                    : rr.GetString(3).Trim();
                existingFolios.Add((num, fecha, cajeroTurno));
            }
        }

        if (existingFolios.Count >= 2)
        {
            var present = new HashSet<int>(existingFolios.Select(x => x.Num));
            int minNum = existingFolios[0].Num;
            int maxNum = existingFolios[^1].Num;

            for (int n = minNum + 1; n < maxNum; n++)
            {
                if (present.Contains(n)) continue;
                var prev = existingFolios.LastOrDefault(x => x.Num < n);
                DateTime refFecha = prev.Num > 0 ? prev.Fecha : existingFolios[0].Fecha;
                string refCajero = !string.IsNullOrWhiteSpace(prev.Cajero) ? prev.Cajero : existingFolios[0].Cajero;

                items.Add(new RowItem(
                    n,
                    "Fuera de consecutivo",
                    refFecha,
                    string.IsNullOrWhiteSpace(refCajero) ? "—" : refCajero,
                    "Salto detectado en secuencia consecutiva",
                    null));
            }
        }

        items.Sort((a, b) => a.NumeroFolio.CompareTo(b.NumeroFolio));

        using var wb = new XLWorkbook();
        IXLWorksheet ws = wb.Worksheets.Add("Fuera de Consecutivo");
        ws.Style.Font.FontName = "Calibri";
        ws.Style.Font.FontSize = 10;

        ws.Range("A1:G1").Merge().Value =
            $"PANADERÍA INCONTRO — FUERA DE CONSECUTIVO / CANCELADOS ({desde:dd/MM/yyyy} al {hasta:dd/MM/yyyy})";
        ws.Cell("A1").Style.Font.Bold = true;
        ws.Cell("A1").Style.Font.FontSize = 13;
        ws.Cell("A1").Style.Font.FontColor = XLColor.White;
        ws.Cell("A1").Style.Fill.BackgroundColor = XLColor.FromHtml("#8B2635");
        ws.Cell("A1").Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Row(1).Height = 26;

        ws.Range("A2:G2").Merge().Value =
            $"Generado: {DateTime.Now:dd/MM/yyyy HH:mm} (24 hrs) · Registros: {items.Count}";
        ws.Cell("A2").Style.Font.Italic = true;
        ws.Cell("A2").Style.Fill.BackgroundColor = XLColor.FromHtml("#FDECEC");

        string[] headers =
        [
            "Folio",
            "Tipo / Estado",
            "Fecha",
            "Hora (24 hrs)",
            "Cajero en ese turno",
            "Autorizó (NIP) / Motivo",
            "Monto"
        ];

        for (int i = 0; i < headers.Length; i++)
        {
            IXLCell cell = ws.Cell(4, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#4A3525");
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        }
        ws.Row(4).Height = 22;

        int row = 5;
        if (items.Count == 0)
        {
            ws.Range(row, 1, row, 7).Merge().Value = "Sin folios cancelados ni saltos de consecutivo en el rango.";
        }
        else
        {
            foreach (RowItem item in items)
            {
                ws.Cell(row, 1).Value = $"#{item.NumeroFolio.ToString("D4", CultureInfo.InvariantCulture)}";
                ws.Cell(row, 2).Value = item.TipoEstado;
                ws.Cell(row, 3).Value = item.FechaHoraLocal.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
                ws.Cell(row, 4).Value = item.FechaHoraLocal.ToString("HH:mm", CultureInfo.InvariantCulture);
                ws.Cell(row, 5).Value = item.CajeroTurno;
                ws.Cell(row, 6).Value = item.AutorizoMotivo;
                if (item.Monto.HasValue)
                {
                    ws.Cell(row, 7).Value = item.Monto.Value;
                    ws.Cell(row, 7).Style.NumberFormat.Format = "$#,##0.00";
                }
                else
                {
                    ws.Cell(row, 7).Value = "—";
                    ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                }
                row++;
            }
        }

        ws.Columns().AdjustToContents();
        ws.Column(6).Width = Math.Max(ws.Column(6).Width, 34);

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }
}
