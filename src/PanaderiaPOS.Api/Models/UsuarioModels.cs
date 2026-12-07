namespace PanaderiaPOS.Api.Models;

public sealed record UsuarioPublicDto(
    int Id,
    string Nombre,
    string Rol,
    bool Activo,
    string? Username = null,
    bool PuedeAutorizarDescuentos = false);

public sealed record CreateUsuarioRequest(
    string Nombre,
    string Pin,
    string Rol,
    string? Username = null,
    string? Password = null);

public sealed record UpdateUsuarioRequest(
    string Nombre,
    string Rol,
    string? Username = null,
    string? Password = null);

public sealed record ChangePinRequest(string Pin);

public sealed record ChangeEstadoRequest(bool Activo);

public sealed record ChangeAutorizaDescuentosRequest(bool PuedeAutorizarDescuentos);

public sealed record VerifyDiscountAuthRequest(string Pin);

public sealed record TerminalDto(
    int Id,
    string NombreTerminal,
    string? UserAgentResumen,
    string? IpRegistro,
    bool Activa,
    DateTime FechaRegistro,
    DateTime? UltimoAcceso);

public sealed record GenerarCodigoRequest(string NombreTerminalSugerido);

public sealed record GenerarCodigoResponse(
    int CodigoId,
    string Codigo,
    DateTime ExpiraEn);

public sealed record CodigoEstadoResponse(
    bool Usado,
    DateTime ExpiraEn,
    string NombreTerminal);
