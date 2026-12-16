using System.Data;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Endpoints;

public static class AdminEndpoints
{
    private static readonly HashSet<string> ValidTipos = new(StringComparer.OrdinalIgnoreCase)
    {
        "Bono", "HoraExtra", "PagoSocio", "Otro"
    };

    public static IEndpointRouteBuilder MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/admin")
            .RequireAuthorization("AdminAccess")
            .WithTags("Admin");

        group.MapGet("/status", (ClaimsPrincipal user) => Results.Ok(new
        {
            schema = "admin",
            operatorName = user.FindFirstValue(ClaimTypes.Name),
            role = user.FindFirstValue(ClaimTypes.Role),
            message = "Acceso Maestro autorizado al esquema admin."
        }));

        group.MapGet("/movimientos", async (
            DateOnly? desde,
            DateOnly? hasta,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            DateOnly d1 = desde ?? DateOnly.FromDateTime(DateTime.Today.AddDays(-30));
            DateOnly d2 = hasta ?? DateOnly.FromDateTime(DateTime.Today);

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Concepto], [Tipo], [Monto], [Beneficiario], [FechaHora], [Notas]
                FROM [admin].[MovimientosInternos]
                WHERE CAST([FechaHora] AS DATE) BETWEEN @Desde AND @Hasta
                ORDER BY [FechaHora] DESC, [Id] DESC;
                """;

            var movimientos = new List<MovimientoInternoDto>();
            await using (var cmd = new SqlCommand(sql, conn))
            {
                cmd.Parameters.AddWithValue("@Desde", d1.ToDateTime(TimeOnly.MinValue));
                cmd.Parameters.AddWithValue("@Hasta", d2.ToDateTime(TimeOnly.MinValue));
                await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
                while (await r.ReadAsync(ct))
                {
                    movimientos.Add(new MovimientoInternoDto(
                        r.GetInt32(0),
                        r.GetString(1),
                        r.GetString(2),
                        r.GetDecimal(3),
                        r.GetString(4),
                        r.GetDateTime(5),
                        r.IsDBNull(6) ? null : r.GetString(6)));
                }
            }

            var totales = movimientos
                .GroupBy(m => m.Tipo)
                .Select(g => new MovimientoTipoTotalDto(g.Key, g.Sum(x => x.Monto)))
                .OrderBy(t => t.Tipo)
                .ToList();

            return Results.Ok(new MovimientoResumenResponse(movimientos, totales));
        });

        group.MapPost("/movimientos", async (
            CreateMovimientoRequest req,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Concepto) ||
                string.IsNullOrWhiteSpace(req.Beneficiario) ||
                req.Monto < 0 ||
                !ValidTipos.Contains(req.Tipo))
            {
                return Results.BadRequest(new { message = "Concepto, Beneficiario, Monto >= 0 y Tipo válido (Bono, HoraExtra, PagoSocio, Otro) son obligatorios." });
            }

            string normalizedTipo = ValidTipos.First(t => string.Equals(t, req.Tipo, StringComparison.OrdinalIgnoreCase));

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                INSERT INTO [admin].[MovimientosInternos] ([Concepto], [Tipo], [Monto], [Beneficiario], [Notas])
                OUTPUT INSERTED.[Id], INSERTED.[FechaHora]
                VALUES (@Concepto, @Tipo, @Monto, @Beneficiario, @Notas);
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Concepto", req.Concepto.Trim());
            cmd.Parameters.AddWithValue("@Tipo", normalizedTipo);
            cmd.Parameters.AddWithValue("@Monto", req.Monto);
            cmd.Parameters.AddWithValue("@Beneficiario", req.Beneficiario.Trim());
            cmd.Parameters.AddWithValue("@Notas", (object?)req.Notas?.Trim() ?? DBNull.Value);

            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            await r.ReadAsync(ct);

            var created = new MovimientoInternoDto(
                r.GetInt32(0),
                req.Concepto.Trim(),
                normalizedTipo,
                req.Monto,
                req.Beneficiario.Trim(),
                r.GetDateTime(1),
                req.Notas?.Trim());

            return Results.Created($"/api/admin/movimientos/{created.Id}", created);
        });

        group.MapGet("/historial-cancelaciones", async (
            string? desde,
            string? hasta,
            string? q,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            var where = new List<string> { "f.[Estado] = N'Cancelada'" };
            await using var cmd = new SqlCommand { Connection = conn };

            if (DateTime.TryParse(desde, out DateTime dStart))
            {
                where.Add("COALESCE(a.[FechaHora], f.[FechaCierre], f.[FechaCreacion]) >= @Desde");
                cmd.Parameters.Add(new SqlParameter("@Desde", SqlDbType.DateTime2) { Value = dStart.Date });
            }
            if (DateTime.TryParse(hasta, out DateTime dEnd))
            {
                where.Add("COALESCE(a.[FechaHora], f.[FechaCierre], f.[FechaCreacion]) < @Hasta");
                cmd.Parameters.Add(new SqlParameter("@Hasta", SqlDbType.DateTime2) { Value = dEnd.Date.AddDays(1) });
            }
            if (!string.IsNullOrWhiteSpace(q))
            {
                where.Add("(CAST(f.[NumeroFolioConsecutivo] AS NVARCHAR(20)) LIKE @Q OR ISNULL(a.[Motivo], N'') LIKE @Q OR ISNULL(a.[Usuario], N'') LIKE @Q OR COALESCE(NULLIF(LTRIM(RTRIM(f.[NombreClienteOrden])), N''), c.[Nombre], N'') LIKE @Q)");
                cmd.Parameters.Add(new SqlParameter("@Q", SqlDbType.NVarChar, 150) { Value = $"%{q.Trim()}%" });
            }

            cmd.CommandText = $"""
                SELECT TOP 500
                    f.[Id] AS FolioId,
                    f.[NumeroFolioConsecutivo],
                    COALESCE(a.[FechaHora], f.[FechaCierre], f.[FechaCreacion]) AS FechaCancelacion,
                    f.[Subtotal],
                    f.[TipoCanal],
                    ISNULL(f.[CasoOperativo], f.[TipoCanal]) AS CasoOperativo,
                    COALESCE(NULLIF(LTRIM(RTRIM(a.[Motivo])), N''), N'Sin motivo registrado') AS Motivo,
                    COALESCE(NULLIF(LTRIM(RTRIM(a.[Usuario])), N''), N'Sistema') AS AutorizadoPor,
                    COALESCE(NULLIF(LTRIM(RTRIM(f.[NombreClienteOrden])), N''), c.[Nombre], N'Público General') AS ClienteNombre
                FROM [pos].[Folios] f
                LEFT JOIN [pos].[Clientes] c ON c.[Id] = f.[ClienteId]
                OUTER APPLY (
                    SELECT TOP 1 [Motivo], [Usuario], [FechaHora]
                    FROM [pos].[AuditoriaFolios]
                    WHERE [FolioId] = f.[Id] AND [Accion] = N'CANCELACION'
                    ORDER BY [FechaHora] DESC, [Id] DESC
                ) a
                WHERE {string.Join(" AND ", where)}
                ORDER BY COALESCE(a.[FechaHora], f.[FechaCierre], f.[FechaCreacion]) DESC, f.[Id] DESC;
                """;

            var rows = new List<object>();
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                rows.Add(new
                {
                    folioId = r.GetInt32(0),
                    numeroFolioConsecutivo = r.GetInt32(1),
                    fechaCancelacion = r.GetDateTime(2),
                    subtotal = r.GetDecimal(3),
                    tipoCanal = r.GetString(4),
                    casoOperativo = r.GetString(5),
                    motivo = r.GetString(6),
                    autorizadoPor = r.GetString(7),
                    clienteNombre = r.GetString(8)
                });
            }
            return Results.Ok(rows);
        });

        group.MapGet("/facturas", async (
            string? estado,
            string? q,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            string normEstado = (estado ?? "pendientes").Trim().ToLowerInvariant();
            var where = new List<string>
            {
                "ISNULL(f.[RequiereFactura], 0) = 1",
                "f.[Estado] NOT IN (N'Cancelada', N'Reemplazada')"
            };
            if (normEstado == "pendientes")
                where.Add("ISNULL(f.[Facturada], 0) = 0");
            else if (normEstado == "facturadas")
                where.Add("ISNULL(f.[Facturada], 0) = 1");

            await using var cmd = new SqlCommand("", conn);
            if (!string.IsNullOrWhiteSpace(q))
            {
                where.Add(@"(
                    CAST(f.[NumeroFolioConsecutivo] AS NVARCHAR(20)) LIKE @Q
                    OR ISNULL(f.[NombreClienteOrden], N'') LIKE @Q
                    OR ISNULL(c.[Nombre], N'') LIKE @Q
                    OR ISNULL(c.[Telefono], N'') LIKE @Q
                    OR ISNULL(f.[TelefonoClienteOrden], N'') LIKE @Q
                )");
                cmd.Parameters.Add("@Q", SqlDbType.NVarChar, 120).Value = $"%{q.Trim()}%";
            }

            cmd.CommandText = $"""
                SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion],
                       CASE
                         WHEN f.[CasoOperativo] = N'MesaEspecial' OR f.[TipoCanal] = N'Mesa' THEN N'Mesa'
                         WHEN f.[CasoOperativo] = N'Domicilio' OR f.[TipoCanal] = N'Domicilio' THEN N'Domicilio'
                         ELSE N'Mostrador'
                       END AS Canal,
                       COALESCE(NULLIF(LTRIM(RTRIM(f.[NombreClienteOrden])), N''), c.[Nombre], N'Público General') AS ClienteNombre,
                       COALESCE(NULLIF(LTRIM(RTRIM(f.[TelefonoClienteOrden])), N''), c.[Telefono], N'') AS ClienteTelefono,
                       ISNULL(f.[MetodoPago], N'Efectivo') AS MetodoPago,
                       f.[Subtotal],
                       ISNULL(f.[Facturada], 0) AS Facturada,
                       f.[FechaFacturada],
                       STUFF((
                           SELECT N' · ' + CAST(CAST(d.[Cantidad] AS INT) AS NVARCHAR(10)) + N'x ' + ISNULL(d.[DescripcionLibre], p.[Nombre])
                           FROM [pos].[FolioDetalles] d
                           LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
                           WHERE d.[FolioId] = f.[Id]
                           FOR XML PATH(''), TYPE
                       ).value('.', 'NVARCHAR(MAX)'), 1, 3, N'') AS ProductosResumen
                FROM [pos].[Folios] f
                LEFT JOIN [pos].[Clientes] c ON c.[Id] = f.[ClienteId]
                WHERE {string.Join(" AND ", where)}
                ORDER BY ISNULL(f.[Facturada], 0) ASC, f.[FechaCreacion] DESC, f.[Id] DESC;
                """;

            var rows = new List<object>();
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                rows.Add(new
                {
                    id = r.GetInt32(0),
                    numeroFolioConsecutivo = r.GetInt32(1),
                    fechaCreacion = r.GetDateTime(2),
                    canal = r.GetString(3),
                    clienteNombre = r.GetString(4),
                    clienteTelefono = r.GetString(5),
                    metodoPago = r.GetString(6),
                    subtotal = r.GetDecimal(7),
                    facturada = r.GetBoolean(8),
                    fechaFacturada = r.IsDBNull(9) ? (DateTime?)null : r.GetDateTime(9),
                    productosResumen = r.IsDBNull(10) ? "" : r.GetString(10)
                });
            }
            return Results.Ok(rows);
        });

        group.MapPost("/facturas/{id:int}/marcar-facturada", async (
            int id,
            ClaimsPrincipal user,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Administrador";
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);
            await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
            try
            {
                const string updSql = """
                    UPDATE [pos].[Folios]
                    SET [Facturada] = 1,
                        [FacturaEmitida] = 1,
                        [FechaFacturada] = GETUTCDATE()
                    WHERE [Id] = @Id AND ISNULL([RequiereFactura], 0) = 1;
                    """;
                await using var updCmd = new SqlCommand(updSql, conn, tx);
                updCmd.Parameters.AddWithValue("@Id", id);
                int affected = await updCmd.ExecuteNonQueryAsync(ct);
                if (affected == 0)
                {
                    await tx.RollbackAsync(ct);
                    return Results.NotFound(new { message = "Folio de factura no encontrado." });
                }

                const string audSql = """
                    INSERT INTO [pos].[AuditoriaFolios] ([FolioId], [Accion], [ValorAnterior], [ValorNuevo], [Motivo], [Usuario], [FechaHora])
                    VALUES (@FolioId, N'FACTURA_EMITIDA', N'{"Facturada":false}', N'{"Facturada":true}', N'Factura emitida desde bandeja de Administración', @Usuario, GETUTCDATE());
                    """;
                await using var audCmd = new SqlCommand(audSql, conn, tx);
                audCmd.Parameters.AddWithValue("@FolioId", id);
                audCmd.Parameters.AddWithValue("@Usuario", operatorName);
                await audCmd.ExecuteNonQueryAsync(ct);

                await tx.CommitAsync(ct);
                return Results.Ok(new { id, facturada = true });
            }
            catch
            {
                await tx.RollbackAsync(ct);
                throw;
            }
        });

        group.MapGet("/dashboard", async (
            string? periodo,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            string normPeriodo = (periodo ?? "hoy").Trim().ToLowerInvariant();
            if (normPeriodo is not ("ayer" or "hoy" or "semana" or "mes" or "anio"))
            {
                normPeriodo = "hoy";
            }

            (DateTime start, DateTime end, DateTime prevStart, DateTime prevEnd) = ResolvePeriodoRanges(normPeriodo);

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            var currStats = await QueryPeriodSummaryAsync(conn, start, end, ct);
            var prevStats = await QueryPeriodSummaryAsync(conn, prevStart, prevEnd, ct);

            var resumen = new
            {
                ingresosTotales = new
                {
                    valor = currStats.Ingresos,
                    variacionPct = ComputeVariationPct(currStats.Ingresos, prevStats.Ingresos)
                },
                totalOrdenes = new
                {
                    valor = currStats.Ordenes,
                    variacionPct = ComputeVariationPct(currStats.Ordenes, prevStats.Ordenes)
                },
                ticketPromedio = new
                {
                    valor = currStats.TicketPromedio,
                    variacionPct = ComputeVariationPct(currStats.TicketPromedio, prevStats.TicketPromedio)
                },
                clientesAtendidos = new
                {
                    valor = currStats.Clientes,
                    variacionPct = ComputeVariationPct(currStats.Clientes, prevStats.Clientes)
                }
            };

            decimal totalCanal = currStats.Mostrador + currStats.Domicilio;
            var desgloseCanal = new
            {
                mostrador = new
                {
                    monto = currStats.Mostrador,
                    pct = totalCanal > 0 ? Math.Round(currStats.Mostrador * 100m / totalCanal, 1) : 0m
                },
                domicilio = new
                {
                    monto = currStats.Domicilio,
                    pct = totalCanal > 0 ? Math.Round(currStats.Domicilio * 100m / totalCanal, 1) : 0m
                },
                anticipos = new
                {
                    monto = currStats.AnticiposPendientes,
                    pct = currStats.Ingresos > 0 ? Math.Round(currStats.AnticiposPendientes * 100m / currStats.Ingresos, 1) : 0m
                }
            };

            var serieTemporal = await QuerySerieTemporalAsync(conn, normPeriodo, start, end, ct);
            var mejoresEmpleados = await QueryMejoresEmpleadosAsync(conn, start, end, ct);
            var productosTop = await QueryProductosTopAsync(conn, start, end, ct);

            return Results.Ok(new
            {
                periodo = normPeriodo,
                resumen,
                desgloseCanal,
                serieTemporal,
                mejoresEmpleados,
                productosTop
            });
        });

        return app;
    }

    private static (DateTime Start, DateTime End, DateTime PrevStart, DateTime PrevEnd) ResolvePeriodoRanges(string periodo)
    {
        DateTime today = DateTime.Today;
        return periodo switch
        {
            "ayer" => (today.AddDays(-1), today, today.AddDays(-2), today.AddDays(-1)),
            "semana" => (today.AddDays(-6), today.AddDays(1), today.AddDays(-13), today.AddDays(-6)),
            "mes" => (
                new DateTime(today.Year, today.Month, 1),
                today.AddDays(1),
                new DateTime(today.Year, today.Month, 1).AddMonths(-1),
                new DateTime(today.Year, today.Month, 1)
            ),
            "anio" => (
                new DateTime(today.Year, 1, 1),
                today.AddDays(1),
                new DateTime(today.Year - 1, 1, 1),
                new DateTime(today.Year, 1, 1)
            ),
            _ => (today, today.AddDays(1), today.AddDays(-1), today)
        };
    }

    private static decimal ComputeVariationPct(decimal current, decimal previous)
    {
        if (previous == 0m) return current > 0m ? 100m : 0m;
        return Math.Round(((current - previous) / previous) * 100m, 1);
    }

    private sealed record PeriodSummary(
        decimal Ingresos,
        int Ordenes,
        decimal TicketPromedio,
        int Clientes,
        decimal Mostrador,
        decimal Domicilio,
        decimal AnticiposPendientes);

    private static async Task<PeriodSummary> QueryPeriodSummaryAsync(
        SqlConnection conn,
        DateTime start,
        DateTime end,
        CancellationToken ct)
    {
        const string sql = """
            SELECT
                ISNULL(SUM([Subtotal]), 0) AS Ingresos,
                COUNT(1) AS Ordenes,
                COUNT(DISTINCT COALESCE(CAST([ClienteId] AS NVARCHAR(20)), NULLIF(LTRIM(RTRIM([ClienteNombre])), N''))) AS Clientes,
                ISNULL(SUM(CASE WHEN [TipoCanal] IN (N'Mostrador', N'Mesa') THEN [Subtotal] ELSE 0 END), 0) AS Mostrador,
                ISNULL(SUM(CASE WHEN [TipoCanal] = N'Domicilio' THEN [Subtotal] ELSE 0 END), 0) AS Domicilio,
                ISNULL(SUM(CASE WHEN [Estado] <> N'Pagada' THEN [Anticipo] ELSE 0 END), 0) AS AnticiposPendientes
            FROM [pos].[Folios]
            WHERE [Estado] <> N'Cancelada'
              AND [FechaCreacion] >= @Start
              AND [FechaCreacion] < @End;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Start", start);
        cmd.Parameters.AddWithValue("@End", end);

        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct))
        {
            return new PeriodSummary(0m, 0, 0m, 0, 0m, 0m, 0m);
        }

        decimal ingresos = r.GetDecimal(0);
        int ordenes = r.GetInt32(1);
        int clientes = r.GetInt32(2);
        decimal mostrador = r.GetDecimal(3);
        decimal domicilio = r.GetDecimal(4);
        decimal anticipos = r.GetDecimal(5);
        decimal ticket = ordenes > 0 ? Math.Round(ingresos / ordenes, 2) : 0m;

        return new PeriodSummary(ingresos, ordenes, ticket, clientes, mostrador, domicilio, anticipos);
    }

    private static async Task<List<object>> QuerySerieTemporalAsync(
        SqlConnection conn,
        string periodo,
        DateTime start,
        DateTime end,
        CancellationToken ct)
    {
        if (periodo is "hoy" or "ayer")
        {
            var buckets = new (string Label, decimal Mostrador, decimal Domicilio)[8];
            for (int i = 0; i < 8; i++)
            {
                buckets[i] = ($"{7 + (i * 2):00}:00", 0m, 0m);
            }

            const string sqlHours = """
                SELECT
                    CASE
                        WHEN DATEPART(HOUR, [FechaCreacion]) < 7 THEN 0
                        WHEN DATEPART(HOUR, [FechaCreacion]) >= 21 THEN 7
                        ELSE (DATEPART(HOUR, [FechaCreacion]) - 7) / 2
                    END AS Bucket,
                    ISNULL(SUM(CASE WHEN [TipoCanal] IN (N'Mostrador', N'Mesa') THEN [Subtotal] ELSE 0 END), 0) AS Mostrador,
                    ISNULL(SUM(CASE WHEN [TipoCanal] = N'Domicilio' THEN [Subtotal] ELSE 0 END), 0) AS Domicilio
                FROM [pos].[Folios]
                WHERE [Estado] <> N'Cancelada'
                  AND [FechaCreacion] >= @Start
                  AND [FechaCreacion] < @End
                GROUP BY
                    CASE
                        WHEN DATEPART(HOUR, [FechaCreacion]) < 7 THEN 0
                        WHEN DATEPART(HOUR, [FechaCreacion]) >= 21 THEN 7
                        ELSE (DATEPART(HOUR, [FechaCreacion]) - 7) / 2
                    END;
                """;

            await using var cmd = new SqlCommand(sqlHours, conn);
            cmd.Parameters.AddWithValue("@Start", start);
            cmd.Parameters.AddWithValue("@End", end);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                int idx = Math.Clamp(r.GetInt32(0), 0, 7);
                buckets[idx].Mostrador = r.GetDecimal(1);
                buckets[idx].Domicilio = r.GetDecimal(2);
            }

            return buckets.Select(b => (object)new
            {
                etiqueta = b.Label,
                mostrador = b.Mostrador,
                domicilio = b.Domicilio,
                total = b.Mostrador + b.Domicilio
            }).ToList();
        }

        if (periodo == "anio")
        {
            const string sqlMonths = """
                SELECT
                    MONTH([FechaCreacion]) AS Mes,
                    ISNULL(SUM(CASE WHEN [TipoCanal] IN (N'Mostrador', N'Mesa') THEN [Subtotal] ELSE 0 END), 0) AS Mostrador,
                    ISNULL(SUM(CASE WHEN [TipoCanal] = N'Domicilio' THEN [Subtotal] ELSE 0 END), 0) AS Domicilio
                FROM [pos].[Folios]
                WHERE [Estado] <> N'Cancelada'
                  AND [FechaCreacion] >= @Start
                  AND [FechaCreacion] < @End
                GROUP BY MONTH([FechaCreacion])
                ORDER BY Mes;
                """;

            string[] meses = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
            var list = new List<object>();
            await using var cmd = new SqlCommand(sqlMonths, conn);
            cmd.Parameters.AddWithValue("@Start", start);
            cmd.Parameters.AddWithValue("@End", end);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                int m = Math.Clamp(r.GetInt32(0), 1, 12);
                decimal most = r.GetDecimal(1);
                decimal dom = r.GetDecimal(2);
                list.Add(new { etiqueta = meses[m - 1], mostrador = most, domicilio = dom, total = most + dom });
            }
            return list;
        }

        const string sqlDays = """
            SELECT
                CAST([FechaCreacion] AS DATE) AS Dia,
                ISNULL(SUM(CASE WHEN [TipoCanal] IN (N'Mostrador', N'Mesa') THEN [Subtotal] ELSE 0 END), 0) AS Mostrador,
                ISNULL(SUM(CASE WHEN [TipoCanal] = N'Domicilio' THEN [Subtotal] ELSE 0 END), 0) AS Domicilio
            FROM [pos].[Folios]
            WHERE [Estado] <> N'Cancelada'
              AND [FechaCreacion] >= @Start
              AND [FechaCreacion] < @End
            GROUP BY CAST([FechaCreacion] AS DATE)
            ORDER BY Dia;
            """;

        var daysList = new List<object>();
        await using (var cmd = new SqlCommand(sqlDays, conn))
        {
            cmd.Parameters.AddWithValue("@Start", start);
            cmd.Parameters.AddWithValue("@End", end);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                DateTime dia = r.GetDateTime(0);
                decimal most = r.GetDecimal(1);
                decimal dom = r.GetDecimal(2);
                daysList.Add(new { etiqueta = dia.ToString("dd/MM"), mostrador = most, domicilio = dom, total = most + dom });
            }
        }
        return daysList;
    }

    private static async Task<List<object>> QueryMejoresEmpleadosAsync(
        SqlConnection conn,
        DateTime start,
        DateTime end,
        CancellationToken ct)
    {
        const string sql = """
            SELECT TOP (6)
                u.[Id],
                u.[Nombre],
                u.[Rol],
                ISNULL(SUM(f.[Subtotal]), 0) AS TotalVentas,
                COUNT(1) AS TotalOrdenes
            FROM [pos].[Folios] f
            INNER JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            WHERE f.[Estado] <> N'Cancelada'
              AND f.[FechaCreacion] >= @Start
              AND f.[FechaCreacion] < @End
            GROUP BY u.[Id], u.[Nombre], u.[Rol]
            ORDER BY TotalVentas DESC, TotalOrdenes DESC;
            """;

        var list = new List<object>();
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Start", start);
        cmd.Parameters.AddWithValue("@End", end);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new
            {
                usuarioId = r.GetInt32(0),
                nombre = r.GetString(1),
                rol = r.GetString(2),
                totalVentas = r.GetDecimal(3),
                totalOrdenes = r.GetInt32(4)
            });
        }
        return list;
    }

    private static async Task<List<object>> QueryProductosTopAsync(
        SqlConnection conn,
        DateTime start,
        DateTime end,
        CancellationToken ct)
    {
        const string sql = """
            SELECT TOP (6)
                ISNULL(d.[ProductoId], 0) AS ProductoId,
                COALESCE(p.[Nombre], NULLIF(LTRIM(RTRIM(d.[DescripcionLibre])), N''), N'Precio Abierto') AS Nombre,
                COALESCE(c.[Nombre], N'General') AS Categoria,
                ISNULL(SUM(d.[Cantidad]), 0) AS CantidadVendida,
                ISNULL(SUM(d.[Importe]), 0) AS TotalVendido
            FROM [pos].[FolioDetalles] d
            INNER JOIN [pos].[Folios] f ON f.[Id] = d.[FolioId]
            LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
            LEFT JOIN [pos].[Categorias] c ON c.[Id] = p.[CategoriaId]
            WHERE f.[Estado] <> N'Cancelada'
              AND f.[FechaCreacion] >= @Start
              AND f.[FechaCreacion] < @End
            GROUP BY ISNULL(d.[ProductoId], 0), COALESCE(p.[Nombre], NULLIF(LTRIM(RTRIM(d.[DescripcionLibre])), N''), N'Precio Abierto'), COALESCE(c.[Nombre], N'General')
            ORDER BY CantidadVendida DESC, TotalVendido DESC;
            """;

        var list = new List<object>();
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Start", start);
        cmd.Parameters.AddWithValue("@End", end);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new
            {
                productoId = r.GetInt32(0),
                nombre = r.GetString(1),
                categoria = r.GetString(2),
                cantidadVendida = r.GetDecimal(3),
                totalVendido = r.GetDecimal(4)
            });
        }
        return list;
    }
}
