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
            if (TryGetWorksheet(workbook, "Productos", out IXLWorksheet? prodSheet) && prodSheet is not null)
            {
                (int created, int updated, int priceChanges) = await ProcessProductosSheetAsync(
                    prodSheet, conn, tx, usuario, errors, cancellationToken);
                productosCreados += created;
                productosActualizados += updated;
                preciosModificados += priceChanges;
            }
            else
            {
                errors.Add("No se encontró la hoja 'Productos' en el archivo.");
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
        Dictionary<string, int> cols = MapHeaders(sheet);
        if (!cols.TryGetValue("nombre", out int colNombre) ||
            !cols.TryGetValue("precio", out int colPrecio) ||
            !cols.TryGetValue("categoria", out int colCategoria))
        {
            errors.Add("Hoja 'Productos': faltan columnas obligatorias (Nombre, Precio, Categoria).");
            return (0, 0, 0);
        }

        cols.TryGetValue("codigo", out int colCodigo);
        cols.TryGetValue("destinoimpresion", out int colDestino);
        cols.TryGetValue("esprecioabierto", out int colAbierto);

        int created = 0;
        int updated = 0;
        int priceChanges = 0;

        int lastRow = sheet.LastRowUsed()?.RowNumber() ?? 1;
        for (int row = 2; row <= lastRow; row++)
        {
            IXLRow xlRow = sheet.Row(row);
            if (xlRow.IsEmpty()) continue;

            string nombre = xlRow.Cell(colNombre).GetString().Trim();
            string rawPrecio = xlRow.Cell(colPrecio).GetString().Trim();
            string categoria = xlRow.Cell(colCategoria).GetString().Trim();
            string codigo = colCodigo > 0 ? xlRow.Cell(colCodigo).GetString().Trim() : string.Empty;
            string destino = colDestino > 0 ? xlRow.Cell(colDestino).GetString().Trim() : "Cocina";
            string rawAbierto = colAbierto > 0 ? xlRow.Cell(colAbierto).GetString().Trim() : "NO";

            if (string.IsNullOrWhiteSpace(nombre) || string.IsNullOrWhiteSpace(categoria))
            {
                errors.Add($"Productos fila {row}: Nombre y Categoria son obligatorios.");
                continue;
            }

            if (!TryParseDecimal(xlRow.Cell(colPrecio), rawPrecio, out decimal precio) || precio < 0)
            {
                errors.Add($"Productos fila {row}: Precio inválido '{rawPrecio}'.");
                continue;
            }

            string? normalizedDestino = NormalizeDestino(destino);
            if (normalizedDestino is null)
            {
                errors.Add($"Productos fila {row}: DestinoImpresion debe ser 'Cocina' o 'Barra' (recibido '{destino}').");
                continue;
            }

            bool esPrecioAbierto = IsTruthy(rawAbierto);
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
                    INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo])
                    VALUES (@Codigo, @Nombre, @Precio, @CategoriaId, @EsPrecioAbierto, 1);
                    """;

                await using var cmd = new SqlCommand(insertSql, conn, tx);
                cmd.Parameters.AddWithValue("@Codigo", finalCodigo);
                cmd.Parameters.AddWithValue("@Nombre", nombre);
                cmd.Parameters.AddWithValue("@Precio", precio);
                cmd.Parameters.AddWithValue("@CategoriaId", categoriaId);
                cmd.Parameters.AddWithValue("@EsPrecioAbierto", esPrecioAbierto);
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

    private static Dictionary<string, int> MapHeaders(IXLWorksheet sheet)
    {
        var map = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        IXLRow? headerRow = sheet.Row(1);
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

    private static string? NormalizeDestino(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "Cocina";
        if (string.Equals(raw, "Cocina", StringComparison.OrdinalIgnoreCase)) return "Cocina";
        if (string.Equals(raw, "Barra", StringComparison.OrdinalIgnoreCase)) return "Barra";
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
