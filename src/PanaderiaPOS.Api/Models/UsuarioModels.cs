namespace PanaderiaPOS.Api.Models;

public sealed record UsuarioPublicDto(
    int Id,
    string Nombre,
    string Rol,
    bool Activo);

public sealed record CreateUsuarioRequest(
    string Nombre,
    string Pin,
    string Rol);

public sealed record UpdateUsuarioRequest(
    string Nombre,
    string Rol);

public sealed record ChangePinRequest(string Pin);

public sealed record ChangeEstadoRequest(bool Activo);
