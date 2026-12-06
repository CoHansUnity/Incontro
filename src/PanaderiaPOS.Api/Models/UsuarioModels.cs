namespace PanaderiaPOS.Api.Models;

public sealed record UsuarioPublicDto(
    int Id,
    string Nombre,
    string Rol,
    bool Activo,
    string? Username = null,
    bool TienePassword = false);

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

public sealed record ChangeCredencialesRequest(string? Username, string? Password);

public sealed record ChangeEstadoRequest(bool Activo);

public sealed record TerminalAutorizadaDto(
    int Id,
    string NombreTerminal,
    string UserAgentResumen,
    string IpRegistro,
    bool Activa,
    DateTime FechaRegistro,
    DateTime? UltimoAcceso);

public sealed record GenerarCodigoTerminalRequest(string NombreTerminalSugerido);
