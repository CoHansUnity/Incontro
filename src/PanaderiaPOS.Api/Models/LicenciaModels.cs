namespace PanaderiaPOS.Api.Models;

public sealed record OfflineLeaseDto(
    string Token,
    DateTime IssuedAtUtc,
    DateTime ExpiresAtUtc,
    int DiasVigencia,
    string EstadoLicencia,
    string MensajeBloqueo);

public sealed record LicenciaPolicyDto(
    string EstadoLicencia,
    int DiasVigenciaOffline,
    string MensajeBloqueo,
    DateTime ActualizadoUtc,
    string? EstadoCobroHub = null,
    string? ProximoVencimientoHub = null,
    DateTime? UltimoSyncHubUtc = null);

public sealed record UpdateLicenciaPolicyRequest(
    string EstadoLicencia,
    int DiasVigenciaOffline,
    string? MensajeBloqueo);

public sealed record RenovarLeaseRequest(
    string? TerminalToken);
