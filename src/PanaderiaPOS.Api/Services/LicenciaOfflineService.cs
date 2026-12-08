using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

public sealed class LicenciaOfflineService
{
    private const string DefaultBlockMessage =
        "Licencia offline expirada o suspendida. Conéctate a internet para validar tu terminal.";

    private readonly SqlConnectionFactory _connectionFactory;

    public LicenciaOfflineService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task<LicenciaPolicyDto> GetPolicyAsync(CancellationToken ct = default)
    {
        (LicenciaPolicyDto policy, _) = await GetPolicyWithSecretAsync(ct);
        return policy;
    }

    public async Task<LicenciaPolicyDto> UpdatePolicyAsync(UpdateLicenciaPolicyRequest request, CancellationToken ct = default)
    {
        string estado = string.Equals(request.EstadoLicencia?.Trim(), "Suspendida", StringComparison.OrdinalIgnoreCase)
            ? "Suspendida"
            : "Activa";
        int dias = Math.Clamp(request.DiasVigenciaOffline, 1, 30);
        string mensaje = string.IsNullOrWhiteSpace(request.MensajeBloqueo)
            ? DefaultBlockMessage
            : request.MensajeBloqueo.Trim();

        if (mensaje.Length > 300)
            mensaje = mensaje[..300];

        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await EnsureDefaultRowAsync(conn, ct);

        const string sql = """
            UPDATE [admin].[ConfiguracionLicencia]
            SET [EstadoLicencia] = @Estado,
                [DiasVigenciaOffline] = @Dias,
                [MensajeBloqueo] = @Mensaje,
                [ActualizadoUtc] = SYSUTCDATETIME()
            OUTPUT INSERTED.[EstadoLicencia], INSERTED.[DiasVigenciaOffline], INSERTED.[MensajeBloqueo], INSERTED.[ActualizadoUtc]
            WHERE [Id] = 1;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@Estado", estado);
        cmd.Parameters.AddWithValue("@Dias", dias);
        cmd.Parameters.AddWithValue("@Mensaje", mensaje);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            return new LicenciaPolicyDto(
                reader.GetString(0),
                reader.GetInt32(1),
                reader.GetString(2),
                DateTime.SpecifyKind(reader.GetDateTime(3), DateTimeKind.Utc));
        }

        return new LicenciaPolicyDto(estado, dias, mensaje, DateTime.UtcNow);
    }

    public async Task<(bool Allowed, string? ErrorCode, string? ErrorMessage, OfflineLeaseDto? Lease)> IssueLeaseAsync(
        string? rawTerminalToken,
        int? usuarioId,
        CancellationToken ct = default)
    {
        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        (LicenciaPolicyDto policy, string secret) = await ReadPolicyWithSecretAsync(conn, ct);

        if (string.Equals(policy.EstadoLicencia, "Suspendida", StringComparison.OrdinalIgnoreCase))
        {
            return (false, "LICENCIA_SUSPENDIDA", policy.MensajeBloqueo, null);
        }

        bool terminalLinked = false;
        if (!string.IsNullOrWhiteSpace(rawTerminalToken))
        {
            string tokenHash = TerminalService.ComputeSha256Hex(rawTerminalToken.Trim());
            const string termSql = """
                SELECT TOP 1 [Id], [Activa]
                FROM [admin].[TerminalesAutorizadas]
                WHERE [TokenHash] = @TokenHash;
                """;
            await using var termCmd = new SqlCommand(termSql, conn);
            termCmd.Parameters.AddWithValue("@TokenHash", tokenHash);
            await using var reader = await termCmd.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct) || !reader.GetBoolean(1))
            {
                return (false, "TERMINAL_REVOCADA", "Esta terminal fue revocada remotamente.", null);
            }
            terminalLinked = true;
        }

        DateTime issuedAtUtc = DateTime.UtcNow;
        DateTime expiresAtUtc = issuedAtUtc.AddDays(policy.DiasVigenciaOffline);

        var payload = new
        {
            v = 1,
            iat = new DateTimeOffset(issuedAtUtc).ToUnixTimeSeconds(),
            exp = new DateTimeOffset(expiresAtUtc).ToUnixTimeSeconds(),
            days = policy.DiasVigenciaOffline,
            estado = policy.EstadoLicencia,
            uid = usuarioId,
            term = terminalLinked
        };

        string payloadJson = JsonSerializer.Serialize(payload);
        string payloadB64 = Base64UrlEncode(Encoding.UTF8.GetBytes(payloadJson));

        byte[] secretBytes = Encoding.UTF8.GetBytes(secret);
        byte[] sigBytes = HMACSHA256.HashData(secretBytes, Encoding.UTF8.GetBytes(payloadB64));
        string sigB64 = Base64UrlEncode(sigBytes);

        var lease = new OfflineLeaseDto(
            $"{payloadB64}.{sigB64}",
            issuedAtUtc,
            expiresAtUtc,
            policy.DiasVigenciaOffline,
            policy.EstadoLicencia,
            policy.MensajeBloqueo);

        return (true, null, null, lease);
    }

    private async Task<(LicenciaPolicyDto Policy, string SecretoFirma)> GetPolicyWithSecretAsync(CancellationToken ct)
    {
        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        return await ReadPolicyWithSecretAsync(conn, ct);
    }

    private static async Task<(LicenciaPolicyDto Policy, string SecretoFirma)> ReadPolicyWithSecretAsync(
        SqlConnection conn,
        CancellationToken ct)
    {
        await EnsureDefaultRowAsync(conn, ct);

        const string sql = """
            SELECT [EstadoLicencia], [DiasVigenciaOffline], [MensajeBloqueo], [ActualizadoUtc], [SecretoFirma],
                   [EstadoCobroHub], [ProximoVencimientoHub], [UltimoSyncHubUtc]
            FROM [admin].[ConfiguracionLicencia]
            WHERE [Id] = 1;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            throw new InvalidOperationException("No se encontró la configuración de licencia offline.");
        }

        var policy = new LicenciaPolicyDto(
            reader.GetString(0),
            reader.GetInt32(1),
            reader.GetString(2),
            DateTime.SpecifyKind(reader.GetDateTime(3), DateTimeKind.Utc),
            reader.IsDBNull(5) ? null : reader.GetString(5),
            reader.IsDBNull(6) ? null : reader.GetString(6),
            reader.IsDBNull(7) ? null : DateTime.SpecifyKind(reader.GetDateTime(7), DateTimeKind.Utc));
        string secret = reader.GetString(4);
        return (policy, secret);
    }

    private static async Task EnsureDefaultRowAsync(SqlConnection conn, CancellationToken ct)
    {
        const string checkSql = "SELECT COUNT(1) FROM [admin].[ConfiguracionLicencia] WHERE [Id] = 1;";
        await using var checkCmd = new SqlCommand(checkSql, conn);
        int count = Convert.ToInt32(await checkCmd.ExecuteScalarAsync(ct));
        if (count > 0)
            return;

        string generatedSecret = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        const string insertSql = """
            INSERT INTO [admin].[ConfiguracionLicencia]
                ([Id], [EstadoLicencia], [DiasVigenciaOffline], [SecretoFirma], [MensajeBloqueo], [ActualizadoUtc])
            VALUES
                (1, N'Activa', 7, @Secreto, @Mensaje, SYSUTCDATETIME());
            """;
        await using var insertCmd = new SqlCommand(insertSql, conn);
        insertCmd.Parameters.AddWithValue("@Secreto", generatedSecret);
        insertCmd.Parameters.AddWithValue("@Mensaje", DefaultBlockMessage);
        await insertCmd.ExecuteNonQueryAsync(ct);
    }

    private static string Base64UrlEncode(byte[] data)
        => Convert.ToBase64String(data).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
