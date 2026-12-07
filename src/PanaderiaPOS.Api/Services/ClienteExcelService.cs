using System.Globalization;
using ClosedXML.Excel;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Generates Excel templates and imports/upserts customer directories (standard & native CLIENTES_DOMICILIO formats).
/// </summary>
public sealed class ClienteExcelService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public ClienteExcelService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public byte[] GenerateTemplate()
    {
        using var wb = new XLWorkbook();
        IXLWorksheet ws = wb.Worksheets.Add("Clientes");
        string[] headers = ["Nombre", "Telefono", "Direccion", "ReferenciasEntrega", "Email", "RFC", "Notas"];
        for (int i = 0; i < headers.Length; i++)
        {
            IXLCell cell = ws.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F3ECE2");
        }

        ws.Cell(2, 1).Value = "María Fernanda López";
        ws.Cell(2, 2).Value = "9991234567";
        ws.Cell(2, 3).Value = "Calle 60 #123 x 45 y 47, Centro";
        ws.Cell(2, 4).Value = "Portón café junto a farmacia";
        ws.Cell(2, 5).Value = "maria.lopez@ejemplo.com";
        ws.Cell(2, 6).Value = "LOMM900101ABC";
        ws.Cell(2, 7).Value = "Prefiere entrega por la mañana";
        ws.Columns().AdjustToContents();

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<ClienteExcelImportSummary> ImportExcelAsync(Stream stream, CancellationToken ct = default)
    {
        using var wb = new XLWorkbook(stream);
        IXLWorksheet ws = wb.Worksheets.FirstOrDefault(w =>
            string.Equals(w.Name.Trim(), "Clientes", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(w.Name.Trim(), "curtoexcel_1", StringComparison.OrdinalIgnoreCase))
            ?? wb.Worksheets.First();

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        return await ImportWorksheetAsync(ws, conn, tx: null, ct);
    }

    public static async Task<ClienteExcelImportSummary> ImportWorksheetAsync(
        IXLWorksheet ws,
        SqlConnection conn,
        SqlTransaction? tx,
        CancellationToken ct)
    {
        IXLRange? used = ws.RangeUsed();
        if (used is null)
        {
            return new ClienteExcelImportSummary(0, 0, ["El archivo Excel está vacío."]);
        }

        Dictionary<string, int> cols = MapHeaders(ws);
        bool isNativeDomicilio = cols.ContainsKey("clave") &&
                                 cols.ContainsKey("nombre") &&
                                 (cols.ContainsKey("calle") || cols.ContainsKey("tipo de residencia") || cols.ContainsKey("colonia"));

        int creados = 0;
        int actualizados = 0;
        var advertencias = new List<string>();

        int lastRow = used.LastRow().RowNumber();
        for (int row = 2; row <= lastRow; row++)
        {
            IXLRow xlRow = ws.Row(row);
            if (xlRow.IsEmpty()) continue;

            string nombre;
            string? telefono;
            string? direccion;
            string? referencias;
            string? email = null;
            string? rfc = null;
            string? notas;

            if (isNativeDomicilio)
            {
                string rawNombre = GetCellStr(xlRow, cols, "nombre");
                nombre = Truncate(rawNombre.ToUpperInvariant(), 120) ?? string.Empty;
                telefono = Truncate(NormalizeClave(xlRow, cols.GetValueOrDefault("clave")), 30);

                string? rawResidencia = NullIfEmpty(GetCellStr(xlRow, cols, "tipo de residencia"));
                string? tipoResidencia = rawResidencia is not null && rawResidencia.Length <= 30 ? rawResidencia : null;

                string? calle = NullIfEmpty(GetCellStr(xlRow, cols, "calle"));
                string? numExt = NullIfEmpty(GetCellStr(xlRow, cols, "numeroexterior"));
                string? numInt = NullIfEmpty(GetCellStr(xlRow, cols, "numerointerior"));
                string? colonia = NullIfEmpty(GetCellStr(xlRow, cols, "colonia"));
                string? cruz1 = NullIfEmpty(GetCellStr(xlRow, cols, "cruzamiento1"));
                string? cruz2 = NullIfEmpty(GetCellStr(xlRow, cols, "cruzamiento2"));
                string? refText = NullIfEmpty(GetCellStr(xlRow, cols, "referencia"));
                string? fiscal = NullIfEmpty(GetCellStr(xlRow, cols, "fiscal"));
                string? precio = NullIfEmpty(GetCellStr(xlRow, cols, "precio"));

                direccion = Truncate(BuildAddress(calle, numExt, numInt, colonia), 300);
                referencias = Truncate(BuildReferences(cruz1, cruz2, refText), 250);
                notas = Truncate(BuildNotas(tipoResidencia, fiscal, precio), 500);
            }
            else
            {
                int colNombre = cols.GetValueOrDefault("nombre", 1);
                int colTel = cols.GetValueOrDefault("telefono", 2);
                int colDir = cols.GetValueOrDefault("direccion", 3);
                int colRef = cols.GetValueOrDefault("referenciasentrega", 4);
                int colEmail = cols.GetValueOrDefault("email", 5);
                int colRfc = cols.GetValueOrDefault("rfc", 6);
                int colNotas = cols.GetValueOrDefault("notas", 7);

                nombre = Truncate(xlRow.Cell(colNombre).GetString().Trim(), 120) ?? string.Empty;
                telefono = Truncate(NullIfEmpty(xlRow.Cell(colTel).GetString()), 30);
                direccion = Truncate(NullIfEmpty(xlRow.Cell(colDir).GetString()), 300);
                referencias = Truncate(NullIfEmpty(xlRow.Cell(colRef).GetString()), 250);
                email = Truncate(NullIfEmpty(xlRow.Cell(colEmail).GetString()), 120);
                rfc = Truncate(NullIfEmpty(xlRow.Cell(colRfc).GetString()), 20);
                notas = Truncate(NullIfEmpty(xlRow.Cell(colNotas).GetString()), 500);
            }

            if (string.IsNullOrWhiteSpace(nombre))
            {
                if (!string.IsNullOrWhiteSpace(telefono) || !string.IsNullOrWhiteSpace(direccion))
                {
                    advertencias.Add($"Fila {row}: omitida porque el campo Nombre está vacío.");
                }
                continue;
            }

            int? existingId = null;
            if (!string.IsNullOrWhiteSpace(telefono))
            {
                const string findByTel = "SELECT TOP 1 [Id] FROM [pos].[Clientes] WHERE [Telefono] = @Tel;";
                await using var fCmd = new SqlCommand(findByTel, conn, tx);
                fCmd.Parameters.AddWithValue("@Tel", telefono);
                object? res = await fCmd.ExecuteScalarAsync(ct);
                if (res is not null && res != DBNull.Value) existingId = Convert.ToInt32(res);
            }

            if (existingId is null)
            {
                const string findByName = "SELECT TOP 1 [Id] FROM [pos].[Clientes] WHERE LOWER([Nombre]) = LOWER(@Nombre);";
                await using var fCmd = new SqlCommand(findByName, conn, tx);
                fCmd.Parameters.AddWithValue("@Nombre", nombre);
                object? res = await fCmd.ExecuteScalarAsync(ct);
                if (res is not null && res != DBNull.Value) existingId = Convert.ToInt32(res);
            }

            if (existingId.HasValue)
            {
                const string updSql = """
                    UPDATE [pos].[Clientes]
                    SET [Nombre] = @Nombre,
                        [Telefono] = COALESCE(@Telefono, [Telefono]),
                        [Direccion] = COALESCE(@Direccion, [Direccion]),
                        [ReferenciasEntrega] = COALESCE(@Referencias, [ReferenciasEntrega]),
                        [Email] = COALESCE(@Email, [Email]),
                        [RFC] = COALESCE(@RFC, [RFC]),
                        [Notas] = COALESCE(@Notas, [Notas]),
                        [Activo] = 1
                    WHERE [Id] = @Id;
                    """;
                await using var uCmd = new SqlCommand(updSql, conn, tx);
                uCmd.Parameters.AddWithValue("@Id", existingId.Value);
                uCmd.Parameters.AddWithValue("@Nombre", nombre);
                uCmd.Parameters.AddWithValue("@Telefono", (object?)telefono ?? DBNull.Value);
                uCmd.Parameters.AddWithValue("@Direccion", (object?)direccion ?? DBNull.Value);
                uCmd.Parameters.AddWithValue("@Referencias", (object?)referencias ?? DBNull.Value);
                uCmd.Parameters.AddWithValue("@Email", (object?)email ?? DBNull.Value);
                uCmd.Parameters.AddWithValue("@RFC", (object?)rfc ?? DBNull.Value);
                uCmd.Parameters.AddWithValue("@Notas", (object?)notas ?? DBNull.Value);
                await uCmd.ExecuteNonQueryAsync(ct);
                actualizados++;
            }
            else
            {
                const string insSql = """
                    INSERT INTO [pos].[Clientes] ([Nombre], [Telefono], [Direccion], [ReferenciasEntrega], [Email], [RFC], [Notas], [Activo])
                    VALUES (@Nombre, @Telefono, @Direccion, @Referencias, @Email, @RFC, @Notas, 1);
                    """;
                await using var iCmd = new SqlCommand(insSql, conn, tx);
                iCmd.Parameters.AddWithValue("@Nombre", nombre);
                iCmd.Parameters.AddWithValue("@Telefono", (object?)telefono ?? DBNull.Value);
                iCmd.Parameters.AddWithValue("@Direccion", (object?)direccion ?? DBNull.Value);
                iCmd.Parameters.AddWithValue("@Referencias", (object?)referencias ?? DBNull.Value);
                iCmd.Parameters.AddWithValue("@Email", (object?)email ?? DBNull.Value);
                iCmd.Parameters.AddWithValue("@RFC", (object?)rfc ?? DBNull.Value);
                iCmd.Parameters.AddWithValue("@Notas", (object?)notas ?? DBNull.Value);
                await iCmd.ExecuteNonQueryAsync(ct);
                creados++;
            }
        }

        return new ClienteExcelImportSummary(creados, actualizados, advertencias);
    }

    private static Dictionary<string, int> MapHeaders(IXLWorksheet sheet)
    {
        var map = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        IXLRow headerRow = sheet.Row(1);
        int lastCol = sheet.LastColumnUsed()?.ColumnNumber() ?? 0;
        for (int col = 1; col <= lastCol; col++)
        {
            string key = headerRow.Cell(col).GetString().Trim().ToLowerInvariant();
            if (!string.IsNullOrEmpty(key) && !map.ContainsKey(key))
            {
                map[key] = col;
            }
        }
        return map;
    }

    private static string GetCellStr(IXLRow row, Dictionary<string, int> cols, string key)
    {
        if (!cols.TryGetValue(key, out int col) || col <= 0) return string.Empty;
        return row.Cell(col).GetString().Trim();
    }

    private static string? NormalizeClave(IXLRow row, int col)
    {
        if (col <= 0) return null;
        IXLCell cell = row.Cell(col);
        if (cell.DataType == XLDataType.Number && cell.TryGetValue(out double numeric))
        {
            return Convert.ToDecimal(numeric).ToString("0", CultureInfo.InvariantCulture);
        }

        string raw = cell.GetString().Trim();
        if (raw.StartsWith('\'')) raw = raw[1..].Trim();
        if (raw.EndsWith(".0", StringComparison.Ordinal)) raw = raw[..^2];
        return NullIfEmpty(raw);
    }

    private static string? BuildAddress(string? calle, string? numExt, string? numInt, string? colonia)
    {
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(calle))
        {
            string line = calle;
            if (!string.IsNullOrWhiteSpace(numExt)) line += $" #{numExt}";
            if (!string.IsNullOrWhiteSpace(numInt)) line += $" Int. {numInt}";
            parts.Add(line);
        }
        else if (!string.IsNullOrWhiteSpace(numExt) || !string.IsNullOrWhiteSpace(numInt))
        {
            string numPart = !string.IsNullOrWhiteSpace(numExt) ? $"#{numExt}" : string.Empty;
            if (!string.IsNullOrWhiteSpace(numInt)) numPart = $"{numPart} Int. {numInt}".Trim();
            parts.Add(numPart);
        }

        if (!string.IsNullOrWhiteSpace(colonia))
        {
            parts.Add($"Col. {colonia}");
        }

        return parts.Count > 0 ? string.Join(", ", parts) : null;
    }

    private static string? BuildReferences(string? cruz1, string? cruz2, string? refText)
    {
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(cruz1) && !string.IsNullOrWhiteSpace(cruz2))
        {
            parts.Add($"Entre {cruz1} y {cruz2}");
        }
        else if (!string.IsNullOrWhiteSpace(cruz1))
        {
            parts.Add($"Cruce: {cruz1}");
        }
        else if (!string.IsNullOrWhiteSpace(cruz2))
        {
            parts.Add($"Cruce: {cruz2}");
        }

        if (!string.IsNullOrWhiteSpace(refText))
        {
            parts.Add($"Ref: {refText}");
        }

        return parts.Count > 0 ? string.Join(" · ", parts) : null;
    }

    private static string? BuildNotas(string? tipoResidencia, string? fiscal, string? precio)
    {
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(tipoResidencia)) parts.Add($"Residencia: {tipoResidencia}");
        if (string.Equals(fiscal, "si", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(fiscal, "sí", StringComparison.OrdinalIgnoreCase))
        {
            parts.Add("Requiere Factura");
        }
        if (!string.IsNullOrWhiteSpace(precio)) parts.Add($"Precio: {precio}");
        return parts.Count > 0 ? string.Join(" · ", parts) : null;
    }

    private static string? NullIfEmpty(string? val)
    {
        string trimmed = val?.Trim() ?? string.Empty;
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    private static string? Truncate(string? val, int maxLen)
    {
        if (string.IsNullOrEmpty(val)) return null;
        return val.Length <= maxLen ? val : val[..maxLen];
    }
}
