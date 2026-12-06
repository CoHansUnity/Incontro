using System.Security.Claims;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class CorteEndpoints
{
    public static IEndpointRouteBuilder MapCorteEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/cortes").WithTags("Cortes");

        group.MapGet("/preview-x", async (ClaimsPrincipal user, CorteService service, CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            CorteResumenDto preview = await service.PreviewCorteXAsync(operatorName, ct);
            return Results.Ok(preview);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/ejecutar", async (
            EjecutarCorteRequest req,
            ClaimsPrincipal user,
            CorteService service,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                EjecutarCorteResponse result = await service.EjecutarCorteAsync(req, operatorName, ct);
                return Results.Created($"/api/cortes/{result.Corte.Id}", result);
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/historial", async (
            DateOnly? desde,
            DateOnly? hasta,
            CorteService service,
            CancellationToken ct) =>
        {
            DateOnly d1 = desde ?? DateOnly.FromDateTime(DateTime.Today.AddDays(-15));
            DateOnly d2 = hasta ?? DateOnly.FromDateTime(DateTime.Today);
            IReadOnlyList<CorteResumenDto> historial = await service.GetHistorialAsync(d1, d2, ct);
            return Results.Ok(historial);
        })
        .RequireAuthorization("AdminAccess");

        group.MapGet("/exportar-excel", async (
            DateOnly? desde,
            DateOnly? hasta,
            CorteService service,
            CancellationToken ct) =>
        {
            DateOnly d1 = desde ?? DateOnly.FromDateTime(DateTime.Today.AddDays(-15));
            DateOnly d2 = hasta ?? DateOnly.FromDateTime(DateTime.Today);
            byte[] bytes = await service.ExportarExcelAsync(d1, d2, ct);
            return Results.File(
                bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                $"cortes_panaderia_{d1:yyyyMMdd}_{d2:yyyyMMdd}.xlsx");
        })
        .RequireAuthorization("AdminAccess");

        group.MapGet("/transferencias", async (
            DateOnly? desde,
            DateOnly? hasta,
            CorteService service,
            CancellationToken ct) =>
        {
            DateOnly d1 = desde ?? DateOnly.FromDateTime(DateTime.Today);
            DateOnly d2 = hasta ?? DateOnly.FromDateTime(DateTime.Today);
            return Results.Ok(await service.GetTransferenciasAsync(d1, d2, ct));
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/auditoria-folios", async (
            DateOnly? desde,
            DateOnly? hasta,
            CorteService service,
            CancellationToken ct) =>
        {
            DateOnly d1 = desde ?? DateOnly.FromDateTime(DateTime.Today);
            DateOnly d2 = hasta ?? DateOnly.FromDateTime(DateTime.Today);
            return Results.Ok(await service.GetAuditoriaFoliosRangoAsync(d1, d2, ct));
        })
        .RequireAuthorization("PosAccess");

        return app;
    }
}
