namespace PanaderiaPOS.Api.Models;

public sealed record CorteXOptionDto(
    int Id,
    string Label,
    DateTime? FechaCorte,
    int FolioInicial,
    int FolioFinal);

public sealed record LiquidadoCorteXFolioDto(
    int Id,
    int NumeroFolioConsecutivo,
    DateTime FechaCreacion,
    DateTime? FechaLiquidacion,
    string TipoCanal,
    string? CasoOperativo,
    string? ClienteNombre,
    string? NombreClienteOrden,
    decimal Subtotal,
    string MetodoPago,
    string? MetodoPagoLiquidacion,
    bool Entregado,
    DateTime? FechaEntrega,
    string? UsuarioEntregaNombre,
    string CajeraNombre);

public sealed record LiquidadosCorteXResponse(
    int SelectedCorteId,
    IReadOnlyList<CorteXOptionDto> CortesX,
    IReadOnlyList<LiquidadoCorteXFolioDto> Folios);
