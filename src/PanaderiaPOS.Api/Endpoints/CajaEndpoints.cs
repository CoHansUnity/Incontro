using System.Security.Claims;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class CajaEndpoints
{
    public static IEndpointRouteBuilder MapCajaEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/caja").WithTags("Caja");

        group.MapGet("/turno-actual", async (CajaService service, CancellationToken ct) =>
        {
            TurnoActualResponse result = await service.GetTurnoActualAsync(ct);
            return Results.Ok(result);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/abrir", async (
            AbrirTurnoRequest req,
            ClaimsPrincipal user,
            CajaService service,
            CancellationToken ct) =>
        {
            int cajeroId = int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out int id) ? id : 1;
            string cajeroNombre = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                (bool conflict, TurnoActualResponse response) = await service.AbrirTurnoAsync(req, cajeroId, cajeroNombre, ct);
                if (conflict)
                {
                    return Results.Conflict(new
                    {
                        message = "Ya existe un turno abierto en caja.",
                        turnoActual = response
                    });
                }
                return Results.Ok(response);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(new { message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/movimientos", async (
            CrearMovimientoCajaRequest req,
            ClaimsPrincipal user,
            CajaService service,
            CancellationToken ct) =>
        {
            int cajeroId = int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out int id) ? id : 1;
            string cajeroNombre = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                CrearMovimientoCajaResponse result = await service.RegistrarMovimientoAsync(req, cajeroId, cajeroNombre, ct);
                return Results.Created($"/api/caja/movimientos/{result.Movimiento.Id}", result);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(new { message = ex.Message });
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        return app;
    }
}
