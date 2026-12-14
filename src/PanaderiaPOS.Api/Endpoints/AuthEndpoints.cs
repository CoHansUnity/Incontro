using System.Security.Claims;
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
            TerminalService terminalService,
            LicenciaOfflineService licenciaService,
            CancellationToken ct) =>
        {
            string clientIp = ClientIpResolver.Resolve(httpContext);

            if (lockoutService.IsLockedOut(clientIp, out TimeSpan remaining))
            {
                int retrySeconds = Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds));
                httpContext.Response.Headers.RetryAfter = retrySeconds.ToString();
                return Results.Json(
                    new { message = "Demasiados intentos seguidos. Espera un momento antes de volver a intentar." },
                    statusCode: StatusCodes.Status429TooManyRequests);
            }

            string? terminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            bool terminalOk = await terminalService.ValidateAndTouchTerminalAsync(terminalToken, ct);
            if (!terminalOk)
            {
                string code = string.IsNullOrWhiteSpace(terminalToken) ? "TERMINAL_NO_AUTORIZADA" : "TERMINAL_REVOCADA";
                string msg = string.IsNullOrWhiteSpace(terminalToken)
                    ? "Este dispositivo no está autorizado. Solicita a un administrador vincularlo nuevamente."
                    : "Esta terminal fue revocada remotamente.";
                return Results.Json(
                    new { code, message = msg },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            if (string.IsNullOrWhiteSpace(request.Pin) || request.Pin.Trim().Length < 6)
            {
                return Results.BadRequest(new { message = "El PIN debe tener al menos 6 dígitos." });
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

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
                return Results.Json(
                    new { message = "PIN incorrecto. Verifica los dígitos e inténtalo de nuevo." },
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            if (string.Equals(matchedUser.Rol, "TomaOrdenes", StringComparison.OrdinalIgnoreCase))
            {
                return Results.Json(
                    new { message = "El rol Toma de Órdenes opera mediante PIN dentro de un turno activo en caja." },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            lockoutService.Reset(clientIp);
            (bool leaseOk, string? leaseCode, string? leaseMsg, OfflineLeaseDto? lease) =
                await licenciaService.IssueLeaseAsync(terminalToken, matchedUser.Id, ct);
            if (!leaseOk)
            {
                return Results.Json(
                    new { code = leaseCode, message = leaseMsg },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            AuthSessionResponse pinSession = tokenService.CreateToken(matchedUser, fromLinkedTerminal: true) with
            {
                OfflineLease = lease
            };
            return Results.Ok(pinSession);
        })
        .AllowAnonymous()
        .RequireRateLimiting("auth-login-policy");

        group.MapPost("/login-remoto", async (
            RemoteLoginRequest request,
            HttpContext httpContext,
            SqlConnectionFactory dbFactory,
            JwtTokenService tokenService,
            LoginLockoutService lockoutService,
            TerminalService terminalService,
            LicenciaOfflineService licenciaService,
            CancellationToken ct) =>
        {
            string clientIp = ClientIpResolver.Resolve(httpContext);

            if (lockoutService.IsLockedOut(clientIp, out TimeSpan remaining))
            {
                int retrySeconds = Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds));
                httpContext.Response.Headers.RetryAfter = retrySeconds.ToString();
                return Results.Json(
                    new { message = "Demasiados intentos seguidos. Espera un momento antes de volver a intentar." },
                    statusCode: StatusCodes.Status429TooManyRequests);
            }

            if (string.IsNullOrWhiteSpace(request.Username) ||
                string.IsNullOrWhiteSpace(request.Password) ||
                request.Password.Length < 8)
            {
                return Results.BadRequest(new { message = "Usuario y contraseña (mín. 8 caracteres) requeridos." });
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Nombre], [PinHash], [Rol], [Activo], [Username], [PasswordHash]
                FROM [admin].[Usuarios]
                WHERE [Activo] = 1
                  AND [Username] = @Username;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Username", request.Username.Trim());
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);

            UsuarioRecord? user = null;
            if (await r.ReadAsync(ct))
            {
                user = new UsuarioRecord(
                    r.GetInt32(0),
                    r.GetString(1),
                    r.GetString(2),
                    r.GetString(3),
                    r.GetBoolean(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.IsDBNull(6) ? null : r.GetString(6));
            }

            if (user is not null && string.Equals(user.Rol, "TomaOrdenes", StringComparison.OrdinalIgnoreCase))
            {
                return Results.Json(
                    new { message = "El rol Toma de Órdenes opera mediante PIN dentro de un turno activo en caja." },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            if (user is null ||
                (!string.Equals(user.Rol, "Administrador", StringComparison.OrdinalIgnoreCase) &&
                 !string.Equals(user.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase)) ||
                string.IsNullOrWhiteSpace(user.PasswordHash) ||
                !PinHasher.VerifyPin(request.Password, user.PasswordHash))
            {
                lockoutService.RegisterFailure(clientIp);
                return Results.Json(
                    new { message = "Usuario o contraseña incorrectos." },
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            lockoutService.Reset(clientIp);
            string? terminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            bool hasLinkedTerminal = !string.IsNullOrWhiteSpace(terminalToken) &&
                await terminalService.ValidateAndTouchTerminalAsync(terminalToken, ct);

            AuthSessionResponse session = tokenService.CreateToken(
                user,
                fromLinkedTerminal: hasLinkedTerminal || request.RecordarDispositivo);

            if (request.RecordarDispositivo)
            {
                string deviceName = string.IsNullOrWhiteSpace(request.NombreDispositivo)
                    ? $"Remoto ({user.Nombre})"
                    : request.NombreDispositivo.Trim();
                string? ua = httpContext.Request.Headers.UserAgent.FirstOrDefault();
                (_, string termToken, string savedName) = await terminalService.RegisterTerminalAsync(deviceName, ua, clientIp, ct);
                session = session with { TerminalToken = termToken, NombreTerminal = savedName };
            }

            string? leaseTerminalToken = session.TerminalToken ?? (hasLinkedTerminal ? terminalToken : null);
            (bool leaseOk, string? leaseCode, string? leaseMsg, OfflineLeaseDto? lease) =
                await licenciaService.IssueLeaseAsync(leaseTerminalToken, user.Id, ct);
            if (!leaseOk && !string.Equals(user.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            {
                return Results.Json(
                    new { code = leaseCode, message = leaseMsg },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            if (lease is not null)
            {
                session = session with { OfflineLease = lease };
            }

            return Results.Ok(session);
        })
        .AllowAnonymous()
        .RequireRateLimiting("auth-login-policy");

        group.MapPost("/renovar", async (
            ClaimsPrincipal principal,
            HttpContext httpContext,
            SqlConnectionFactory dbFactory,
            JwtTokenService tokenService,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            if (!int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out int userId))
            {
                return Results.Json(new { message = "Sesión inválida." }, statusCode: StatusCodes.Status401Unauthorized);
            }

            string? terminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            bool fromLinkedTerminal = false;
            if (!string.IsNullOrWhiteSpace(terminalToken))
            {
                bool terminalOk = await terminalService.ValidateAndTouchTerminalAsync(terminalToken, ct);
                if (!terminalOk)
                {
                    return Results.Json(
                        new { code = "TERMINAL_NO_AUTORIZADA", message = "Este dispositivo ya no está autorizado." },
                        statusCode: StatusCodes.Status403Forbidden);
                }
                fromLinkedTerminal = true;
            }
            else if (string.Equals(principal.FindFirstValue("terminal_linked"), "true", StringComparison.OrdinalIgnoreCase))
            {
                fromLinkedTerminal = true;
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Nombre], [PinHash], [Rol], [Activo]
                FROM [admin].[Usuarios]
                WHERE [Id] = @Id AND [Activo] = 1;
                """;

            await using var cmd = new SqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@Id", userId);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);

            if (!await r.ReadAsync(ct))
            {
                return Results.Json(
                    new { message = "Tu usuario ya no se encuentra activo." },
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            var user = new UsuarioRecord(
                r.GetInt32(0),
                r.GetString(1),
                r.GetString(2),
                r.GetString(3),
                r.GetBoolean(4));

            return Results.Ok(tokenService.CreateToken(user, fromLinkedTerminal));
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/vincular-terminal", async (
            VincularTerminalRequest request,
            HttpContext httpContext,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Codigo) || string.IsNullOrWhiteSpace(request.NombreTerminal))
            {
                return Results.BadRequest(new { message = "Código y nombre de terminal son obligatorios." });
            }

            string clientIp = ClientIpResolver.Resolve(httpContext);
            string? ua = httpContext.Request.Headers.UserAgent.FirstOrDefault();

            (string TerminalToken, string NombreTerminal)? paired = await terminalService.PairWithCodeOrSecretAsync(
                request.Codigo,
                request.NombreTerminal,
                ua,
                clientIp,
                ct);

            if (paired is null)
            {
                return Results.Json(
                    new { message = "Código de vinculación inválido o expirado." },
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            return Results.Ok(new VincularTerminalResponse(paired.Value.TerminalToken, paired.Value.NombreTerminal));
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

        group.MapPost("/renovar-lease-offline", async (
            RenovarLeaseRequest? request,
            ClaimsPrincipal principal,
            HttpContext httpContext,
            LicenciaOfflineService licenciaService,
            CancellationToken ct) =>
        {
            string? terminalToken = httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(terminalToken))
                terminalToken = request?.TerminalToken;

            int? userId = int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out int parsedId)
                ? parsedId
                : null;
            string? rol = principal.FindFirstValue(ClaimTypes.Role);

            (bool leaseOk, string? leaseCode, string? leaseMsg, OfflineLeaseDto? lease) =
                await licenciaService.IssueLeaseAsync(terminalToken, userId, ct);

            if (!leaseOk)
            {
                // Allow SuperAdmin without terminal revocation to still manage license if suspended
                if (string.Equals(rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(leaseCode, "LICENCIA_SUSPENDIDA", StringComparison.OrdinalIgnoreCase))
                {
                    return Results.Ok(new { offlineLease = (OfflineLeaseDto?)null, estadoLicencia = "Suspendida", message = leaseMsg });
                }

                return Results.Json(
                    new { code = leaseCode, message = leaseMsg },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            return Results.Ok(new { offlineLease = lease });
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/verificar-pin", async (
            VerifyOperatorPinRequest req,
            HttpContext httpContext,
            SqlConnectionFactory dbFactory,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            string? deviceToken = httpContext.Request.Headers["X-Device-Token"].FirstOrDefault()
                ?? httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(deviceToken) ||
                !await terminalService.ValidateAndTouchTerminalAsync(deviceToken, ct))
            {
                return Results.Json(
                    new { code = "TERMINAL_NO_AUTORIZADA", message = "Terminal no vinculada o revocada." },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            string pin = req.Pin?.Trim() ?? string.Empty;
            if (!System.Text.RegularExpressions.Regex.IsMatch(pin, @"^\d{6,8}$"))
            {
                await Task.Delay(250, ct);
                return Results.BadRequest(new { message = "El PIN debe tener entre 6 y 8 dígitos numéricos." });
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            TurnoCajaDto? openTurno = await CajaService.GetOpenTurnoAsync(conn, ct);
            if (openTurno is null)
            {
                return Results.Json(
                    new { code = "TURNO_NO_ABIERTO", message = "Debes abrir turno en caja antes de validar PIN." },
                    statusCode: StatusCodes.Status409Conflict);
            }

            const string sql = """
                SELECT [Id], [Nombre], [Rol], [PinHash], [OfflinePinVerifier]
                FROM [admin].[Usuarios]
                WHERE [Activo] = 1 AND [PinHash] IS NOT NULL;
                """;

            int? matchedId = null;
            string matchedNombre = string.Empty;
            string matchedRol = string.Empty;
            string? existingVerifier = null;

            await using (var cmd = new SqlCommand(sql, conn))
            await using (SqlDataReader r = await cmd.ExecuteReaderAsync(ct))
            {
                while (await r.ReadAsync(ct))
                {
                    int usuarioId = r.GetInt32(0);
                    string nombre = r.GetString(1);
                    string rol = r.GetString(2);
                    string pinHash = r.GetString(3);
                    if (PinHasher.VerifyPin(pin, pinHash))
                    {
                        matchedId = usuarioId;
                        matchedNombre = nombre;
                        matchedRol = rol;
                        existingVerifier = r.IsDBNull(4) ? null : r.GetString(4);
                        break;
                    }
                }
            }

            if (matchedId is int uid)
            {
                string expectedVerifier = PinHasher.ComputeOfflinePinVerifier(uid, pin);
                if (!string.Equals(existingVerifier, expectedVerifier, StringComparison.OrdinalIgnoreCase))
                {
                    const string updSql = "UPDATE [admin].[Usuarios] SET [OfflinePinVerifier] = @V WHERE [Id] = @Id;";
                    await using var updCmd = new SqlCommand(updSql, conn);
                    updCmd.Parameters.AddWithValue("@Id", uid);
                    updCmd.Parameters.AddWithValue("@V", expectedVerifier);
                    await updCmd.ExecuteNonQueryAsync(ct);
                }
                return Results.Ok(new { usuarioId = uid, nombre = matchedNombre, rol = matchedRol });
            }

            await Task.Delay(250, ct);
            return Results.Json(
                new { message = "PIN incorrecto. Verifica los dígitos e inténtalo de nuevo." },
                statusCode: StatusCodes.Status401Unauthorized);
        })
        .RequireAuthorization("PosAccess")
        .RequireRateLimiting("auth-login-policy");

        group.MapGet("/operadores-offline", async (
            HttpContext httpContext,
            SqlConnectionFactory dbFactory,
            TerminalService terminalService,
            CancellationToken ct) =>
        {
            string? deviceToken = httpContext.Request.Headers["X-Device-Token"].FirstOrDefault()
                ?? httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(deviceToken) ||
                !await terminalService.ValidateAndTouchTerminalAsync(deviceToken, ct))
            {
                return Results.Json(
                    new { code = "TERMINAL_NO_AUTORIZADA", message = "Terminal no vinculada o revocada." },
                    statusCode: StatusCodes.Status403Forbidden);
            }

            await using SqlConnection conn = dbFactory.CreateConnection();
            await conn.OpenAsync(ct);

            const string sql = """
                SELECT [Id], [Nombre], [Rol], [OfflinePinVerifier]
                FROM [admin].[Usuarios]
                WHERE [Activo] = 1
                ORDER BY [Nombre] ASC;
                """;

            var list = new List<object>();
            await using var cmd = new SqlCommand(sql, conn);
            await using SqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                list.Add(new
                {
                    usuarioId = r.GetInt32(0),
                    nombre = r.GetString(1),
                    rol = r.GetString(2),
                    offlinePinVerifier = r.IsDBNull(3) ? null : r.GetString(3)
                });
            }

            return Results.Ok(list);
        })
        .RequireAuthorization("PosAccess");

        return app;
    }
}

public sealed record VerifyOperatorPinRequest(string Pin);
