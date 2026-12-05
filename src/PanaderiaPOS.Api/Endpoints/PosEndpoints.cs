using System.Security.Claims;

namespace PanaderiaPOS.Api.Endpoints;

public static class PosEndpoints
{
    public static IEndpointRouteBuilder MapPosEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/pos")
            .RequireAuthorization("PosAccess")
            .WithTags("POS");

        group.MapGet("/status", (ClaimsPrincipal user) => Results.Ok(new
        {
            schema = "pos",
            operatorName = user.FindFirstValue(ClaimTypes.Name),
            role = user.FindFirstValue(ClaimTypes.Role),
            message = "Acceso autorizado al esquema operativo pos."
        }));

        return app;
    }
}
