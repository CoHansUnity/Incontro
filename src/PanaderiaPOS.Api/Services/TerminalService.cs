using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Manages terminal authorization tokens, short-lived pairing codes, and device revocation.
/// </summary>
public sealed class TerminalService
{
    private readonly SqlConnectionFactory _connectionFactory;
    private readonly IConfiguration _configuration;

    public TerminalService(SqlConnectionFactory connectionFactory, IConfiguration configuration)
    {
        _connectionFactory = connectionFactory;
        _configuration = configuration;
    }

    public static string ComputeSha256Hex(string raw)
    {
        byte[] bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(bytes);
    }

    public async Task<bool> ValidateAndTouchTerminalAsync(string? rawToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return false;

        string hash = ComputeSha256Hex(rawToken.Trim());
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            UPDATE [admin].[TerminalesAutorizadas]
            SET [UltimoAcceso] = SYSDATETIME()
            OUTPUT INSERTED.[Id]
            WHERE [TokenHash] = @TokenHash AND [Activa] = 1;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@TokenHash", hash);
        object? res = await cmd.ExecuteScalarAsync(ct);
        return res is not null && res != DBNull.Value;
    }

    public async Task<int?> GetTerminalIdByTokenAsync(string? rawToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return null;

        string hash = ComputeSha256Hex(rawToken.Trim());
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id]
            FROM [admin].[TerminalesAutorizadas]
            WHERE [TokenHash] = @TokenHash AND [Activa] = 1;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@TokenHash", hash);
        object? res = await cmd.ExecuteScalarAsync(ct);
        return res is not null && res != DBNull.Value ? Convert.ToInt32(res) : null;
    }

    public async Task<(int TerminalId, string TerminalToken, string NombreTerminal)> RegisterTerminalAsync(
        string nombreTerminal,
        string? userAgent,
        string clientIp,
        CancellationToken ct = default)
    {
        string token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        string hash = ComputeSha256Hex(token);
        string ua = SummarizeUserAgent(userAgent);

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            INSERT INTO [admin].[TerminalesAutorizadas] ([NombreTerminal], [TokenHash], [UserAgentResumen], [IpRegistro], [Activa], [UltimoAcceso])
            OUTPUT INSERTED.[Id]
            VALUES (@Nombre, @TokenHash, @Ua, @Ip, 1, SYSDATETIME());
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Nombre", nombreTerminal.Trim());
        cmd.Parameters.AddWithValue("@TokenHash", hash);
        cmd.Parameters.AddWithValue("@Ua", ua);
        cmd.Parameters.AddWithValue("@Ip", clientIp);

        int id = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
        return (id, token, nombreTerminal.Trim());
    }

    public async Task<GenerarCodigoResponse> GeneratePairingCodeAsync(
        string nombreTerminalSugerido,
        string creadoPor,
        CancellationToken ct = default)
    {
        string code = GenerateShortCode();
        string hash = ComputeSha256Hex(code);
        DateTime expiraEn = DateTime.Now.AddMinutes(30);

        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            INSERT INTO [admin].[CodigosVinculacion] ([CodigoHash], [NombreTerminalSugerido], [ExpiraEn], [Usado], [CreadoPor])
            OUTPUT INSERTED.[Id]
            VALUES (@CodigoHash, @Nombre, @ExpiraEn, 0, @CreadoPor);
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@CodigoHash", hash);
        cmd.Parameters.AddWithValue("@Nombre", nombreTerminalSugerido.Trim());
        cmd.Parameters.AddWithValue("@ExpiraEn", expiraEn);
        cmd.Parameters.AddWithValue("@CreadoPor", creadoPor);

        int codigoId = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
        return new GenerarCodigoResponse(codigoId, code, expiraEn);
    }

    public async Task<(string TerminalToken, string NombreTerminal)?> PairWithCodeOrSecretAsync(
        string codigo,
        string? nombreTerminal,
        string? userAgent,
        string clientIp,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(codigo)) return null;
        string trimmedCode = codigo.Trim();

        string? masterSecret = _configuration["Security:TerminalPairingSecret"];
        if (!string.IsNullOrWhiteSpace(masterSecret) &&
            string.Equals(trimmedCode, masterSecret, StringComparison.Ordinal))
        {
            string name = string.IsNullOrWhiteSpace(nombreTerminal) ? "Terminal Caja" : nombreTerminal.Trim();
            (_, string token, string finalName) = await RegisterTerminalAsync(name, userAgent, clientIp, ct);
            return (token, finalName);
        }

        string codeHash = ComputeSha256Hex(trimmedCode.ToUpperInvariant());
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string findSql = """
            SELECT [Id], [NombreTerminalSugerido]
            FROM [admin].[CodigosVinculacion]
            WHERE [CodigoHash] = @CodigoHash
              AND [Usado] = 0
              AND [ExpiraEn] >= SYSDATETIME();
            """;

        int? codeId = null;
        string suggestedName = "Terminal Caja";
        await using (var findCmd = new SqlCommand(findSql, conn))
        {
            findCmd.Parameters.AddWithValue("@CodigoHash", codeHash);
            await using SqlDataReader r = await findCmd.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct))
            {
                codeId = r.GetInt32(0);
                suggestedName = r.GetString(1);
            }
        }

        if (codeId is null) return null;

        string finalTerminalName = string.IsNullOrWhiteSpace(nombreTerminal) ? suggestedName : nombreTerminal.Trim();
        (int termId, string terminalToken, string savedName) = await RegisterTerminalAsync(finalTerminalName, userAgent, clientIp, ct);

        const string markUsedSql = """
            UPDATE [admin].[CodigosVinculacion]
            SET [Usado] = 1, [TerminalIdVinculada] = @TermId
            WHERE [Id] = @Id;
            """;

        await using var updCmd = new SqlCommand(markUsedSql, conn);
        updCmd.Parameters.AddWithValue("@TermId", termId);
        updCmd.Parameters.AddWithValue("@Id", codeId.Value);
        await updCmd.ExecuteNonQueryAsync(ct);

        return (terminalToken, savedName);
    }

    public async Task<CodigoEstadoResponse?> GetCodigoEstadoAsync(int codigoId, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT c.[Usado], c.[ExpiraEn], ISNULL(t.[NombreTerminal], c.[NombreTerminalSugerido])
            FROM [admin].[CodigosVinculacion] c
            LEFT JOIN [admin].[TerminalesAutorizadas] t ON t.[Id] = c.[TerminalIdVinculada]
            WHERE c.[Id] = @Id;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Id", codigoId);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;

        return new CodigoEstadoResponse(r.GetBoolean(0), r.GetDateTime(1), r.GetString(2));
    }

    public async Task<IReadOnlyList<TerminalDto>> ListTerminalesAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            SELECT [Id], [NombreTerminal], [UserAgentResumen], [IpRegistro], [Activa], [FechaRegistro], [UltimoAcceso]
            FROM [admin].[TerminalesAutorizadas]
            ORDER BY [Activa] DESC, [FechaRegistro] DESC;
            """;

        var list = new List<TerminalDto>();
        await using var cmd = new SqlCommand(sql, conn);
        await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new TerminalDto(
                r.GetInt32(0),
                r.GetString(1),
                r.IsDBNull(2) ? null : r.GetString(2),
                r.IsDBNull(3) ? null : r.GetString(3),
                r.GetBoolean(4),
                r.GetDateTime(5),
                r.IsDBNull(6) ? null : r.GetDateTime(6)));
        }

        return list;
    }

    public async Task<bool> RevokeTerminalAsync(int id, CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = "UPDATE [admin].[TerminalesAutorizadas] SET [Activa] = 0 WHERE [Id] = @Id;";
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Id", id);
        return await cmd.ExecuteNonQueryAsync(ct) > 0;
    }

    private static string GenerateShortCode()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        char[] suffix = new char[4];
        for (int i = 0; i < 4; i++)
        {
            suffix[i] = alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)];
        }
        return $"INC-{new string(suffix)}";
    }

    private static string SummarizeUserAgent(string? ua)
    {
        if (string.IsNullOrWhiteSpace(ua)) return "Navegador desconocido";
        string trimmed = ua.Trim();
        return trimmed.Length > 240 ? trimmed[..240] : trimmed;
    }
}
