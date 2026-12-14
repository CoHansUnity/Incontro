using System.Data;
using System.Globalization;
using System.Text;
using ClosedXML.Excel;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

public sealed class ExcelValidationException : Exception
{
    public IReadOnlyList<string> Details { get; }

    public ExcelValidationException(string message, IReadOnlyList<string> details)
        : base(message)
    {
        Details = details;
    }
}

/// <summary>
/// Generates Excel catalog templates/exports and imports/upserts products, categories, extras, price history, and clients.
/// </summary>
public sealed class ExcelImportService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public ExcelImportService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    private sealed class ExistingProductRow
    {
        public int Id { get; init; }
        public string Codigo { get; set; } = string.Empty;
        public string Nombre { get; set; } = string.Empty;
        public decimal Precio { get; set; }
        public int CategoriaId { get; set; }
        public bool EsPrecioAbierto { get; set; }
        public bool Activo { get; set; }
        public bool TieneExtras { get; set; }
    }

    private sealed record ExistingExtraRow(
        int Id,
        int ProductoId,
        string Nombre,
        decimal Precio,
        bool PermiteCantidad,
        int Orden,
        bool Activo);

    public byte[] GenerateTemplate()
    {
        using var workbook = new XLWorkbook();

        IXLWorksheet prodSheet = workbook.Worksheets.Add("Productos");
        string[] prodHeaders = ["Codigo", "Nombre", "Precio", "Categoria", "AreaImpresion", "PrecioAbierto", "Activo", "TieneExtras"];
        WriteStyledHeaderRow(prodSheet, prodHeaders);
        prodSheet.Column(1).Style.NumberFormat.Format = "@";
        prodSheet.Columns().AdjustToContents();

        IXLWorksheet extrasSheet = workbook.Worksheets.Add("Extras");
        string[] extrasHeaders = ["CodigoProducto", "NombreProducto", "NombreExtra", "PrecioExtra", "EsGratis", "PermiteCantidad", "Orden", "Activo"];
        WriteStyledHeaderRow(extrasSheet, extrasHeaders);
        extrasSheet.Column(1).Style.NumberFormat.Format = "@";
        extrasSheet.Columns().AdjustToContents();

        IXLWorksheet cliSheet = workbook.Worksheets.Add("Clientes");
        string[] cliHeaders = ["Nombre", "Telefono", "Direccion", "Notas"];
        WriteStyledHeaderRow(cliSheet, cliHeaders);
        cliSheet.Columns().AdjustToContents();

        using var ms = new MemoryStream();
        workbook.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportCatalogExcelAsync(CancellationToken cancellationToken = default)
    {
        using var workbook = new XLWorkbook();
        IXLWorksheet sheet = workbook.Worksheets.Add("Productos");
        string[] headers = ["Codigo", "Nombre", "Precio", "Categoria", "AreaImpresion", "PrecioAbierto", "Activo", "TieneExtras"];
        WriteStyledHeaderRow(sheet, headers);
        sheet.Column(1).Style.NumberFormat.Format = "@";

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(cancellationToken);

        const string sql = """
            SELECT p.[Codigo], p.[Nombre], p.[Precio], c.[Nombre] AS Categoria,
                   c.[DestinoImpresion], p.[EsPrecioAbierto], p.[Activo], p.[TieneExtras]
            FROM [pos].[Productos] p
            INNER JOIN [pos].[Categorias] c ON c.[Id] = p.[CategoriaId]
            ORDER BY c.[Orden] ASC, c.[Nombre] ASC, p.[Nombre] ASC;
            """;

        await using (var cmd = new SqlCommand(sql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(cancellationToken))
        {
            int row = 2;
            while (await r.ReadAsync(cancellationToken))
            {
                IXLCell codeCell = sheet.Cell(row, 1);
                codeCell.Style.NumberFormat.Format = "@";
                codeCell.SetValue(r.IsDBNull(0) ? string.Empty : r.GetString(0));

                sheet.Cell(row, 2).Value = r.GetString(1);
                sheet.Cell(row, 3).Value = r.GetDecimal(2);
                sheet.Cell(row, 3).Style.NumberFormat.Format = "0.00";
                sheet.Cell(row, 4).Value = r.GetString(3);
                sheet.Cell(row, 5).Value = r.GetString(4);
                sheet.Cell(row, 6).Value = r.GetBoolean(5) ? "SI" : "NO";
                sheet.Cell(row, 7).Value = r.GetBoolean(6) ? "SI" : "NO";
                sheet.Cell(row, 8).Value = r.GetBoolean(7) ? "SI" : "NO";
                row++;
            }
        }

        sheet.Columns().AdjustToContents();

        IXLWorksheet extrasSheet = workbook.Worksheets.Add("Extras");
        string[] extrasHeaders = ["CodigoProducto", "NombreProducto", "NombreExtra", "PrecioExtra", "EsGratis", "PermiteCantidad", "Orden", "Activo"];
        WriteStyledHeaderRow(extrasSheet, extrasHeaders);
        extrasSheet.Column(1).Style.NumberFormat.Format = "@";

        const string extrasSql = """
            SELECT p.[Codigo], p.[Nombre], e.[Nombre], e.[Precio], e.[EsGratis], e.[PermiteCantidad], e.[Orden], e.[Activo]
            FROM [pos].[ProductoExtras] e
            INNER JOIN [pos].[Productos] p ON p.[Id] = e.[ProductoId]
            ORDER BY p.[Nombre] ASC, e.[Orden] ASC, e.[Id] ASC;
            """;

        await using (var cmd = new SqlCommand(extrasSql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(cancellationToken))
        {
            int row = 2;
            while (await r.ReadAsync(cancellationToken))
            {
                IXLCell codeCell = extrasSheet.Cell(row, 1);
                codeCell.Style.NumberFormat.Format = "@";
                codeCell.SetValue(r.IsDBNull(0) ? string.Empty : r.GetString(0));

                extrasSheet.Cell(row, 2).Value = r.GetString(1);
                extrasSheet.Cell(row, 3).Value = r.GetString(2);
                extrasSheet.Cell(row, 4).Value = r.GetDecimal(3);
                extrasSheet.Cell(row, 4).Style.NumberFormat.Format = "0.00";
                extrasSheet.Cell(row, 5).Value = r.GetBoolean(4) ? "SI" : "NO";
                extrasSheet.Cell(row, 6).Value = r.GetBoolean(5) ? "SI" : "NO";
                extrasSheet.Cell(row, 7).Value = r.GetInt32(6);
                extrasSheet.Cell(row, 8).Value = r.GetBoolean(7) ? "SI" : "NO";
                row++;
            }
        }

        extrasSheet.Columns().AdjustToContents();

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
        int sinCambios = 0;
        int extrasActualizados = 0;
        int extrasCreados = 0;
        int clientesProcesados = 0;

        if (TryGetProductosWorksheet(workbook, out IXLWorksheet? precheckProdSheet) && precheckProdSheet is not null)
        {
            ValidateIntraFileDuplicates(precheckProdSheet);
        }

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(cancellationToken);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        try
        {
            List<ExistingProductRow> existingProducts = await LoadExistingProductsAsync(conn, tx, cancellationToken);

            if (TryGetProductosWorksheet(workbook, out IXLWorksheet? prodSheet) && prodSheet is not null)
            {
                (int created, int updated, int priceChanges, int unchanged) = await ProcessProductosSheetAsync(
                    prodSheet, existingProducts, conn, tx, usuario, errors, cancellationToken);
                productosCreados += created;
                productosActualizados += updated;
                preciosModificados += priceChanges;
                sinCambios += unchanged;
            }
            else
            {
                errors.Add("No se encontró la hoja 'Productos' ni el formato de 'PRODUCTOS.xlsx' en el archivo.");
            }

            if (TryGetWorksheet(workbook, "Extras", out IXLWorksheet? extrasSheet) && extrasSheet is not null)
            {
                (int extUpd, int extIns) = await ProcessExtrasSheetAsync(
                    extrasSheet, existingProducts, conn, tx, errors, cancellationToken);
                extrasActualizados += extUpd;
                extrasCreados += extIns;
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
            errors,
            Actualizados: productosActualizados,
            PreciosActualizados: preciosModificados,
            Creados: productosCreados,
            SinCambios: sinCambios,
            ExtrasActualizados: extrasActualizados,
            ExtrasCreados: extrasCreados);
    }

    private static void ValidateIntraFileDuplicates(IXLWorksheet sheet)
    {
        (int headerRowNum, Dictionary<string, int> cols, bool isNativePosFormat) = DetectProductosHeaderRow(sheet);
        if (headerRowNum <= 0) return;

        int colNombre = isNativePosFormat ? cols["descripcion"] : cols["nombre"];
        int colCategoria = isNativePosFormat ? cols["grupodeproductos"] : cols["categoria"];
        int colCodigo = isNativePosFormat ? cols.GetValueOrDefault("clave") : cols.GetValueOrDefault("codigo");

        var seenCodes = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var seenNameCats = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var duplicates = new List<string>();

        int lastRow = sheet.LastRowUsed()?.RowNumber() ?? headerRowNum;
        for (int row = headerRowNum + 1; row <= lastRow; row++)
        {
            IXLRow xlRow = sheet.Row(row);
            if (xlRow.IsEmpty()) continue;

            string nombre = xlRow.Cell(colNombre).GetString().Trim();
            string categoria = xlRow.Cell(colCategoria).GetString().Trim();
            string codigo = colCodigo > 0 ? CleanLeadingApostrophe(xlRow.Cell(colCodigo).GetString()) : string.Empty;

            if (isNativePosFormat && string.Equals(categoria, "INVALIDO", StringComparison.OrdinalIgnoreCase))
                continue;
            if (string.IsNullOrWhiteSpace(nombre) || string.IsNullOrWhiteSpace(categoria))
                continue;

            if (!string.IsNullOrWhiteSpace(codigo))
            {
                if (seenCodes.TryGetValue(codigo, out int firstRow))
                    duplicates.Add($"Código duplicado '{codigo}' en filas {firstRow} y {row}.");
                else
                    seenCodes[codigo] = row;
            }
            else
            {
                string nameCatKey = $"{NormalizeText(nombre)}|{NormalizeText(categoria)}";
                if (seenNameCats.TryGetValue(nameCatKey, out int firstNameRow))
                    duplicates.Add($"Producto duplicado sin código '{nombre}' ({categoria}) en filas {firstNameRow} y {row}.");
                else
                    seenNameCats[nameCatKey] = row;
            }
        }

        if (duplicates.Count > 0)
        {
            throw new ExcelValidationException(
                $"Se detectaron {duplicates.Count} fila(s) duplicada(s) dentro del archivo Excel. Corrige los duplicados antes de importar.",
                duplicates);
        }
    }

    private static async Task<List<ExistingProductRow>> LoadExistingProductsAsync(
        SqlConnection conn,
        SqlTransaction tx,
        CancellationToken ct)
    {
        var list = new List<ExistingProductRow>();
        const string sql = """
            SELECT [Id], ISNULL([Codigo], N''), [Nombre], [Precio], [CategoriaId],
                   [EsPrecioAbierto], [Activo], [TieneExtras]
            FROM [pos].[Productos];
            """;

        await using var cmd = new SqlCommand(sql, conn, tx);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new ExistingProductRow
            {
                Id = r.GetInt32(0),
                Codigo = r.GetString(1).Trim(),
                Nombre = r.GetString(2).Trim(),
                Precio = r.GetDecimal(3),
                CategoriaId = r.GetInt32(4),
                EsPrecioAbierto = r.GetBoolean(5),
                Activo = r.GetBoolean(6),
                TieneExtras = r.GetBoolean(7)
            });
        }
        return list;
    }

    private static ExistingProductRow? MatchExistingProduct(
        List<ExistingProductRow> existingProducts,
        string codigo,
        string? nombre,
        int? categoriaId)
    {
        if (!string.IsNullOrWhiteSpace(codigo))
        {
            ExistingProductRow? exact = existingProducts.FirstOrDefault(p =>
                string.Equals(p.Codigo, codigo, StringComparison.OrdinalIgnoreCase));
            if (exact is not null) return exact;

            if (IsAsciiDigits(codigo))
            {
                string trimmedCode = TrimLeadingZeros(codigo);
                List<ExistingProductRow> numericMatches = existingProducts
                    .Where(p => !string.IsNullOrWhiteSpace(p.Codigo)
                             && IsAsciiDigits(p.Codigo)
                             && string.Equals(TrimLeadingZeros(p.Codigo), trimmedCode, StringComparison.Ordinal))
                    .ToList();
                if (numericMatches.Count == 1)
                    return numericMatches[0];
            }
        }

        if (!string.IsNullOrWhiteSpace(nombre))
        {
            string normName = NormalizeText(nombre);
            if (categoriaId.HasValue)
            {
                ExistingProductRow? byNameCat = existingProducts.FirstOrDefault(p =>
                    p.CategoriaId == categoriaId.Value &&
                    string.Equals(NormalizeText(p.Nombre), normName, StringComparison.Ordinal));
                if (byNameCat is not null) return byNameCat;
            }
            else
            {
                List<ExistingProductRow> byName = existingProducts
                    .Where(p => string.Equals(NormalizeText(p.Nombre), normName, StringComparison.Ordinal))
                    .ToList();
                if (byName.Count == 1) return byName[0];
            }
        }

        return null;
    }

    private static async Task<(int Created, int Updated, int PriceChanges, int Unchanged)> ProcessProductosSheetAsync(
        IXLWorksheet sheet,
        List<ExistingProductRow> existingProducts,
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
            return (0, 0, 0, 0);
        }

        int colNombre = isNativePosFormat ? cols["descripcion"] : cols["nombre"];
        int colPrecio = cols["precio"];
        int colCategoria = isNativePosFormat ? cols["grupodeproductos"] : cols["categoria"];
        int colCodigo = isNativePosFormat ? cols.GetValueOrDefault("clave") : cols.GetValueOrDefault("codigo");
        int colDestino = isNativePosFormat
            ? cols.GetValueOrDefault("zona")
            : (cols.GetValueOrDefault("destinoimpresion") > 0
                ? cols.GetValueOrDefault("destinoimpresion")
                : cols.GetValueOrDefault("areaimpresion"));
        int colAbierto = cols.GetValueOrDefault("esprecioabierto") > 0
            ? cols.GetValueOrDefault("esprecioabierto")
            : cols.GetValueOrDefault("precioabierto");
        int colActivo = cols.GetValueOrDefault("activo");
        int colTieneExtras = cols.GetValueOrDefault("tieneextras");
        int colModificador = cols.GetValueOrDefault("modificador");

        int created = 0;
        int updated = 0;
        int priceChanges = 0;
        int unchanged = 0;

        int lastRow = sheet.LastRowUsed()?.RowNumber() ?? headerRowNum;
        for (int row = headerRowNum + 1; row <= lastRow; row++)
        {
            IXLRow xlRow = sheet.Row(row);
            if (xlRow.IsEmpty()) continue;

            string nombre = CollapseSpaces(xlRow.Cell(colNombre).GetString());
            string rawPrecio = xlRow.Cell(colPrecio).GetString().Trim();
            string categoria = CollapseSpaces(xlRow.Cell(colCategoria).GetString());
            string codigo = colCodigo > 0 ? CleanLeadingApostrophe(xlRow.Cell(colCodigo).GetString()) : string.Empty;
            string destino = colDestino > 0 ? xlRow.Cell(colDestino).GetString().Trim() : string.Empty;
            string rawAbierto = colAbierto > 0 ? xlRow.Cell(colAbierto).GetString().Trim() : "NO";
            string rawActivo = colActivo > 0 ? xlRow.Cell(colActivo).GetString().Trim() : "SI";
            bool activo = string.IsNullOrWhiteSpace(rawActivo) || IsTruthy(rawActivo);
            string rawTieneExtras = colTieneExtras > 0 ? xlRow.Cell(colTieneExtras).GetString().Trim() : string.Empty;
            string modificador = colModificador > 0 ? xlRow.Cell(colModificador).GetString().Trim().ToLowerInvariant() : string.Empty;

            if (isNativePosFormat && string.Equals(categoria, "INVALIDO", StringComparison.OrdinalIgnoreCase))
                continue;

            if (string.IsNullOrWhiteSpace(nombre) || string.IsNullOrWhiteSpace(categoria))
            {
                if (!isNativePosFormat)
                    errors.Add($"Productos fila {row}: Nombre y Categoria son obligatorios.");
                continue;
            }

            if (!TryParseDecimal(xlRow.Cell(colPrecio), rawPrecio, out decimal precio) || precio < 0)
            {
                errors.Add($"Productos fila {row}: Precio inválido '{rawPrecio}'.");
                continue;
            }

            precio = Math.Round(precio, 2);

            bool isRosca = nombre.Contains("ROSCA REYES", StringComparison.OrdinalIgnoreCase);
            bool isPrecioAbiertoRow = nombre.Contains("PRECIO ABIERTO", StringComparison.OrdinalIgnoreCase);

            if (isNativePosFormat)
            {
                if (modificador == "si" && precio <= 0m) continue;
                if (precio <= 0m && !isRosca && !isPrecioAbiertoRow) continue;
            }

            string? normalizedDestino = NormalizeDestino(destino, categoria);
            if (normalizedDestino is null)
            {
                errors.Add($"Productos fila {row}: AreaImpresion debe ser 'Cocina' o 'Barra' (recibido '{destino}').");
                continue;
            }

            bool esPrecioAbierto = isPrecioAbiertoRow || IsTruthy(rawAbierto);
            string? icono = ResolveFoodIcon(categoria, nombre);
            int categoriaId = await EnsureCategoriaAsync(conn, tx, categoria, normalizedDestino, ct);

            ExistingProductRow? existing = MatchExistingProduct(existingProducts, codigo, nombre, categoriaId);
            if (existing is not null)
            {
                bool nextTieneExtras = colTieneExtras > 0 && !string.IsNullOrWhiteSpace(rawTieneExtras)
                    ? IsTruthy(rawTieneExtras)
                    : existing.TieneExtras;

                bool shouldUpdateCodigo = string.IsNullOrWhiteSpace(existing.Codigo) && !string.IsNullOrWhiteSpace(codigo);
                string nextCodigo = shouldUpdateCodigo ? codigo : existing.Codigo;

                bool changed = !string.Equals(existing.Nombre, nombre, StringComparison.Ordinal)
                            || existing.Precio != precio
                            || existing.CategoriaId != categoriaId
                            || existing.EsPrecioAbierto != esPrecioAbierto
                            || existing.Activo != activo
                            || existing.TieneExtras != nextTieneExtras
                            || shouldUpdateCodigo;

                if (!changed)
                {
                    unchanged++;
                    continue;
                }

                const string updateSql = """
                    UPDATE [pos].[Productos]
                    SET [Codigo] = @Codigo,
                        [Nombre] = @Nombre,
                        [Precio] = @Precio,
                        [CategoriaId] = @CategoriaId,
                        [EsPrecioAbierto] = @EsPrecioAbierto,
                        [Icono] = COALESCE(@Icono, [Icono]),
                        [Activo] = @Activo,
                        [TieneExtras] = @TieneExtras
                    WHERE [Id] = @Id;
                    """;

                await using (var cmd = new SqlCommand(updateSql, conn, tx))
                {
                    cmd.Parameters.Add(new SqlParameter("@Id", SqlDbType.Int) { Value = existing.Id });
                    cmd.Parameters.Add(new SqlParameter("@Codigo", SqlDbType.NVarChar, 40) { Value = nextCodigo });
                    cmd.Parameters.Add(new SqlParameter("@Nombre", SqlDbType.NVarChar, 150) { Value = nombre });
                    cmd.Parameters.Add(new SqlParameter("@Precio", SqlDbType.Decimal) { Precision = 10, Scale = 2, Value = precio });
                    cmd.Parameters.Add(new SqlParameter("@CategoriaId", SqlDbType.Int) { Value = categoriaId });
                    cmd.Parameters.Add(new SqlParameter("@EsPrecioAbierto", SqlDbType.Bit) { Value = esPrecioAbierto });
                    cmd.Parameters.Add(new SqlParameter("@Icono", SqlDbType.NVarChar, 40) { Value = (object?)icono ?? DBNull.Value });
                    cmd.Parameters.Add(new SqlParameter("@Activo", SqlDbType.Bit) { Value = activo });
                    cmd.Parameters.Add(new SqlParameter("@TieneExtras", SqlDbType.Bit) { Value = nextTieneExtras });
                    await cmd.ExecuteNonQueryAsync(ct);
                }

                decimal oldPrice = existing.Precio;
                existing.Codigo = nextCodigo;
                existing.Nombre = nombre;
                existing.Precio = precio;
                existing.CategoriaId = categoriaId;
                existing.EsPrecioAbierto = esPrecioAbierto;
                existing.Activo = activo;
                existing.TieneExtras = nextTieneExtras;

                updated++;

                if (oldPrice != precio)
                {
                    string histUser = string.IsNullOrWhiteSpace(usuario)
                        ? "Importación masiva Excel"
                        : $"{usuario} · Importación masiva Excel";
                    if (histUser.Length > 100) histUser = histUser[..100];
                    await InsertHistorialPrecioAsync(conn, tx, existing.Id, oldPrice, precio, histUser, ct);
                    priceChanges++;
                }
            }
            else
            {
                string finalCodigo = string.IsNullOrWhiteSpace(codigo)
                    ? $"PRD-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}"
                    : codigo;
                bool tieneExtras = colTieneExtras > 0 && IsTruthy(rawTieneExtras);

                const string insertSql = """
                    INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo], [Icono], [TieneExtras])
                    OUTPUT INSERTED.[Id]
                    VALUES (@Codigo, @Nombre, @Precio, @CategoriaId, @EsPrecioAbierto, @Activo, @Icono, @TieneExtras);
                    """;

                await using var cmd = new SqlCommand(insertSql, conn, tx);
                cmd.Parameters.Add(new SqlParameter("@Codigo", SqlDbType.NVarChar, 40) { Value = finalCodigo });
                cmd.Parameters.Add(new SqlParameter("@Nombre", SqlDbType.NVarChar, 150) { Value = nombre });
                cmd.Parameters.Add(new SqlParameter("@Precio", SqlDbType.Decimal) { Precision = 10, Scale = 2, Value = precio });
                cmd.Parameters.Add(new SqlParameter("@CategoriaId", SqlDbType.Int) { Value = categoriaId });
                cmd.Parameters.Add(new SqlParameter("@EsPrecioAbierto", SqlDbType.Bit) { Value = esPrecioAbierto });
                cmd.Parameters.Add(new SqlParameter("@Activo", SqlDbType.Bit) { Value = activo });
                cmd.Parameters.Add(new SqlParameter("@Icono", SqlDbType.NVarChar, 40) { Value = (object?)icono ?? DBNull.Value });
                cmd.Parameters.Add(new SqlParameter("@TieneExtras", SqlDbType.Bit) { Value = tieneExtras });

                int newId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
                existingProducts.Add(new ExistingProductRow
                {
                    Id = newId,
                    Codigo = finalCodigo,
                    Nombre = nombre,
                    Precio = precio,
                    CategoriaId = categoriaId,
                    EsPrecioAbierto = esPrecioAbierto,
                    Activo = activo,
                    TieneExtras = tieneExtras
                });
                created++;
            }
        }

        return (created, updated, priceChanges, unchanged);
    }

    private static async Task<(int Updated, int Created)> ProcessExtrasSheetAsync(
        IXLWorksheet sheet,
        List<ExistingProductRow> existingProducts,
        SqlConnection conn,
        SqlTransaction tx,
        List<string> errors,
        CancellationToken ct)
    {
        Dictionary<string, int> cols = MapHeaders(sheet, 1);
        int colCodigoProd = cols.GetValueOrDefault("codigoproducto");
        int colNombreProd = cols.GetValueOrDefault("nombreproducto");
        int colNombreExtra = cols.GetValueOrDefault("nombreextra");
        int colPrecioExtra = cols.GetValueOrDefault("precioextra");
        int colPermiteCant = cols.GetValueOrDefault("permitecantidad");
        int colOrden = cols.GetValueOrDefault("orden");
        int colActivo = cols.GetValueOrDefault("activo");

        if (colNombreExtra == 0 || (colCodigoProd == 0 && colNombreProd == 0))
        {
            return (0, 0);
        }

        var existingExtras = new List<ExistingExtraRow>();
        const string loadSql = "SELECT [Id], [ProductoId], [Nombre], [Precio], [PermiteCantidad], [Orden], [Activo] FROM [pos].[ProductoExtras];";
        await using (var cmd = new SqlCommand(loadSql, conn, tx))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                existingExtras.Add(new ExistingExtraRow(
                    r.GetInt32(0), r.GetInt32(1), r.GetString(2), r.GetDecimal(3),
                    r.GetBoolean(4), r.GetInt32(5), r.GetBoolean(6)));
            }
        }

        int updated = 0;
        int created = 0;
        var touchedWithActiveExtra = new HashSet<int>();

        int lastRow = sheet.LastRowUsed()?.RowNumber() ?? 1;
        for (int row = 2; row <= lastRow; row++)
        {
            IXLRow xlRow = sheet.Row(row);
            if (xlRow.IsEmpty()) continue;

            string codProd = colCodigoProd > 0 ? CleanLeadingApostrophe(xlRow.Cell(colCodigoProd).GetString()) : string.Empty;
            string nomProd = colNombreProd > 0 ? CollapseSpaces(xlRow.Cell(colNombreProd).GetString()) : string.Empty;
            string nomExtra = CollapseSpaces(xlRow.Cell(colNombreExtra).GetString());
            if (string.IsNullOrWhiteSpace(nomExtra)) continue;

            ExistingProductRow? product = MatchExistingProduct(existingProducts, codProd, nomProd, null);
            if (product is null)
            {
                errors.Add($"Extras fila {row}: no se encontró el producto '{(string.IsNullOrWhiteSpace(codProd) ? nomProd : codProd)}'.");
                continue;
            }

            decimal precioExtra = 0m;
            if (colPrecioExtra > 0)
            {
                string rawPrecio = xlRow.Cell(colPrecioExtra).GetString().Trim();
                if (!string.IsNullOrWhiteSpace(rawPrecio) && (!TryParseDecimal(xlRow.Cell(colPrecioExtra), rawPrecio, out precioExtra) || precioExtra < 0))
                {
                    errors.Add($"Extras fila {row}: PrecioExtra inválido '{rawPrecio}'.");
                    continue;
                }
                precioExtra = Math.Round(precioExtra, 2);
            }

            bool permiteCant = colPermiteCant > 0 && IsTruthy(xlRow.Cell(colPermiteCant).GetString().Trim());
            int orden = colOrden > 0 && int.TryParse(xlRow.Cell(colOrden).GetString().Trim(), out int parsedOrden) ? parsedOrden : 0;
            bool activo = colActivo == 0 || string.IsNullOrWhiteSpace(xlRow.Cell(colActivo).GetString()) || IsTruthy(xlRow.Cell(colActivo).GetString().Trim());

            string normExtra = NormalizeText(nomExtra);
            ExistingExtraRow? match = existingExtras.FirstOrDefault(e =>
                e.ProductoId == product.Id &&
                string.Equals(NormalizeText(e.Nombre), normExtra, StringComparison.Ordinal));

            if (match is not null)
            {
                if (match.Precio != precioExtra || match.PermiteCantidad != permiteCant || match.Orden != orden || match.Activo != activo)
                {
                    const string updSql = """
                        UPDATE [pos].[ProductoExtras]
                        SET [Nombre] = @Nombre, [Precio] = @Precio, [PermiteCantidad] = @PermiteCantidad, [Orden] = @Orden, [Activo] = @Activo
                        WHERE [Id] = @Id;
                        """;
                    await using var upd = new SqlCommand(updSql, conn, tx);
                    upd.Parameters.Add(new SqlParameter("@Id", SqlDbType.Int) { Value = match.Id });
                    upd.Parameters.Add(new SqlParameter("@Nombre", SqlDbType.NVarChar, 100) { Value = nomExtra });
                    upd.Parameters.Add(new SqlParameter("@Precio", SqlDbType.Decimal) { Precision = 10, Scale = 2, Value = precioExtra });
                    upd.Parameters.Add(new SqlParameter("@PermiteCantidad", SqlDbType.Bit) { Value = permiteCant });
                    upd.Parameters.Add(new SqlParameter("@Orden", SqlDbType.Int) { Value = orden });
                    upd.Parameters.Add(new SqlParameter("@Activo", SqlDbType.Bit) { Value = activo });
                    await upd.ExecuteNonQueryAsync(ct);
                    updated++;
                }
            }
            else
            {
                const string insSql = """
                    INSERT INTO [pos].[ProductoExtras] ([ProductoId], [Nombre], [Precio], [PermiteCantidad], [Orden], [Activo])
                    OUTPUT INSERTED.[Id]
                    VALUES (@ProductoId, @Nombre, @Precio, @PermiteCantidad, @Orden, @Activo);
                    """;
                await using var ins = new SqlCommand(insSql, conn, tx);
                ins.Parameters.Add(new SqlParameter("@ProductoId", SqlDbType.Int) { Value = product.Id });
                ins.Parameters.Add(new SqlParameter("@Nombre", SqlDbType.NVarChar, 100) { Value = nomExtra });
                ins.Parameters.Add(new SqlParameter("@Precio", SqlDbType.Decimal) { Precision = 10, Scale = 2, Value = precioExtra });
                ins.Parameters.Add(new SqlParameter("@PermiteCantidad", SqlDbType.Bit) { Value = permiteCant });
                ins.Parameters.Add(new SqlParameter("@Orden", SqlDbType.Int) { Value = orden });
                ins.Parameters.Add(new SqlParameter("@Activo", SqlDbType.Bit) { Value = activo });
                int newExtraId = Convert.ToInt32(await ins.ExecuteScalarAsync(ct));
                existingExtras.Add(new ExistingExtraRow(newExtraId, product.Id, nomExtra, precioExtra, permiteCant, orden, activo));
                created++;
            }

            if (activo) touchedWithActiveExtra.Add(product.Id);
        }

        foreach (int pId in touchedWithActiveExtra)
        {
            await using var flagCmd = new SqlCommand("UPDATE [pos].[Productos] SET [TieneExtras] = 1 WHERE [Id] = @Id AND [TieneExtras] = 0;", conn, tx);
            flagCmd.Parameters.Add(new SqlParameter("@Id", SqlDbType.Int) { Value = pId });
            await flagCmd.ExecuteNonQueryAsync(ct);
        }

        return (updated, created);
    }

    private static async Task<int> ProcessClientesSheetAsync(
        IXLWorksheet sheet,
        SqlConnection conn,
        SqlTransaction tx,
        List<string> errors,
        CancellationToken ct)
    {
        ClienteExcelImportSummary summary = await ClienteExcelService.ImportWorksheetAsync(sheet, conn, tx, ct);
        errors.AddRange(summary.Advertencias);
        return summary.Creados + summary.Actualizados;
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
            selectCmd.Parameters.Add(new SqlParameter("@Nombre", SqlDbType.NVarChar, 100) { Value = nombre });
            object? result = await selectCmd.ExecuteScalarAsync(ct);
            if (result is not null && result != DBNull.Value)
                return Convert.ToInt32(result);
        }

        const string insertSql = """
            INSERT INTO [pos].[Categorias] ([Nombre], [DestinoImpresion], [Activo])
            OUTPUT INSERTED.[Id]
            VALUES (@Nombre, @DestinoImpresion, 1);
            """;
        await using var insertCmd = new SqlCommand(insertSql, conn, tx);
        insertCmd.Parameters.Add(new SqlParameter("@Nombre", SqlDbType.NVarChar, 100) { Value = nombre });
        insertCmd.Parameters.Add(new SqlParameter("@DestinoImpresion", SqlDbType.NVarChar, 20) { Value = destinoImpresion });
        return Convert.ToInt32(await insertCmd.ExecuteScalarAsync(ct));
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
        cmd.Parameters.Add(new SqlParameter("@ProductoId", SqlDbType.Int) { Value = productoId });
        cmd.Parameters.Add(new SqlParameter("@PrecioAnterior", SqlDbType.Decimal) { Precision = 10, Scale = 2, Value = precioAnterior });
        cmd.Parameters.Add(new SqlParameter("@PrecioNuevo", SqlDbType.Decimal) { Precision = 10, Scale = 2, Value = precioNuevo });
        cmd.Parameters.Add(new SqlParameter("@Usuario", SqlDbType.NVarChar, 100) { Value = usuario });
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
            return true;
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
                return (r, map, true);
            if (map.ContainsKey("nombre") && map.ContainsKey("precio") && map.ContainsKey("categoria"))
                return (r, map, false);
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
                map[key] = col;
        }

        return map;
    }

    private static string CleanLeadingApostrophe(string? raw)
    {
        string trimmed = raw?.Trim() ?? string.Empty;
        return trimmed.StartsWith('\'') ? trimmed[1..].Trim() : trimmed;
    }

    private static string CollapseSpaces(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        return string.Join(' ', raw.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }

    private static string NormalizeText(string? raw)
    {
        string collapsed = CollapseSpaces(raw);
        if (collapsed.Length == 0) return string.Empty;
        string decomposed = collapsed.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (char c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sb.Append(char.ToLowerInvariant(c));
        }
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    private static bool IsAsciiDigits(string s) => s.Length > 0 && s.All(c => c is >= '0' and <= '9');

    private static string TrimLeadingZeros(string digits)
    {
        string trimmed = digits.TrimStart('0');
        return trimmed.Length == 0 ? "0" : trimmed;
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
                return "Barra";
            return "Cocina";
        }
        if (string.Equals(raw, "Cocina", StringComparison.OrdinalIgnoreCase)) return "Cocina";
        if (string.Equals(raw, "Barra", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(raw, "Bebidas", StringComparison.OrdinalIgnoreCase))
            return "Barra";
        return null;
    }

    private static bool IsTruthy(string raw)
    {
        return string.Equals(raw, "SI", StringComparison.OrdinalIgnoreCase)
            || string.Equals(raw, "SÍ", StringComparison.OrdinalIgnoreCase)
            || string.Equals(raw, "1", StringComparison.OrdinalIgnoreCase)
            || string.Equals(raw, "TRUE", StringComparison.OrdinalIgnoreCase);
    }
}
