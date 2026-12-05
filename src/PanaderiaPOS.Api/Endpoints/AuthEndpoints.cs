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
            CancellationToken ct) =>
        {
            string clientIp = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";

            if (lockoutService.IsLockedOut(clientIp, out TimeSpan remaining))
            {
                int retrySeconds = Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds));
                httpContext.Response.Headers.RetryAfter = retrySeconds.ToString();
                return Results.Json(
                    new { message = $"Demasiados intentos fallidos. Intenta de nuevo en {retrySeconds}s." },
                    statusCode: StatusCodes.Status429TooManyRequests);
            }

            if (string.IsNullOrWhiteSpace(request.Pin))
            {
                return Results.BadRequest(new { message = "El PIN es requerido." });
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

                if (PinHasher.VerifyPin(request.Pin, candidate.PinHash))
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
            AuthSessionResponse session = tokenService.CreateToken(matchedUser);
            return Results.Ok(session);
        })
        .AllowAnonymous()
        .RequireRateLimiting("auth-login-policy");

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
}
