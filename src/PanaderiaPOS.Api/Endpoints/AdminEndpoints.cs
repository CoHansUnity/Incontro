using System.Security.Claims;

namespace PanaderiaPOS.Api.Endpoints;

public static class AdminEndpoints
{
    public static IEndpointRouteBuilder MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/admin")
            .RequireAuthorization("AdminAccess")
            .WithTags("Admin");

        group.MapGet("/status", (ClaimsPrincipal user) => Results.Ok(new
        {
            schema = "admin",
            operatorName = user.FindFirstValue(ClaimTypes.Name),
            role = user.FindFirstValue(ClaimTypes.Role),
            message = "Acceso Maestro autorizado al esquema admin."
        }));

        return app;
    }
}
