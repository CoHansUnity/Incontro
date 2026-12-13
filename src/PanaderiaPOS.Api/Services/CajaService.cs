using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

public sealed class CajaService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public CajaService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task<TurnoActualResponse> GetTurnoActualAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        return await BuildTurnoActualAsync(conn, null, ct);
    }

    public async Task<(bool Conflict, TurnoActualResponse Response)> AbrirTurnoAsync(
        AbrirTurnoRequest req,
        int cajeroId,
        string cajeroNombre,
        CancellationToken ct = default)
    {
        if (req.FondoInicial < 0)
            throw new ArgumentException("El fondo inicial no puede ser negativo.");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(System.Data.IsolationLevel.ReadCommitted, ct);

        try
        {
            string? reqId = string.IsNullOrWhiteSpace(req.ClientRequestId) ? null : req.ClientRequestId.Trim();
            if (reqId is not null)
            {
                const string idempSql = """
                    SELECT TOP 1 [Id]
                    FROM [pos].[TurnosCaja]
                    WHERE [ClientRequestId] = @ReqId;
                    """;
                await using var idCmd = new SqlCommand(idempSql, conn, tx);
                idCmd.Parameters.AddWithValue("@ReqId", reqId);
                object? existingId = await idCmd.ExecuteScalarAsync(ct);
                if (existingId is not null && existingId != DBNull.Value)
                {
                    TurnoActualResponse existingResp = await BuildTurnoActualAsync(conn, tx, ct);
                    await tx.CommitAsync(ct);
                    return (false, existingResp);
                }
            }

            TurnoCajaDto? openTurno = await GetOpenTurnoAsync(conn, tx, ct);
            if (openTurno is not null)
            {
                TurnoActualResponse conflictResp = await BuildTurnoActualAsync(conn, tx, ct);
                await tx.CommitAsync(ct);
                return (true, conflictResp);
            }

            const string insertSql = """
                INSERT INTO [pos].[TurnosCaja] (
                    [CajeroId], [CajeroNombre], [TerminalNombre], [FondoInicial],
                    [DesgloseAperturaJson], [NotaApertura], [Estado], [ClientRequestId]
                )
                VALUES (
                    @CajeroId, @CajeroNombre, @TerminalNombre, @FondoInicial,
                    @DesgloseJson, @Nota, N'Abierto', @ClientRequestId
                );
                """;

            await using (var cmd = new SqlCommand(insertSql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@CajeroId", cajeroId);
                cmd.Parameters.AddWithValue("@CajeroNombre", cajeroNombre);
                cmd.Parameters.AddWithValue("@TerminalNombre", (object?)req.TerminalNombre?.Trim() ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@FondoInicial", req.FondoInicial);
                cmd.Parameters.AddWithValue("@DesgloseJson", (object?)req.DesgloseAperturaJson ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Nota", (object?)req.NotaApertura?.Trim() ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClientRequestId", (object?)reqId ?? DBNull.Value);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            TurnoActualResponse createdResp = await BuildTurnoActualAsync(conn, tx, ct);
            await tx.CommitAsync(ct);
            return (false, createdResp);
        }
        catch (SqlException ex) when (ex.Number is 2601 or 2627)
        {
            await tx.RollbackAsync(ct);
            TurnoActualResponse currentResp = await BuildTurnoActualAsync(conn, null, ct);
            return (true, currentResp);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<CrearMovimientoCajaResponse> RegistrarMovimientoAsync(
        CrearMovimientoCajaRequest req,
        int cajeroId,
        string cajeroNombre,
        CancellationToken ct = default)
    {
        string tipo = string.Equals(req.Tipo, "Entrada", StringComparison.OrdinalIgnoreCase)
            ? "Entrada"
            : string.Equals(req.Tipo, "Salida", StringComparison.OrdinalIgnoreCase)
                ? "Salida"
                : throw new ArgumentException("Tipo debe ser 'Entrada' o 'Salida'.");

        if (req.Monto <= 0)
            throw new ArgumentException("El monto debe ser mayor a $0.00.");

        string motivo = req.Motivo?.Trim() ?? string.Empty;
        if (motivo.Length < 5)
            throw new ArgumentException("El motivo/nota es obligatorio (mínimo 5 caracteres).");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        string? reqId = string.IsNullOrWhiteSpace(req.ClientRequestId) ? null : req.ClientRequestId.Trim();
        if (reqId is not null)
        {
            const string existingSql = """
                SELECT TOP 1 [Id], [TurnoId], [Tipo], [Monto], [Motivo], [CajeroId], [CajeroNombre], [FechaCreacion], [ClientRequestId], [UsuarioAutorizaId], [UsuarioAutorizaNombre]
                FROM [pos].[MovimientosCaja]
                WHERE [ClientRequestId] = @ReqId;
                """;
            await using var exCmd = new SqlCommand(existingSql, conn);
            exCmd.Parameters.AddWithValue("@ReqId", reqId);
            await using SqlDataReader er = await exCmd.ExecuteReaderAsync(ct);
            if (await er.ReadAsync(ct))
            {
                MovimientoCajaDto existing = ReadMovimiento(er);
                await er.CloseAsync();
                TurnoActualResponse state = await BuildTurnoActualAsync(conn, null, ct);
                string b64 = Convert.ToBase64String(EscPosPayloadBuilder.BuildMovimientoCajaBytes(existing));
                return new CrearMovimientoCajaResponse(existing, b64, state.EfectivoEsperado);
            }
        }

        TurnoCajaDto? openTurno = await GetOpenTurnoAsync(conn, ct);

        int? usuarioAutorizaId = req.UsuarioAutorizaId;
        string? usuarioAutorizaNombre = null;
        if (usuarioAutorizaId.HasValue)
        {
            const string authSql = "SELECT [Nombre] FROM [admin].[Usuarios] WHERE [Id] = @Uid AND [Activo] = 1;";
            await using var authCmd = new SqlCommand(authSql, conn);
            authCmd.Parameters.AddWithValue("@Uid", usuarioAutorizaId.Value);
            object? authObj = await authCmd.ExecuteScalarAsync(ct);
            if (authObj is not null && authObj != DBNull.Value)
            {
                usuarioAutorizaNombre = Convert.ToString(authObj);
            }
        }
        usuarioAutorizaNombre ??= cajeroNombre;
        usuarioAutorizaId ??= cajeroId;

        const string insertSql = """
            INSERT INTO [pos].[MovimientosCaja] (
                [TurnoId], [Tipo], [Monto], [Motivo], [CajeroId], [CajeroNombre], [ClientRequestId], [UsuarioAutorizaId], [UsuarioAutorizaNombre]
            )
            OUTPUT INSERTED.[Id], INSERTED.[TurnoId], INSERTED.[Tipo], INSERTED.[Monto], INSERTED.[Motivo],
                   INSERTED.[CajeroId], INSERTED.[CajeroNombre], INSERTED.[FechaCreacion], INSERTED.[ClientRequestId],
                   INSERTED.[UsuarioAutorizaId], INSERTED.[UsuarioAutorizaNombre]
            VALUES (
                @TurnoId, @Tipo, @Monto, @Motivo, @CajeroId, @CajeroNombre, @ClientRequestId, @UsuarioAutorizaId, @UsuarioAutorizaNombre
            );
            """;

        MovimientoCajaDto saved;
        await using (var cmd = new SqlCommand(insertSql, conn))
        {
            cmd.Parameters.AddWithValue("@TurnoId", (object?)openTurno?.Id ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Tipo", tipo);
            cmd.Parameters.AddWithValue("@Monto", req.Monto);
            cmd.Parameters.AddWithValue("@Motivo", motivo);
            cmd.Parameters.AddWithValue("@CajeroId", cajeroId);
            cmd.Parameters.AddWithValue("@CajeroNombre", cajeroNombre);
            cmd.Parameters.AddWithValue("@ClientRequestId", (object?)reqId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@UsuarioAutorizaId", (object?)usuarioAutorizaId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@UsuarioAutorizaNombre", (object?)usuarioAutorizaNombre ?? DBNull.Value);

            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            await r.ReadAsync(ct);
            saved = ReadMovimiento(r);
        }

        TurnoActualResponse turnoState = await BuildTurnoActualAsync(conn, null, ct);
        string escposBase64 = Convert.ToBase64String(EscPosPayloadBuilder.BuildMovimientoCajaBytes(saved));
        return new CrearMovimientoCajaResponse(saved, escposBase64, turnoState.EfectivoEsperado);
    }

    internal static Task<TurnoCajaDto?> GetOpenTurnoAsync(SqlConnection conn, CancellationToken ct)
        => GetOpenTurnoAsync(conn, null, ct);

    internal static async Task<TurnoCajaDto?> GetOpenTurnoAsync(SqlConnection conn, SqlTransaction? tx, CancellationToken ct)
    {
        const string sql = """
            SELECT TOP 1
                [Id], [CajeroId], [CajeroNombre], [TerminalNombre], [FechaApertura],
                [FondoInicial], [DesgloseAperturaJson], [NotaApertura], [FechaCierre],
                [FondoSalidaContado], [DesgloseCierreJson], [EfectivoEsperado], [Diferencia],
                [Estado], [CorteZId], [ClientRequestId]
            FROM [pos].[TurnosCaja]
            WHERE [Estado] = N'Abierto'
            ORDER BY [Id] DESC;
            """;

        await using var cmd = new SqlCommand(sql, conn, tx);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;

        return new TurnoCajaDto(
            r.GetInt32(0),
            r.GetInt32(1),
            r.GetString(2),
            r.IsDBNull(3) ? null : r.GetString(3),
            r.GetDateTime(4),
            r.GetDecimal(5),
            r.IsDBNull(6) ? null : r.GetString(6),
            r.IsDBNull(7) ? null : r.GetString(7),
            r.IsDBNull(8) ? null : r.GetDateTime(8),
            r.IsDBNull(9) ? null : r.GetDecimal(9),
            r.IsDBNull(10) ? null : r.GetString(10),
            r.IsDBNull(11) ? null : r.GetDecimal(11),
            r.IsDBNull(12) ? null : r.GetDecimal(12),
            r.GetString(13),
            r.IsDBNull(14) ? null : r.GetInt32(14),
            r.IsDBNull(15) ? null : r.GetString(15));
    }

    internal static Task<IReadOnlyList<MovimientoCajaDto>> GetMovimientosForShiftAsync(
        SqlConnection conn,
        int? turnoId,
        DateTime sinceLocal,
        CancellationToken ct)
        => GetMovimientosForShiftAsync(conn, null, turnoId, sinceLocal, ct);

    internal static async Task<IReadOnlyList<MovimientoCajaDto>> GetMovimientosForShiftAsync(
        SqlConnection conn,
        SqlTransaction? tx,
        int? turnoId,
        DateTime sinceLocal,
        CancellationToken ct)
    {
        const string sql = """
            SELECT [Id], [TurnoId], [Tipo], [Monto], [Motivo], [CajeroId], [CajeroNombre], [FechaCreacion], [ClientRequestId], [UsuarioAutorizaId], [UsuarioAutorizaNombre]
            FROM [pos].[MovimientosCaja]
            WHERE (@TurnoId IS NOT NULL AND [TurnoId] = @TurnoId)
               OR (@TurnoId IS NULL AND [TurnoId] IS NULL AND CAST(([FechaCreacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @SinceLocal)
            ORDER BY [FechaCreacion] DESC, [Id] DESC;
            """;

        var list = new List<MovimientoCajaDto>();
        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@TurnoId", (object?)turnoId ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@SinceLocal", sinceLocal);

        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(ReadMovimiento(r));
        }
        return list;
    }

    private static async Task<TurnoActualResponse> BuildTurnoActualAsync(SqlConnection conn, SqlTransaction? tx, CancellationToken ct)
    {
        TurnoCajaDto? turno = await GetOpenTurnoAsync(conn, tx, ct);
        DateTime sinceLocal = turno is not null
            ? TimeZoneInfo.ConvertTimeFromUtc(
                DateTime.SpecifyKind(turno.FechaApertura, DateTimeKind.Utc),
                TimeZoneInfo.FindSystemTimeZoneById("Central Standard Time (Mexico)"))
            : DateTime.Today;

        IReadOnlyList<MovimientoCajaDto> movs = await GetMovimientosForShiftAsync(conn, tx, turno?.Id, sinceLocal, ct);
        decimal totalEntradas = movs.Where(m => m.Tipo == "Entrada").Sum(m => m.Monto);
        decimal totalSalidas = movs.Where(m => m.Tipo == "Salida").Sum(m => m.Monto);

        const string cashSql = """
            SELECT
                ISNULL((
                    SELECT SUM(f.[Anticipo])
                    FROM [pos].[Folios] f
                    WHERE f.[Estado] <> N'Cancelada'
                      AND ISNULL(f.[RequiereFactura], 0) = 0
                      AND f.[MetodoPago] = N'Efectivo'
                      AND f.[FechaCreacion] >= @SinceLocal
                      AND NOT EXISTS (SELECT 1 FROM [pos].[FolioPagos] fp WHERE fp.[FolioId] = f.[Id] AND fp.[EsAnticipo] = 1)
                ), 0) +
                ISNULL((
                    SELECT SUM(f.[Subtotal] - f.[Anticipo])
                    FROM [pos].[Folios] f
                    WHERE f.[FechaLiquidacion] IS NOT NULL
                      AND CAST((f.[FechaLiquidacion] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @SinceLocal
                      AND f.[Estado] <> N'Cancelada'
                      AND ISNULL(f.[RequiereFactura], 0) = 0
                      AND f.[MetodoPagoLiquidacion] = N'Efectivo'
                      AND NOT EXISTS (SELECT 1 FROM [pos].[FolioPagos] fp WHERE fp.[FolioId] = f.[Id] AND fp.[EsAnticipo] = 0)
                ), 0) +
                ISNULL((
                    SELECT SUM(fp.[Monto])
                    FROM [pos].[FolioPagos] fp
                    INNER JOIN [pos].[Folios] f ON f.[Id] = fp.[FolioId]
                    WHERE fp.[MetodoPago] = N'Efectivo'
                      AND CAST((fp.[FechaPago] AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)') AS DATETIME2) >= @SinceLocal
                      AND f.[Estado] <> N'Cancelada'
                      AND ISNULL(f.[RequiereFactura], 0) = 0
                ), 0);
            """;

        decimal ventasEfectivo = 0m;
        await using (var cashCmd = new SqlCommand(cashSql, conn, tx))
        {
            cashCmd.Parameters.AddWithValue("@SinceLocal", sinceLocal);
            ventasEfectivo = Convert.ToDecimal(await cashCmd.ExecuteScalarAsync(ct));
        }

        decimal fondoInicial = turno?.FondoInicial ?? 0m;
        decimal efectivoEsperado = fondoInicial + ventasEfectivo + totalEntradas - totalSalidas;

        int? ultimoCorteZId = null;
        decimal? fondoSugeridoCorteAnterior = turno is null ? 0m : null;
        const string lastZSql = """
            SELECT TOP 1 [Id]
            FROM [pos].[CortesCaja]
            WHERE [TipoCorte] = 'Z'
            ORDER BY [FechaCorte] DESC, [Id] DESC;
            """;
        await using (var zCmd = new SqlCommand(lastZSql, conn, tx))
        await using (SqlDataReader zr = await zCmd.ExecuteReaderAsync(ct))
        {
            if (await zr.ReadAsync(ct))
            {
                ultimoCorteZId = zr.GetInt32(0);
            }
        }

        return new TurnoActualResponse(
            turno is not null,
            turno,
            movs,
            totalEntradas,
            totalSalidas,
            ventasEfectivo,
            efectivoEsperado,
            fondoSugeridoCorteAnterior,
            ultimoCorteZId);
    }

    private static MovimientoCajaDto ReadMovimiento(SqlDataReader r) => new(
        r.GetInt32(0),
        r.IsDBNull(1) ? null : r.GetInt32(1),
        r.GetString(2),
        r.GetDecimal(3),
        r.GetString(4),
        r.GetInt32(5),
        r.GetString(6),
        r.GetDateTime(7),
        r.IsDBNull(8) ? null : r.GetString(8),
        r.FieldCount > 9 && !r.IsDBNull(9) ? r.GetInt32(9) : null,
        r.FieldCount > 10 && !r.IsDBNull(10) ? r.GetString(10) : null);
}
