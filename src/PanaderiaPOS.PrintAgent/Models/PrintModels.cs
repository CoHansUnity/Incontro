namespace PanaderiaPOS.PrintAgent.Models;

public sealed record PrintTicketItem(
    string Nombre,
    decimal Cantidad,
    decimal PrecioUnitario,
    decimal Importe,
    string DestinoImpresion,
    string? Notas = null);

public sealed record PrintRawRequest(
    string Base64,
    string? PrinterIp = null,
    int? PrinterPort = null);

public sealed record PrintTicketRequest(
    string FolioDisplay,
    string TipoCanal,
    string Estado,
    DateTime FechaCreacion,
    string? CajeraNombre,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    decimal Subtotal,
    decimal Anticipo,
    decimal SaldoPendiente,
    string? MetodoPago,
    IReadOnlyList<PrintTicketItem> Items,
    string? BancoTransferencia = null,
    string? ReferenciaTransferencia = null,
    string? TitularTransferencia = null,
    bool TransferenciaVerificada = true,
    decimal? EfectivoRecibido = null,
    decimal? Cambio = null,
    AgentTicketDocumentDto? TicketDocument = null);

public sealed record PrintCorteRequest(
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
    string? Notas = null,
    DateTime? FechaInicio = null,
    string? Estacion = "CAJA 01",
    decimal DepositosEfectivo = 0m,
    decimal RetirosEfectivo = 0m,
    decimal PropinasPagadas = 0m,
    decimal PropinasTarjeta = 0m,
    decimal? DeclaradoEfectivo = null,
    decimal? DeclaradoTarjeta = null,
    decimal? DeclaradoTransferencia = null,
    decimal? DeclaradoOtros = null,
    AgentTicketDocumentDto? TicketDocument = null);

public sealed record AgentTicketTotalesDto(
    decimal Total,
    string TotalEnLetras,
    decimal Anticipo,
    decimal SaldoPendiente,
    string? SaldoEtiqueta);

public sealed record AgentTicketPagosDto(
    string FormaPago,
    decimal? EfectivoRecibido,
    decimal? Cambio,
    decimal? MontoTransferido,
    decimal PropinaRepartidor,
    string? BancoTransferencia,
    string? ReferenciaTransferencia);

public sealed record AgentTicketDocumentDto(
    string TipoDocumento,
    AgentTicketTotalesDto? TotalesDesglose = null,
    AgentTicketPagosDto? Pagos = null,
    IReadOnlyList<string>? PieLegal = null);
