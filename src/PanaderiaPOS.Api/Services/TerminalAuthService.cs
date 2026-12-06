using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.SqlClient;

namespace PanaderiaPOS.Api.Services;

public sealed record TerminalAuthorizationResult(int TerminalId, string NombreTerminal);

/// <summary>
/// Manages cryptographic terminal tokens, pairing codes, and terminal authorization checks.
/// </summary>
public static class TerminalAuthService
{
    private const string CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public static string HashSecret(string rawValue)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(rawValue.Trim());
        byte[] hash = SHA256.HashData(bytes);
        return Convert.ToHexString(hash);
    }

    public static string GenerateTerminalToken()
    {
        return Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
    }

    public static string GeneratePairingCode()
    {
        Span<byte> random = stackalloc byte[4];
        RandomNumberGenerator.Fill(random);
        Span<char> chars = stackalloc char[4];
        for (int i = 0; i < 4; i++)
        {
            chars[i] = CodeAlphabet[random[i] % CodeAlphabet.Length];
        }
        return $"INC-{new string(chars)}";
    }

    public static string SummarizeUserAgent(string? userAgent)
    {
        if (string.IsNullOrWhiteSpace(userAgent))
        {
            return "Navegador desconocido";
        }

        string ua = userAgent.Trim();
        string os = ua.Contains("Android", StringComparison.OrdinalIgnoreCase) ? "Android"
            : ua.Contains("iPad", StringComparison.OrdinalIgnoreCase) ? "iPadOS"
            : ua.Contains("iPhone", StringComparison.OrdinalIgnoreCase) ? "iOS"
            : ua.Contains("Windows", StringComparison.OrdinalIgnoreCase) ? "Windows"
            : ua.Contains("Mac OS", StringComparison.OrdinalIgnoreCase) ? "macOS"
            : ua.Contains("Linux", StringComparison.OrdinalIgnoreCase) ? "Linux"
            : "Otro SO";

        string browser = ua.Contains("Edg/", StringComparison.OrdinalIgnoreCase) ? "Edge"
            : ua.Contains("Chrome/", StringComparison.OrdinalIgnoreCase) ? "Chrome"
            : ua.Contains("Firefox/", StringComparison.OrdinalIgnoreCase) ? "Firefox"
            : ua.Contains("Safari/", StringComparison.OrdinalIgnoreCase) ? "Safari"
            : "Web";

        string summary = $"{browser} / {os}";
        return summary.Length > 250 ? summary[..250] : summary;
    }

    public static async Task<TerminalAuthorizationResult?> ValidateAndTouchTerminalAsync(
        SqlConnection conn,
        string? rawToken,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(rawToken))
        {
            return null;
        }

        string tokenHash = HashSecret(rawToken);
        const string sql = """
            UPDATE [admin].[TerminalesAutorizadas]
            SET [UltimoAcceso] = SYSUTCDATETIME()
            OUTPUT INSERTED.[Id], INSERTED.[NombreTerminal]
            WHERE [TokenHash] = @TokenHash AND [Activa] = 1;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@TokenHash", tokenHash);
        await using SqlDataReader reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return new TerminalAuthorizationResult(reader.GetInt32(0), reader.GetString(1));
    }

    public static async Task<(int TerminalId, string Token)> RegisterTerminalAsync(
        SqlConnection conn,
        string nombreTerminal,
        string? userAgent,
        string ipRegistro,
        CancellationToken ct,
        SqlTransaction? tx = null)
    {
        string rawToken = GenerateTerminalToken();
        string tokenHash = HashSecret(rawToken);
        string uaSummary = SummarizeUserAgent(userAgent);
        string cleanName = string.IsNullOrWhiteSpace(nombreTerminal)
            ? "Terminal Incontro"
            : nombreTerminal.Trim();
        if (cleanName.Length > 100) cleanName = cleanName[..100];

        const string sql = """
            INSERT INTO [admin].[TerminalesAutorizadas]
                ([NombreTerminal], [TokenHash], [UserAgentResumen], [IpRegistro], [Activa], [FechaRegistro], [UltimoAcceso])
            OUTPUT INSERTED.[Id]
            VALUES (@Nombre, @TokenHash, @Ua, @Ip, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
            """;

        await using var cmd = new SqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("@Nombre", cleanName);
        cmd.Parameters.AddWithValue("@TokenHash", tokenHash);
        cmd.Parameters.AddWithValue("@Ua", uaSummary);
        cmd.Parameters.AddWithValue("@Ip", ipRegistro.Length > 64 ? ipRegistro[..64] : ipRegistro);

        int terminalId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
        return (terminalId, rawToken);
    }
}
