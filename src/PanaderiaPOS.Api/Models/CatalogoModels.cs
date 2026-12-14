namespace PanaderiaPOS.Api.Models;

public sealed record CategoriaDto(
    int Id,
    string Nombre,
    string DestinoImpresion,
    bool Activo,
    int Orden = 100);

public sealed record UpdateCategoriaOrdenRequest(int Orden);

public sealed record ProductoExtraDto(
    int Id,
    int ProductoId,
    string Nombre,
    decimal Precio,
    bool EsGratis,
    bool PermiteCantidad,
    int Orden,
    bool Activo);

public sealed record SaveProductoExtraRequest(
    string Nombre,
    decimal Precio,
    bool PermiteCantidad = false,
    int Orden = 0,
    bool Activo = true);

public sealed record ProductoDto(
    int Id,
    string Codigo,
    string Nombre,
    decimal Precio,
    int CategoriaId,
    string CategoriaNombre,
    string DestinoImpresion,
    bool EsPrecioAbierto,
    bool Activo,
    string? Icono = null,
    bool TieneExtras = false,
    IReadOnlyList<ProductoExtraDto>? Extras = null);

public sealed record ClienteDto(
    int Id,
    string Nombre,
    string? Telefono,
    string? Direccion,
    string? Notas,
    string? ReferenciasEntrega = null,
    string? Email = null,
    string? Rfc = null,
    bool Activo = true,
    int PedidosCount = 0,
    string TipoCliente = "General",
    decimal PorcentajeDescuento = 0m,
    bool UsaPrecioEspecial = false,
    string? CondicionPago = null,
    bool EfectoFiscal = false);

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
    DateTime SyncedAtUtc,
    OfflineLeaseDto? OfflineLease = null);

public sealed record UpsertProductoRequest(
    string Codigo,
    string Nombre,
    decimal Precio,
    int CategoriaId,
    bool EsPrecioAbierto,
    bool Activo = true,
    string? Icono = null,
    string? AreaImpresion = null,
    bool TieneExtras = false);

public sealed record UpsertClienteRequest(
    string Nombre,
    string? Telefono,
    string? Direccion,
    string? Notas,
    string? ReferenciasEntrega = null,
    string? Email = null,
    string? Rfc = null,
    bool Activo = true);

public sealed record ExcelImportSummary(
    int ProductosCreados,
    int ProductosActualizados,
    int PreciosModificados,
    int ClientesProcesados,
    IReadOnlyList<string> ErroresFila,
    int Actualizados = 0,
    int PreciosActualizados = 0,
    int Creados = 0,
    int SinCambios = 0,
    int ExtrasActualizados = 0,
    int ExtrasCreados = 0);

public sealed record ClienteExcelImportSummary(
    int Creados,
    int Actualizados,
    IReadOnlyList<string> Advertencias);
