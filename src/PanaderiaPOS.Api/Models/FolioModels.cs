namespace PanaderiaPOS.Api.Models;

public sealed record FolioDetalleInput(
    int? ProductoId,
    string? DescripcionLibre,
    decimal Cantidad,
    decimal PrecioUnitario,
    decimal? ImporteExacto = null);

public sealed record CreateFolioRequest(
    string? ClienteUuid,
    string TipoCanal,
    decimal Anticipo,
    string? MetodoPago,
    int? ClienteId,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    IReadOnlyList<FolioDetalleInput> Detalles,
    string? BancoTransferencia = null,
    string? ReferenciaTransferencia = null,
    string? TitularTransferencia = null,
    bool TransferenciaVerificada = true,
    decimal? EfectivoRecibido = null,
    decimal? Cambio = null,
    string? ClientRequestId = null,
    string? Notas = null,
    string? CasoOperativo = null,
    string? OrigenPedido = null,
    bool EsProgramado = false,
    DateTime? FechaHoraEntrega = null,
    string? NumeroMesa = null,
    decimal? PagoConEfectivo = null,
    decimal? VueltoDomicilio = null,
    bool RequiereFactura = false,
    string? CondicionPago = null,
    string? DetallesPastelJson = null,
    int? AutorizadoPorUsuarioId = null,
    string? AutorizadoPorNombre = null,
    bool GuardarEnMesa = false,
    decimal? PorcentajeDescuento = null,
    IReadOnlyList<FolioPagoInput>? Pagos = null,
    string? NombreClienteOrden = null,
    string? TelefonoClienteOrden = null,
    int? UsuarioVendedorId = null,
    int? FolioOrigenId = null,
    string? MotivoEdicion = null,
    int? UsuarioEditaId = null);

public sealed record FolioPagoInput(
    string MetodoPago,
    decimal Monto,
    decimal? MontoRecibido = null,
    decimal? Cambio = null,
    string? Banco = null,
    string? Referencia = null);

public sealed record FolioPagoDto(
    int FolioPagoId,
    int FolioId,
    string MetodoPago,
    decimal Monto,
    decimal? MontoRecibido,
    decimal? Cambio,
    bool EsAnticipo,
    DateTime FechaPago,
    string? UsuarioNombre);

public sealed record LiquidarFolioRequest(
    string MetodoPago,
    string? Motivo = null,
    string? BancoTransferencia = null,
    string? ReferenciaTransferencia = null,
    string? TitularTransferencia = null,
    bool TransferenciaVerificada = true,
    string? Banco = null,
    string? Referencia = null,
    decimal? EfectivoRecibido = null,
    decimal? Cambio = null,
    IReadOnlyList<FolioPagoInput>? Pagos = null,
    int? UsuarioRecibeId = null,
    string? Pin = null);

public sealed record LiquidarLoteRequest(
    IReadOnlyList<int> FolioIds,
    string MetodoPago = "Efectivo",
    string? ClientRequestId = null,
    string? Motivo = null,
    string? BancoTransferencia = null,
    string? ReferenciaTransferencia = null,
    string? TitularTransferencia = null,
    bool TransferenciaVerificada = true);

public sealed record LiquidarLoteResponse(
    int LiquidadasCount,
    decimal TotalLiquidado,
    IReadOnlyList<FolioDto> Folios);

public sealed record EditarFolioRequest(
    string Motivo,
    string? TipoCanal,
    decimal? Anticipo,
    string? MetodoPago,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    IReadOnlyList<FolioDetalleInput>? Detalles,
    string? RowVersion = null);

public sealed class FolioConcurrenciaException : InvalidOperationException
{
    public FolioConcurrenciaException(string message = "Esta orden fue modificada desde otra terminal. Actualiza antes de guardar.")
        : base(message)
    {
    }
}

public sealed record CancelarFolioRequest(string Motivo, string? Pin = null);

public sealed record ConfirmarEntregaRequest(string? Pin = null);

public sealed record DarAnticipoRequest(
    decimal Monto,
    string MetodoPago,
    decimal? EfectivoRecibido = null,
    decimal? Cambio = null,
    string? Motivo = null,
    int? UsuarioRecibeId = null);

public sealed record ActualizarPartidaPrecioInput(
    int DetalleId,
    decimal PrecioUnitario,
    string? DescripcionLibre = null);

public sealed record AgregarPartidasPedidoRequest(
    IReadOnlyList<FolioDetalleInput>? NuevasPartidas = null,
    IReadOnlyList<ActualizarPartidaPrecioInput>? PreciosActualizados = null,
    string? Motivo = null);

public sealed record ValidarPagoCajaRequest(
    string? MetodoPagoFinal = null,
    decimal? EfectivoRecibido = null,
    decimal? Cambio = null,
    string? BancoTransferencia = null,
    string? ReferenciaTransferencia = null,
    string? Pin = null);

public sealed record ValidarPagoCajaLoteItem(
    int FolioId,
    string MetodoPago);

public sealed record ValidarPagoCajaLoteRequest(
    IReadOnlyList<ValidarPagoCajaLoteItem> Items,
    string Pin);

public sealed record ValidarPagoCajaLoteResponse(
    IReadOnlyList<FolioDto> Folios,
    decimal TotalConfirmado,
    int AutorizadoPorUsuarioId,
    string AutorizadoPorNombre,
    IReadOnlyList<TicketDocumentDto> TicketDocuments);

public sealed record SolicitarFacturaRequest(
    string Nombre,
    string Telefono);

public sealed record FacturaPendienteDto(
    int Id,
    int NumeroFolioConsecutivo,
    string Origen,
    string Nombre,
    string Telefono,
    DateTime FechaSolicitud,
    decimal Total,
    string? MetodoPago,
    bool FacturaEmitida);

public sealed record FolioDetalleDto(
    int Id,
    int FolioId,
    int? ProductoId,
    string? ProductoNombre,
    string? DestinoImpresion,
    string? DescripcionLibre,
    decimal Cantidad,
    decimal PrecioUnitario,
    decimal Importe,
    decimal? ImporteExacto = null);

public sealed record FolioDto(
    int Id,
    int NumeroFolioConsecutivo,
    string? ClienteUuid,
    string TipoCanal,
    string Estado,
    decimal Subtotal,
    decimal Anticipo,
    decimal SaldoPendiente,
    string? MetodoPago,
    DateTime FechaCreacion,
    DateTime? FechaCierre,
    int CajeraId,
    int? ClienteId,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    IReadOnlyList<FolioDetalleDto> Detalles,
    string? BancoTransferencia = null,
    string? ReferenciaTransferencia = null,
    string? TitularTransferencia = null,
    bool TransferenciaVerificada = true,
    string EstadoPago = "Pagado",
    DateTime? FechaLiquidacion = null,
    string? MetodoPagoLiquidacion = null,
    string? BancoLiquidacion = null,
    string? ReferenciaLiquidacion = null,
    string? UsuarioLiquidacion = null,
    decimal? EfectivoRecibido = null,
    decimal? Cambio = null,
    string? ClientRequestId = null,
    string? Notas = null,
    string CasoOperativo = "Mostrador",
    string OrigenPedido = "Mostrador",
    bool EsProgramado = false,
    DateTime? FechaHoraEntrega = null,
    string? NumeroMesa = null,
    decimal? PagoConEfectivo = null,
    decimal? VueltoDomicilio = null,
    bool RequiereFactura = false,
    string? CondicionPago = null,
    string? DetallesPastelJson = null,
    int? AutorizadoPorUsuarioId = null,
    string? AutorizadoPorNombre = null,
    int? TomadoPorUsuarioId = null,
    string? TomadoPorNombre = null,
    bool Entregado = false,
    DateTime? FechaHoraConfirmacionEntrega = null,
    int? EntregadoPorUsuarioId = null,
    string? EntregadoPorNombre = null,
    IReadOnlyList<FolioPagoDto>? Pagos = null,
    bool FacturaEmitida = false,
    string? FacturaNombre = null,
    string? FacturaTelefono = null,
    string? RowVersion = null,
    string? NombreClienteOrden = null,
    string? TelefonoClienteOrden = null,
    int? UsuarioVendedorId = null,
    string? VendedorNombre = null,
    bool ValidadoPorCaja = true,
    string? MetodoPagoReportado = null,
    int? FolioOrigenId = null,
    int? FolioReemplazoId = null,
    string? MotivoEdicion = null,
    string? UsuarioEditaNombre = null,
    DateTime? FechaEdicion = null);

public sealed record ConfirmarEntregaResponse(
    FolioDto Folio,
    bool YaEntregado,
    string Mensaje);

public sealed record PendientesCobroResponse(
    int Count,
    decimal TotalPorCobrar,
    IReadOnlyList<FolioDto> Folios);

public sealed record AuditoriaFolioDto(
    int Id,
    int FolioId,
    string Accion,
    string? ValorAnterior,
    string? ValorNuevo,
    string? Motivo,
    string Usuario,
    DateTime FechaHora);

public sealed record FolioRecienteDetalleDto(
    decimal Cantidad,
    string ProductoNombre,
    decimal PrecioUnitario,
    decimal Subtotal);

public sealed record FolioRecienteDto(
    int Id,
    int NumeroFolioConsecutivo,
    DateTime FechaCreacion,
    string Cajera,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    string Canal,
    string? MetodoPago,
    string EstadoPago,
    string Estado,
    decimal Subtotal,
    decimal Total,
    decimal Anticipo,
    decimal SaldoPendiente,
    decimal? EfectivoRecibido,
    decimal? Cambio,
    IReadOnlyList<FolioRecienteDetalleDto> Detalles,
    bool RequiereFactura = false,
    bool FacturaEmitida = false,
    string? FacturaNombre = null,
    string? FacturaTelefono = null,
    string? RowVersion = null,
    string? NombreClienteOrden = null,
    string? TelefonoClienteOrden = null,
    int? UsuarioVendedorId = null,
    string? VendedorNombre = null,
    bool ValidadoPorCaja = true,
    string? MetodoPagoReportado = null,
    int? FolioOrigenId = null,
    int? FolioReemplazoId = null,
    string? MotivoEdicion = null,
    string? UsuarioEditaNombre = null,
    DateTime? FechaEdicion = null);

public sealed record BuscarFoliosResponse(
    int TotalCount,
    int Page,
    int PageSize,
    IReadOnlyList<FolioRecienteDto> Items);

public sealed record BancoDto(
    int Id,
    string Nombre,
    int Orden);

public sealed record ReconcileMirrorDetalleDto(
    int? ProductoId,
    string? ProductoNombre,
    string? DescripcionLibre,
    decimal Cantidad,
    decimal PrecioUnitario);

public sealed record ReconcileMirrorFolioInput(
    string ClientRequestId,
    DateTime? FechaCreacionLocal,
    string? Cajera,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    string? Canal,
    string? MetodoPago,
    string? Banco,
    decimal Subtotal,
    decimal Anticipo,
    decimal? EfectivoRecibido,
    decimal? Cambio,
    string? Notas,
    IReadOnlyList<ReconcileMirrorDetalleDto> Detalles);

public sealed record ReconcileMirrorRequest(
    IReadOnlyList<ReconcileMirrorFolioInput> Folios);

public sealed record ReconcileMirrorResponse(
    int TotalRecibidos,
    int YaExistentes,
    int Recuperados,
    IReadOnlyList<FolioDto> FoliosRecuperados);

public sealed record PosSugerenciasTextoResponse(
    IReadOnlyList<string> Clientes,
    IReadOnlyList<string> NotasCocina,
    IReadOnlyList<string> MotivosCaja,
    IReadOnlyList<string> MotivosEdicion);
