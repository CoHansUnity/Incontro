namespace PanaderiaPOS.PrintAgent.Models;

public sealed record PrintTicketItem(
    string Nombre,
    decimal Cantidad,
    decimal PrecioUnitario,
    decimal Importe,
    string DestinoImpresion);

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
    bool TransferenciaVerificada = true);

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
    string? Notas);
