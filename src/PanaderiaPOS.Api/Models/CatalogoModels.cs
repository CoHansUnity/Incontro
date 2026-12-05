namespace PanaderiaPOS.Api.Models;

public sealed record CategoriaDto(
    int Id,
    string Nombre,
    string DestinoImpresion,
    bool Activo);

public sealed record ProductoDto(
    int Id,
    string Codigo,
    string Nombre,
    decimal Precio,
    int CategoriaId,
    string CategoriaNombre,
    string DestinoImpresion,
    bool EsPrecioAbierto,
    bool Activo);

public sealed record ClienteDto(
    int Id,
    string Nombre,
    string? Telefono,
    string? Direccion,
    string? Notas);

public sealed record HistorialPrecioDto(
    int Id,
    int ProductoId,
    decimal PrecioAnterior,
    decimal PrecioNuevo,
    DateTime FechaCambio,
    string Usuario);

public sealed record CatalogoSyncResponse(
    IReadOnlyList<CategoriaDto> Categorias,
    IReadOnlyList<ProductoDto> Productos,
    IReadOnlyList<ClienteDto> Clientes,
    DateTime SyncedAtUtc);

public sealed record UpsertProductoRequest(
    string Codigo,
    string Nombre,
    decimal Precio,
    int CategoriaId,
    bool EsPrecioAbierto,
    bool Activo = true);

public sealed record UpsertClienteRequest(
    string Nombre,
    string? Telefono,
    string? Direccion,
    string? Notas);

public sealed record ExcelImportSummary(
    int ProductosCreados,
    int ProductosActualizados,
    int PreciosModificados,
    int ClientesProcesados,
    IReadOnlyList<string> ErroresFila);
