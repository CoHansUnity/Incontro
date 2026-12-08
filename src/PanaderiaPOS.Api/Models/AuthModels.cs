namespace PanaderiaPOS.Api.Models;

public sealed record PinLoginRequest(string Pin);

public sealed record RemoteLoginRequest(
    string Username,
    string Password,
    bool RecordarDispositivo,
    string? NombreDispositivo);

public sealed record VincularTerminalRequest(
    string Codigo,
    string NombreTerminal);

public sealed record VincularTerminalResponse(
    string TerminalToken,
    string NombreTerminal);

public sealed record AuthSessionResponse(
    string Token,
    int UsuarioId,
    string Nombre,
    string Rol,
    DateTime ExpiresAtUtc,
    string? TerminalToken = null,
    string? NombreTerminal = null,
    OfflineLeaseDto? OfflineLease = null);

public sealed record UsuarioRecord(
    int Id,
    string Nombre,
    string PinHash,
    string Rol,
    bool Activo,
    string? Username = null,
    string? PasswordHash = null);
