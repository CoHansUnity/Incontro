using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

public sealed record HubSyncSummary(
    bool Enabled,
    bool IsPrincipalNode,
    bool LicenseSynced,
    string? BillingStatus,
    string? EstadoLicencia,
    int TicketsPushed,
    int TicketsUpdated,
    string? Error = null);

public sealed class HubNegocioSyncService : BackgroundService
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly SqlConnectionFactory _connectionFactory;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<HubNegocioSyncService> _logger;
    private readonly SemaphoreSlim _syncLock = new(1, 1);

    public HubNegocioSyncService(
        SqlConnectionFactory connectionFactory,
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        ILogger<HubNegocioSyncService> logger)
    {
        _connectionFactory = connectionFactory;
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Initial short delay so Kestrel/IIS and SchemaMigrationService finish startup
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(8), stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await SyncNowAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Error en ciclo de sincronización con Hub de Negocio.");
            }

            int intervalSec = Math.Clamp(_configuration.GetValue<int?>("HubNegocio:SyncIntervalSeconds") ?? 120, 30, 3600);
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(intervalSec), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }
    }

    public bool IsPrincipalNode()
    {
        string? envNode = Environment.GetEnvironmentVariable("POS__NodeName");
        string? cfgNode = _configuration["NodeName"];
        string candidate = !string.IsNullOrWhiteSpace(envNode) ? envNode : (cfgNode ?? string.Empty);
        if (candidate.Contains("NODO-B", StringComparison.OrdinalIgnoreCase) ||
            candidate.Contains("Respaldo", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }
        return true;
    }

    private (bool Enabled, string BaseUrl, string InternalKey, string AppId, int TimeoutSeconds) GetHubSettings()
    {
        bool enabled = _configuration.GetValue<bool?>("HubNegocio:Enabled") ?? false;
        string baseUrl = (_configuration["HubNegocio:BaseUrl"] ?? "http://127.0.0.1:3000").TrimEnd('/');
        string key = (_configuration["HubNegocio:InternalKey"] ?? string.Empty).Trim();
        string appId = (_configuration["HubNegocio:AppId"] ?? "incontro-pos").Trim();
        int timeoutSec = Math.Clamp(_configuration.GetValue<int?>("HubNegocio:TimeoutSeconds") ?? 4, 2, 15);
        return (enabled && !string.IsNullOrWhiteSpace(key), baseUrl, key, appId, timeoutSec);
    }

    private HttpClient CreateHubClient(string baseUrl, string internalKey, int timeoutSec)
    {
        HttpClient client = _httpClientFactory.CreateClient();
        client.BaseAddress = new Uri(baseUrl + "/");
        client.Timeout = TimeSpan.FromSeconds(timeoutSec);
        client.DefaultRequestHeaders.Remove("X-Internal-Key");
        client.DefaultRequestHeaders.Add("X-Internal-Key", internalKey);
        client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        return client;
    }

    private static async Task<bool> IsDatabaseWritableAsync(SqlConnection conn, CancellationToken ct)
    {
        const string sql = "SELECT CAST(DATABASEPROPERTYEX(DB_NAME(), 'Updateability') AS NVARCHAR(32));";
        await using var cmd = new SqlCommand(sql, conn);
        string? mode = (await cmd.ExecuteScalarAsync(ct))?.ToString();
        return string.Equals(mode, "READ_WRITE", StringComparison.OrdinalIgnoreCase);
    }

    public async Task<HubSyncSummary> SyncNowAsync(CancellationToken ct = default)
    {
        (bool enabled, string baseUrl, string key, string appId, int timeoutSec) = GetHubSettings();
        if (!enabled)
        {
            return new HubSyncSummary(false, IsPrincipalNode(), false, null, null, 0, 0, "HubNegocio deshabilitado o sin clave.");
        }

        if (!IsPrincipalNode())
        {
            return new HubSyncSummary(true, false, false, null, null, 0, 0, "Nodo en modo Standby.");
        }

        await _syncLock.WaitAsync(ct);
        try
        {
            await using SqlConnection conn = _connectionFactory.CreateConnection();
            await conn.OpenAsync(ct);
            if (!await IsDatabaseWritableAsync(conn, ct))
            {
                return new HubSyncSummary(true, false, false, null, null, 0, 0, "Base de datos en modo solo lectura/standby.");
            }

            using HttpClient client = CreateHubClient(baseUrl, key, timeoutSec);

            (bool licOk, string? billingStatus, string? estadoLic) = await SyncLicenseInternalAsync(conn, client, appId, ct);
            int pushed = await PushUnsyncedTicketsInternalAsync(conn, client, ct);
            int updated = await PullHubTicketsInternalAsync(conn, client, ct);

            return new HubSyncSummary(true, true, licOk, billingStatus, estadoLic, pushed, updated);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Fallo de comunicación con Hub de Negocio (se mantiene estado local/offline).");
            return new HubSyncSummary(true, true, false, null, null, 0, 0, ex.Message);
        }
        finally
        {
            _syncLock.Release();
        }
    }

    public async Task PushTicketByIdAsync(int ticketId, CancellationToken ct = default)
    {
        (bool enabled, string baseUrl, string key, _, int timeoutSec) = GetHubSettings();
        if (!enabled || !IsPrincipalNode()) return;

        try
        {
            await using SqlConnection conn = _connectionFactory.CreateConnection();
            await conn.OpenAsync(ct);
            if (!await IsDatabaseWritableAsync(conn, ct)) return;

            using HttpClient client = CreateHubClient(baseUrl, key, timeoutSec);

            const string sql = """
                SELECT [Id], [Folio], [Tipo], [Modulo], [Prioridad], [Titulo], [Descripcion],
                       [EvidenciaUrl], [UsuarioNombre], [UsuarioRol], [CreadoPor], [Estado], [FechaCreacion]
                FROM [admin].[TicketsSoporte]
                WHERE [Id] = @Id;
                """;
            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", ticketId);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return;

            var payload = new
            {
                id = r.GetInt32(0),
                source = "Incontro",
                sourceBadge = "Panadería Incontro",
                clinicOrSchool = "Panadería Incontro",
                folio = r.IsDBNull(1) ? $"INC-{ticketId}" : r.GetString(1),
                tipo = r.GetString(2),
                modulo = r.GetString(3),
                prioridad = r.GetString(4),
                titulo = r.GetString(5),
                descripcion = r.GetString(6),
                evidenciaUrl = r.IsDBNull(7) ? null : r.GetString(7),
                usuarioNombre = r.IsDBNull(8) ? r.GetString(10) : r.GetString(8),
                usuarioRol = r.IsDBNull(9) ? "Administrador" : r.GetString(9),
                estado = r.GetString(11),
                fechaCreacion = r.GetDateTime(12).ToString("O")
            };
            await r.CloseAsync();

            using var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            using var resp = await client.PostAsync("api/internal/tickets", content, ct);
            if (resp.IsSuccessStatusCode)
            {
                const string markSql = "UPDATE [admin].[TicketsSoporte] SET [SincronizadoHub] = 1 WHERE [Id] = @Id;";
                await using var markCmd = new SqlCommand(markSql, conn);
                markCmd.Parameters.AddWithValue("@Id", ticketId);
                await markCmd.ExecuteNonQueryAsync(ct);
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "No se pudo enviar ticket #{TicketId} al Hub de inmediato; quedará en cola.", ticketId);
        }
    }

    public async Task PushTicketStatusAsync(
        string? folio,
        int ticketId,
        string estado,
        string? dictamen,
        string? respuestaEvaluacion,
        string? vistoPorNombre,
        DateTime? fechaVista,
        string? evaluadoPorNombre,
        DateTime? fechaEvaluacion,
        CancellationToken ct = default)
    {
        (bool enabled, string baseUrl, string key, _, int timeoutSec) = GetHubSettings();
        if (!enabled || !IsPrincipalNode()) return;

        try
        {
            using HttpClient client = CreateHubClient(baseUrl, key, timeoutSec);
            var payload = new
            {
                source = "Incontro",
                id = ticketId,
                folio = folio ?? $"INC-{ticketId}",
                estado,
                dictamen,
                respuestaEvaluacion,
                vistoPorNombre,
                fechaVista = fechaVista?.ToString("O"),
                evaluadoPorNombre,
                fechaEvaluacion = fechaEvaluacion?.ToString("O")
            };
            using var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            await client.PostAsync("api/internal/tickets/status", content, ct);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "No se pudo sincronizar cambio de estado de ticket #{TicketId} con el Hub.", ticketId);
        }
    }

    private async Task<(bool Ok, string? BillingStatus, string? EstadoLicencia)> SyncLicenseInternalAsync(
        SqlConnection conn,
        HttpClient client,
        string appId,
        CancellationToken ct)
    {
        using HttpResponseMessage resp = await client.GetAsync($"api/internal/license-status?appId={Uri.EscapeDataString(appId)}", ct);
        if (!resp.IsSuccessStatusCode)
        {
            return (false, null, null);
        }

        string raw = await resp.Content.ReadAsStringAsync(ct);
        var dto = JsonSerializer.Deserialize<HubLicenseStatusDto>(raw, JsonOpts);
        if (dto is null) return (false, null, null);

        string estadoLic = string.Equals(dto.EstadoLicencia, "Suspendida", StringComparison.OrdinalIgnoreCase)
            ? "Suspendida"
            : "Activa";

        const string sql = """
            UPDATE [admin].[ConfiguracionLicencia]
            SET [EstadoLicencia] = @EstadoLicencia,
                [EstadoCobroHub] = @EstadoCobroHub,
                [ProximoVencimientoHub] = @ProximoVencimientoHub,
                [UltimoSyncHubUtc] = SYSUTCDATETIME(),
                [MensajeBloqueo] = CASE WHEN @EstadoLicencia = N'Suspendida' AND NULLIF(@MensajeBloqueo, N'') IS NOT NULL
                                        THEN @MensajeBloqueo
                                        ELSE [MensajeBloqueo] END,
                [ActualizadoUtc] = CASE WHEN [EstadoLicencia] <> @EstadoLicencia THEN SYSUTCDATETIME() ELSE [ActualizadoUtc] END
            WHERE [Id] = 1;
            """;

        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@EstadoLicencia", estadoLic);
        cmd.Parameters.AddWithValue("@EstadoCobroHub", (object?)dto.BillingStatus ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@ProximoVencimientoHub", (object?)dto.NextDueDate ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@MensajeBloqueo", (object?)dto.MensajeBloqueo ?? DBNull.Value);
        await cmd.ExecuteNonQueryAsync(ct);

        return (true, dto.BillingStatus, estadoLic);
    }

    private static async Task<int> PushUnsyncedTicketsInternalAsync(SqlConnection conn, HttpClient client, CancellationToken ct)
    {
        const string selectSql = """
            SELECT [Id], [Folio], [Tipo], [Modulo], [Prioridad], [Titulo], [Descripcion],
                   [EvidenciaUrl], [UsuarioNombre], [UsuarioRol], [CreadoPor], [Estado], [FechaCreacion]
            FROM [admin].[TicketsSoporte]
            WHERE [SincronizadoHub] = 0;
            """;

        var pending = new List<(int Id, object Payload)>();
        await using (var cmd = new SqlCommand(selectSql, conn))
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                int id = r.GetInt32(0);
                pending.Add((id, new
                {
                    id,
                    source = "Incontro",
                    sourceBadge = "Panadería Incontro",
                    clinicOrSchool = "Panadería Incontro",
                    folio = r.IsDBNull(1) ? $"INC-{id}" : r.GetString(1),
                    tipo = r.GetString(2),
                    modulo = r.GetString(3),
                    prioridad = r.GetString(4),
                    titulo = r.GetString(5),
                    descripcion = r.GetString(6),
                    evidenciaUrl = r.IsDBNull(7) ? null : r.GetString(7),
                    usuarioNombre = r.IsDBNull(8) ? r.GetString(10) : r.GetString(8),
                    usuarioRol = r.IsDBNull(9) ? "Administrador" : r.GetString(9),
                    estado = r.GetString(11),
                    fechaCreacion = r.GetDateTime(12).ToString("O")
                }));
            }
        }

        int pushed = 0;
        foreach (var item in pending)
        {
            using var content = new StringContent(JsonSerializer.Serialize(item.Payload), Encoding.UTF8, "application/json");
            using var resp = await client.PostAsync("api/internal/tickets", content, ct);
            if (resp.IsSuccessStatusCode)
            {
                const string markSql = "UPDATE [admin].[TicketsSoporte] SET [SincronizadoHub] = 1 WHERE [Id] = @Id;";
                await using var markCmd = new SqlCommand(markSql, conn);
                markCmd.Parameters.AddWithValue("@Id", item.Id);
                await markCmd.ExecuteNonQueryAsync(ct);
                pushed++;
            }
        }

        return pushed;
    }

    private static async Task<int> PullHubTicketsInternalAsync(SqlConnection conn, HttpClient client, CancellationToken ct)
    {
        using HttpResponseMessage resp = await client.GetAsync("api/internal/tickets?source=Incontro", ct);
        if (!resp.IsSuccessStatusCode) return 0;

        string raw = await resp.Content.ReadAsStringAsync(ct);
        var list = JsonSerializer.Deserialize<List<HubTicketDto>>(raw, JsonOpts);
        if (list is null || list.Count == 0) return 0;

        int updated = 0;
        foreach (var t in list)
        {
            if (string.IsNullOrWhiteSpace(t.Folio)) continue;

            const string updateSql = """
                UPDATE [admin].[TicketsSoporte]
                SET [Estado] = COALESCE(@Estado, [Estado]),
                    [Dictamen] = COALESCE(@Dictamen, [Dictamen]),
                    [RespuestaEvaluacion] = COALESCE(@RespuestaEvaluacion, [RespuestaEvaluacion]),
                    [RespuestaSoporte] = COALESCE(@RespuestaEvaluacion, [RespuestaSoporte]),
                    [VistoPorNombre] = COALESCE(@VistoPorNombre, [VistoPorNombre]),
                    [FechaVista] = COALESCE(@FechaVista, [FechaVista]),
                    [EvaluadoPorNombre] = COALESCE(@EvaluadoPorNombre, [EvaluadoPorNombre]),
                    [FechaEvaluacion] = COALESCE(@FechaEvaluacion, [FechaEvaluacion]),
                    [FechaRespuesta] = COALESCE(@FechaEvaluacion, [FechaRespuesta]),
                    [SincronizadoHub] = 1
                WHERE [Folio] = @Folio
                  AND (
                    ISNULL([Estado], N'') <> ISNULL(@Estado, ISNULL([Estado], N''))
                    OR ISNULL([Dictamen], N'') <> ISNULL(@Dictamen, ISNULL([Dictamen], N''))
                    OR ISNULL([RespuestaEvaluacion], N'') <> ISNULL(@RespuestaEvaluacion, ISNULL([RespuestaEvaluacion], N''))
                    OR ([FechaVista] IS NULL AND @FechaVista IS NOT NULL)
                    OR ([FechaEvaluacion] IS NULL AND @FechaEvaluacion IS NOT NULL)
                  );
                """;

            await using var cmd = new SqlCommand(updateSql, conn);
            cmd.Parameters.AddWithValue("@Folio", t.Folio);
            cmd.Parameters.AddWithValue("@Estado", (object?)t.Estado ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@Dictamen", (object?)t.Dictamen ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@RespuestaEvaluacion", (object?)t.RespuestaEvaluacion ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@VistoPorNombre", (object?)t.VistoPorNombre ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@FechaVista", ParseNullableUtcToLocal(t.FechaVista));
            cmd.Parameters.AddWithValue("@EvaluadoPorNombre", (object?)t.EvaluadoPorNombre ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@FechaEvaluacion", ParseNullableUtcToLocal(t.FechaEvaluacion));

            int rows = await cmd.ExecuteNonQueryAsync(ct);
            if (rows > 0) updated++;
        }

        return updated;
    }

    private static object ParseNullableUtcToLocal(string? iso)
    {
        if (string.IsNullOrWhiteSpace(iso)) return DBNull.Value;
        if (DateTimeOffset.TryParse(iso, out var dto))
            return dto.LocalDateTime;
        return DBNull.Value;
    }

    private sealed record HubLicenseStatusDto(
        string? AppId,
        string? ClientName,
        string? BillingStatus,
        string? EstadoLicencia,
        string? NextDueDate,
        int DaysRemaining,
        string? MensajeBloqueo);

    private sealed record HubTicketDto(
        string? Folio,
        string? Estado,
        string? Dictamen,
        string? RespuestaEvaluacion,
        string? VistoPorNombre,
        string? FechaVista,
        string? EvaluadoPorNombre,
        string? FechaEvaluacion);
}
