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
    IReadOnlyList<PrintTicketItem> Items);
