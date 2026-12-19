using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Manages atomic consecutive folio numbering, offline idempotency, settlements, edits, cancellations, and mandatory audit logging.
/// </summary>
public sealed class FolioService
{
    private static readonly HashSet<string> ValidCanales = new(StringComparer.OrdinalIgnoreCase) { "Mostrador", "Mesa", "Para Llevar", "Domicilio" };
    private static readonly HashSet<string> ValidMetodosPago = new(StringComparer.OrdinalIgnoreCase)
    {
        "Efectivo", "Transferencia", "Tarjeta", "Cargo a Nómina", "Cargo a Nomina", "Crédito", "Credito"
    };

    private readonly SqlConnectionFactory _connectionFactory;

    public FolioService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task<(FolioDto Folio, bool Deduplicated)> CreateFolioAsync(
        CreateFolioRequest req,
        int cajeraId,
        string usuario,
        CancellationToken ct = default)
    {
        if (!ValidCanales.Contains(req.TipoCanal))
            throw new ArgumentException("TipoCanal debe ser 'Mostrador', 'Mesa', 'Para Llevar' o 'Domicilio'.");

        if (req.Detalles is null || req.Detalles.Count == 0)
            throw new ArgumentException("El folio debe contener al menos una línea de detalle.");

        if (req.Anticipo < 0)
            throw new ArgumentException("El anticipo no puede ser negativo.");

        bool isMixtoRequest = req.Pagos is { Count: >= 2 };
        if (!isMixtoRequest && !string.IsNullOrWhiteSpace(req.MetodoPago) && !ValidMetodosPago.Contains(req.MetodoPago))
            throw new ArgumentException("MetodoPago inválido.");

        string casoOperativo = string.IsNullOrWhiteSpace(req.CasoOperativo) ? "Mostrador" : req.CasoOperativo.Trim();
        string origenPedido = string.Equals(req.OrigenPedido, "Telefono", StringComparison.OrdinalIgnoreCase) ||
                              string.Equals(req.OrigenPedido, "Teléfono", StringComparison.OrdinalIgnoreCase)
            ? "Telefono"
            : "Mostrador";

        if (string.Equals(casoOperativo, "MesaEspecial", StringComparison.OrdinalIgnoreCase) &&
            string.IsNullOrWhiteSpace(req.NumeroMesa))
        {
            throw new ArgumentException("El número de mesa es obligatorio para Mesa Especial.");
        }

        string? detallesPastelJson = NullIfEmpty(req.DetallesPastelJson);
        if (string.Equals(casoOperativo, "PasteleriaEspecial", StringComparison.OrdinalIgnoreCase))
        {
            if (!req.FechaHoraEntrega.HasValue)
                throw new ArgumentException("La fecha y hora de entrega son obligatorias para Pastelería Especial.");
            if (string.IsNullOrWhiteSpace(detallesPastelJson))
            {
                var partidasPastel = req.Detalles
                    .Where(d => !string.IsNullOrWhiteSpace(d.DescripcionLibre))
                    .Select(d => new { descripcion = d.DescripcionLibre!.Trim(), cantidad = d.Cantidad, precioUnitario = d.PrecioUnitario })
                    .ToList();
                if (partidasPastel.Count > 0)
                {
                    detallesPastelJson = System.Text.Json.JsonSerializer.Serialize(new
                    {
                        partidas = partidasPastel,
                        fechaHoraEntrega = req.FechaHoraEntrega
                    });
                }
            }
            if (string.IsNullOrWhiteSpace(detallesPastelJson))
                throw new ArgumentException("Las características del pastel son obligatorias para Pastelería Especial.");
        }

        decimal rawSubtotal = 0m;
        foreach (FolioDetalleInput line in req.Detalles)
        {
            if (line.Cantidad <= 0 || line.PrecioUnitario < 0)
                throw new ArgumentException("Cantidad debe ser > 0 y PrecioUnitario >= 0.");
            if (!string.IsNullOrWhiteSpace(line.DescripcionLibre) &&
                line.DescripcionLibre.Contains("Ingrediente Extra", StringComparison.OrdinalIgnoreCase))
            {
                bool hasLineNote = false;
                string[] descParts = line.DescripcionLibre.Split(" | ", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                foreach (string part in descParts)
                {
                    if (part.StartsWith("Nota:", StringComparison.OrdinalIgnoreCase) &&
                        part.Substring(5).Trim().Length >= 3)
                    {
                        hasLineNote = true;
                        break;
                    }
                }
                if (!hasLineNote && (string.IsNullOrWhiteSpace(req.Notas) || req.Notas.Trim().Length < 3))
                    throw new ArgumentException("Debes indicar en la nota de cocina qué ingrediente extra se cobró.");
            }
            rawSubtotal += ResolveLineImporte(line);
        }

        decimal pctDesc = req.PorcentajeDescuento is > 0m and <= 100m ? req.PorcentajeDescuento.Value : 0m;
        decimal subtotal = pctDesc > 0m
            ? Math.Round(rawSubtotal * (1m - (pctDesc / 100m)), 2, MidpointRounding.AwayFromZero)
            : rawSubtotal;

        if (req.Anticipo > subtotal)
            throw new ArgumentException("El anticipo no puede superar el subtotal.");

        string tipoCanal = NormalizeCanal(req.TipoCanal);
        bool guardarEnMesa = req.GuardarEnMesa && (
            string.Equals(casoOperativo, "MesaEspecial", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(tipoCanal, "Mesa", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(casoOperativo, "Mesa", StringComparison.OrdinalIgnoreCase));
        bool isCredit = string.Equals(req.MetodoPago, "Crédito", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(req.MetodoPago, "Credito", StringComparison.OrdinalIgnoreCase);
        bool isNomina = string.Equals(req.MetodoPago, "Cargo a Nómina", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(req.MetodoPago, "Cargo a Nomina", StringComparison.OrdinalIgnoreCase);
        bool isDomicilio = string.Equals(casoOperativo, "Domicilio", StringComparison.OrdinalIgnoreCase);
        bool isTransferUnverified = !guardarEnMesa && !req.TransferenciaVerificada && (
            string.Equals(req.MetodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase) ||
            (req.Pagos is { Count: > 0 } && req.Pagos.Any(p => string.Equals(p.MetodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase))));
        bool hasPartialDeposit = !guardarEnMesa && req.Anticipo > 0m && req.Anticipo < subtotal;
        bool isContraEntregaPendiente = !guardarEnMesa && (isTransferUnverified || (req.Anticipo == 0m && (isDomicilio || isCredit || isNomina)));
        decimal anticipoFinal = guardarEnMesa || isContraEntregaPendiente
            ? 0m
            : (hasPartialDeposit ? req.Anticipo : subtotal);
        decimal saldoPendiente = guardarEnMesa || isContraEntregaPendiente
            ? subtotal
            : (hasPartialDeposit ? subtotal - req.Anticipo : 0m);
        string estadoPago = guardarEnMesa
            ? "AbiertaMesa"
            : (isContraEntregaPendiente ? "Pendiente" : (saldoPendiente > 0m ? "Anticipo" : "Pagado"));
        string estado = guardarEnMesa ? "Abierta" : DetermineInitialEstado(tipoCanal, saldoPendiente);
        var pagosNormalizados = new List<FolioPagoInput>();
        if (req.Pagos is { Count: > 0 } && !guardarEnMesa && !isContraEntregaPendiente)
        {
            foreach (FolioPagoInput p in req.Pagos)
            {
                if (!ValidMetodosPago.Contains(p.MetodoPago))
                    throw new ArgumentException("Cada pago debe tener MetodoPago 'Efectivo', 'Transferencia' o 'Tarjeta'.");
                if (p.Monto <= 0m)
                    throw new ArgumentException("Cada monto de pago debe ser mayor a 0.");
                pagosNormalizados.Add(p with { MetodoPago = NormalizeMetodoPago(p.MetodoPago) });
            }
            decimal sumaPagos = pagosNormalizados.Sum(p => p.Monto);
            if (Math.Round(sumaPagos, 2) + 0.01m < Math.Round(anticipoFinal, 2))
                throw new ArgumentException($"La suma de pagos (${sumaPagos:0.00}) es menor al monto a cobrar (${anticipoFinal:0.00}).");
        }

        string? metodoPago = guardarEnMesa
            ? null
            : (pagosNormalizados.Count > 1
                ? "Mixto"
                : (pagosNormalizados.Count == 1
                    ? pagosNormalizados[0].MetodoPago
                    : (anticipoFinal > 0 || estado == "Pagada" || isCredit || isNomina || isDomicilio
                        ? NormalizeMetodoPago(req.MetodoPago ?? "Efectivo")
                        : null)));

        decimal? pagoConEfectivo = req.PagoConEfectivo;
        decimal? vueltoDomicilio = req.VueltoDomicilio;
        if (isDomicilio && string.Equals(metodoPago ?? "Efectivo", "Efectivo", StringComparison.OrdinalIgnoreCase))
        {
            decimal montoCobrar = saldoPendiente > 0m ? saldoPendiente : subtotal;
            if (pagoConEfectivo.HasValue)
            {
                if (pagoConEfectivo.Value == 0m)
                {
                    vueltoDomicilio = 0m;
                }
                else
                {
                    if (pagoConEfectivo.Value < montoCobrar)
                        throw new ArgumentException("El monto 'Con cuánto paga' debe ser mayor o igual al total a cobrar en Domicilio (o 0 si pagará con transferencia/tarjeta al repartidor).");
                    vueltoDomicilio = Math.Round(pagoConEfectivo.Value - montoCobrar, 2, MidpointRounding.AwayFromZero);
                }
            }
        }

        bool requiereFactura = req.RequiereFactura &&
            !string.Equals(casoOperativo, "Consumos", StringComparison.OrdinalIgnoreCase);

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        try
        {
            string? clientRequestId = NullIfEmpty(req.ClientRequestId) ?? NullIfEmpty(req.ClienteUuid);
            if (clientRequestId is not null)
            {
                FolioDto? existingByReq = await FindByClientRequestIdAsync(conn, tx, clientRequestId, ct);
                if (existingByReq is not null)
                {
                    await tx.CommitAsync(ct);
                    return (existingByReq, true);
                }
            }

            TurnoCajaDto? openTurno = await CajaService.GetOpenTurnoAsync(conn, tx, ct);
            if (openTurno is null)
                throw new TurnoNoAbiertoException();

            if (!string.IsNullOrWhiteSpace(req.ClienteUuid))
            {
                FolioDto? existing = await FindByClienteUuidAsync(conn, tx, req.ClienteUuid.Trim(), ct);
                if (existing is not null)
                {
                    await tx.CommitAsync(ct);
                    return (existing, true);
                }
            }

            bool isEdicionReemplazo = req.FolioOrigenId.HasValue;
            string? motivoEdicion = null;
            int? usuarioEditaId = null;
            if (isEdicionReemplazo)
            {
                motivoEdicion = NullIfEmpty(req.MotivoEdicion);
                if (motivoEdicion is null || motivoEdicion.Length < 5)
                    throw new ArgumentException("El motivo de edición es obligatorio y debe tener al menos 5 caracteres.");
                if (motivoEdicion.Length > 300)
                    motivoEdicion = motivoEdicion[..300];

                int edId = req.UsuarioEditaId is > 0 ? req.UsuarioEditaId.Value : cajeraId;
                const string edRoleSql = "SELECT [Rol], [Activo] FROM [admin].[Usuarios] WHERE [Id] = @EdId;";
                await using (var edCmd = new SqlCommand(edRoleSql, conn, tx))
                {
                    edCmd.Parameters.AddWithValue("@EdId", edId);
                    await using SqlDataReader er = await edCmd.ExecuteReaderAsync(ct);
                    if (!await er.ReadAsync(ct))
                        throw new UnauthorizedAccessException("Usuario editor no encontrado.");
                    string edRol = er.GetString(0);
                    bool edActivo = er.GetBoolean(1);
                    if (!edActivo || string.Equals(edRol, "TomaOrdenes", StringComparison.OrdinalIgnoreCase))
                        throw new UnauthorizedAccessException("Solo Cajera, Administrador o SuperAdmin pueden editar tickets.");
                }
                usuarioEditaId = edId;

                const string origCheckSql = "SELECT [Estado] FROM [pos].[Folios] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = @OrigId;";
                await using (var origCmd = new SqlCommand(origCheckSql, conn, tx))
                {
                    origCmd.Parameters.AddWithValue("@OrigId", req.FolioOrigenId!.Value);
                    object? origEstadoObj = await origCmd.ExecuteScalarAsync(ct);
                    if (origEstadoObj is null || origEstadoObj == DBNull.Value)
                        throw new KeyNotFoundException($"No existe el folio origen {req.FolioOrigenId.Value}.");
                    string origEstado = Convert.ToString(origEstadoObj) ?? string.Empty;
                    if (string.Equals(origEstado, "Reemplazada", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(origEstado, "Cancelada", StringComparison.OrdinalIgnoreCase))
                    {
                        throw new FolioConcurrenciaException("Este ticket ya fue reemplazado o cancelado.");
                    }
                }
            }

            const string nextSeqSql = "SELECT NEXT VALUE FOR [pos].[SeqNumeroFolioConsecutivo];";
            int nextConsecutivo;
            await using (var seqCmd = new SqlCommand(nextSeqSql, conn, tx))
            {
                nextConsecutivo = Convert.ToInt32(await seqCmd.ExecuteScalarAsync(ct));
            }

            int vendedorId = req.UsuarioVendedorId is > 0 ? req.UsuarioVendedorId.Value : cajeraId;
            string? vendedorRol = null;
            const string vendedorRolSql = "SELECT [Rol] FROM [admin].[Usuarios] WHERE [Id] = @VendedorId;";
            await using (var rolCmd = new SqlCommand(vendedorRolSql, conn, tx))
            {
                rolCmd.Parameters.AddWithValue("@VendedorId", vendedorId);
                object? rolObj = await rolCmd.ExecuteScalarAsync(ct);
                vendedorRol = rolObj as string;
            }

            bool hasReportedPayment = !isContraEntregaPendiente && (anticipoFinal > 0m || pagosNormalizados.Count > 0);
            bool isTomaOrdenes = string.Equals(vendedorRol, "TomaOrdenes", StringComparison.OrdinalIgnoreCase) && !guardarEnMesa && hasReportedPayment;
            string estadoFinal = isTomaOrdenes ? "PendienteValidacionCaja" : estado;
            string estadoPagoFinal = isTomaOrdenes ? "Pendiente" : estadoPago;
            bool validadoPorCaja = !isTomaOrdenes;
            string? metodoPagoReportado = isTomaOrdenes ? (metodoPago ?? NormalizeMetodoPago(req.MetodoPago ?? "Efectivo")) : null;

            const string insertFolioSql = """
                INSERT INTO [pos].[Folios] (
                    [NumeroFolioConsecutivo], [ClienteUuid], [ClientRequestId], [TipoCanal], [Estado],
                    [Subtotal], [Anticipo], [SaldoPendiente], [EstadoPago], [MetodoPago],
                    [FechaCierre], [CajeraId], [ClienteId], [ClienteNombre], [ClienteTelefono], [ClienteDireccion],
                    [BancoTransferencia], [ReferenciaTransferencia], [TitularTransferencia], [TransferenciaVerificada],
                    [EfectivoRecibido], [Cambio], [Notas],
                    [CasoOperativo], [OrigenPedido], [EsProgramado], [FechaHoraEntrega], [NumeroMesa],
                    [PagoConEfectivo], [VueltoDomicilio], [RequiereFactura], [CondicionPago],
                    [DetallesPastelJson], [AutorizadoPorUsuarioId], [AutorizadoPorNombre],
                    [TomadoPorUsuarioId], [TomadoPorNombre], [NombreClienteOrden], [TelefonoClienteOrden], [UsuarioVendedorId],
                    [ValidadoPorCaja], [MetodoPagoReportado],
                    [FolioOrigenId], [MotivoEdicion], [UsuarioEditaId], [FechaEdicion]
                )
                OUTPUT INSERTED.[Id]
                VALUES (
                    @NumeroFolioConsecutivo, @ClienteUuid, @ClientRequestId, @TipoCanal, @Estado,
                    @Subtotal, @Anticipo, @SaldoPendiente, @EstadoPago, @MetodoPago,
                    CASE WHEN @Estado = N'Pagada' THEN SYSDATETIME() ELSE NULL END,
                    @CajeraId, @ClienteId, @ClienteNombre, @ClienteTelefono, @ClienteDireccion,
                    @BancoTransferencia, @ReferenciaTransferencia, @TitularTransferencia, @TransferenciaVerificada,
                    @EfectivoRecibido, @Cambio, @Notas,
                    @CasoOperativo, @OrigenPedido, @EsProgramado, @FechaHoraEntrega, @NumeroMesa,
                    @PagoConEfectivo, @VueltoDomicilio, @RequiereFactura, @CondicionPago,
                    @DetallesPastelJson, @AutorizadoPorUsuarioId, @AutorizadoPorNombre,
                    @TomadoPorUsuarioId, @TomadoPorNombre, @NombreClienteOrden, @TelefonoClienteOrden, @UsuarioVendedorId,
                    @ValidadoPorCaja, @MetodoPagoReportado,
                    @FolioOrigenId, @MotivoEdicion, @UsuarioEditaId, CASE WHEN @FolioOrigenId IS NOT NULL THEN SYSUTCDATETIME() ELSE NULL END
                );
                """;

            bool isTransfer = string.Equals(metodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase)
                || pagosNormalizados.Any(p => string.Equals(p.MetodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase));
            bool isCash = string.Equals(metodoPago, "Efectivo", StringComparison.OrdinalIgnoreCase);
            string? normalizedBanco = isTransfer ? NormalizeBancoName(req.BancoTransferencia) : null;
            decimal? efectivoRecibido = null;
            decimal? cambio = null;
            if (pagosNormalizados.Count > 1)
            {
                FolioPagoInput? cashPart = pagosNormalizados.FirstOrDefault(p => string.Equals(p.MetodoPago, "Efectivo", StringComparison.OrdinalIgnoreCase));
                if (cashPart is not null && cashPart.MontoRecibido.HasValue && cashPart.MontoRecibido.Value >= 0m)
                {
                    efectivoRecibido = Math.Round(cashPart.MontoRecibido.Value, 2, MidpointRounding.AwayFromZero);
                    cambio = cashPart.Cambio ?? Math.Max(0m, Math.Round(efectivoRecibido.Value - cashPart.Monto, 2, MidpointRounding.AwayFromZero));
                }
            }
            else if (isCash && req.EfectivoRecibido.HasValue && req.EfectivoRecibido.Value >= 0m)
            {
                decimal montoCobrado = anticipoFinal > 0m ? anticipoFinal : subtotal;
                efectivoRecibido = Math.Round(req.EfectivoRecibido.Value, 2, MidpointRounding.AwayFromZero);
                cambio = Math.Max(0m, Math.Round(efectivoRecibido.Value - montoCobrado, 2, MidpointRounding.AwayFromZero));
            }

            if (isTransfer && normalizedBanco is not null)
            {
                await EnsureBancoExistsAsync(conn, tx, normalizedBanco, ct);
            }

            int folioId;
            await using (var cmd = new SqlCommand(insertFolioSql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@NumeroFolioConsecutivo", nextConsecutivo);
                cmd.Parameters.AddWithValue("@ClienteUuid", (object?)req.ClienteUuid?.Trim() ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClientRequestId", (object?)clientRequestId ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@TipoCanal", tipoCanal);
                cmd.Parameters.AddWithValue("@Estado", estadoFinal);
                cmd.Parameters.AddWithValue("@Subtotal", subtotal);
                cmd.Parameters.AddWithValue("@Anticipo", anticipoFinal);
                cmd.Parameters.AddWithValue("@SaldoPendiente", saldoPendiente);
                cmd.Parameters.AddWithValue("@EstadoPago", estadoPagoFinal);
                cmd.Parameters.AddWithValue("@MetodoPago", (object?)metodoPago ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@CajeraId", cajeraId);
                cmd.Parameters.AddWithValue("@ClienteId", (object?)req.ClienteId ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClienteNombre", (object?)NullIfEmpty(req.ClienteNombre) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClienteTelefono", (object?)NullIfEmpty(req.ClienteTelefono) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClienteDireccion", (object?)NullIfEmpty(req.ClienteDireccion) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@BancoTransferencia", isTransfer ? ((object?)normalizedBanco ?? DBNull.Value) : DBNull.Value);
                cmd.Parameters.AddWithValue("@ReferenciaTransferencia", isTransfer ? ((object?)NullIfEmpty(req.ReferenciaTransferencia) ?? DBNull.Value) : DBNull.Value);
                cmd.Parameters.AddWithValue("@TitularTransferencia", isTransfer ? ((object?)NullIfEmpty(req.TitularTransferencia) ?? DBNull.Value) : DBNull.Value);
                cmd.Parameters.AddWithValue("@TransferenciaVerificada", !isTransfer || req.TransferenciaVerificada);
                cmd.Parameters.AddWithValue("@EfectivoRecibido", (object?)efectivoRecibido ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Cambio", (object?)cambio ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Notas", (object?)NullIfEmpty(req.Notas) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@CasoOperativo", casoOperativo);
                cmd.Parameters.AddWithValue("@OrigenPedido", origenPedido);
                cmd.Parameters.AddWithValue("@EsProgramado", req.EsProgramado || req.FechaHoraEntrega.HasValue);
                DateTime? normalizedEntrega = NormalizeMexicoLocalDateTime(req.FechaHoraEntrega);
                cmd.Parameters.AddWithValue("@FechaHoraEntrega", (object?)normalizedEntrega ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@NumeroMesa", (object?)NullIfEmpty(req.NumeroMesa) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@PagoConEfectivo", (object?)pagoConEfectivo ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@VueltoDomicilio", (object?)vueltoDomicilio ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@RequiereFactura", requiereFactura);
                cmd.Parameters.AddWithValue("@CondicionPago", (object?)NullIfEmpty(req.CondicionPago) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@DetallesPastelJson", (object?)detallesPastelJson ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@AutorizadoPorUsuarioId", (object?)req.AutorizadoPorUsuarioId ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@AutorizadoPorNombre", (object?)NullIfEmpty(req.AutorizadoPorNombre) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@TomadoPorUsuarioId", cajeraId);
                cmd.Parameters.AddWithValue("@TomadoPorNombre", string.IsNullOrWhiteSpace(usuario) ? "Cajera" : usuario.Trim());
                string? nombreClienteOrden = TruncateOptional(req.NombreClienteOrden, 120);
                cmd.Parameters.AddWithValue("@NombreClienteOrden", (object?)nombreClienteOrden ?? DBNull.Value);
                string? telefonoClienteOrden = TruncateOptional(req.TelefonoClienteOrden, 30);
                cmd.Parameters.AddWithValue("@TelefonoClienteOrden", (object?)telefonoClienteOrden ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@UsuarioVendedorId", vendedorId);
                cmd.Parameters.AddWithValue("@ValidadoPorCaja", validadoPorCaja);
                cmd.Parameters.AddWithValue("@MetodoPagoReportado", (object?)metodoPagoReportado ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@FolioOrigenId", (object?)req.FolioOrigenId ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@MotivoEdicion", (object?)motivoEdicion ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@UsuarioEditaId", (object?)usuarioEditaId ?? DBNull.Value);
                folioId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            }

            int pagoUsuarioRecibeId = vendedorId;
            await InsertDetallesAsync(conn, tx, folioId, req.Detalles, ct);

            if (!isTomaOrdenes && pagosNormalizados.Count > 1)
            {
                const string insertPagoSql = """
                    INSERT INTO [pos].[FolioPagos]
                        ([FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioNombre], [Banco], [Referencia], [UsuarioRecibeId])
                    VALUES
                        (@FolioId, @MetodoPago, @Monto, @MontoRecibido, @Cambio, @EsAnticipo, GETUTCDATE(), @UsuarioNombre, @Banco, @Referencia, @UsuarioRecibeId);
                    """;

                foreach (FolioPagoInput p in pagosNormalizados)
                {
                    await using var pCmd = new SqlCommand(insertPagoSql, conn, tx);
                    pCmd.Parameters.AddWithValue("@FolioId", folioId);
                    pCmd.Parameters.AddWithValue("@MetodoPago", p.MetodoPago);
                    pCmd.Parameters.AddWithValue("@Monto", p.Monto);
                    pCmd.Parameters.AddWithValue("@MontoRecibido", (object?)p.MontoRecibido ?? DBNull.Value);
                    pCmd.Parameters.AddWithValue("@Cambio", (object?)p.Cambio ?? DBNull.Value);
                    pCmd.Parameters.AddWithValue("@EsAnticipo", hasPartialDeposit);
                    pCmd.Parameters.AddWithValue("@UsuarioNombre", usuario);
                    pCmd.Parameters.AddWithValue("@Banco", (object?)NormalizeBancoName(p.Banco) ?? DBNull.Value);
                    pCmd.Parameters.AddWithValue("@Referencia", (object?)NullIfEmpty(p.Referencia) ?? DBNull.Value);
                    pCmd.Parameters.AddWithValue("@UsuarioRecibeId", pagoUsuarioRecibeId);
                    await pCmd.ExecuteNonQueryAsync(ct);
                }
            }
            else if (!isTomaOrdenes && anticipoFinal > 0m && (hasPartialDeposit || (req.EsProgramado && !guardarEnMesa && !isContraEntregaPendiente)))
            {
                const string insertSinglePagoSql = """
                    INSERT INTO [pos].[FolioPagos]
                        ([FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioNombre], [UsuarioRecibeId])
                    VALUES
                        (@FolioId, @MetodoPago, @Monto, @MontoRecibido, @Cambio, @EsAnticipo, GETUTCDATE(), @UsuarioNombre, @UsuarioRecibeId);
                    """;
                await using var spCmd = new SqlCommand(insertSinglePagoSql, conn, tx);
                spCmd.Parameters.AddWithValue("@FolioId", folioId);
                spCmd.Parameters.AddWithValue("@MetodoPago", metodoPago ?? "Efectivo");
                spCmd.Parameters.AddWithValue("@Monto", anticipoFinal);
                spCmd.Parameters.AddWithValue("@MontoRecibido", (object?)efectivoRecibido ?? DBNull.Value);
                spCmd.Parameters.AddWithValue("@Cambio", (object?)cambio ?? DBNull.Value);
                spCmd.Parameters.AddWithValue("@EsAnticipo", hasPartialDeposit);
                spCmd.Parameters.AddWithValue("@UsuarioNombre", usuario);
                spCmd.Parameters.AddWithValue("@UsuarioRecibeId", pagoUsuarioRecibeId);
                await spCmd.ExecuteNonQueryAsync(ct);
            }

            if (isEdicionReemplazo && req.FolioOrigenId.HasValue)
            {
                const string replaceOriginSql = """
                    UPDATE [pos].[Folios]
                    SET [Estado] = N'Reemplazada',
                        [EstadoPago] = N'Cancelado',
                        [FolioReemplazoId] = @NuevoFolioId,
                        [MotivoEdicion] = @MotivoEdicion,
                        [UsuarioEditaId] = @UsuarioEditaId,
                        [FechaEdicion] = SYSUTCDATETIME()
                    WHERE [Id] = @OrigId
                      AND [Estado] NOT IN (N'Reemplazada', N'Cancelada');
                    """;
                await using (var repCmd = new SqlCommand(replaceOriginSql, conn, tx))
                {
                    repCmd.Parameters.AddWithValue("@NuevoFolioId", folioId);
                    repCmd.Parameters.AddWithValue("@MotivoEdicion", (object?)motivoEdicion ?? DBNull.Value);
                    repCmd.Parameters.AddWithValue("@UsuarioEditaId", (object?)usuarioEditaId ?? DBNull.Value);
                    repCmd.Parameters.AddWithValue("@OrigId", req.FolioOrigenId.Value);
                    int repRows = await repCmd.ExecuteNonQueryAsync(ct);
                    if (repRows == 0)
                        throw new FolioConcurrenciaException("Este ticket ya fue reemplazado o cancelado desde otra terminal.");
                }

                await InsertAuditoriaAsync(
                    conn,
                    tx,
                    req.FolioOrigenId.Value,
                    "REEMPLAZO_EDICION",
                    valorAnterior: null,
                    valorNuevo: JsonSerializer.Serialize(new { folioReemplazoId = folioId, nuevoConsecutivo = nextConsecutivo }),
                    motivo: motivoEdicion,
                    usuario: usuario,
                    ct);
            }

            FolioDto created = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("No se pudo recargar el folio recién creado.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "CREACION",
                valorAnterior: null,
                valorNuevo: JsonSerializer.Serialize(created),
                motivo: "Creación de folio",
                usuario: usuario,
                ct);

            await tx.CommitAsync(ct);
            return (created, false);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<IReadOnlyList<FolioDto>> GetProgramadosPendientesAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id]
            FROM [pos].[Folios]
            WHERE [Estado] <> N'Cancelada'
              AND ([EsProgramado] = 1 OR [CasoOperativo] = N'PasteleriaEspecial')
              AND ([SaldoPendiente] > 0 OR ISNULL([Entregado], 0) = 0)
            ORDER BY COALESCE([FechaHoraEntrega], [FechaCreacion]) ASC, [Id] ASC;
            """;

        var ids = new List<int>();
        await using (var cmd = new SqlCommand(sql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
                ids.Add(r.GetInt32(0));
        }

        var result = new List<FolioDto>(ids.Count);
        foreach (int id in ids)
        {
            FolioDto? loaded = await LoadFolioByIdAsync(conn, tx: null, id, ct);
            if (loaded is not null) result.Add(loaded);
        }
        return result;
    }

    public async Task<FolioDto> DarAnticipoAsync(
        int folioId,
        DarAnticipoRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        if (req.Monto <= 0m)
            throw new ArgumentException("El monto del anticipo debe ser mayor a 0.");
        if (!ValidMetodosPago.Contains(req.MetodoPago))
            throw new ArgumentException("MetodoPago debe ser 'Efectivo', 'Transferencia' o 'Tarjeta'.");

        string metodoPago = NormalizeMetodoPago(req.MetodoPago);
        decimal monto = Math.Round(req.Monto, 2, MidpointRounding.AwayFromZero);

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");

            if (before.Estado == "Cancelada")
                throw new InvalidOperationException("No se puede abonar a un folio cancelado.");
            if (before.SaldoPendiente <= 0m)
                throw new InvalidOperationException("Este folio no tiene saldo pendiente.");
            if (monto > before.SaldoPendiente)
                throw new ArgumentException($"El anticipo (${monto:0.00}) no puede superar el saldo pendiente (${before.SaldoPendiente:0.00}).");

            decimal nuevoAnticipo = Math.Round(before.Anticipo + monto, 2, MidpointRounding.AwayFromZero);
            decimal nuevoSaldo = Math.Max(0m, Math.Round(before.Subtotal - nuevoAnticipo, 2, MidpointRounding.AwayFromZero));
            bool quedaLiquidado = nuevoSaldo == 0m;

            decimal? efectivoRec = string.Equals(metodoPago, "Efectivo", StringComparison.OrdinalIgnoreCase)
                ? (req.EfectivoRecibido ?? monto)
                : null;
            decimal? cambio = efectivoRec.HasValue ? Math.Max(0m, Math.Round(efectivoRec.Value - monto, 2, MidpointRounding.AwayFromZero)) : null;

            const string insertPagoSql = """
                INSERT INTO [pos].[FolioPagos]
                    ([FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioNombre], [UsuarioRecibeId])
                VALUES
                    (@FolioId, @MetodoPago, @Monto, @MontoRecibido, @Cambio, 1, GETUTCDATE(), @UsuarioNombre, @UsuarioRecibeId);
                """;
            await using (var pCmd = new SqlCommand(insertPagoSql, conn, tx))
            {
                pCmd.Parameters.AddWithValue("@FolioId", folioId);
                pCmd.Parameters.AddWithValue("@MetodoPago", metodoPago);
                pCmd.Parameters.AddWithValue("@Monto", monto);
                pCmd.Parameters.AddWithValue("@MontoRecibido", (object?)efectivoRec ?? DBNull.Value);
                pCmd.Parameters.AddWithValue("@Cambio", (object?)cambio ?? DBNull.Value);
                pCmd.Parameters.AddWithValue("@UsuarioNombre", usuario);
                pCmd.Parameters.AddWithValue("@UsuarioRecibeId", (object?)req.UsuarioRecibeId ?? DBNull.Value);
                await pCmd.ExecuteNonQueryAsync(ct);
            }

            const string updSql = """
                UPDATE [pos].[Folios]
                SET [Anticipo] = @Anticipo,
                    [SaldoPendiente] = @SaldoPendiente,
                    [EstadoPago] = @EstadoPago,
                    [Estado] = CASE WHEN @QuedaLiquidado = 1 THEN N'Pagada' ELSE [Estado] END,
                    [FechaCierre] = CASE WHEN @QuedaLiquidado = 1 THEN ISNULL([FechaCierre], SYSDATETIME()) ELSE [FechaCierre] END
                WHERE [Id] = @Id;
                """;
            await using (var uCmd = new SqlCommand(updSql, conn, tx))
            {
                uCmd.Parameters.AddWithValue("@Id", folioId);
                uCmd.Parameters.AddWithValue("@Anticipo", nuevoAnticipo);
                uCmd.Parameters.AddWithValue("@SaldoPendiente", nuevoSaldo);
                uCmd.Parameters.AddWithValue("@EstadoPago", quedaLiquidado ? "Pagado" : "Anticipo");
                uCmd.Parameters.AddWithValue("@QuedaLiquidado", quedaLiquidado);
                await uCmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio tras abono.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "ANTICIPO",
                JsonSerializer.Serialize(before),
                JsonSerializer.Serialize(after),
                string.IsNullOrWhiteSpace(req.Motivo) ? $"Abono anticipo ${monto:0.00} ({metodoPago})" : req.Motivo.Trim(),
                usuario,
                ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<FolioDto> AgregarPartidasPedidoAsync(
        int folioId,
        AgregarPartidasPedidoRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        bool hasNew = req.NuevasPartidas is { Count: > 0 };
        bool hasUpd = req.PreciosActualizados is { Count: > 0 };
        if (!hasNew && !hasUpd)
            throw new ArgumentException("Debe incluir al menos una partida nueva o actualización de precio.");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");

            if (before.Estado == "Cancelada")
                throw new InvalidOperationException("No se puede modificar un folio cancelado.");

            if (hasUpd)
            {
                foreach (ActualizarPartidaPrecioInput upd in req.PreciosActualizados!)
                {
                    if (upd.PrecioUnitario < 0m)
                        throw new ArgumentException("El precio unitario no puede ser negativo.");
                    const string updDetSql = """
                        UPDATE [pos].[FolioDetalles]
                        SET [PrecioUnitario] = @Precio,
                            [Importe] = ROUND([Cantidad] * @Precio, 2),
                            [DescripcionLibre] = COALESCE(@Desc, [DescripcionLibre])
                        WHERE [Id] = @DetId AND [FolioId] = @FolioId;
                        """;
                    await using var dCmd = new SqlCommand(updDetSql, conn, tx);
                    dCmd.Parameters.AddWithValue("@DetId", upd.DetalleId);
                    dCmd.Parameters.AddWithValue("@FolioId", folioId);
                    dCmd.Parameters.AddWithValue("@Precio", upd.PrecioUnitario);
                    dCmd.Parameters.AddWithValue("@Desc", (object?)NullIfEmpty(upd.DescripcionLibre) ?? DBNull.Value);
                    await dCmd.ExecuteNonQueryAsync(ct);
                }
            }

            if (hasNew)
            {
                foreach (FolioDetalleInput line in req.NuevasPartidas!)
                {
                    if (line.Cantidad <= 0m || line.PrecioUnitario < 0m)
                        throw new ArgumentException("Cantidad debe ser > 0 y PrecioUnitario >= 0.");
                }
                await InsertDetallesAsync(conn, tx, folioId, req.NuevasPartidas!, ct);
            }

            const string sumSql = "SELECT ISNULL(SUM([Importe]), 0) FROM [pos].[FolioDetalles] WHERE [FolioId] = @FolioId;";
            decimal newSubtotal;
            await using (var sCmd = new SqlCommand(sumSql, conn, tx))
            {
                sCmd.Parameters.AddWithValue("@FolioId", folioId);
                newSubtotal = Convert.ToDecimal(await sCmd.ExecuteScalarAsync(ct));
            }

            decimal saldoPendiente = Math.Max(0m, Math.Round(newSubtotal - before.Anticipo, 2, MidpointRounding.AwayFromZero));
            string estadoPago = saldoPendiente == 0m
                ? "Pagado"
                : (before.Anticipo > 0m ? "Anticipo" : "Pendiente");

            const string updFolioSql = """
                UPDATE [pos].[Folios]
                SET [Subtotal] = @Subtotal,
                    [SaldoPendiente] = @SaldoPendiente,
                    [EstadoPago] = @EstadoPago,
                    [Estado] = CASE WHEN @SaldoPendiente > 0 AND [Estado] = N'Pagada' THEN CASE WHEN [TipoCanal] = N'Domicilio' THEN N'EnRuta' ELSE N'Abierta' END ELSE [Estado] END
                WHERE [Id] = @Id;
                """;
            await using (var uCmd = new SqlCommand(updFolioSql, conn, tx))
            {
                uCmd.Parameters.AddWithValue("@Id", folioId);
                uCmd.Parameters.AddWithValue("@Subtotal", newSubtotal);
                uCmd.Parameters.AddWithValue("@SaldoPendiente", saldoPendiente);
                uCmd.Parameters.AddWithValue("@EstadoPago", estadoPago);
                await uCmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio actualizado.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "ADICION_PEDIDO",
                JsonSerializer.Serialize(before),
                JsonSerializer.Serialize(after),
                string.IsNullOrWhiteSpace(req.Motivo) ? "Adición / ajuste de partidas en pedido pendiente" : req.Motivo.Trim(),
                usuario,
                ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<FolioDto> LiquidarFolioAsync(
        int folioId,
        LiquidarFolioRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        var pagosNormalizados = new List<FolioPagoInput>();
        if (req.Pagos is { Count: > 0 })
        {
            foreach (FolioPagoInput p in req.Pagos)
            {
                if (!ValidMetodosPago.Contains(p.MetodoPago))
                    throw new ArgumentException("Cada pago debe tener MetodoPago 'Efectivo', 'Transferencia' o 'Tarjeta'.");
                if (p.Monto <= 0m)
                    throw new ArgumentException("Cada monto de pago debe ser mayor a 0.");
                pagosNormalizados.Add(p with { MetodoPago = NormalizeMetodoPago(p.MetodoPago) });
            }
        }
        else
        {
            if (!ValidMetodosPago.Contains(req.MetodoPago))
                throw new ArgumentException("MetodoPago debe ser 'Efectivo', 'Transferencia' o 'Tarjeta'.");
        }

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            TurnoCajaDto? openTurno = await CajaService.GetOpenTurnoAsync(conn, tx, ct);
            if (openTurno is null)
                throw new TurnoNoAbiertoException();

            string operatorName = usuario;
            int? usuarioRecibeId = req.UsuarioRecibeId;
            if (!string.IsNullOrWhiteSpace(req.Pin))
            {
                (int authId, string authNombre, _) = await VerifyCashierPinAsync(conn, tx, req.Pin, ct);
                operatorName = authNombre;
                usuarioRecibeId ??= authId;
            }

            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");

            if (before.Estado == "Cancelada")
                throw new InvalidOperationException("No se puede liquidar un folio cancelado.");

            if (before.SaldoPendiente <= 0m && before.EstadoPago == "Pagado" && before.Estado == "Pagada")
                throw new InvalidOperationException("Este folio ya se encuentra liquidado al 100%.");

            if (pagosNormalizados.Count == 0)
            {
                string singleMethod = NormalizeMetodoPago(req.MetodoPago);
                decimal? singleRecibido = req.EfectivoRecibido;
                decimal? singleCambio = req.Cambio;
                if (string.Equals(singleMethod, "Efectivo", StringComparison.OrdinalIgnoreCase) && singleRecibido.HasValue && !singleCambio.HasValue)
                {
                    singleCambio = Math.Max(0m, Math.Round(singleRecibido.Value - before.SaldoPendiente, 2, MidpointRounding.AwayFromZero));
                }
                pagosNormalizados.Add(new FolioPagoInput(
                    singleMethod,
                    before.SaldoPendiente,
                    singleRecibido,
                    singleCambio,
                    NormalizeBancoName(req.Banco ?? req.BancoTransferencia),
                    NullIfEmpty(req.Referencia ?? req.ReferenciaTransferencia)));
            }
            else
            {
                decimal sumaPagos = pagosNormalizados.Sum(p => p.Monto);
                if (Math.Round(sumaPagos, 2) + 0.01m < Math.Round(before.SaldoPendiente, 2))
                    throw new ArgumentException($"La suma de pagos (${sumaPagos:0.00}) es menor al saldo pendiente (${before.SaldoPendiente:0.00}).");
            }

            string metodoPagoLabel = pagosNormalizados.Count == 1
                ? pagosNormalizados[0].MetodoPago
                : string.Join(" / ", pagosNormalizados.Select(p => p.MetodoPago).Distinct(StringComparer.OrdinalIgnoreCase));

            bool hasTransfer = pagosNormalizados.Any(p => string.Equals(p.MetodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase));
            string? banco = NormalizeBancoName(req.Banco ?? req.BancoTransferencia ?? pagosNormalizados.FirstOrDefault(p => p.Banco != null)?.Banco);
            string? referencia = NullIfEmpty(req.Referencia ?? req.ReferenciaTransferencia ?? pagosNormalizados.FirstOrDefault(p => p.Referencia != null)?.Referencia);
            decimal? efectivoRecibido = pagosNormalizados
                .Where(p => string.Equals(p.MetodoPago, "Efectivo", StringComparison.OrdinalIgnoreCase))
                .Select(p => p.MontoRecibido ?? p.Monto)
                .FirstOrDefault();
            if (!pagosNormalizados.Any(p => string.Equals(p.MetodoPago, "Efectivo", StringComparison.OrdinalIgnoreCase)))
                efectivoRecibido = null;
            decimal? cambioTotal = pagosNormalizados
                .Where(p => string.Equals(p.MetodoPago, "Efectivo", StringComparison.OrdinalIgnoreCase))
                .Select(p => p.Cambio ?? (p.MontoRecibido.HasValue ? Math.Max(0m, p.MontoRecibido.Value - p.Monto) : 0m))
                .FirstOrDefault();
            if (!efectivoRecibido.HasValue) cambioTotal = null;

            if (banco is not null)
            {
                await EnsureBancoExistsAsync(conn, tx, banco, ct);
            }

            const string sql = """
                UPDATE [pos].[Folios]
                SET [SaldoPendiente] = 0,
                    [Estado] = N'Pagada',
                    [EstadoPago] = N'Pagado',
                    [FechaCierre] = ISNULL([FechaCierre], SYSDATETIME()),
                    [FechaLiquidacion] = GETUTCDATE(),
                    [MetodoPagoLiquidacion] = @MetodoPago,
                    [BancoLiquidacion] = @Banco,
                    [ReferenciaLiquidacion] = @Referencia,
                    [UsuarioLiquidacion] = @Usuario,
                    [EfectivoRecibido] = COALESCE(@EfectivoRecibido, [EfectivoRecibido]),
                    [Cambio] = COALESCE(@Cambio, [Cambio]),
                    [BancoTransferencia] = CASE WHEN @IsTransfer = 1 THEN COALESCE(@Banco, [BancoTransferencia]) ELSE [BancoTransferencia] END,
                    [ReferenciaTransferencia] = CASE WHEN @IsTransfer = 1 THEN COALESCE(@Referencia, [ReferenciaTransferencia]) ELSE [ReferenciaTransferencia] END,
                    [TitularTransferencia] = CASE WHEN @IsTransfer = 1 THEN COALESCE(@Titular, [TitularTransferencia]) ELSE [TitularTransferencia] END,
                    [TransferenciaVerificada] = CASE WHEN @IsTransfer = 1 THEN @Verificada ELSE [TransferenciaVerificada] END
                WHERE [Id] = @Id;
                """;

            await using (var cmd = new SqlCommand(sql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Id", folioId);
                cmd.Parameters.AddWithValue("@MetodoPago", metodoPagoLabel);
                cmd.Parameters.AddWithValue("@IsTransfer", hasTransfer);
                cmd.Parameters.AddWithValue("@Banco", (object?)banco ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Referencia", (object?)referencia ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Titular", (object?)NullIfEmpty(req.TitularTransferencia) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Verificada", req.TransferenciaVerificada);
                cmd.Parameters.AddWithValue("@Usuario", operatorName);
                cmd.Parameters.AddWithValue("@EfectivoRecibido", (object?)efectivoRecibido ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@Cambio", (object?)cambioTotal ?? DBNull.Value);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            const string insertPagoSql = """
                INSERT INTO [pos].[FolioPagos]
                    ([FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioNombre], [Banco], [Referencia], [UsuarioRecibeId])
                VALUES
                    (@FolioId, @MetodoPago, @Monto, @MontoRecibido, @Cambio, 0, GETUTCDATE(), @UsuarioNombre, @Banco, @Referencia, @UsuarioRecibeId);
                """;

            foreach (FolioPagoInput p in pagosNormalizados)
            {
                await using var pCmd = new SqlCommand(insertPagoSql, conn, tx);
                pCmd.Parameters.AddWithValue("@FolioId", folioId);
                pCmd.Parameters.AddWithValue("@MetodoPago", p.MetodoPago);
                pCmd.Parameters.AddWithValue("@Monto", p.Monto);
                pCmd.Parameters.AddWithValue("@MontoRecibido", (object?)p.MontoRecibido ?? DBNull.Value);
                pCmd.Parameters.AddWithValue("@Cambio", (object?)p.Cambio ?? DBNull.Value);
                pCmd.Parameters.AddWithValue("@UsuarioNombre", operatorName);
                pCmd.Parameters.AddWithValue("@Banco", (object?)NormalizeBancoName(p.Banco) ?? DBNull.Value);
                pCmd.Parameters.AddWithValue("@Referencia", (object?)NullIfEmpty(p.Referencia) ?? DBNull.Value);
                pCmd.Parameters.AddWithValue("@UsuarioRecibeId", (object?)usuarioRecibeId ?? DBNull.Value);
                await pCmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio liquidado.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "LIQUIDACION",
                JsonSerializer.Serialize(before),
                JsonSerializer.Serialize(after),
                string.IsNullOrWhiteSpace(req.Motivo) ? $"Liquidación ({metodoPagoLabel})" : req.Motivo.Trim(),
                operatorName,
                ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<LiquidarLoteResponse> LiquidarLoteAsync(
        LiquidarLoteRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        if (req.FolioIds is null || req.FolioIds.Count == 0)
            throw new ArgumentException("Debes seleccionar al menos un folio para liquidar.");

        var distinctIds = req.FolioIds.Where(id => id > 0).Distinct().ToList();
        if (distinctIds.Count == 0)
            throw new ArgumentException("Los IDs de folios seleccionados no son válidos.");

        if (!ValidMetodosPago.Contains(req.MetodoPago))
            throw new ArgumentException("MetodoPago debe ser 'Efectivo', 'Transferencia' o 'Tarjeta'.");

        string metodoPago = NormalizeMetodoPago(req.MetodoPago);
        bool isCash = string.Equals(metodoPago, "Efectivo", StringComparison.OrdinalIgnoreCase);
        bool isTransfer = string.Equals(metodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase);
        string? banco = NormalizeBancoName(req.BancoTransferencia);
        string? referencia = NullIfEmpty(req.ReferenciaTransferencia);

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        try
        {
            TurnoCajaDto? openTurno = await CajaService.GetOpenTurnoAsync(conn, tx, ct);
            if (openTurno is null)
                throw new TurnoNoAbiertoException();

            if (banco is not null)
            {
                await EnsureBancoExistsAsync(conn, tx, banco, ct);
            }

            const string updSql = """
                UPDATE [pos].[Folios]
                SET [SaldoPendiente] = 0,
                    [Estado] = N'Pagada',
                    [EstadoPago] = N'Pagado',
                    [FechaCierre] = ISNULL([FechaCierre], SYSDATETIME()),
                    [FechaLiquidacion] = GETUTCDATE(),
                    [MetodoPagoLiquidacion] = @MetodoPago,
                    [BancoLiquidacion] = @Banco,
                    [ReferenciaLiquidacion] = @Referencia,
                    [UsuarioLiquidacion] = @Usuario,
                    [EfectivoRecibido] = CASE WHEN @IsCash = 1 THEN [SaldoPendiente] ELSE [EfectivoRecibido] END,
                    [Cambio] = CASE WHEN @IsCash = 1 THEN 0 ELSE [Cambio] END,
                    [BancoTransferencia] = CASE WHEN @IsTransfer = 1 THEN COALESCE(@Banco, [BancoTransferencia]) ELSE [BancoTransferencia] END,
                    [ReferenciaTransferencia] = CASE WHEN @IsTransfer = 1 THEN COALESCE(@Referencia, [ReferenciaTransferencia]) ELSE [ReferenciaTransferencia] END,
                    [TitularTransferencia] = CASE WHEN @IsTransfer = 1 THEN COALESCE(@Titular, [TitularTransferencia]) ELSE [TitularTransferencia] END,
                    [TransferenciaVerificada] = CASE WHEN @IsTransfer = 1 THEN @Verificada ELSE [TransferenciaVerificada] END
                WHERE [Id] = @Id;
                """;

            const string insertPagoSql = """
                INSERT INTO [pos].[FolioPagos]
                    ([FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioNombre], [Banco], [Referencia])
                VALUES
                    (@FolioId, @MetodoPago, @Monto, @MontoRecibido, @Cambio, 0, GETUTCDATE(), @UsuarioNombre, @Banco, @Referencia);
                """;

            decimal totalLiquidado = 0m;
            var updatedFolios = new List<FolioDto>(distinctIds.Count);

            foreach (int folioId in distinctIds)
            {
                FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                    ?? throw new KeyNotFoundException($"Folio #{folioId} no encontrado.");

                if (before.Estado == "Cancelada")
                    throw new InvalidOperationException($"El folio #{before.NumeroFolioConsecutivo} está cancelado y no se puede liquidar.");

                if (string.Equals(before.EstadoPago, "Pagado", StringComparison.OrdinalIgnoreCase) || before.SaldoPendiente <= 0m)
                    throw new InvalidOperationException($"El folio #{before.NumeroFolioConsecutivo} ya se encuentra liquidado al 100%.");

                decimal saldo = before.SaldoPendiente > 0m ? before.SaldoPendiente : before.Subtotal;

                await using (var cmd = new SqlCommand(updSql, conn, tx))
                {
                    cmd.Parameters.AddWithValue("@Id", folioId);
                    cmd.Parameters.AddWithValue("@MetodoPago", metodoPago);
                    cmd.Parameters.AddWithValue("@IsCash", isCash);
                    cmd.Parameters.AddWithValue("@IsTransfer", isTransfer);
                    cmd.Parameters.AddWithValue("@Banco", (object?)banco ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@Referencia", (object?)referencia ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@Titular", (object?)NullIfEmpty(req.TitularTransferencia) ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@Verificada", req.TransferenciaVerificada);
                    cmd.Parameters.AddWithValue("@Usuario", usuario);
                    await cmd.ExecuteNonQueryAsync(ct);
                }

                await using (var pCmd = new SqlCommand(insertPagoSql, conn, tx))
                {
                    pCmd.Parameters.AddWithValue("@FolioId", folioId);
                    pCmd.Parameters.AddWithValue("@MetodoPago", metodoPago);
                    pCmd.Parameters.AddWithValue("@Monto", saldo);
                    pCmd.Parameters.AddWithValue("@MontoRecibido", isCash ? saldo : DBNull.Value);
                    pCmd.Parameters.AddWithValue("@Cambio", isCash ? 0m : DBNull.Value);
                    pCmd.Parameters.AddWithValue("@UsuarioNombre", usuario);
                    pCmd.Parameters.AddWithValue("@Banco", (object?)banco ?? DBNull.Value);
                    pCmd.Parameters.AddWithValue("@Referencia", (object?)referencia ?? DBNull.Value);
                    await pCmd.ExecuteNonQueryAsync(ct);
                }

                totalLiquidado += saldo;
                FolioDto? updated = await LoadFolioByIdAsync(conn, tx, folioId, ct);
                if (updated is not null)
                {
                    await InsertAuditoriaAsync(
                        conn,
                        tx,
                        folioId,
                        "LIQUIDACION_LOTE",
                        JsonSerializer.Serialize(before),
                        JsonSerializer.Serialize(updated),
                        string.IsNullOrWhiteSpace(req.Motivo) ? $"Liquidación en lote ({metodoPago})" : req.Motivo.Trim(),
                        usuario,
                        ct);
                    updatedFolios.Add(updated);
                }
            }

            await tx.CommitAsync(ct);
            return new LiquidarLoteResponse(updatedFolios.Count, totalLiquidado, updatedFolios);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<FolioDto> EditarFolioAsync(
        int folioId,
        EditarFolioRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(req.Motivo))
            throw new ArgumentException("El campo 'Motivo' es obligatorio para editar un folio.");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");

            if (before.Estado == "Cancelada")
                throw new InvalidOperationException("No se puede editar un folio cancelado.");

            string canal = !string.IsNullOrWhiteSpace(req.TipoCanal)
                ? NormalizeCanal(req.TipoCanal)
                : before.TipoCanal;

            decimal subtotal = before.Subtotal;
            if (req.Detalles is { Count: > 0 })
            {
                subtotal = 0m;
                foreach (FolioDetalleInput line in req.Detalles)
                {
                    if (line.Cantidad <= 0 || line.PrecioUnitario < 0)
                        throw new ArgumentException("Cantidad debe ser > 0 y PrecioUnitario >= 0.");
                    subtotal += ResolveLineImporte(line);
                }

                await using (var delCmd = new SqlCommand("DELETE FROM [pos].[FolioDetalles] WHERE [FolioId] = @FolioId;", conn, tx))
                {
                    delCmd.Parameters.AddWithValue("@FolioId", folioId);
                    await delCmd.ExecuteNonQueryAsync(ct);
                }

                await InsertDetallesAsync(conn, tx, folioId, req.Detalles, ct);
            }

            decimal anticipo = req.Anticipo ?? before.Anticipo;
            if (anticipo < 0 || anticipo > subtotal)
                throw new ArgumentException("El anticipo debe estar entre 0 y el subtotal.");

            decimal saldoPendiente = subtotal - anticipo;
            string estado = DetermineInitialEstado(canal, saldoPendiente);
            string? metodoPago = !string.IsNullOrWhiteSpace(req.MetodoPago)
                ? NormalizeMetodoPago(req.MetodoPago)
                : before.MetodoPago;

            const string updSql = """
                UPDATE [pos].[Folios]
                SET [TipoCanal] = @TipoCanal,
                    [Subtotal] = @Subtotal,
                    [Anticipo] = @Anticipo,
                    [SaldoPendiente] = @SaldoPendiente,
                    [Estado] = @Estado,
                    [MetodoPago] = @MetodoPago,
                    [FechaCierre] = CASE WHEN @Estado = N'Pagada' THEN ISNULL([FechaCierre], SYSDATETIME()) ELSE NULL END,
                    [ClienteNombre] = COALESCE(@ClienteNombre, [ClienteNombre]),
                    [ClienteTelefono] = COALESCE(@ClienteTelefono, [ClienteTelefono]),
                    [ClienteDireccion] = COALESCE(@ClienteDireccion, [ClienteDireccion])
                WHERE [Id] = @Id
                  AND (@RowVersion IS NULL OR [RowVersion] = @RowVersion);
                """;

            byte[]? expectedRowVersion = null;
            if (!string.IsNullOrWhiteSpace(req.RowVersion))
            {
                try
                {
                    expectedRowVersion = Convert.FromBase64String(req.RowVersion.Trim());
                }
                catch (FormatException)
                {
                    throw new ArgumentException("RowVersion inválido.");
                }
            }

            await using (var cmd = new SqlCommand(updSql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Id", folioId);
                cmd.Parameters.AddWithValue("@TipoCanal", canal);
                cmd.Parameters.AddWithValue("@Subtotal", subtotal);
                cmd.Parameters.AddWithValue("@Anticipo", anticipo);
                cmd.Parameters.AddWithValue("@SaldoPendiente", saldoPendiente);
                cmd.Parameters.AddWithValue("@Estado", estado);
                cmd.Parameters.AddWithValue("@MetodoPago", (object?)metodoPago ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClienteNombre", (object?)NullIfEmpty(req.ClienteNombre) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClienteTelefono", (object?)NullIfEmpty(req.ClienteTelefono) ?? DBNull.Value);
                cmd.Parameters.AddWithValue("@ClienteDireccion", (object?)NullIfEmpty(req.ClienteDireccion) ?? DBNull.Value);
                var rvParam = cmd.Parameters.Add("@RowVersion", System.Data.SqlDbType.VarBinary, 8);
                rvParam.Value = (object?)expectedRowVersion ?? DBNull.Value;
                int affected = await cmd.ExecuteNonQueryAsync(ct);
                if (affected == 0 && expectedRowVersion is not null)
                {
                    throw new FolioConcurrenciaException();
                }
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio editado.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "EDICION",
                JsonSerializer.Serialize(before),
                JsonSerializer.Serialize(after),
                req.Motivo.Trim(),
                usuario,
                ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<FolioDto> CancelarFolioAsync(
        int folioId,
        CancelarFolioRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(req.Motivo))
            throw new ArgumentException("El campo 'Motivo' es obligatorio para cancelar un folio.");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            (_, string authUserName, _) = await VerifyCashierPinAsync(conn, tx, req.Pin, ct);

            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");

            if (before.Estado == "Cancelada")
                throw new InvalidOperationException("El folio ya se encuentra cancelado.");

            const string sql = """
                UPDATE [pos].[Folios]
                SET [Estado] = N'Cancelada',
                    [FechaCierre] = SYSDATETIME()
                WHERE [Id] = @Id;
                """;

            await using (var cmd = new SqlCommand(sql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Id", folioId);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio cancelado.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "CANCELACION",
                JsonSerializer.Serialize(before),
                JsonSerializer.Serialize(after),
                req.Motivo.Trim(),
                authUserName,
                ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<IReadOnlyList<FolioDto>> GetFoliosActivosAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id]
            FROM [pos].[Folios]
            WHERE ([SaldoPendiente] > 0 OR ([Estado] = N'Pagada' AND ISNULL([Entregado], 0) = 0))
              AND [Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada')
            ORDER BY CASE WHEN [SaldoPendiente] > 0 THEN 0 ELSE 1 END ASC, [NumeroFolioConsecutivo] DESC;
            """;

        var ids = new List<int>();
        await using (var cmd = new SqlCommand(sql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                ids.Add(r.GetInt32(0));
            }
        }

        var result = new List<FolioDto>(ids.Count);
        foreach (int id in ids)
        {
            FolioDto? dto = await LoadFolioByIdAsync(conn, null, id, ct);
            if (dto is not null) result.Add(dto);
        }

        return result;
    }

    public async Task<IReadOnlyList<FolioRecienteDto>> GetFoliosRecientesAsync(int limit = 25, CancellationToken ct = default)
    {
        int safeLimit = Math.Clamp(limit, 1, 100);
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT TOP (@Limit)
                   f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion],
                   ISNULL(u.[Nombre], N'Cajera') AS Cajera,
                   f.[ClienteNombre], f.[ClienteTelefono], f.[ClienteDireccion],
                   f.[TipoCanal], f.[MetodoPago], f.[EstadoPago], f.[Estado],
                   f.[Subtotal], f.[Anticipo], f.[SaldoPendiente],
                   f.[EfectivoRecibido], f.[Cambio],
                   ISNULL(f.[RequiereFactura], 0) AS RequiereFactura,
                   ISNULL(f.[FacturaEmitida], 0) AS FacturaEmitida,
                   f.[FacturaNombre], f.[FacturaTelefono],
                   f.[NombreClienteOrden],
                   f.[UsuarioVendedorId],
                   ISNULL(uv.[Nombre], ISNULL(u.[Nombre], N'Cajera')) AS VendedorNombre,
                   ISNULL(f.[ValidadoPorCaja], 1) AS ValidadoPorCaja,
                   f.[MetodoPagoReportado],
                   f.[FolioOrigenId],
                   f.[FolioReemplazoId],
                   f.[MotivoEdicion],
                   ue.[Nombre] AS UsuarioEditaNombre,
                   f.[FechaEdicion],
                   f.[TelefonoClienteOrden]
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = ISNULL(f.[UsuarioVendedorId], f.[CajeraId])
            LEFT JOIN [admin].[Usuarios] ue ON ue.[Id] = f.[UsuarioEditaId]
            WHERE CAST(f.[FechaCreacion] AS DATE) = CAST(SYSDATETIME() AS DATE)
            ORDER BY f.[FechaCreacion] DESC, f.[Id] DESC;
            """;

        var heads = new List<(
            int Id, int Consecutivo, DateTime FechaCreacion, string Cajera,
            string? ClienteNombre, string? ClienteTelefono, string? ClienteDireccion,
            string Canal, string? MetodoPago, string EstadoPago, string Estado,
            decimal Subtotal, decimal Anticipo, decimal SaldoPendiente,
            decimal? EfectivoRecibido, decimal? Cambio,
            bool RequiereFactura, bool FacturaEmitida, string? FacturaNombre, string? FacturaTelefono,
            string? NombreClienteOrden, int? UsuarioVendedorId, string? VendedorNombre,
            bool ValidadoPorCaja, string? MetodoPagoReportado,
            int? FolioOrigenId, int? FolioReemplazoId, string? MotivoEdicion, string? UsuarioEditaNombre, DateTime? FechaEdicion)>();

        await using (var cmd = new SqlCommand(sql, conn))
        {
            cmd.Parameters.AddWithValue("@Limit", safeLimit);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                heads.Add((
                    r.GetInt32(0),
                    r.GetInt32(1),
                    r.GetDateTime(2),
                    r.GetString(3),
                    r.IsDBNull(4) ? null : r.GetString(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.IsDBNull(6) ? null : r.GetString(6),
                    r.GetString(7),
                    r.IsDBNull(8) ? null : r.GetString(8),
                    r.GetString(9),
                    r.GetString(10),
                    r.GetDecimal(11),
                    r.GetDecimal(12),
                    r.GetDecimal(13),
                    r.IsDBNull(14) ? null : r.GetDecimal(14),
                    r.IsDBNull(15) ? null : r.GetDecimal(15),
                    !r.IsDBNull(16) && r.GetBoolean(16),
                    !r.IsDBNull(17) && r.GetBoolean(17),
                    r.IsDBNull(18) ? null : r.GetString(18),
                    r.IsDBNull(19) ? null : r.GetString(19),
                    r.IsDBNull(20) ? null : r.GetString(20),
                    r.IsDBNull(21) ? null : r.GetInt32(21),
                    r.IsDBNull(22) ? null : r.GetString(22),
                    r.IsDBNull(23) || r.GetBoolean(23),
                    r.IsDBNull(24) ? null : r.GetString(24),
                    r.IsDBNull(25) ? null : r.GetInt32(25),
                    r.IsDBNull(26) ? null : r.GetInt32(26),
                    r.IsDBNull(27) ? null : r.GetString(27),
                    r.IsDBNull(28) ? null : r.GetString(28),
                    r.IsDBNull(29) ? null : r.GetDateTime(29)));
            }
        }

        if (heads.Count == 0)
            return Array.Empty<FolioRecienteDto>();

        var detailsByFolio = new Dictionary<int, List<FolioRecienteDetalleDto>>();
        string idList = string.Join(",", heads.Select(h => h.Id));
        string detSql = $"""
            SELECT d.[FolioId], d.[Cantidad],
                   COALESCE(NULLIF(LTRIM(RTRIM(d.[DescripcionLibre])), N''), p.[Nombre], N'Artículo') AS ProductoNombre,
                   d.[PrecioUnitario], d.[Importe]
            FROM [pos].[FolioDetalles] d
            LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
            WHERE d.[FolioId] IN ({idList})
            ORDER BY d.[Id] ASC;
            """;

        await using (var detCmd = new SqlCommand(detSql, conn))
        await using (SqlDataReader r = await detCmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                int folioId = r.GetInt32(0);
                if (!detailsByFolio.TryGetValue(folioId, out List<FolioRecienteDetalleDto>? list))
                {
                    list = [];
                    detailsByFolio[folioId] = list;
                }
                list.Add(new FolioRecienteDetalleDto(
                    r.GetDecimal(1),
                    r.GetString(2),
                    r.GetDecimal(3),
                    r.GetDecimal(4)));
            }
        }

        var result = new List<FolioRecienteDto>(heads.Count);
        foreach (var h in heads)
        {
            detailsByFolio.TryGetValue(h.Id, out List<FolioRecienteDetalleDto>? dets);
            result.Add(new FolioRecienteDto(
                h.Id,
                h.Consecutivo,
                h.FechaCreacion,
                h.Cajera,
                h.ClienteNombre,
                h.ClienteTelefono,
                h.ClienteDireccion,
                h.Canal,
                h.MetodoPago,
                h.EstadoPago,
                h.Estado,
                h.Subtotal,
                h.Subtotal,
                h.Anticipo,
                h.SaldoPendiente,
                h.EfectivoRecibido,
                h.Cambio,
                (IReadOnlyList<FolioRecienteDetalleDto>?)dets ?? Array.Empty<FolioRecienteDetalleDto>(),
                h.RequiereFactura,
                h.FacturaEmitida,
                h.FacturaNombre,
                h.FacturaTelefono,
                NombreClienteOrden: h.NombreClienteOrden,
                UsuarioVendedorId: h.UsuarioVendedorId,
                VendedorNombre: h.VendedorNombre,
                ValidadoPorCaja: h.ValidadoPorCaja,
                MetodoPagoReportado: h.MetodoPagoReportado,
                FolioOrigenId: h.FolioOrigenId,
                FolioReemplazoId: h.FolioReemplazoId,
                MotivoEdicion: h.MotivoEdicion,
                UsuarioEditaNombre: h.UsuarioEditaNombre,
                FechaEdicion: h.FechaEdicion));
        }

        return result;
    }

    public async Task<BuscarFoliosResponse> BuscarFoliosAsync(
        DateTime? desde,
        DateTime? hasta,
        string? q,
        string? estado,
        int page = 1,
        int pageSize = 50,
        CancellationToken ct = default)
    {
        int safePage = Math.Max(1, page);
        int safeSize = Math.Clamp(pageSize, 1, 200);
        int offset = (safePage - 1) * safeSize;

        DateTime desdeDt = (desde ?? DateTime.Today).Date;
        DateTime hastaExcl = (hasta ?? DateTime.Today).Date.AddDays(1);
        string? qTrim = NullIfEmpty(q);
        string? estTrim = NullIfEmpty(estado);

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string whereSql = """
            WHERE f.[FechaCreacion] >= @Desde AND f.[FechaCreacion] < @HastaExcl
              AND (@Estado IS NULL OR f.[Estado] = @Estado)
              AND (
                  @Q IS NULL
                  OR CAST(f.[NumeroFolioConsecutivo] AS NVARCHAR(20)) LIKE N'%' + @Q + N'%'
                  OR ISNULL(f.[NombreClienteOrden], N'') LIKE N'%' + @Q + N'%'
                  OR ISNULL(f.[ClienteNombre], N'') LIKE N'%' + @Q + N'%'
              )
            """;

        string countSql = $"""
            SELECT COUNT(1)
            FROM [pos].[Folios] f
            {whereSql};
            """;

        int totalCount;
        await using (var cCmd = new SqlCommand(countSql, conn))
        {
            cCmd.Parameters.AddWithValue("@Desde", desdeDt);
            cCmd.Parameters.AddWithValue("@HastaExcl", hastaExcl);
            cCmd.Parameters.AddWithValue("@Estado", (object?)estTrim ?? DBNull.Value);
            cCmd.Parameters.AddWithValue("@Q", (object?)qTrim ?? DBNull.Value);
            totalCount = Convert.ToInt32(await cCmd.ExecuteScalarAsync(ct));
        }

        if (totalCount == 0)
            return new BuscarFoliosResponse(0, safePage, safeSize, Array.Empty<FolioRecienteDto>());

        string listSql = $"""
            SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[FechaCreacion],
                   ISNULL(u.[Nombre], N'Cajera') AS Cajera,
                   f.[ClienteNombre], f.[ClienteTelefono], f.[ClienteDireccion],
                   f.[TipoCanal], f.[MetodoPago], f.[EstadoPago], f.[Estado],
                   f.[Subtotal], f.[Anticipo], f.[SaldoPendiente],
                   f.[EfectivoRecibido], f.[Cambio],
                   ISNULL(f.[RequiereFactura], 0) AS RequiereFactura,
                   ISNULL(f.[FacturaEmitida], 0) AS FacturaEmitida,
                   f.[FacturaNombre], f.[FacturaTelefono],
                   f.[NombreClienteOrden],
                   f.[UsuarioVendedorId],
                   ISNULL(uv.[Nombre], ISNULL(u.[Nombre], N'Cajera')) AS VendedorNombre,
                   ISNULL(f.[ValidadoPorCaja], 1) AS ValidadoPorCaja,
                   f.[MetodoPagoReportado],
                   f.[FolioOrigenId],
                   f.[FolioReemplazoId],
                   f.[MotivoEdicion],
                   ue.[Nombre] AS UsuarioEditaNombre,
                   f.[FechaEdicion],
                   f.[TelefonoClienteOrden]
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId]
            LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = ISNULL(f.[UsuarioVendedorId], f.[CajeraId])
            LEFT JOIN [admin].[Usuarios] ue ON ue.[Id] = f.[UsuarioEditaId]
            {whereSql}
            ORDER BY f.[FechaCreacion] DESC, f.[Id] DESC
            OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
            """;

        var heads = new List<(
            int Id, int Consecutivo, DateTime FechaCreacion, string Cajera,
            string? ClienteNombre, string? ClienteTelefono, string? ClienteDireccion,
            string Canal, string? MetodoPago, string EstadoPago, string Estado,
            decimal Subtotal, decimal Anticipo, decimal SaldoPendiente,
            decimal? EfectivoRecibido, decimal? Cambio,
            bool RequiereFactura, bool FacturaEmitida, string? FacturaNombre, string? FacturaTelefono,
            string? NombreClienteOrden, int? UsuarioVendedorId, string? VendedorNombre,
            bool ValidadoPorCaja, string? MetodoPagoReportado,
            int? FolioOrigenId, int? FolioReemplazoId, string? MotivoEdicion, string? UsuarioEditaNombre, DateTime? FechaEdicion)>();

        await using (var cmd = new SqlCommand(listSql, conn))
        {
            cmd.Parameters.AddWithValue("@Desde", desdeDt);
            cmd.Parameters.AddWithValue("@HastaExcl", hastaExcl);
            cmd.Parameters.AddWithValue("@Estado", (object?)estTrim ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Q", (object?)qTrim ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Offset", offset);
            cmd.Parameters.AddWithValue("@PageSize", safeSize);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                heads.Add((
                    r.GetInt32(0), r.GetInt32(1), r.GetDateTime(2), r.GetString(3),
                    r.IsDBNull(4) ? null : r.GetString(4), r.IsDBNull(5) ? null : r.GetString(5), r.IsDBNull(6) ? null : r.GetString(6),
                    r.GetString(7), r.IsDBNull(8) ? null : r.GetString(8), r.GetString(9), r.GetString(10),
                    r.GetDecimal(11), r.GetDecimal(12), r.GetDecimal(13),
                    r.IsDBNull(14) ? null : r.GetDecimal(14), r.IsDBNull(15) ? null : r.GetDecimal(15),
                    !r.IsDBNull(16) && r.GetBoolean(16), !r.IsDBNull(17) && r.GetBoolean(17),
                    r.IsDBNull(18) ? null : r.GetString(18), r.IsDBNull(19) ? null : r.GetString(19),
                    r.IsDBNull(20) ? null : r.GetString(20), r.IsDBNull(21) ? null : r.GetInt32(21), r.IsDBNull(22) ? null : r.GetString(22),
                    r.IsDBNull(23) || r.GetBoolean(23), r.IsDBNull(24) ? null : r.GetString(24),
                    r.IsDBNull(25) ? null : r.GetInt32(25), r.IsDBNull(26) ? null : r.GetInt32(26),
                    r.IsDBNull(27) ? null : r.GetString(27), r.IsDBNull(28) ? null : r.GetString(28),
                    r.IsDBNull(29) ? null : r.GetDateTime(29)));
            }
        }

        var detailsByFolio = new Dictionary<int, List<FolioRecienteDetalleDto>>();
        if (heads.Count > 0)
        {
            string idList = string.Join(",", heads.Select(h => h.Id));
            string detSql = $"""
                SELECT d.[FolioId], d.[Cantidad],
                       COALESCE(NULLIF(LTRIM(RTRIM(d.[DescripcionLibre])), N''), p.[Nombre], N'Artículo') AS ProductoNombre,
                       d.[PrecioUnitario], d.[Importe]
                FROM [pos].[FolioDetalles] d
                LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
                WHERE d.[FolioId] IN ({idList})
                ORDER BY d.[Id] ASC;
                """;
            await using var detCmd = new SqlCommand(detSql, conn);
            await using SqlDataReader dr = await detCmd.ExecuteReaderAsync(ct);
            while (await dr.ReadAsync(ct))
            {
                int fId = dr.GetInt32(0);
                if (!detailsByFolio.TryGetValue(fId, out List<FolioRecienteDetalleDto>? dList))
                {
                    dList = [];
                    detailsByFolio[fId] = dList;
                }
                dList.Add(new FolioRecienteDetalleDto(dr.GetDecimal(1), dr.GetString(2), dr.GetDecimal(3), dr.GetDecimal(4)));
            }
        }

        var items = heads.Select(h =>
        {
            detailsByFolio.TryGetValue(h.Id, out List<FolioRecienteDetalleDto>? dets);
            return new FolioRecienteDto(
                h.Id, h.Consecutivo, h.FechaCreacion, h.Cajera,
                h.ClienteNombre, h.ClienteTelefono, h.ClienteDireccion,
                h.Canal, h.MetodoPago, h.EstadoPago, h.Estado,
                h.Subtotal, h.Subtotal, h.Anticipo, h.SaldoPendiente,
                h.EfectivoRecibido, h.Cambio,
                (IReadOnlyList<FolioRecienteDetalleDto>?)dets ?? Array.Empty<FolioRecienteDetalleDto>(),
                h.RequiereFactura, h.FacturaEmitida, h.FacturaNombre, h.FacturaTelefono,
                NombreClienteOrden: h.NombreClienteOrden,
                UsuarioVendedorId: h.UsuarioVendedorId,
                VendedorNombre: h.VendedorNombre,
                ValidadoPorCaja: h.ValidadoPorCaja,
                MetodoPagoReportado: h.MetodoPagoReportado,
                FolioOrigenId: h.FolioOrigenId,
                FolioReemplazoId: h.FolioReemplazoId,
                MotivoEdicion: h.MotivoEdicion,
                UsuarioEditaNombre: h.UsuarioEditaNombre,
                FechaEdicion: h.FechaEdicion);
        }).ToList();

        return new BuscarFoliosResponse(totalCount, safePage, safeSize, items);
    }

    public async Task<IReadOnlyList<FacturaPendienteDto>> GetFacturasPendientesAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id], [NumeroFolioConsecutivo],
                   CASE
                     WHEN [CasoOperativo] = N'MesaEspecial' THEN N'Mesa'
                     WHEN [CasoOperativo] = N'Domicilio' OR [TipoCanal] = N'Domicilio' THEN N'Domicilio'
                     ELSE N'Mostrador'
                   END AS Origen,
                   COALESCE(NULLIF(LTRIM(RTRIM([FacturaNombre])), N''), [ClienteNombre], N'Cliente') AS Nombre,
                   COALESCE(NULLIF(LTRIM(RTRIM([FacturaTelefono])), N''), [ClienteTelefono], N'') AS Telefono,
                   COALESCE([FechaSolicitudFactura], [FechaCreacion]) AS FechaSolicitud,
                   [Subtotal],
                   COALESCE([MetodoPagoLiquidacion], [MetodoPago]) AS MetodoPago,
                   ISNULL([FacturaEmitida], 0) AS FacturaEmitida
            FROM [pos].[Folios]
            WHERE [Estado] <> N'Cancelada'
              AND ISNULL([RequiereFactura], 0) = 1
              AND ISNULL([FacturaEmitida], 0) = 0
            ORDER BY COALESCE([FechaSolicitudFactura], [FechaCreacion]) ASC, [Id] ASC;
            """;

        var list = new List<FacturaPendienteDto>();
        await using var cmd = new SqlCommand(sql, conn);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new FacturaPendienteDto(
                r.GetInt32(0),
                r.GetInt32(1),
                r.GetString(2),
                r.GetString(3),
                r.GetString(4),
                r.GetDateTime(5),
                r.GetDecimal(6),
                r.IsDBNull(7) ? null : r.GetString(7),
                !r.IsDBNull(8) && r.GetBoolean(8)));
        }
        return list;
    }

    public async Task<FolioDto> SolicitarFacturaAsync(
        int folioId,
        SolicitarFacturaRequest req,
        string usuario,
        CancellationToken ct = default)
    {
        string nombre = (req.Nombre ?? string.Empty).Trim();
        string telDigits = new string((req.Telefono ?? string.Empty).Where(char.IsDigit).ToArray());
        if (string.IsNullOrWhiteSpace(nombre))
            throw new ArgumentException("El nombre para facturación es obligatorio.");
        if (telDigits.Length != 10)
            throw new ArgumentException("El teléfono debe tener exactamente 10 dígitos numéricos.");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");
            if (before.Estado == "Cancelada")
                throw new InvalidOperationException("No se puede facturar un folio cancelado.");

            const string sql = """
                UPDATE [pos].[Folios]
                SET [RequiereFactura] = 1,
                    [FacturaNombre] = @Nombre,
                    [FacturaTelefono] = @Tel,
                    [FechaSolicitudFactura] = ISNULL([FechaSolicitudFactura], SYSDATETIME())
                WHERE [Id] = @Id;
                """;
            await using (var cmd = new SqlCommand(sql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Id", folioId);
                cmd.Parameters.AddWithValue("@Nombre", nombre);
                cmd.Parameters.AddWithValue("@Tel", telDigits);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio.");

            await InsertAuditoriaAsync(
                conn, tx, folioId, "SOLICITUD_FACTURA",
                JsonSerializer.Serialize(new { before.RequiereFactura }),
                JsonSerializer.Serialize(new { RequiereFactura = true, FacturaNombre = nombre, FacturaTelefono = telDigits }),
                $"Solicitud de factura para {nombre} ({telDigits})",
                usuario, ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<FolioDto> MarcarFacturaEmitidaAsync(
        int folioId,
        string usuario,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");

            const string sql = """
                UPDATE [pos].[Folios]
                SET [FacturaEmitida] = 1,
                    [FechaFacturaEmitida] = SYSDATETIME()
                WHERE [Id] = @Id;
                """;
            await using (var cmd = new SqlCommand(sql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Id", folioId);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio.");

            await InsertAuditoriaAsync(
                conn, tx, folioId, "FACTURA_EMITIDA",
                JsonSerializer.Serialize(new { FacturaEmitida = false }),
                JsonSerializer.Serialize(new { FacturaEmitida = true }),
                "Marcada como Facturada",
                usuario, ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<PendientesCobroResponse> GetPendientesCobroAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id]
            FROM [pos].[Folios]
            WHERE ([SaldoPendiente] > 0 OR ([Estado] = N'Pagada' AND ISNULL([Entregado], 0) = 0))
              AND [Estado] NOT IN (N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada')
            ORDER BY CASE WHEN [SaldoPendiente] > 0 THEN 0 ELSE 1 END ASC, [FechaCreacion] ASC, [Id] ASC;
            """;

        var ids = new List<int>();
        await using (var cmd = new SqlCommand(sql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                ids.Add(r.GetInt32(0));
            }
        }

        var folios = new List<FolioDto>(ids.Count);
        decimal totalPorCobrar = 0m;
        foreach (int id in ids)
        {
            FolioDto? dto = await LoadFolioByIdAsync(conn, null, id, ct);
            if (dto is not null)
            {
                folios.Add(dto);
                totalPorCobrar += dto.SaldoPendiente;
            }
        }

        return new PendientesCobroResponse(folios.Count(f => f.SaldoPendiente > 0m), totalPorCobrar, folios);
    }

    public async Task<IReadOnlyList<FolioDto>> GetPendientesValidacionAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id]
            FROM [pos].[Folios]
            WHERE [Estado] = N'PendienteValidacionCaja'
            ORDER BY [FechaCreacion] DESC, [Id] DESC;
            """;

        var ids = new List<int>();
        await using (var cmd = new SqlCommand(sql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                ids.Add(r.GetInt32(0));
            }
        }

        var folios = new List<FolioDto>(ids.Count);
        foreach (int id in ids)
        {
            FolioDto? dto = await LoadFolioByIdAsync(conn, null, id, ct);
            if (dto is not null)
                folios.Add(dto);
        }

        return folios;
    }

    private static readonly HashSet<string> AllowedValidationRoles = new(StringComparer.OrdinalIgnoreCase)
    {
        "Cajera",
        "Administrador",
        "SuperAdmin"
    };

    private static async Task<(int UsuarioId, string Nombre, string Rol)> VerifyCashierPinAsync(
        SqlConnection conn,
        SqlTransaction tx,
        string? pin,
        CancellationToken ct)
    {
        string cleanPin = (pin ?? string.Empty).Trim();
        if (cleanPin.Length is < 6 or > 8 || !cleanPin.All(char.IsAsciiDigit))
            throw new UnauthorizedPinException("PIN inválido. Ingresa un PIN de 6 a 8 dígitos.");

        const string sql = """
            SELECT [Id], [Nombre], [Rol], [PinHash]
            FROM [admin].[Usuarios]
            WHERE [Activo] = 1 AND [PinHash] IS NOT NULL;
            """;

        var candidates = new List<(int Id, string Nombre, string Rol, string PinHash)>();
        await using (var cmd = new SqlCommand(sql, conn, tx))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                candidates.Add((r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3)));
            }
        }

        foreach (var c in candidates)
        {
            if (!PinHasher.VerifyPin(cleanPin, c.PinHash))
                continue;

            if (string.Equals(c.Rol, "TomaOrdenes", StringComparison.OrdinalIgnoreCase))
            {
                throw new UnauthorizedAccessException(
                    "El rol Toma de Órdenes no está autorizado para validar pagos en caja. Solicita el PIN de Cajera o Administrador.");
            }

            if (!AllowedValidationRoles.Contains(c.Rol))
            {
                throw new UnauthorizedAccessException(
                    "Tu rol no está autorizado para validar pagos en caja. Solicita el PIN de Cajera o Administrador.");
            }

            return (c.Id, c.Nombre, c.Rol);
        }

        throw new UnauthorizedPinException("PIN inválido.");
    }

    public async Task<FolioDto> ValidarPagoCajaAsync(
        int folioId,
        ValidarPagoCajaRequest req,
        int cajeraId,
        string usuario,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        try
        {
            (int authUserId, string authUserName, _) = await VerifyCashierPinAsync(conn, tx, req.Pin, ct);

            TurnoCajaDto? openTurno = await CajaService.GetOpenTurnoAsync(conn, tx, ct);
            if (openTurno is null)
                throw new TurnoNoAbiertoException();

            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException($"No existe el folio {folioId}.");

            if (!string.Equals(before.Estado, "PendienteValidacionCaja", StringComparison.OrdinalIgnoreCase))
                throw new FolioConcurrenciaException("Este folio ya fue validado o cambió de estado.");

            string rawMetodo = !string.IsNullOrWhiteSpace(req.MetodoPagoFinal)
                ? req.MetodoPagoFinal.Trim()
                : (before.MetodoPagoReportado ?? before.MetodoPago ?? "Efectivo");
            if (!ValidMetodosPago.Contains(rawMetodo))
                throw new ArgumentException("MetodoPagoFinal debe ser 'Efectivo', 'Transferencia' o 'Tarjeta'.");

            string metodoFinal = NormalizeMetodoPago(rawMetodo);
            bool isCash = string.Equals(metodoFinal, "Efectivo", StringComparison.OrdinalIgnoreCase);
            bool isTransfer = string.Equals(metodoFinal, "Transferencia", StringComparison.OrdinalIgnoreCase);

            decimal? efectivoRecibido = isCash && req.EfectivoRecibido is >= 0m
                ? Math.Round(req.EfectivoRecibido.Value, 2, MidpointRounding.AwayFromZero)
                : before.EfectivoRecibido;
            decimal? cambio = isCash && efectivoRecibido.HasValue
                ? (req.Cambio ?? Math.Max(0m, Math.Round(efectivoRecibido.Value - before.Subtotal, 2, MidpointRounding.AwayFromZero)))
                : (isCash ? before.Cambio : null);

            string? banco = isTransfer ? NormalizeBancoName(req.BancoTransferencia ?? before.BancoTransferencia) : null;
            string? referencia = isTransfer ? NullIfEmpty(req.ReferenciaTransferencia ?? before.ReferenciaTransferencia) : null;

            if (isTransfer && banco is not null)
                await EnsureBancoExistsAsync(conn, tx, banco, ct);

            const string updateSql = """
                UPDATE [pos].[Folios]
                SET [Estado] = N'Pagada',
                    [EstadoPago] = N'Pagado',
                    [ValidadoPorCaja] = 1,
                    [FechaValidacionCaja] = SYSUTCDATETIME(),
                    [UsuarioValidaCajaId] = @UsuarioValidaCajaId,
                    [MetodoPago] = @MetodoPago,
                    [FechaCierre] = ISNULL([FechaCierre], SYSDATETIME()),
                    [Anticipo] = [Subtotal],
                    [SaldoPendiente] = 0,
                    [EfectivoRecibido] = @EfectivoRecibido,
                    [Cambio] = @Cambio,
                    [BancoTransferencia] = @BancoTransferencia,
                    [ReferenciaTransferencia] = @ReferenciaTransferencia,
                    [TransferenciaVerificada] = 1
                WHERE [Id] = @Id AND [Estado] = N'PendienteValidacionCaja';
                """;

            await using (var updCmd = new SqlCommand(updateSql, conn, tx))
            {
                updCmd.Parameters.AddWithValue("@Id", folioId);
                updCmd.Parameters.AddWithValue("@UsuarioValidaCajaId", authUserId);
                updCmd.Parameters.AddWithValue("@MetodoPago", metodoFinal);
                updCmd.Parameters.AddWithValue("@EfectivoRecibido", (object?)efectivoRecibido ?? DBNull.Value);
                updCmd.Parameters.AddWithValue("@Cambio", (object?)cambio ?? DBNull.Value);
                updCmd.Parameters.AddWithValue("@BancoTransferencia", (object?)banco ?? DBNull.Value);
                updCmd.Parameters.AddWithValue("@ReferenciaTransferencia", (object?)referencia ?? DBNull.Value);
                int rows = await updCmd.ExecuteNonQueryAsync(ct);
                if (rows == 0)
                    throw new FolioConcurrenciaException("Este folio ya fue validado desde otra terminal.");
            }

            const string insertPagoSql = """
                INSERT INTO [pos].[FolioPagos]
                    ([FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioId], [UsuarioNombre], [Banco], [Referencia], [UsuarioRecibeId])
                VALUES
                    (@FolioId, @MetodoPago, @Monto, @MontoRecibido, @Cambio, 0, GETUTCDATE(), @UsuarioId, @UsuarioNombre, @Banco, @Referencia, @UsuarioRecibeId);
                """;

            await using (var pagoCmd = new SqlCommand(insertPagoSql, conn, tx))
            {
                pagoCmd.Parameters.AddWithValue("@FolioId", folioId);
                pagoCmd.Parameters.AddWithValue("@MetodoPago", metodoFinal);
                pagoCmd.Parameters.AddWithValue("@Monto", before.Subtotal);
                pagoCmd.Parameters.AddWithValue("@MontoRecibido", (object?)efectivoRecibido ?? DBNull.Value);
                pagoCmd.Parameters.AddWithValue("@Cambio", (object?)cambio ?? DBNull.Value);
                pagoCmd.Parameters.AddWithValue("@UsuarioId", authUserId);
                pagoCmd.Parameters.AddWithValue("@UsuarioNombre", authUserName);
                pagoCmd.Parameters.AddWithValue("@Banco", (object?)banco ?? DBNull.Value);
                pagoCmd.Parameters.AddWithValue("@Referencia", (object?)referencia ?? DBNull.Value);
                pagoCmd.Parameters.AddWithValue("@UsuarioRecibeId", authUserId);
                await pagoCmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto updated = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("No se pudo recargar el folio validado.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "VALIDACION_CAJA",
                valorAnterior: JsonSerializer.Serialize(before),
                valorNuevo: JsonSerializer.Serialize(updated),
                motivo: $"Pago confirmado en caja ({metodoFinal}) · Autorizado por {authUserName}",
                usuario: authUserName,
                ct);

            await tx.CommitAsync(ct);
            return updated;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<(IReadOnlyList<FolioDto> Folios, decimal TotalConfirmado, int AutorizadoPorUsuarioId, string AutorizadoPorNombre)> ValidarPagosCajaLoteAsync(
        ValidarPagoCajaLoteRequest req,
        CancellationToken ct = default)
    {
        if (req.Items is null || req.Items.Count == 0)
            throw new ArgumentException("Selecciona al menos un folio pendiente para validar.");

        var uniqueItems = req.Items
            .Where(i => i.FolioId > 0)
            .GroupBy(i => i.FolioId)
            .Select(g => g.First())
            .ToList();

        if (uniqueItems.Count == 0)
            throw new ArgumentException("No se enviaron folios válidos.");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        try
        {
            (int authUserId, string authUserName, _) = await VerifyCashierPinAsync(conn, tx, req.Pin, ct);

            TurnoCajaDto? openTurno = await CajaService.GetOpenTurnoAsync(conn, tx, ct);
            if (openTurno is null)
                throw new TurnoNoAbiertoException();

            var validated = new List<FolioDto>(uniqueItems.Count);
            decimal totalConfirmado = 0m;

            foreach (ValidarPagoCajaLoteItem item in uniqueItems)
            {
                FolioDto before = await LoadFolioByIdAsync(conn, tx, item.FolioId, ct)
                    ?? throw new KeyNotFoundException($"No existe el folio {item.FolioId}.");

                if (!string.Equals(before.Estado, "PendienteValidacionCaja", StringComparison.OrdinalIgnoreCase))
                    throw new FolioConcurrenciaException($"El folio #{before.NumeroFolioConsecutivo:D4} ya fue validado o cambió de estado.");

                string rawMetodo = !string.IsNullOrWhiteSpace(item.MetodoPago)
                    ? item.MetodoPago.Trim()
                    : (before.MetodoPagoReportado ?? before.MetodoPago ?? "Efectivo");
                if (!ValidMetodosPago.Contains(rawMetodo))
                    throw new ArgumentException($"Método inválido en folio #{before.NumeroFolioConsecutivo:D4}. Debe ser 'Efectivo', 'Transferencia' o 'Tarjeta'.");

                string metodoFinal = NormalizeMetodoPago(rawMetodo);
                bool isCash = string.Equals(metodoFinal, "Efectivo", StringComparison.OrdinalIgnoreCase);
                bool isTransfer = string.Equals(metodoFinal, "Transferencia", StringComparison.OrdinalIgnoreCase);

                decimal? efectivoRecibido = isCash ? before.EfectivoRecibido : null;
                decimal? cambio = isCash ? before.Cambio : null;
                string? banco = isTransfer ? NormalizeBancoName(before.BancoTransferencia) : null;
                string? referencia = isTransfer ? NullIfEmpty(before.ReferenciaTransferencia) : null;

                const string updateSql = """
                    UPDATE [pos].[Folios]
                    SET [Estado] = N'Pagada',
                        [EstadoPago] = N'Pagado',
                        [ValidadoPorCaja] = 1,
                        [FechaValidacionCaja] = SYSUTCDATETIME(),
                        [UsuarioValidaCajaId] = @UsuarioValidaCajaId,
                        [MetodoPago] = @MetodoPago,
                        [FechaCierre] = ISNULL([FechaCierre], SYSDATETIME()),
                        [Anticipo] = [Subtotal],
                        [SaldoPendiente] = 0,
                        [EfectivoRecibido] = @EfectivoRecibido,
                        [Cambio] = @Cambio,
                        [BancoTransferencia] = @BancoTransferencia,
                        [ReferenciaTransferencia] = @ReferenciaTransferencia,
                        [TransferenciaVerificada] = 1
                    WHERE [Id] = @Id AND [Estado] = N'PendienteValidacionCaja';
                    """;

                await using (var updCmd = new SqlCommand(updateSql, conn, tx))
                {
                    updCmd.Parameters.AddWithValue("@Id", item.FolioId);
                    updCmd.Parameters.AddWithValue("@UsuarioValidaCajaId", authUserId);
                    updCmd.Parameters.AddWithValue("@MetodoPago", metodoFinal);
                    updCmd.Parameters.AddWithValue("@EfectivoRecibido", (object?)efectivoRecibido ?? DBNull.Value);
                    updCmd.Parameters.AddWithValue("@Cambio", (object?)cambio ?? DBNull.Value);
                    updCmd.Parameters.AddWithValue("@BancoTransferencia", (object?)banco ?? DBNull.Value);
                    updCmd.Parameters.AddWithValue("@ReferenciaTransferencia", (object?)referencia ?? DBNull.Value);
                    int rows = await updCmd.ExecuteNonQueryAsync(ct);
                    if (rows == 0)
                        throw new FolioConcurrenciaException($"El folio #{before.NumeroFolioConsecutivo:D4} ya fue validado desde otra terminal.");
                }

                const string insertPagoSql = """
                    INSERT INTO [pos].[FolioPagos]
                        ([FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioId], [UsuarioNombre], [Banco], [Referencia], [UsuarioRecibeId])
                    VALUES
                        (@FolioId, @MetodoPago, @Monto, @MontoRecibido, @Cambio, 0, GETUTCDATE(), @UsuarioId, @UsuarioNombre, @Banco, @Referencia, @UsuarioRecibeId);
                    """;

                await using (var pagoCmd = new SqlCommand(insertPagoSql, conn, tx))
                {
                    pagoCmd.Parameters.AddWithValue("@FolioId", item.FolioId);
                    pagoCmd.Parameters.AddWithValue("@MetodoPago", metodoFinal);
                    pagoCmd.Parameters.AddWithValue("@Monto", before.Subtotal);
                    pagoCmd.Parameters.AddWithValue("@MontoRecibido", (object?)efectivoRecibido ?? DBNull.Value);
                    pagoCmd.Parameters.AddWithValue("@Cambio", (object?)cambio ?? DBNull.Value);
                    pagoCmd.Parameters.AddWithValue("@UsuarioId", authUserId);
                    pagoCmd.Parameters.AddWithValue("@UsuarioNombre", authUserName);
                    pagoCmd.Parameters.AddWithValue("@Banco", (object?)banco ?? DBNull.Value);
                    pagoCmd.Parameters.AddWithValue("@Referencia", (object?)referencia ?? DBNull.Value);
                    pagoCmd.Parameters.AddWithValue("@UsuarioRecibeId", authUserId);
                    await pagoCmd.ExecuteNonQueryAsync(ct);
                }

                FolioDto updated = await LoadFolioByIdAsync(conn, tx, item.FolioId, ct)
                    ?? throw new InvalidOperationException("No se pudo recargar el folio validado.");

                await InsertAuditoriaAsync(
                    conn,
                    tx,
                    item.FolioId,
                    "VALIDACION_CAJA_LOTE",
                    valorAnterior: JsonSerializer.Serialize(before),
                    valorNuevo: JsonSerializer.Serialize(updated),
                    motivo: $"Pago confirmado en lote ({metodoFinal}) · Autorizado por {authUserName}",
                    usuario: authUserName,
                    ct);

                validated.Add(updated);
                totalConfirmado += updated.Subtotal;
            }

            await tx.CommitAsync(ct);
            return (validated, Math.Round(totalConfirmado, 2, MidpointRounding.AwayFromZero), authUserId, authUserName);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<IReadOnlyList<FolioDto>> GetMesasAbiertasAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id]
            FROM [pos].[Folios]
            WHERE [EstadoPago] = N'AbiertaMesa'
              AND [Estado] <> N'Cancelada'
            ORDER BY [FechaCreacion] ASC, [Id] ASC;
            """;

        var ids = new List<int>();
        await using (var cmd = new SqlCommand(sql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct)) ids.Add(r.GetInt32(0));
        }

        var mesas = new List<FolioDto>(ids.Count);
        foreach (int id in ids)
        {
            FolioDto? dto = await LoadFolioByIdAsync(conn, null, id, ct);
            if (dto is not null) mesas.Add(dto);
        }
        return mesas;
    }

    public async Task<FolioDto?> GetFolioByNumeroAsync(int numeroFolio, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = "SELECT TOP 1 [Id] FROM [pos].[Folios] WHERE [NumeroFolioConsecutivo] = @Num ORDER BY [Id] DESC;";
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Num", numeroFolio);
        object? obj = await cmd.ExecuteScalarAsync(ct);
        if (obj is null || obj == DBNull.Value) return null;

        return await LoadFolioByIdAsync(conn, null, Convert.ToInt32(obj), ct);
    }

    public async Task<ConfirmarEntregaResponse> ConfirmarEntregaPorNumeroAsync(
        int numeroFolio,
        int usuarioId,
        string usuarioNombre,
        string? pin = null,
        CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        try
        {
            (int authUserId, string authUserName, _) = await VerifyCashierPinAsync(conn, tx, pin, ct);

            const string findSql = "SELECT TOP 1 [Id] FROM [pos].[Folios] WITH (UPDLOCK, HOLDLOCK) WHERE [NumeroFolioConsecutivo] = @Num ORDER BY [Id] DESC;";
            int folioId;
            await using (var cmd = new SqlCommand(findSql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Num", numeroFolio);
                object? obj = await cmd.ExecuteScalarAsync(ct);
                if (obj is null || obj == DBNull.Value)
                    throw new KeyNotFoundException($"No existe el Folio #{numeroFolio}.");
                folioId = Convert.ToInt32(obj);
            }

            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException($"No existe el Folio #{numeroFolio}.");

            if (string.Equals(before.Estado, "Cancelada", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException($"El Folio #{numeroFolio} se encuentra CANCELADO y no puede entregarse.");

            if (before.Entregado)
            {
                string prevDt = before.FechaHoraConfirmacionEntrega?.ToString("dd/MM/yyyy HH:mm") ?? "fecha previa";
                await tx.CommitAsync(ct);
                return new ConfirmarEntregaResponse(
                    before,
                    true,
                    $"Folio #{numeroFolio} ya había sido entregado el {prevDt} hrs.");
            }

            const string updateSql = """
                UPDATE [pos].[Folios]
                SET [Entregado] = 1,
                    [FechaHoraConfirmacionEntrega] = SYSDATETIME(),
                    [EntregadoPorUsuarioId] = @Uid,
                    [EntregadoPorNombre] = @UNom
                WHERE [Id] = @Id;
                """;

            await using (var cmd = new SqlCommand(updateSql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Uid", authUserId);
                cmd.Parameters.AddWithValue("@UNom", authUserName);
                cmd.Parameters.AddWithValue("@Id", folioId);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio entregado.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "ENTREGA",
                JsonSerializer.Serialize(new { before.Entregado, before.FechaHoraConfirmacionEntrega }),
                JsonSerializer.Serialize(new { after.Entregado, after.FechaHoraConfirmacionEntrega, after.EntregadoPorNombre }),
                $"Entrega confirmada · Autorizado por {authUserName}",
                authUserName,
                ct);

            await tx.CommitAsync(ct);

            string dtLabel = after.FechaHoraConfirmacionEntrega?.ToString("dd/MM/yyyy 'a las' HH:mm 'hrs'") ?? "ahora";
            return new ConfirmarEntregaResponse(
                after,
                false,
                $"Entrega confirmada — Folio #{numeroFolio} entregado el {dtLabel} ({authUserName})");
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<FolioDto> AgregarPartidasMesaAsync(
        int folioId,
        IReadOnlyList<FolioDetalleInput> detalles,
        string usuario,
        CancellationToken ct = default)
    {
        if (detalles is null || detalles.Count == 0)
            throw new ArgumentException("Agrega al menos un producto para la mesa.");

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        try
        {
            FolioDto? existing = await LoadFolioByIdAsync(conn, tx, folioId, ct);
            if (existing is null)
                throw new KeyNotFoundException("Mesa/Folio no encontrado.");
            if (!string.Equals(existing.EstadoPago, "AbiertaMesa", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Solo se pueden agregar productos a mesas con cuenta abierta.");

            await InsertDetallesAsync(conn, tx, folioId, detalles, ct);

            const string recalcSql = """
                UPDATE [pos].[Folios]
                SET [Subtotal] = (SELECT ISNULL(SUM([Importe]), 0) FROM [pos].[FolioDetalles] WHERE [FolioId] = @FolioId),
                    [SaldoPendiente] = (SELECT ISNULL(SUM([Importe]), 0) FROM [pos].[FolioDetalles] WHERE [FolioId] = @FolioId) - [Anticipo]
                WHERE [Id] = @FolioId;
                """;
            await using (var rCmd = new SqlCommand(recalcSql, conn, tx))
            {
                rCmd.Parameters.AddWithValue("@FolioId", folioId);
                await rCmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto updated = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("No se pudo recargar la mesa.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "AGREGAR_MESA",
                valorAnterior: JsonSerializer.Serialize(existing),
                valorNuevo: JsonSerializer.Serialize(updated),
                motivo: $"Productos agregados a Mesa #{existing.NumeroMesa}",
                usuario: usuario,
                ct);

            await tx.CommitAsync(ct);
            return updated;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<IReadOnlyList<AuditoriaFolioDto>> GetAuditoriaByFolioIdAsync(int folioId, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id], [FolioId], [Accion], [ValorAnterior], [ValorNuevo], [Motivo], [Usuario], [FechaHora]
            FROM [pos].[AuditoriaFolios]
            WHERE [FolioId] = @FolioId
            ORDER BY [FechaHora] DESC, [Id] DESC;
            """;

        var list = new List<AuditoriaFolioDto>();
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@FolioId", folioId);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new AuditoriaFolioDto(
                r.GetInt32(0),
                r.GetInt32(1),
                r.GetString(2),
                r.IsDBNull(3) ? null : r.GetString(3),
                r.IsDBNull(4) ? null : r.GetString(4),
                r.IsDBNull(5) ? null : r.GetString(5),
                r.GetString(6),
                r.GetDateTime(7)));
        }

        return list;
    }

    private static async Task<FolioDto?> FindByClienteUuidAsync(SqlConnection conn, SqlTransaction tx, string clienteUuid, CancellationToken ct)
    {
        const string sql = "SELECT [Id] FROM [pos].[Folios] WHERE [ClienteUuid] = @ClienteUuid;";
        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@ClienteUuid", clienteUuid);
        object? idObj = await cmd.ExecuteScalarAsync(ct);
        if (idObj is null || idObj == DBNull.Value) return null;
        return await LoadFolioByIdAsync(conn, tx, Convert.ToInt32(idObj), ct);
    }

    private static decimal ResolveLineImporte(FolioDetalleInput line)
    {
        decimal calc = Math.Round(line.Cantidad * line.PrecioUnitario, 2, MidpointRounding.AwayFromZero);
        if (line.ImporteExacto is > 0m)
        {
            decimal exact = Math.Round(line.ImporteExacto.Value, 2, MidpointRounding.AwayFromZero);
            decimal maxTol = Math.Max(1.00m, Math.Ceiling(line.PrecioUnitario / 1000m));
            if (Math.Abs(exact - calc) <= maxTol)
            {
                return exact;
            }
            throw new ArgumentException($"ImporteExacto (${exact:0.00}) excede el margen de redondeo (±${maxTol:0.00}).");
        }
        return calc;
    }

    private static async Task InsertDetallesAsync(
        SqlConnection conn,
        SqlTransaction tx,
        int folioId,
        IReadOnlyList<FolioDetalleInput> lines,
        CancellationToken ct)
    {
        const string sql = """
            INSERT INTO [pos].[FolioDetalles] ([FolioId], [ProductoId], [DescripcionLibre], [Cantidad], [PrecioUnitario], [Importe], [ImporteExacto])
            VALUES (@FolioId, @ProductoId, @DescripcionLibre, @Cantidad, @PrecioUnitario, @Importe, @ImporteExacto);
            """;

        foreach (FolioDetalleInput line in lines)
        {
            decimal importe = ResolveLineImporte(line);
            decimal? importeExacto = line.ImporteExacto is > 0m
                ? Math.Round(line.ImporteExacto.Value, 2, MidpointRounding.AwayFromZero)
                : null;
            await using var cmd = new SqlCommand(sql, conn, tx);
            cmd.Parameters.AddWithValue("@FolioId", folioId);
            cmd.Parameters.AddWithValue("@ProductoId", (object?)line.ProductoId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@DescripcionLibre", (object?)NullIfEmpty(line.DescripcionLibre) ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Cantidad", line.Cantidad);
            cmd.Parameters.AddWithValue("@PrecioUnitario", line.PrecioUnitario);
            cmd.Parameters.AddWithValue("@Importe", importe);
            cmd.Parameters.AddWithValue("@ImporteExacto", (object?)importeExacto ?? DBNull.Value);
            await cmd.ExecuteNonQueryAsync(ct);
        }
    }

    public async Task<FolioDto> VerifyTransferAsync(int folioId, string usuario, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);

        try
        {
            FolioDto before = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new KeyNotFoundException("Folio no encontrado.");

            const string sql = "UPDATE [pos].[Folios] SET [TransferenciaVerificada] = 1 WHERE [Id] = @Id;";
            await using (var cmd = new SqlCommand(sql, conn, tx))
            {
                cmd.Parameters.AddWithValue("@Id", folioId);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            FolioDto after = await LoadFolioByIdAsync(conn, tx, folioId, ct)
                ?? throw new InvalidOperationException("Error al recargar folio.");

            await InsertAuditoriaAsync(
                conn,
                tx,
                folioId,
                "VERIFICACION_TRANSFERENCIA",
                JsonSerializer.Serialize(new { before.TransferenciaVerificada }),
                JsonSerializer.Serialize(new { after.TransferenciaVerificada }),
                "Transferencia confirmada en cuenta",
                usuario,
                ct);

            await tx.CommitAsync(ct);
            return after;
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static async Task<FolioDto?> LoadFolioByIdAsync(SqlConnection conn, SqlTransaction? tx, int folioId, CancellationToken ct)
    {
        const string headSql = """
            SELECT f.[Id], f.[NumeroFolioConsecutivo], f.[ClienteUuid], f.[TipoCanal], f.[Estado],
                   [Subtotal], [Anticipo], [SaldoPendiente], [MetodoPago],
                   [FechaCreacion], [FechaCierre], [CajeraId],
                   [ClienteId], [ClienteNombre], [ClienteTelefono], [ClienteDireccion],
                   [BancoTransferencia], [ReferenciaTransferencia], [TitularTransferencia], [TransferenciaVerificada],
                   [EstadoPago], [FechaLiquidacion], [MetodoPagoLiquidacion],
                   [BancoLiquidacion], [ReferenciaLiquidacion], [UsuarioLiquidacion],
                   [EfectivoRecibido], [Cambio], [ClientRequestId], [Notas],
                   [CasoOperativo], [OrigenPedido], [EsProgramado], [FechaHoraEntrega], [NumeroMesa],
                   [PagoConEfectivo], [VueltoDomicilio], [RequiereFactura], [CondicionPago],
                   [DetallesPastelJson], [AutorizadoPorUsuarioId], [AutorizadoPorNombre],
                   [TomadoPorUsuarioId], [TomadoPorNombre], [Entregado],
                   f.[FechaHoraConfirmacionEntrega], f.[EntregadoPorUsuarioId], f.[EntregadoPorNombre],
                   f.[RowVersion], f.[NombreClienteOrden], f.[UsuarioVendedorId],
                   ISNULL(uv.[Nombre], N'Cajera') AS VendedorNombre,
                   ISNULL(f.[ValidadoPorCaja], 1) AS ValidadoPorCaja,
                   f.[MetodoPagoReportado],
                   f.[FolioOrigenId],
                   f.[FolioReemplazoId],
                   f.[MotivoEdicion],
                   ue.[Nombre] AS UsuarioEditaNombre,
                   f.[FechaEdicion],
                   f.[TelefonoClienteOrden]
            FROM [pos].[Folios] f
            LEFT JOIN [admin].[Usuarios] uv ON uv.[Id] = ISNULL(f.[UsuarioVendedorId], f.[CajeraId])
            LEFT JOIN [admin].[Usuarios] ue ON ue.[Id] = f.[UsuarioEditaId]
            WHERE f.[Id] = @Id;
            """;

        FolioDto? head = null;
        await using (var cmd = new SqlCommand(headSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("@Id", folioId);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return null;

            head = new FolioDto(
                r.GetInt32(0),
                r.GetInt32(1),
                r.IsDBNull(2) ? null : r.GetString(2),
                r.GetString(3),
                r.GetString(4),
                r.GetDecimal(5),
                r.GetDecimal(6),
                r.GetDecimal(7),
                r.IsDBNull(8) ? null : r.GetString(8),
                r.GetDateTime(9),
                r.IsDBNull(10) ? null : r.GetDateTime(10),
                r.GetInt32(11),
                r.IsDBNull(12) ? null : r.GetInt32(12),
                r.IsDBNull(13) ? null : r.GetString(13),
                r.IsDBNull(14) ? null : r.GetString(14),
                r.IsDBNull(15) ? null : r.GetString(15),
                Array.Empty<FolioDetalleDto>(),
                r.IsDBNull(16) ? null : r.GetString(16),
                r.IsDBNull(17) ? null : r.GetString(17),
                r.IsDBNull(18) ? null : r.GetString(18),
                r.IsDBNull(19) || r.GetBoolean(19),
                r.IsDBNull(20) ? "Pagado" : r.GetString(20),
                r.IsDBNull(21) ? null : r.GetDateTime(21),
                r.IsDBNull(22) ? null : r.GetString(22),
                r.IsDBNull(23) ? null : r.GetString(23),
                r.IsDBNull(24) ? null : r.GetString(24),
                r.IsDBNull(25) ? null : r.GetString(25),
                r.IsDBNull(26) ? null : r.GetDecimal(26),
                r.IsDBNull(27) ? null : r.GetDecimal(27),
                r.IsDBNull(28) ? null : r.GetString(28),
                r.IsDBNull(29) ? null : r.GetString(29),
                r.IsDBNull(30) ? "Mostrador" : r.GetString(30),
                r.IsDBNull(31) ? "Mostrador" : r.GetString(31),
                !r.IsDBNull(32) && r.GetBoolean(32),
                r.IsDBNull(33) ? null : r.GetDateTime(33),
                r.IsDBNull(34) ? null : r.GetString(34),
                r.IsDBNull(35) ? null : r.GetDecimal(35),
                r.IsDBNull(36) ? null : r.GetDecimal(36),
                !r.IsDBNull(37) && r.GetBoolean(37),
                r.IsDBNull(38) ? null : r.GetString(38),
                r.IsDBNull(39) ? null : r.GetString(39),
                r.IsDBNull(40) ? null : r.GetInt32(40),
                r.IsDBNull(41) ? null : r.GetString(41),
                r.IsDBNull(42) ? null : r.GetInt32(42),
                r.IsDBNull(43) ? null : r.GetString(43),
                !r.IsDBNull(44) && r.GetBoolean(44),
                r.IsDBNull(45) ? null : r.GetDateTime(45),
                r.IsDBNull(46) ? null : r.GetInt32(46),
                r.IsDBNull(47) ? null : r.GetString(47),
                RowVersion: r.IsDBNull(48) ? null : Convert.ToBase64String((byte[])r[48]),
                NombreClienteOrden: r.IsDBNull(49) ? null : r.GetString(49),
                UsuarioVendedorId: r.IsDBNull(50) ? null : r.GetInt32(50),
                VendedorNombre: r.IsDBNull(51) ? null : r.GetString(51),
                ValidadoPorCaja: r.IsDBNull(52) || r.GetBoolean(52),
                MetodoPagoReportado: r.IsDBNull(53) ? null : r.GetString(53),
                FolioOrigenId: r.IsDBNull(54) ? null : r.GetInt32(54),
                FolioReemplazoId: r.IsDBNull(55) ? null : r.GetInt32(55),
                MotivoEdicion: r.IsDBNull(56) ? null : r.GetString(56),
                UsuarioEditaNombre: r.IsDBNull(57) ? null : r.GetString(57),
                FechaEdicion: r.IsDBNull(58) ? null : r.GetDateTime(58),
                TelefonoClienteOrden: r.FieldCount > 59 && !r.IsDBNull(59) ? r.GetString(59) : null);
        }

        const string detSql = """
            SELECT d.[Id], d.[FolioId], d.[ProductoId], p.[Nombre], c.[DestinoImpresion],
                   d.[DescripcionLibre], d.[Cantidad], d.[PrecioUnitario], d.[Importe], d.[ImporteExacto]
            FROM [pos].[FolioDetalles] d
            LEFT JOIN [pos].[Productos] p ON p.[Id] = d.[ProductoId]
            LEFT JOIN [pos].[Categorias] c ON c.[Id] = p.[CategoriaId]
            WHERE d.[FolioId] = @FolioId
            ORDER BY d.[Id];
            """;

        var detalles = new List<FolioDetalleDto>();
        await using (var cmd = new SqlCommand(detSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("@FolioId", folioId);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                detalles.Add(new FolioDetalleDto(
                    r.GetInt32(0),
                    r.GetInt32(1),
                    r.IsDBNull(2) ? null : r.GetInt32(2),
                    r.IsDBNull(3) ? null : r.GetString(3),
                    r.IsDBNull(4) ? "Cocina" : r.GetString(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.GetDecimal(6),
                    r.GetDecimal(7),
                    r.GetDecimal(8),
                    r.IsDBNull(9) ? null : r.GetDecimal(9)));
            }
        }

        const string pagosSql = """
            SELECT [FolioPagoId], [FolioId], [MetodoPago], [Monto], [MontoRecibido], [Cambio], [EsAnticipo], [FechaPago], [UsuarioNombre]
            FROM [pos].[FolioPagos]
            WHERE [FolioId] = @FolioId
            ORDER BY [FolioPagoId];
            """;

        var pagos = new List<FolioPagoDto>();
        await using (var pCmd = new SqlCommand(pagosSql, conn, tx))
        {
            pCmd.Parameters.AddWithValue("@FolioId", folioId);
            await using SqlDataReader pr = await pCmd.ExecuteReaderAsync(ct);
            while (await pr.ReadAsync(ct))
            {
                pagos.Add(new FolioPagoDto(
                    pr.GetInt32(0),
                    pr.GetInt32(1),
                    pr.GetString(2),
                    pr.GetDecimal(3),
                    pr.IsDBNull(4) ? null : pr.GetDecimal(4),
                    pr.IsDBNull(5) ? null : pr.GetDecimal(5),
                    pr.GetBoolean(6),
                    pr.GetDateTime(7),
                    pr.IsDBNull(8) ? null : pr.GetString(8)));
            }
        }

        return head with { Detalles = detalles, Pagos = pagos };
    }

    private static async Task InsertAuditoriaAsync(
        SqlConnection conn,
        SqlTransaction tx,
        int folioId,
        string accion,
        string? valorAnterior,
        string? valorNuevo,
        string? motivo,
        string usuario,
        CancellationToken ct)
    {
        const string sql = """
            INSERT INTO [pos].[AuditoriaFolios] ([FolioId], [Accion], [ValorAnterior], [ValorNuevo], [Motivo], [Usuario])
            VALUES (@FolioId, @Accion, @ValorAnterior, @ValorNuevo, @Motivo, @Usuario);
            """;

        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@FolioId", folioId);
        cmd.Parameters.AddWithValue("@Accion", accion);
        cmd.Parameters.AddWithValue("@ValorAnterior", (object?)valorAnterior ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@ValorNuevo", (object?)valorNuevo ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@Motivo", (object?)motivo ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@Usuario", usuario);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static string DetermineInitialEstado(string tipoCanal, decimal saldoPendiente)
    {
        if (tipoCanal is "Domicilio" or "Para Llevar")
            return saldoPendiente > 0 ? "EnRuta" : "Pagada";

        return saldoPendiente == 0 ? "Pagada" : "Abierta";
    }

    private static string NormalizeCanal(string raw)
    {
        if (string.Equals(raw, "Mesa", StringComparison.OrdinalIgnoreCase)) return "Mesa";
        if (string.Equals(raw, "Para Llevar", StringComparison.OrdinalIgnoreCase)) return "Para Llevar";
        if (string.Equals(raw, "Domicilio", StringComparison.OrdinalIgnoreCase)) return "Domicilio";
        return "Mostrador";
    }

    private static string NormalizeMetodoPago(string raw)
    {
        if (string.Equals(raw, "Transferencia", StringComparison.OrdinalIgnoreCase)) return "Transferencia";
        if (string.Equals(raw, "Tarjeta", StringComparison.OrdinalIgnoreCase)) return "Tarjeta";
        return "Efectivo";
    }

    private static string? NullIfEmpty(string? s)
    {
        string trimmed = s?.Trim() ?? string.Empty;
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    public async Task<IReadOnlyList<BancoDto>> GetBancosActivosAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id], [Nombre], [Orden]
            FROM [pos].[Bancos]
            WHERE [Activo] = 1
            ORDER BY [Orden] ASC, [Id] ASC;
            """;

        var bancos = new List<BancoDto>();
        await using var cmd = new SqlCommand(sql, conn);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            bancos.Add(new BancoDto(r.GetInt32(0), r.GetString(1), r.GetInt32(2)));
        }

        return bancos;
    }

    private static readonly HashSet<string> KnownBankAcronyms = new(StringComparer.OrdinalIgnoreCase)
    {
        "HSBC", "BBVA", "STP", "BANCOPPEL"
    };

    private static string? NormalizeBancoName(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        string collapsed = string.Join(' ', raw.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries));
        if (string.IsNullOrEmpty(collapsed) || string.Equals(collapsed, "Otro", StringComparison.OrdinalIgnoreCase))
            return null;

        string[] words = collapsed.Split(' ');
        for (int i = 0; i < words.Length; i++)
        {
            string w = words[i];
            if (KnownBankAcronyms.Contains(w))
            {
                words[i] = w.ToUpperInvariant();
            }
            else if (w.Length == 1)
            {
                words[i] = w.ToUpperInvariant();
            }
            else
            {
                words[i] = char.ToUpperInvariant(w[0]) + w[1..].ToLowerInvariant();
            }
        }

        string normalized = string.Join(' ', words);
        return normalized.Length > 80 ? normalized[..80] : normalized;
    }

    private static async Task EnsureBancoExistsAsync(SqlConnection conn, SqlTransaction? tx, string? rawBanco, CancellationToken ct)
    {
        string? nombre = NormalizeBancoName(rawBanco);
        if (nombre is null)
            return;

        const string sql = """
            IF NOT EXISTS (SELECT 1 FROM [pos].[Bancos] WHERE UPPER([Nombre]) = UPPER(@Nombre))
            BEGIN
                INSERT INTO [pos].[Bancos] ([Nombre], [Orden], [Activo])
                VALUES (@Nombre, 50, 1);
            END
            """;

        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@Nombre", nombre);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static async Task<FolioDto?> FindByClientRequestIdAsync(SqlConnection conn, SqlTransaction tx, string clientRequestId, CancellationToken ct)
    {
        const string sql = "SELECT [Id] FROM [pos].[Folios] WHERE [ClientRequestId] = @ReqId OR [ClienteUuid] = @ReqId;";
        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@ReqId", clientRequestId);
        object? idObj = await cmd.ExecuteScalarAsync(ct);
        if (idObj is null || idObj == DBNull.Value) return null;
        return await LoadFolioByIdAsync(conn, tx, Convert.ToInt32(idObj), ct);
    }

    public async Task<ReconcileMirrorResponse> ReconcileMirrorAsync(
        ReconcileMirrorRequest req,
        int defaultCajeraId,
        string defaultUsuario,
        CancellationToken ct = default)
    {
        IReadOnlyList<ReconcileMirrorFolioInput> items = req.Folios ?? Array.Empty<ReconcileMirrorFolioInput>();
        if (items.Count == 0)
            return new ReconcileMirrorResponse(0, 0, 0, Array.Empty<FolioDto>());

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        int yaExistentes = 0;
        var recuperados = new List<FolioDto>();

        try
        {
            foreach (ReconcileMirrorFolioInput item in items)
            {
                string? reqId = NullIfEmpty(item.ClientRequestId);
                if (reqId is null || item.Detalles is null || item.Detalles.Count == 0)
                    continue;

                FolioDto? existing = await FindByClientRequestIdAsync(conn, tx, reqId, ct);
                if (existing is not null)
                {
                    yaExistentes++;
                    continue;
                }

                decimal subtotal = Math.Round(
                    item.Detalles.Sum(d => Math.Round(d.Cantidad * d.PrecioUnitario, 2, MidpointRounding.AwayFromZero)),
                    2,
                    MidpointRounding.AwayFromZero);
                if (subtotal <= 0m && item.Subtotal > 0m)
                    subtotal = Math.Round(item.Subtotal, 2, MidpointRounding.AwayFromZero);

                decimal anticipo = Math.Clamp(Math.Round(item.Anticipo, 2, MidpointRounding.AwayFromZero), 0m, subtotal);
                bool hasPartial = anticipo > 0m && anticipo < subtotal;
                decimal anticipoFinal = hasPartial ? anticipo : subtotal;
                decimal saldoPendiente = hasPartial ? subtotal - anticipo : 0m;
                string estadoPago = hasPartial ? "Anticipo" : "Pagado";
                string tipoCanal = NormalizeCanal(item.Canal ?? "Mostrador");
                string estado = DetermineInitialEstado(tipoCanal, saldoPendiente);
                string? metodoPago = anticipoFinal > 0 || estado == "Pagada"
                    ? NormalizeMetodoPago(item.MetodoPago ?? "Efectivo")
                    : null;

                bool isTransfer = string.Equals(metodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase);
                string? normalizedBanco = isTransfer ? NormalizeBancoName(item.Banco) : null;
                if (isTransfer && normalizedBanco is not null)
                {
                    await EnsureBancoExistsAsync(conn, tx, normalizedBanco, ct);
                }

                int cajeraId = defaultCajeraId;
                string? cajeraNombre = NullIfEmpty(item.Cajera);
                if (cajeraNombre is not null)
                {
                    await using var uCmd = new SqlCommand("SELECT TOP 1 [Id] FROM [pos].[Usuarios] WHERE [Nombre] = @Nombre;", conn, tx);
                    uCmd.Parameters.AddWithValue("@Nombre", cajeraNombre);
                    object? uid = await uCmd.ExecuteScalarAsync(ct);
                    if (uid is not null && uid != DBNull.Value)
                        cajeraId = Convert.ToInt32(uid);
                }

                const string nextSeqSql = "SELECT NEXT VALUE FOR [pos].[SeqNumeroFolioConsecutivo];";
                int nextConsecutivo;
                await using (var seqCmd = new SqlCommand(nextSeqSql, conn, tx))
                {
                    nextConsecutivo = Convert.ToInt32(await seqCmd.ExecuteScalarAsync(ct));
                }

                string notasBase = NullIfEmpty(item.Notas) ?? string.Empty;
                const string tag = "[Recuperado de espejo local tras failover]";
                string notasFinal = string.IsNullOrEmpty(notasBase) ? tag : $"{notasBase} | {tag}";
                if (notasFinal.Length > 500) notasFinal = notasFinal[..500];

                DateTime fechaCreacion = item.FechaCreacionLocal ?? DateTime.Now;

                const string insertSql = """
                    INSERT INTO [pos].[Folios] (
                        [NumeroFolioConsecutivo], [ClienteUuid], [ClientRequestId], [TipoCanal], [Estado],
                        [Subtotal], [Anticipo], [SaldoPendiente], [EstadoPago], [MetodoPago],
                        [FechaCreacion], [FechaCierre], [CajeraId],
                        [ClienteNombre], [ClienteTelefono], [ClienteDireccion],
                        [BancoTransferencia], [TransferenciaVerificada],
                        [EfectivoRecibido], [Cambio], [Notas]
                    )
                    OUTPUT INSERTED.[Id]
                    VALUES (
                        @NumeroFolioConsecutivo, @ClientRequestId, @ClientRequestId, @TipoCanal, @Estado,
                        @Subtotal, @Anticipo, @SaldoPendiente, @EstadoPago, @MetodoPago,
                        @FechaCreacion, CASE WHEN @Estado = N'Pagada' THEN @FechaCreacion ELSE NULL END, @CajeraId,
                        @ClienteNombre, @ClienteTelefono, @ClienteDireccion,
                        @BancoTransferencia, 1,
                        @EfectivoRecibido, @Cambio, @Notas
                    );
                    """;

                int folioId;
                await using (var cmd = new SqlCommand(insertSql, conn, tx))
                {
                    cmd.Parameters.AddWithValue("@NumeroFolioConsecutivo", nextConsecutivo);
                    cmd.Parameters.AddWithValue("@ClientRequestId", reqId);
                    cmd.Parameters.AddWithValue("@TipoCanal", tipoCanal);
                    cmd.Parameters.AddWithValue("@Estado", estado);
                    cmd.Parameters.AddWithValue("@Subtotal", subtotal);
                    cmd.Parameters.AddWithValue("@Anticipo", anticipoFinal);
                    cmd.Parameters.AddWithValue("@SaldoPendiente", saldoPendiente);
                    cmd.Parameters.AddWithValue("@EstadoPago", estadoPago);
                    cmd.Parameters.AddWithValue("@MetodoPago", (object?)metodoPago ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@FechaCreacion", fechaCreacion);
                    cmd.Parameters.AddWithValue("@CajeraId", cajeraId);
                    cmd.Parameters.AddWithValue("@ClienteNombre", (object?)NullIfEmpty(item.ClienteNombre) ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@ClienteTelefono", (object?)NullIfEmpty(item.ClienteTelefono) ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@ClienteDireccion", (object?)NullIfEmpty(item.ClienteDireccion) ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@BancoTransferencia", (object?)normalizedBanco ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@EfectivoRecibido", (object?)item.EfectivoRecibido ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@Cambio", (object?)item.Cambio ?? DBNull.Value);
                    cmd.Parameters.AddWithValue("@Notas", notasFinal);
                    folioId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
                }

                var detalleInputs = item.Detalles
                    .Select(d => new FolioDetalleInput(
                        d.ProductoId,
                        NullIfEmpty(d.DescripcionLibre) ?? NullIfEmpty(d.ProductoNombre),
                        d.Cantidad,
                        d.PrecioUnitario))
                    .ToList();
                await InsertDetallesAsync(conn, tx, folioId, detalleInputs, ct);

                FolioDto? created = await LoadFolioByIdAsync(conn, tx, folioId, ct);
                if (created is not null)
                {
                    recuperados.Add(created);
                    await InsertAuditoriaAsync(
                        conn,
                        tx,
                        folioId,
                        "RECONCILIACION_ESPEJO",
                        valorAnterior: null,
                        valorNuevo: JsonSerializer.Serialize(created),
                        motivo: tag,
                        usuario: defaultUsuario,
                        ct);
                }
            }

            await tx.CommitAsync(ct);
            return new ReconcileMirrorResponse(items.Count, yaExistentes, recuperados.Count, recuperados);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static string? TruncateOptional(string? value, int maxLen)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        string trimmed = value.Trim();
        return trimmed.Length <= maxLen ? trimmed : trimmed[..maxLen];
    }

    public async Task<PosSugerenciasTextoResponse> GetSugerenciasTextoAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        async Task<List<string>> QueryListAsync(string sql, int maxItems)
        {
            var items = new List<string>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                if (r.IsDBNull(0)) continue;
                string raw = r.GetString(0).Trim();
                if (raw.Length < 3) continue;
                if (seen.Add(raw))
                {
                    items.Add(raw);
                    if (items.Count >= maxItems) break;
                }
            }
            return items;
        }

        const string clientesSql = """
            SELECT TOP 25 [Nombre]
            FROM (
                SELECT LTRIM(RTRIM([Nombre])) AS [Nombre]
                FROM [pos].[Clientes]
                WHERE [Activo] = 1 AND LEN(LTRIM(RTRIM(ISNULL([Nombre], N'')))) >= 3
                UNION ALL
                SELECT LTRIM(RTRIM([NombreClienteOrden])) AS [Nombre]
                FROM [pos].[Folios]
                WHERE LEN(LTRIM(RTRIM(ISNULL([NombreClienteOrden], N'')))) >= 3
            ) src
            GROUP BY [Nombre]
            ORDER BY COUNT(*) DESC, [Nombre] ASC;
            """;

        const string notasRawSql = """
            SELECT TOP 40 LTRIM(RTRIM(SUBSTRING([DescripcionLibre], CHARINDEX(N'Nota:', [DescripcionLibre]) + 5, 500))) AS [NotaTexto]
            FROM [pos].[FolioDetalles]
            WHERE [DescripcionLibre] LIKE N'%Nota:%'
            GROUP BY LTRIM(RTRIM(SUBSTRING([DescripcionLibre], CHARINDEX(N'Nota:', [DescripcionLibre]) + 5, 500)))
            ORDER BY COUNT(*) DESC;
            """;

        const string motivosCajaSql = """
            SELECT TOP 15 LTRIM(RTRIM([Motivo])) AS [Motivo]
            FROM [pos].[MovimientosCaja]
            WHERE LEN(LTRIM(RTRIM(ISNULL([Motivo], N'')))) >= 3
            GROUP BY LTRIM(RTRIM([Motivo]))
            ORDER BY COUNT(*) DESC, LTRIM(RTRIM([Motivo])) ASC;
            """;

        const string motivosEdicionSql = """
            SELECT TOP 10 LTRIM(RTRIM([MotivoEdicion])) AS [Motivo]
            FROM [pos].[Folios]
            WHERE LEN(LTRIM(RTRIM(ISNULL([MotivoEdicion], N'')))) >= 3
            GROUP BY LTRIM(RTRIM([MotivoEdicion]))
            ORDER BY COUNT(*) DESC, LTRIM(RTRIM([MotivoEdicion])) ASC;
            """;

        List<string> clientes = await QueryListAsync(clientesSql, 25);

        var notasCocina = new List<string>();
        var seenNotas = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        await using (var cmd = new SqlCommand(notasRawSql, conn))
        await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                if (r.IsDBNull(0)) continue;
                string raw = r.GetString(0).Split('|')[0].Trim();
                if (raw.StartsWith("Nota:", StringComparison.OrdinalIgnoreCase))
                    raw = raw[5..].Trim();
                if (raw.Length < 3) continue;
                if (seenNotas.Add(raw))
                {
                    notasCocina.Add(raw);
                    if (notasCocina.Count >= 20) break;
                }
            }
        }

        List<string> motivosCaja = await QueryListAsync(motivosCajaSql, 15);
        List<string> motivosEdicion = await QueryListAsync(motivosEdicionSql, 10);

        return new PosSugerenciasTextoResponse(clientes, notasCocina, motivosCaja, motivosEdicion);
    }

    private static DateTime? NormalizeMexicoLocalDateTime(DateTime? dt)
    {
        if (!dt.HasValue) return null;
        if (dt.Value.Kind == DateTimeKind.Utc)
        {
            TimeZoneInfo tz = TimeZoneInfo.FindSystemTimeZoneById("Central Standard Time (Mexico)");
            return TimeZoneInfo.ConvertTimeFromUtc(dt.Value, tz);
        }
        return DateTime.SpecifyKind(dt.Value, DateTimeKind.Unspecified);
    }
}

public sealed class UnauthorizedPinException : Exception
{
    public UnauthorizedPinException(string message) : base(message) { }
}
