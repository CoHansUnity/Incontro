using System.Globalization;
using ClosedXML.Excel;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Generates Excel catalog templates and imports/upserts products, categories, price history, and clients.
/// </summary>
public sealed class ExcelImportService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public ExcelImportService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public byte[] GenerateTemplate()
    {
        using var workbook = new XLWorkbook();

        IXLWorksheet prodSheet = workbook.Worksheets.Add("Productos");
        string[] prodHeaders = ["Codigo", "Nombre", "Precio", "Categoria", "DestinoImpresion", "EsPrecioAbierto"];
        WriteStyledHeaderRow(prodSheet, prodHeaders);
        prodSheet.Columns().AdjustToContents();

        IXLWorksheet cliSheet = workbook.Worksheets.Add("Clientes");
        string[] cliHeaders = ["Nombre", "Telefono", "Direccion", "Notas"];
        WriteStyledHeaderRow(cliSheet, cliHeaders);
        cliSheet.Columns().AdjustToContents();

        using var ms = new MemoryStream();
        workbook.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<ExcelImportSummary> ImportExcelAsync(
        Stream fileStream,
        string usuario,
        CancellationToken cancellationToken = default)
    {
        using var workbook = new XLWorkbook(fileStream);
        var errors = new List<string>();
        int productosCreados = 0;
        int productosActualizados = 0;
        int preciosModificados = 0;
        int clientesProcesados = 0;

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(cancellationToken);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(cancellationToken);

        try
        {
            if (TryGetProductosWorksheet(workbook, out IXLWorksheet? prodSheet) && prodSheet is not null)
            {
                (int created, int updated, int priceChanges) = await ProcessProductosSheetAsync(
                    prodSheet, conn, tx, usuario, errors, cancellationToken);
                productosCreados += created;
                productosActualizados += updated;
                preciosModificados += priceChanges;
            }
            else
            {
                errors.Add("No se encontró la hoja 'Productos' ni el formato de 'PRODUCTOS.xlsx' en el archivo.");
            }

            if (TryGetWorksheet(workbook, "Clientes", out IXLWorksheet? cliSheet) && cliSheet is not null)
            {
                clientesProcesados += await ProcessClientesSheetAsync(
                    cliSheet, conn, tx, errors, cancellationToken);
            }

            await tx.CommitAsync(cancellationToken);
        }
        catch
        {
            await tx.RollbackAsync(cancellationToken);
            throw;
        }

        return new ExcelImportSummary(
            productosCreados,
            productosActualizados,
            preciosModificados,
            clientesProcesados,
            errors);
    }

    private static async Task<(int Created, int Updated, int PriceChanges)> ProcessProductosSheetAsync(
        IXLWorksheet sheet,
        SqlConnection conn,
        SqlTransaction tx,
        string usuario,
        List<string> errors,
        CancellationToken ct)
    {
        (int headerRowNum, Dictionary<string, int> cols, bool isNativePosFormat) = DetectProductosHeaderRow(sheet);
        if (headerRowNum <= 0)
        {
            errors.Add("Hoja 'Productos': faltan columnas obligatorias (Nombre/DESCRIPCION, Precio/PRECIO, Categoria/GRUPODEPRODUCTOS).");
            return (0, 0, 0);
        }

        int colNombre = isNativePosFormat ? cols["descripcion"] : cols["nombre"];
        int colPrecio = cols["precio"];
        int colCategoria = isNativePosFormat ? cols["grupodeproductos"] : cols["categoria"];
        int colCodigo = isNativePosFormat ? cols.GetValueOrDefault("clave") : cols.GetValueOrDefault("codigo");
        int colDestino = isNativePosFormat ? cols.GetValueOrDefault("zona") : cols.GetValueOrDefault("destinoimpresion");
        int colAbierto = cols.GetValueOrDefault("esprecioabierto");
        int colModificador = cols.GetValueOrDefault("modificador");

        int created = 0;
        int updated = 0;
        int priceChanges = 0;

        int lastRow = sheet.LastRowUsed()?.RowNumber() ?? headerRowNum;
        for (int row = headerRowNum + 1; row <= lastRow; row++)
        {
            IXLRow xlRow = sheet.Row(row);
            if (xlRow.IsEmpty()) continue;

            string nombre = xlRow.Cell(colNombre).GetString().Trim();
            string rawPrecio = xlRow.Cell(colPrecio).GetString().Trim();
            string categoria = xlRow.Cell(colCategoria).GetString().Trim();
            string codigo = colCodigo > 0 ? CleanLeadingApostrophe(xlRow.Cell(colCodigo).GetString()) : string.Empty;
            string destino = colDestino > 0 ? xlRow.Cell(colDestino).GetString().Trim() : string.Empty;
            string rawAbierto = colAbierto > 0 ? xlRow.Cell(colAbierto).GetString().Trim() : "NO";
            string modificador = colModificador > 0 ? xlRow.Cell(colModificador).GetString().Trim().ToLowerInvariant() : string.Empty;

            if (isNativePosFormat && string.Equals(categoria, "INVALIDO", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (string.IsNullOrWhiteSpace(nombre) || string.IsNullOrWhiteSpace(categoria))
            {
                if (!isNativePosFormat)
                {
                    errors.Add($"Productos fila {row}: Nombre y Categoria son obligatorios.");
                }
                continue;
            }

            if (!TryParseDecimal(xlRow.Cell(colPrecio), rawPrecio, out decimal precio) || precio < 0)
            {
                errors.Add($"Productos fila {row}: Precio inválido '{rawPrecio}'.");
                continue;
            }

            bool isRosca = nombre.Contains("ROSCA REYES", StringComparison.OrdinalIgnoreCase);
            bool isPrecioAbiertoRow = nombre.Contains("PRECIO ABIERTO", StringComparison.OrdinalIgnoreCase);

            if (isNativePosFormat)
            {
                // Skip $0 modifiers; keep priced extras (7 items) and sellable items
                if (modificador == "si" && precio <= 0m)
                {
                    continue;
                }
                // Skip $0 non-sellable rows except ROSCA REYES and PRECIO ABIERTO
                if (precio <= 0m && !isRosca && !isPrecioAbiertoRow)
                {
                    continue;
                }
            }

            string? normalizedDestino = NormalizeDestino(destino, categoria);
            if (normalizedDestino is null)
            {
                errors.Add($"Productos fila {row}: DestinoImpresion debe ser 'Cocina' o 'Barra' (recibido '{destino}').");
                continue;
            }

            bool esPrecioAbierto = isPrecioAbiertoRow || IsTruthy(rawAbierto);
            string? icono = ResolveFoodIcon(categoria, nombre);
            int categoriaId = await EnsureCategoriaAsync(conn, tx, categoria, normalizedDestino, ct);

            (int? existingId, decimal existingPrecio) = await FindExistingProductoAsync(conn, tx, codigo, nombre, ct);
            if (existingId is int prodId)
            {
                const string updateSql = """
                    UPDATE [pos].[Productos]
                    SET [Nombre] = @Nombre,
                        [Precio] = @Precio,
                        [CategoriaId] = @CategoriaId,
                        [EsPrecioAbierto] = @EsPrecioAbierto,
                        [Icono] = COALESCE(@Icono, [Icono]),
                        [Activo] = 1
                    WHERE [Id] = @Id;
                    """;

                await using (var cmd = new SqlCommand(updateSql, conn, tx))
                {
                    cmd.Parameters.AddWithValue("@Id", prodId);
                    cmd.Parameters.AddWithValue("@Nombre", nombre);
                    cmd.Parameters.AddWithValue("@Precio", precio);
                    cmd.Parameters.AddWithValue("@CategoriaId", categoriaId);
                    cmd.Parameters.AddWithValue("@EsPrecioAbierto", esPrecioAbierto);
                    cmd.Parameters.AddWithValue("@Icono", (object?)icono ?? DBNull.Value);
                    await cmd.ExecuteNonQueryAsync(ct);
                }

                updated++;

                if (existingPrecio != precio)
                {
                    await InsertHistorialPrecioAsync(conn, tx, prodId, existingPrecio, precio, usuario, ct);
                    priceChanges++;
                }
            }
            else
            {
                string finalCodigo = string.IsNullOrWhiteSpace(codigo)
                    ? $"PRD-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}"
                    : codigo;

                const string insertSql = """
                    INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo], [Icono])
                    VALUES (@Codigo, @Nombre, @Precio, @CategoriaId, @EsPrecioAbierto, 1, @Icono);
                    """;

                await using var cmd = new SqlCommand(insertSql, conn, tx);
                cmd.Parameters.AddWithValue("@Codigo", finalCodigo);
                cmd.Parameters.AddWithValue("@Nombre", nombre);
                cmd.Parameters.AddWithValue("@Precio", precio);
                cmd.Parameters.AddWithValue("@CategoriaId", categoriaId);
                cmd.Parameters.AddWithValue("@EsPrecioAbierto", esPrecioAbierto);
                cmd.Parameters.AddWithValue("@Icono", (object?)icono ?? DBNull.Value);
                await cmd.ExecuteNonQueryAsync(ct);
                created++;
            }
        }

        return (created, updated, priceChanges);
    }

    private static async Task<int> ProcessClientesSheetAsync(
        IXLWorksheet sheet,
        SqlConnection conn,
        SqlTransaction tx,
        List<string> errors,
        CancellationToken ct)
    {
        Dictionary<string, int> cols = MapHeaders(sheet);
        if (!cols.TryGetValue("nombre", out int colNombre))
        {
            errors.Add("Hoja 'Clientes': falta la columna obligatoria 'Nombre'.");
            return 0;
        }

        cols.TryGetValue("telefono", out int colTelefono);
        cols.TryGetValue("direccion", out int colDireccion);
        cols.TryGetValue("notas", out int colNotas);

        int processed = 0;
        int lastRow = sheet.LastRowUsed()?.RowNumber() ?? 1;

        for (int row = 2; row <= lastRow; row++)
        {
            IXLRow xlRow = sheet.Row(row);
            if (xlRow.IsEmpty()) continue;

            string nombre = xlRow.Cell(colNombre).GetString().Trim();
            if (string.IsNullOrWhiteSpace(nombre))
            {
                errors.Add($"Clientes fila {row}: Nombre es obligatorio.");
                continue;
            }

            string? telefono = colTelefono > 0 ? NullIfEmpty(xlRow.Cell(colTelefono).GetString()) : null;
            string? direccion = colDireccion > 0 ? NullIfEmpty(xlRow.Cell(colDireccion).GetString()) : null;
            string? notas = colNotas > 0 ? NullIfEmpty(xlRow.Cell(colNotas).GetString()) : null;

            int? existingId = await FindExistingClienteAsync(conn, tx, telefono, nombre, ct);
            if (existingId is int clienteId)
            {
                const string updateSql = """
                    UPDATE [pos].[Clientes]
                    SET [Nombre] = @Nombre,
                        [Telefono] = @Telefono,
                        [Direccion] = @Direccion,
                        [Notas] = @Notas
                    WHERE [Id] = @Id;
                    """;

                await using var cmd = new SqlCommand(updateSql, conn, tx);
                cmd.Parameters.AddWithValue("@Id", clienteId);
                cmd.Parameters.AddWithValue("@Nombre", nombre);
                cmd.Parameters.AddWithValue("@Telefono", (object?)telefono ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Direccion", (object?)direccion ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Notas", (object?)notas ?? DBNull.Value);
                await cmd.ExecuteNonQueryAsync(ct);
            }
            else
            {
                const string insertSql = """
                    INSERT INTO [pos].[Clientes] ([Nombre], [Telefono], [Direccion], [Notas])
                    VALUES (@Nombre, @Telefono, @Direccion, @Notas);
                    """;

                await using var cmd = new SqlCommand(insertSql, conn, tx);
                cmd.Parameters.AddWithValue("@Nombre", nombre);
                cmd.Parameters.AddWithValue("@Telefono", (object?)telefono ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Direccion", (object?)direccion ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Notas", (object?)notas ?? DBNull.Value);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            processed++;
        }

        return processed;
    }

    private static async Task<int> EnsureCategoriaAsync(
        SqlConnection conn,
        SqlTransaction tx,
        string nombre,
        string destinoImpresion,
        CancellationToken ct)
    {
        const string selectSql = "SELECT [Id] FROM [pos].[Categorias] WHERE LOWER([Nombre]) = LOWER(@Nombre);";
        await using (var selectCmd = new SqlCommand(selectSql, conn, tx))
        {
            selectCmd.Parameters.AddWithValue("@Nombre", nombre);
            object? result = await selectCmd.ExecuteScalarAsync(ct);
            if (result is not null && result != DBNull.Value)
            {
                return Convert.ToInt32(result);
            }
        }

        const string insertSql = """
            INSERT INTO [pos].[Categorias] ([Nombre], [DestinoImpresion], [Activo])
            OUTPUT INSERTED.[Id]
            VALUES (@Nombre, @DestinoImpresion, 1);
            """;
        await using var insertCmd = new SqlCommand(insertSql, conn, tx);
        insertCmd.Parameters.AddWithValue("@Nombre", nombre);
        insertCmd.Parameters.AddWithValue("@DestinoImpresion", destinoImpresion);
        return Convert.ToInt32(await insertCmd.ExecuteScalarAsync(ct));
    }

    private static async Task<(int? Id, decimal Precio)> FindExistingProductoAsync(
        SqlConnection conn,
        SqlTransaction tx,
        string codigo,
        string nombre,
        CancellationToken ct)
    {
        string sql = !string.IsNullOrWhiteSpace(codigo)
            ? "SELECT [Id], [Precio] FROM [pos].[Productos] WHERE [Codigo] = @Key;"
            : "SELECT [Id], [Precio] FROM [pos].[Productos] WHERE LOWER([Nombre]) = LOWER(@Key);";

        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@Key", !string.IsNullOrWhiteSpace(codigo) ? codigo : nombre);

        await using SqlDataReader reader = await cmd.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            return (reader.GetInt32(0), reader.GetDecimal(1));
        }

        return (null, 0m);
    }

    private static async Task<int?> FindExistingClienteAsync(
        SqlConnection conn,
        SqlTransaction tx,
        string? telefono,
        string nombre,
        CancellationToken ct)
    {
        string sql = !string.IsNullOrWhiteSpace(telefono)
            ? "SELECT [Id] FROM [pos].[Clientes] WHERE [Telefono] = @Key;"
            : "SELECT [Id] FROM [pos].[Clientes] WHERE LOWER([Nombre]) = LOWER(@Key);";

        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@Key", !string.IsNullOrWhiteSpace(telefono) ? telefono : nombre);
        object? result = await cmd.ExecuteScalarAsync(ct);
        return result is not null && result != DBNull.Value ? Convert.ToInt32(result) : null;
    }

    public static async Task InsertHistorialPrecioAsync(
        SqlConnection conn,
        SqlTransaction? tx,
        int productoId,
        decimal precioAnterior,
        decimal precioNuevo,
        string usuario,
        CancellationToken ct)
    {
        const string sql = """
            INSERT INTO [pos].[HistorialPrecios] ([ProductoId], [PrecioAnterior], [PrecioNuevo], [Usuario])
            VALUES (@ProductoId, @PrecioAnterior, @PrecioNuevo, @Usuario);
            """;

        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@ProductoId", productoId);
        cmd.Parameters.AddWithValue("@PrecioAnterior", precioAnterior);
        cmd.Parameters.AddWithValue("@PrecioNuevo", precioNuevo);
        cmd.Parameters.AddWithValue("@Usuario", usuario);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static void WriteStyledHeaderRow(IXLWorksheet sheet, string[] headers)
    {
        for (int i = 0; i < headers.Length; i++)
        {
            IXLCell cell = sheet.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F3ECE2");
        }
    }

    private static bool TryGetWorksheet(XLWorkbook wb, string name, out IXLWorksheet? sheet)
    {
        sheet = wb.Worksheets.FirstOrDefault(w => string.Equals(w.Name.Trim(), name, StringComparison.OrdinalIgnoreCase));
        return sheet is not null;
    }

    private static bool TryGetProductosWorksheet(XLWorkbook wb, out IXLWorksheet? sheet)
    {
        if (TryGetWorksheet(wb, "Productos", out sheet) || TryGetWorksheet(wb, "curtoexcel_1", out sheet))
        {
            return true;
        }
        sheet = wb.Worksheets.FirstOrDefault();
        return sheet is not null;
    }

    private static (int HeaderRow, Dictionary<string, int> Cols, bool IsNativePosFormat) DetectProductosHeaderRow(IXLWorksheet sheet)
    {
        int maxScan = Math.Min(10, sheet.LastRowUsed()?.RowNumber() ?? 1);
        for (int r = 1; r <= maxScan; r++)
        {
            Dictionary<string, int> map = MapHeaders(sheet, r);
            if (map.ContainsKey("descripcion") && map.ContainsKey("grupodeproductos") && map.ContainsKey("precio"))
            {
                return (r, map, true);
            }
            if (map.ContainsKey("nombre") && map.ContainsKey("precio") && map.ContainsKey("categoria"))
            {
                return (r, map, false);
            }
        }
        return (0, new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase), false);
    }

    private static Dictionary<string, int> MapHeaders(IXLWorksheet sheet, int headerRowNum = 1)
    {
        var map = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        IXLRow? headerRow = sheet.Row(headerRowNum);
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

    private static string CleanLeadingApostrophe(string? raw)
    {
        string trimmed = raw?.Trim() ?? string.Empty;
        return trimmed.StartsWith('\'') ? trimmed[1..].Trim() : trimmed;
    }

    private static string? ResolveFoodIcon(string categoria, string nombre)
    {
        string combined = $"{categoria} {nombre}".ToLowerInvariant();
        if (combined.Contains("pizza") || combined.Contains("calzone")) return "pizza";
        if (combined.Contains("cafe") || combined.Contains("café") || combined.Contains("espresso") || combined.Contains("capuccino") || combined.Contains("cappuccino") || combined.Contains("latte") || combined.Contains("americano")) return "cafe";
        if (combined.Contains("te ") || combined.Contains("té ") || combined.Contains("tisana") || combined.Contains("matcha") || combined.Contains("chai")) return "te";
        if (combined.Contains("limonada") || combined.Contains("naranjada") || combined.Contains("agua")) return "limonada";
        if (combined.Contains("refresco") || combined.Contains("bebida") || combined.Contains("soda") || combined.Contains("jugo") || combined.Contains("malteada") || combined.Contains("frappe") || combined.Contains("lacteo")) return "refresco";
        if (combined.Contains("baguette") || combined.Contains("ciabatta") || combined.Contains("focaccia") || combined.Contains("sandwich") || combined.Contains("panini")) return "baguette";
        if (combined.Contains("pastel") || combined.Contains("reposteria") || combined.Contains("postre") || combined.Contains("rol") || combined.Contains("tarta") || combined.Contains("pay")) return "pastel";
        if (combined.Contains("pan") || combined.Contains("bolillo") || combined.Contains("concha") || combined.Contains("rosca") || combined.Contains("croissant")) return "pan";
        return null;
    }

    private static bool TryParseDecimal(IXLCell cell, string raw, out decimal value)
    {
        if (cell.DataType == XLDataType.Number && cell.TryGetValue(out double numeric))
        {
            value = Convert.ToDecimal(numeric);
            return true;
        }

        return decimal.TryParse(raw, NumberStyles.Number, CultureInfo.InvariantCulture, out value)
            || decimal.TryParse(raw, NumberStyles.Number, CultureInfo.CurrentCulture, out value);
    }

    private static string? NormalizeDestino(string raw, string categoria = "")
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            if (categoria.Contains("LACTEO", StringComparison.OrdinalIgnoreCase) ||
                categoria.Contains("BEBIDA", StringComparison.OrdinalIgnoreCase) ||
                categoria.Contains("CAFE", StringComparison.OrdinalIgnoreCase))
            {
                return "Barra";
            }
            return "Cocina";
        }
        if (string.Equals(raw, "Cocina", StringComparison.OrdinalIgnoreCase)) return "Cocina";
        if (string.Equals(raw, "Barra", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(raw, "Bebidas", StringComparison.OrdinalIgnoreCase))
        {
            return "Barra";
        }
        return null;
    }

    private static bool IsTruthy(string raw)
    {
        return string.Equals(raw, "SI", StringComparison.OrdinalIgnoreCase)
            || string.Equals(raw, "SÍ", StringComparison.OrdinalIgnoreCase)
            || string.Equals(raw, "1", StringComparison.OrdinalIgnoreCase)
            || string.Equals(raw, "TRUE", StringComparison.OrdinalIgnoreCase);
    }

    private static string? NullIfEmpty(string? value)
    {
        string trimmed = value?.Trim() ?? string.Empty;
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }
}
