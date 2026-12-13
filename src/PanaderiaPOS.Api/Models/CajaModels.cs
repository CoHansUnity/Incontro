namespace PanaderiaPOS.Api.Models;

public sealed record MovimientoCajaDto(
    int Id,
    int? TurnoId,
    string Tipo,
    decimal Monto,
    string Motivo,
    int CajeroId,
    string CajeroNombre,
    DateTime FechaCreacion,
    string? ClientRequestId,
    int? UsuarioAutorizaId = null,
    string? UsuarioAutorizaNombre = null);

public sealed record TurnoCajaDto(
    int Id,
    int CajeroId,
    string CajeroNombre,
    string? TerminalNombre,
    DateTime FechaApertura,
    decimal FondoInicial,
    string? DesgloseAperturaJson,
    string? NotaApertura,
    DateTime? FechaCierre,
    decimal? FondoSalidaContado,
    string? DesgloseCierreJson,
    decimal? EfectivoEsperado,
    decimal? Diferencia,
    string Estado,
    int? CorteZId,
    string? ClientRequestId);

public sealed record TurnoActualResponse(
    bool TieneTurnoAbierto,
    TurnoCajaDto? Turno,
    IReadOnlyList<MovimientoCajaDto> Movimientos,
    decimal TotalEntradas,
    decimal TotalSalidas,
    decimal VentasEfectivo,
    decimal EfectivoEsperado,
    decimal? FondoSugeridoCorteAnterior = null,
    int? UltimoCorteZId = null);

public sealed class TurnoNoAbiertoException : InvalidOperationException
{
    public TurnoNoAbiertoException(string message = "Debes realizar el arqueo inicial de caja antes de registrar ventas.")
        : base(message)
    {
    }
}

public sealed record AbrirTurnoRequest(
    decimal FondoInicial,
    string? DesgloseAperturaJson,
    string? NotaApertura,
    string? TerminalNombre,
    string? ClientRequestId);

public sealed record CrearMovimientoCajaRequest(
    string Tipo,
    decimal Monto,
    string Motivo,
    string? ClientRequestId,
    int? UsuarioAutorizaId = null);

public sealed record CrearMovimientoCajaResponse(
    MovimientoCajaDto Movimiento,
    string EscposBase64,
    decimal EfectivoEsperado);
