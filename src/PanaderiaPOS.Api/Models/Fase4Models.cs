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
    IReadOnlyList<FolioDetalleAuditoriaDto> Detalles,
    string? CobroPor = null);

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

public sealed record FacturaCorteItemDto(
    int FolioId,
    int NumeroFolioConsecutivo,
    string Origen,
    decimal Monto);

public sealed record VentaPorVendedorDto(
    int UsuarioId,
    string Nombre,
    string Rol,
    int CantidadFolios,
    decimal TotalVendido);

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
    string? TurnoEtiqueta = null,
    decimal TotalFacturacionDescontada = 0m,
    IReadOnlyList<FacturaCorteItemDto>? FacturasPedidas = null,
    IReadOnlyList<VentaPorVendedorDto>? VentasPorVendedor = null,
    int FoliosPendientesValidacion = 0,
    decimal TotalMesa = 0m,
    decimal TotalProgramados = 0m,
    decimal TotalFacturasExcluidas = 0m,
    decimal TotalGeneralConFacturas = 0m);

public sealed record EjecutarCorteRequest(
    string TipoCorte,
    string? Notas,
    decimal? FondoSalidaContado = null,
    string? DesgloseCierreJson = null,
    bool MantenerFondoSiguienteTurno = false,
    string? TurnoEtiqueta = null);

public sealed record EjecutarCorteResponse(
    CorteResumenDto Corte,
    string? AdvertenciaPendientes,
    TicketDocumentDto? TicketDocument = null);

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
    DateTime? FechaRespuesta,
    string? Folio = null,
    string Tipo = "Error",
    string Modulo = "Caja POS",
    string Prioridad = "Media",
    string? EvidenciaUrl = null,
    string? UsuarioNombre = null,
    string? UsuarioRol = null,
    DateTime? FechaVista = null,
    string? VistoPorNombre = null,
    string? Dictamen = null,
    string? RespuestaEvaluacion = null,
    string? EvaluadoPorNombre = null,
    DateTime? FechaEvaluacion = null,
    bool SincronizadoHub = false);

public sealed record CreateTicketSoporteRequest(
    string Titulo,
    string Descripcion,
    int? FolioRelacionado,
    string? Tipo = "Error",
    string? Modulo = "Caja POS",
    string? Prioridad = "Media",
    string? EvidenciaUrl = null);

public sealed record ResponderTicketRequest(
    string RespuestaSoporte,
    string? Estado,
    string? Dictamen = null);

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
