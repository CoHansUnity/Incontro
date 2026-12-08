namespace PanaderiaPOS.Api.Models;

public sealed record FolioDetalleAuditoriaDto(
    string Descripcion,
    decimal Cantidad,
    decimal PrecioUnitario,
    decimal Importe);

public sealed record FolioAuditoriaItemDto(
    int Id,
    int Consecutivo,
    DateTime FechaCreacion,
    string Cajera,
    string? Cliente,
    string Canal,
    string? MetodoPago,
    string Estado,
    string EstadoPago,
    decimal Anticipo,
    decimal SaldoPendiente,
    decimal Total,
    string? MotivoCancelacion,
    string? AutorizadoPor,
    IReadOnlyList<FolioDetalleAuditoriaDto> Detalles);

public sealed record AuditoriaFoliosRangoDto(
    int? FolioInicial,
    int? FolioFinal,
    int TotalFoliosEmitidos,
    int FoliosActivos,
    int FoliosCancelados,
    decimal MontoCancelado,
    bool SecuenciaIntegra,
    IReadOnlyList<int> FoliosFaltantes,
    IReadOnlyList<FolioAuditoriaItemDto> FoliosDelDia);

public sealed record CorteResumenDto(
    int Id,
    string TipoCorte,
    int FolioInicial,
    int FolioFinal,
    decimal TotalMostrador,
    decimal TotalDomicilio,
    decimal TotalEfectivo,
    decimal TotalTransferencia,
    decimal TotalTarjeta,
    decimal TotalPrecioAbierto,
    int FoliosPagadosCount,
    int FoliosPendientesCount,
    int FoliosCanceladosCount,
    string Usuario,
    DateTime FechaCorte,
    string? Notas,
    decimal VentasLiquidadasHoy = 0m,
    decimal AnticiposRecibidosHoy = 0m,
    decimal LiquidacionesCobradasHoy = 0m,
    decimal SaldosPendientesPorCobrar = 0m,
    int FoliosConSaldoPendienteCount = 0,
    AuditoriaFoliosRangoDto? AuditoriaFolios = null,
    int? TurnoId = null,
    decimal FondoInicial = 0m,
    decimal EntradasEfectivo = 0m,
    decimal SalidasEfectivo = 0m,
    decimal EfectivoEsperado = 0m,
    decimal? FondoSalidaContado = null,
    decimal Diferencia = 0m,
    IReadOnlyList<MovimientoCajaDto>? MovimientosCaja = null,
    int PendientesDomicilioCount = 0,
    string? TurnoEtiqueta = null);

public sealed record EjecutarCorteRequest(
    string TipoCorte,
    string? Notas,
    decimal? FondoSalidaContado = null,
    string? DesgloseCierreJson = null,
    bool MantenerFondoSiguienteTurno = false,
    string? TurnoEtiqueta = null);

public sealed record EjecutarCorteResponse(
    CorteResumenDto Corte,
    string? AdvertenciaPendientes);

public sealed record MovimientoInternoDto(
    int Id,
    string Concepto,
    string Tipo,
    decimal Monto,
    string Beneficiario,
    DateTime FechaHora,
    string? Notas);

public sealed record CreateMovimientoRequest(
    string Concepto,
    string Tipo,
    decimal Monto,
    string Beneficiario,
    string? Notas);

public sealed record MovimientoTipoTotalDto(string Tipo, decimal Total);

public sealed record MovimientoResumenResponse(
    IReadOnlyList<MovimientoInternoDto> Movimientos,
    IReadOnlyList<MovimientoTipoTotalDto> TotalesPorTipo);

public sealed record TicketSoporteDto(
    int Id,
    string Titulo,
    string Descripcion,
    int? FolioRelacionado,
    string Estado,
    string? RespuestaSoporte,
    string CreadoPor,
    DateTime FechaCreacion,
    DateTime? FechaRespuesta);

public sealed record CreateTicketSoporteRequest(
    string Titulo,
    string Descripcion,
    int? FolioRelacionado);

public sealed record ResponderTicketRequest(
    string RespuestaSoporte,
    string? Estado);

public sealed record TransferenciaDetalleDto(
    int Id,
    int NumeroFolioConsecutivo,
    DateTime FechaCreacion,
    string Cajera,
    string? BancoTransferencia,
    string? ReferenciaTransferencia,
    string? TitularTransferencia,
    decimal Monto,
    bool TransferenciaVerificada);
