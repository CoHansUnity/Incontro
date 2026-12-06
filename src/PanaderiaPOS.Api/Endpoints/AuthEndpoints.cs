using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class AuthEndpoints
{
    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/auth").WithTags("Auth");

        group.MapPost("/login", async (
            PinLoginRequest request,
            HttpContext httpContext,
            SqlConnectionFactory dbFactory,
            JwtTokenService tokenService,
            LoginLockoutService lockoutService,
            CancellationToken ct) =>
        {
            string clientIp = ClientIpResolver.Resolve(httpContext);

            if (TryBuildLockoutResult(lockoutService, clientIp, httpContext, out IResult? lockedResult))
            {
                return lockedResult!;
            }

            string? rawTerminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            TerminalAuthorizationResult? terminal = await TerminalAuthService.ValidateAndTouchTerminalAsync(conn, rawTerminalToken, ct);
            if (terminal is null)
            {
                return Results.Json(
                    new { code = "TERMINAL_NO_AUTORIZADA", message = "Terminal no autorizada o revocada." },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            if (string.IsNullOrWhiteSpace(request.Pin) || request.Pin.Trim().Length < 6)
            {
                return Results.BadRequest(new { message = "El PIN debe tener al menos 6 dígitos." });
            }

            const string sql = """
                SELECT [Id], [Nombre], [PinHash], [Rol], [Activo]
                FROM [admin].[Usuarios]
                WHERE [Activo] = 1;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader reader = await cmd.ExecuteReaderAsync(ct);

            UsuarioRecord? matchedUser = null;
            while (await reader.ReadAsync(ct))
            {
                var candidate = new UsuarioRecord(
                    reader.GetInt32(0),
                    reader.GetString(1),
                    reader.GetString(2),
                    reader.GetString(3),
                    reader.GetBoolean(4));

                if (PinHasher.VerifyPin(request.Pin.Trim(), candidate.PinHash))
                {
                    matchedUser = candidate;
                    break;
                }
            }

            if (matchedUser is null)
            {
                lockoutService.RegisterFailure(clientIp);
                return Results.Unauthorized();
            }

            lockoutService.Reset(clientIp);
            AuthSessionResponse session = tokenService.CreateToken(matchedUser) with
            {
                NombreTerminal = terminal.NombreTerminal
            };
            return Results.Ok(session);
        })
        .AllowAnonymous()
        .RequireRateLimiting("auth-login-policy");

        group.MapPost("/login-remoto", async (
            RemoteLoginRequest request,
            HttpContext httpContext,
            SqlConnectionFactory dbFactory,
            JwtTokenService tokenService,
            LoginLockoutService lockoutService,
            CancellationToken ct) =>
        {
            string clientIp = ClientIpResolver.Resolve(httpContext);

            if (TryBuildLockoutResult(lockoutService, clientIp, httpContext, out IResult? lockedResult))
            {
                return lockedResult!;
            }

            if (string.IsNullOrWhiteSpace(request.Username) ||
                string.IsNullOrWhiteSpace(request.Password) ||
                request.Password.Length < 8)
            {
                lockoutService.RegisterFailure(clientIp);
                return Results.Json(
                    new { message = "Usuario o contraseña inválidos." },
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Nombre], [PinHash], [Rol], [Activo], [Username], [PasswordHash]
                FROM [admin].[Usuarios]
                WHERE [Activo] = 1
                  AND [Username] = @Username
                  AND [Rol] IN (N'Administrador', N'SuperAdmin')
                  AND [PasswordHash] IS NOT NULL;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Username", request.Username.Trim());
            await using SqlDataReader reader = await cmd.ExecuteReaderAsync(ct);

            UsuarioRecord? user = null;
            if (await reader.ReadAsync(ct))
            {
                user = new UsuarioRecord(
                    reader.GetInt32(0),
                    reader.GetString(1),
                    reader.GetString(2),
                    reader.GetString(3),
                    reader.GetBoolean(4),
                    reader.IsDBNull(5) ? null : reader.GetString(5),
                    reader.IsDBNull(6) ? null : reader.GetString(6));
            }
            await reader.CloseAsync();

            if (user is null || string.IsNullOrWhiteSpace(user.PasswordHash) ||
                !PinHasher.VerifyPin(request.Password, user.PasswordHash))
            {
                lockoutService.RegisterFailure(clientIp);
                return Results.Json(
                    new { message = "Usuario o contraseña inválidos." },
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            lockoutService.Reset(clientIp);

            string? newTerminalToken = null;
            string? nombreTerminal = null;
            if (request.RecordarDispositivo)
            {
                string deviceName = string.IsNullOrWhiteSpace(request.NombreDispositivo)
                    ? $"Acceso Remoto ({user.Nombre})"
                    : request.NombreDispositivo.Trim();

                string? ua = httpContext.Request.Headers.UserAgent.FirstOrDefault();
                (_, newTerminalToken) = await TerminalAuthService.RegisterTerminalAsync(
                    conn, deviceName, ua, clientIp, ct);
                nombreTerminal = deviceName;
            }

            AuthSessionResponse session = tokenService.CreateToken(user) with
            {
                TerminalToken = newTerminalToken,
                NombreTerminal = nombreTerminal
            };
            return Results.Ok(session);
        })
        .AllowAnonymous()
        .RequireRateLimiting("auth-login-policy");

        group.MapPost("/vincular-terminal", async (
            VincularTerminalRequest request,
            HttpContext httpContext,
            IConfiguration configuration,
            SqlConnectionFactory dbFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.NombreTerminal) ||
                string.IsNullOrWhiteSpace(request.CodigoVinculacion))
            {
                return Results.BadRequest(new { message = "El nombre de la terminal y el código de vinculación son obligatorios." });
            }

            string clientIp = ClientIpResolver.Resolve(httpContext);
            string? ua = httpContext.Request.Headers.UserAgent.FirstOrDefault();
            string cleanName = request.NombreTerminal.Trim();
            string cleanCode = request.CodigoVinculacion.Trim();

            string? masterSecret = configuration["Security:TerminalPairingSecret"];
            bool matchesMaster = !string.IsNullOrWhiteSpace(masterSecret) &&
                                 CryptographicOperations.FixedTimeEquals(
                                     Encoding.UTF8.GetBytes(cleanCode),
                                     Encoding.UTF8.GetBytes(masterSecret.Trim()));

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            if (matchesMaster)
            {
                (_, string token) = await TerminalAuthService.RegisterTerminalAsync(conn, cleanName, ua, clientIp, ct);
                return Results.Ok(new { terminalToken = token, nombreTerminal = cleanName });
            }

            await using SqlTransaction tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);
            try
            {
                string codeHash = TerminalAuthService.HashSecret(cleanCode.ToUpperInvariant());
                const string findCodeSql = """
                    SELECT [Id]
                    FROM [admin].[CodigosVinculacion] WITH (UPDLOCK, ROWLOCK)
                    WHERE [CodigoHash] = @CodigoHash
                      AND [Usado] = 0
                      AND [ExpiraEn] > SYSUTCDATETIME();
                    """;

                int? codigoId = null;
                await using (var findCmd = new SqlCommand(findCodeSql, conn, tx))
                {
                    findCmd.Parameters.AddWithValue("@CodigoHash", codeHash);
                    object? scalar = await findCmd.ExecuteScalarAsync(ct);
                    if (scalar is not null && scalar != DBNull.Value)
                    {
                        codigoId = Convert.ToInt32(scalar);
                    }
                }

                if (!codigoId.HasValue)
                {
                    await tx.RollbackAsync(ct);
                    return Results.Json(
                        new { message = "Código de vinculación inválido o expirado." },
                        statusCode: StatusCodes.Status401Unauthorized);
                }

                (int terminalId, string token) = await TerminalAuthService.RegisterTerminalAsync(
                    conn, cleanName, ua, clientIp, ct, tx);

                const string markUsedSql = """
                    UPDATE [admin].[CodigosVinculacion]
                    SET [Usado] = 1, [TerminalIdVinculada] = @TerminalId
                    WHERE [Id] = @CodigoId;
                    """;

                await using (var markCmd = new SqlCommand(markUsedSql, conn, tx))
                {
                    markCmd.Parameters.AddWithValue("@TerminalId", terminalId);
                    markCmd.Parameters.AddWithValue("@CodigoId", codigoId.Value);
                    await markCmd.ExecuteNonQueryAsync(ct);
                }

                await tx.CommitAsync(ct);
                return Results.Ok(new { terminalToken = token, nombreTerminal = cleanName });
            }
            catch
            {
                await tx.RollbackAsync(ct);
                throw;
            }
        })
        .AllowAnonymous()
        .RequireRateLimiting("auth-pairing-policy");

        group.MapGet("/me", (ClaimsPrincipal user) =>
        {
            return Results.Ok(new
            {
                id = user.FindFirstValue(ClaimTypes.NameIdentifier),
                nombre = user.FindFirstValue(ClaimTypes.Name),
                rol = user.FindFirstValue(ClaimTypes.Role),
                schemaScope = user.FindFirstValue("schema_scope")
            });
        })
        .RequireAuthorization("PosAccess");

        return app;
    }

    private static bool TryBuildLockoutResult(
        LoginLockoutService lockoutService,
        string clientIp,
        HttpContext httpContext,
        out IResult? result)
    {
        if (lockoutService.IsLockedOut(clientIp, out TimeSpan remaining, out bool isGlobal))
        {
            int retrySeconds = Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds));
            httpContext.Response.Headers.RetryAfter = retrySeconds.ToString();
            string msg = isGlobal
                ? $"Circuit Breaker activo por múltiples intentos fallidos. Espera {retrySeconds}s."
                : $"Demasiados intentos fallidos. Intenta de nuevo en {retrySeconds}s.";
            result = Results.Json(new { message = msg }, statusCode: StatusCodes.Status429TooManyRequests);
            return true;
        }

        result = null;
        return false;
    }
}
