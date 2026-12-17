using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class ReportesEndpoints
{
    public static IEndpointRouteBuilder MapReportesEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/reportes").WithTags("Reportes");

        group.MapGet("/pedidos-produccion", async (
            DateOnly? desde,
            DateOnly? hasta,
            ExcelReportService reportService,
            CancellationToken ct) =>
        {
            DateOnly today = DateOnly.FromDateTime(DateTime.Today);
            DateOnly d = desde ?? today;
            DateOnly h = hasta ?? today;
            PedidosProduccionReportResponse result = await reportService.GetPedidosProduccionAsync(d, h, ct);
            return Results.Ok(result);
        })
        .RequireAuthorization("AdminAccess");

        group.MapGet("/excel-administrativo", async (
            DateOnly? desde,
            DateOnly? hasta,
            ExcelReportService reportService,
            CancellationToken ct) =>
        {
            DateOnly today = DateOnly.FromDateTime(DateTime.Today);
            DateOnly d = desde ?? today;
            DateOnly h = hasta ?? today;
            byte[] bytes = await reportService.GenerateAdministrativeExcelAsync(d, h, ct);
            string fileName = $"Incontro_Reporte_Admin_{d:yyyyMMdd}_{h:yyyyMMdd}.xlsx";
            return Results.File(
                bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                fileName);
        })
        .RequireAuthorization("AdminAccess");

        app.MapGet("/api/admin/reportes/fuera-consecutivo-cancelados-excel", async (
            DateOnly? desde,
            DateOnly? hasta,
            ExcelFueraConsecutivoReportService reportService,
            CancellationToken ct) =>
        {
            DateOnly today = DateOnly.FromDateTime(DateTime.Today);
            DateOnly d = desde ?? today;
            DateOnly h = hasta ?? today;
            byte[] bytes = await reportService.GenerateExcelAsync(d, h, ct);
            string fileName = $"Incontro_Fuera_Consecutivo_Cancelados_{d:yyyyMMdd}_{h:yyyyMMdd}.xlsx";
            return Results.File(
                bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                fileName);
        })
        .RequireAuthorization("AdminAccess");

        return app;
    }
}
