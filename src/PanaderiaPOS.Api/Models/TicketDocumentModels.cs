namespace PanaderiaPOS.Api.Models;

public sealed record TicketEncabezadoDto(
    string Negocio,
    string Rfc,
    IReadOnlyList<string> DireccionLineas);

public sealed record TicketMetadatosFolioDto(
    string FolioDisplay,
    string FechaTexto,
    string Cajera,
    string Atendio,
    string Canal,
    string? NumeroMesa,
    bool EsDomicilio,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    bool EsProgramado,
    string? FechaHoraEntregaTexto,
    string CasoOperativo,
    IReadOnlyList<string> DetallesPastelLineas,
    bool RequiereFactura,
    string? FacturaNombre,
    string? FacturaTelefono,
    string Estado);

public sealed record TicketPartidaDto(
    decimal Cantidad,
    string ProductoNombre,
    string? DescripcionLibre,
    decimal PrecioUnitario,
    decimal Importe,
    string DestinoImpresion);

public sealed record TicketTotalesDesgloseDto(
    decimal Total,
    string TotalEnLetras,
    decimal Anticipo,
    decimal SaldoPendiente,
    string? SaldoEtiqueta);

public sealed record TicketPagoItemDto(
    string MetodoPago,
    decimal Monto);

public sealed record TicketPagosDto(
    string FormaPago,
    IReadOnlyList<TicketPagoItemDto> PagosDetalle,
    decimal? EfectivoRecibido,
    decimal? Cambio,
    decimal? MontoTransferido,
    decimal PropinaRepartidor,
    string? BancoTransferencia,
    string? ReferenciaTransferencia,
    decimal? PagoConEfectivo,
    decimal? VueltoDomicilio);

public sealed record TicketCorteResumenDto(
    int Id,
    string TipoCorte,
    string? TurnoEtiqueta,
    string FechaCorteTexto,
    string Usuario,
    int FolioInicial,
    int FolioFinal,
    int PagadosCount,
    int PendientesCount,
    int CanceladosCount,
    decimal FondoInicial,
    decimal TotalMostrador,
    decimal TotalDomicilio,
    decimal TotalEfectivo,
    decimal TotalTransferencia,
    decimal TotalTarjeta,
    decimal TotalPrecioAbierto,
    decimal TotalGeneral,
    decimal EntradasEfectivo,
    decimal SalidasEfectivo,
    decimal EfectivoEsperado,
    decimal? FondoSalidaContado,
    decimal Diferencia,
    decimal TotalFacturacionDescontada,
    IReadOnlyList<FacturaCorteItemDto> FacturasPedidas,
    decimal SaldosPendientesPorCobrar,
    int FoliosConSaldoPendienteCount,
    string? Notas);

public sealed record TicketDocumentDto(
    string TipoDocumento,
    TicketEncabezadoDto Encabezado,
    TicketMetadatosFolioDto? MetadatosFolio,
    IReadOnlyList<TicketPartidaDto> Partidas,
    TicketTotalesDesgloseDto? TotalesDesglose,
    TicketPagosDto? Pagos,
    IReadOnlyList<string> PieLegal,
    TicketCorteResumenDto? CorteResumen = null);
