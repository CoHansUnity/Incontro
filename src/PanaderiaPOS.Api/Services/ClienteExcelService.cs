using ClosedXML.Excel;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Generates Excel templates and imports/upserts customer directories.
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
        IXLWorksheet ws = wb.Worksheets.First();
        IXLRange? used = ws.RangeUsed();
        if (used is null)
        {
            return new ClienteExcelImportSummary(0, 0, ["El archivo Excel está vacío."]);
        }

        int creados = 0;
        int actualizados = 0;
        var advertencias = new List<string>();

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        int lastRow = used.LastRow().RowNumber();
        for (int row = 2; row <= lastRow; row++)
        {
            string nombre = ws.Cell(row, 1).GetString().Trim();
            string? telefono = NullIfEmpty(ws.Cell(row, 2).GetString());
            string? direccion = NullIfEmpty(ws.Cell(row, 3).GetString());
            string? referencias = NullIfEmpty(ws.Cell(row, 4).GetString());
            string? email = NullIfEmpty(ws.Cell(row, 5).GetString());
            string? rfc = NullIfEmpty(ws.Cell(row, 6).GetString());
            string? notas = NullIfEmpty(ws.Cell(row, 7).GetString());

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
                await using var fCmd = new SqlCommand(findByTel, conn);
                fCmd.Parameters.AddWithValue("@Tel", telefono);
                object? res = await fCmd.ExecuteScalarAsync(ct);
                if (res is not null && res != DBNull.Value) existingId = Convert.ToInt32(res);
            }

            if (existingId is null)
            {
                const string findByName = "SELECT TOP 1 [Id] FROM [pos].[Clientes] WHERE [Nombre] = @Nombre;";
                await using var fCmd = new SqlCommand(findByName, conn);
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
                await using var uCmd = new SqlCommand(updSql, conn);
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
                await using var iCmd = new SqlCommand(insSql, conn);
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

    private static string? NullIfEmpty(string? val)
    {
        string trimmed = val?.Trim() ?? string.Empty;
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }
}
