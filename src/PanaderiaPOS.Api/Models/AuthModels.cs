namespace PanaderiaPOS.Api.Models;

public sealed record PinLoginRequest(string Pin);

public sealed record AuthSessionResponse(
    string Token,
    int UsuarioId,
    string Nombre,
    string Rol,
    DateTime ExpiresAtUtc);

public sealed record UsuarioRecord(
    int Id,
    string Nombre,
    string PinHash,
    string Rol,
    bool Activo);
