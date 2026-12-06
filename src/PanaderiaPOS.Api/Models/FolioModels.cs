namespace PanaderiaPOS.Api.Models;

public sealed record FolioDetalleInput(
    int? ProductoId,
    string? DescripcionLibre,
    decimal Cantidad,
    decimal PrecioUnitario);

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
    bool TransferenciaVerificada = true);

public sealed record LiquidarFolioRequest(
    string MetodoPago,
    string? Motivo,
    string? BancoTransferencia = null,
    string? ReferenciaTransferencia = null,
    string? TitularTransferencia = null,
    bool TransferenciaVerificada = true);

public sealed record EditarFolioRequest(
    string Motivo,
    string? TipoCanal,
    decimal? Anticipo,
    string? MetodoPago,
    string? ClienteNombre,
    string? ClienteTelefono,
    string? ClienteDireccion,
    IReadOnlyList<FolioDetalleInput>? Detalles);

public sealed record CancelarFolioRequest(string Motivo);

public sealed record FolioDetalleDto(
    int Id,
    int FolioId,
    int? ProductoId,
    string? ProductoNombre,
    string? DestinoImpresion,
    string? DescripcionLibre,
    decimal Cantidad,
    decimal PrecioUnitario,
    decimal Importe);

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
    bool TransferenciaVerificada = true);

public sealed record AuditoriaFolioDto(
    int Id,
    int FolioId,
    string Accion,
    string? ValorAnterior,
    string? ValorNuevo,
    string? Motivo,
    string Usuario,
    DateTime FechaHora);
