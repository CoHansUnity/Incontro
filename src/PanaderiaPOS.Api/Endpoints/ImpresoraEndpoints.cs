using System.Net.Http.Json;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class ImpresoraEndpoints
{
    public static IEndpointRouteBuilder MapImpresoraEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/config/impresora", async (ImpresoraService service, CancellationToken ct) =>
        {
            ImpresoraConfigDto cfg = await service.GetConfigAsync(ct);
            return Results.Ok(cfg);
        })
        .WithTags("Impresora")
        .RequireAuthorization("PosAccess");

        app.MapPut("/api/config/impresora", async (
            UpdateImpresoraConfigRequest req,
            ImpresoraService service,
            CancellationToken ct) =>
        {
            ImpresoraConfigDto updated = await service.UpdateConfigAsync(req, ct);
            return Results.Ok(updated);
        })
        .WithTags("Impresora")
        .RequireAuthorization("AdminAccess");

        app.MapGet("/api/folios/{id:int}/escpos", async (
            int id,
            ImpresoraService service,
            ILoggerFactory loggerFactory,
            CancellationToken ct) =>
        {
            var found = await service.GetFolioWithCashierAsync(id, ct);
            if (found is null)
                return Results.NotFound(new { message = "Folio no encontrado." });

            ILogger logger = loggerFactory.CreateLogger("ImpresoraEndpoints");
            ImpresoraConfigDto cfg = await service.GetConfigAsync(ct);
            byte[] raw = EscPosPayloadBuilder.BuildFolioTicketBytes(
                found.Value.Folio,
                found.Value.CajeraNombre,
                cfg.CorteParcial,
                cfg.ImprimirComandas,
                logger);
            TicketDocumentDto doc = EscPosPayloadBuilder.BuildFolioTicketDocument(
                found.Value.Folio,
                found.Value.CajeraNombre,
                logger);

            return Results.Ok(new EscPosFolioResponse(
                Convert.ToBase64String(raw),
                cfg.IpImpresora,
                cfg.Puerto,
                cfg.ModoImpresion,
                found.Value.Folio.NumeroFolioConsecutivo,
                doc));
        })
        .WithTags("Impresora")
        .RequireAuthorization("PosAccess");

        app.MapGet("/api/cortes/{id:int}/escpos", async (
            int id,
            ImpresoraService service,
            CancellationToken ct) =>
        {
            CorteResumenDto? corte = await service.GetCorteByIdAsync(id, ct);
            if (corte is null)
                return Results.NotFound(new { message = "Corte no encontrado." });

            ImpresoraConfigDto cfg = await service.GetConfigAsync(ct);
            byte[] raw = EscPosPayloadBuilder.BuildCorteBytes(corte);
            TicketDocumentDto doc = EscPosPayloadBuilder.BuildCorteTicketDocument(corte);

            return Results.Ok(new EscPosCorteResponse(
                Convert.ToBase64String(raw),
                cfg.IpImpresora,
                cfg.Puerto,
                cfg.ModoImpresion,
                doc));
        })
        .WithTags("Impresora")
        .RequireAuthorization("PosAccess");

        app.MapPost("/api/print/test-payload", async (
            ImpresoraService service,
            CancellationToken ct) =>
        {
            ImpresoraConfigDto cfg = await service.GetConfigAsync(ct);
            byte[] raw = EscPosPayloadBuilder.BuildTestPayloadBytes(cfg);

            return Results.Ok(new EscPosCorteResponse(
                Convert.ToBase64String(raw),
                cfg.IpImpresora,
                cfg.Puerto,
                cfg.ModoImpresion));
        })
        .WithTags("Impresora")
        .RequireAuthorization("AdminAccess");

        app.MapGet("/api/print/android-bridge-apk", (IWebHostEnvironment env) =>
        {
            string webRoot = env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot");
            string wwwrootPath = Path.Combine(webRoot, "downloads", "IncontroPrintBridge.apk");
            string fallbackPath = Path.GetFullPath(Path.Combine(env.ContentRootPath, "..", "..", "Entregables", "IncontroPrintBridge.apk"));
            string? filePath = File.Exists(wwwrootPath)
                ? wwwrootPath
                : (File.Exists(fallbackPath) ? fallbackPath : null);

            if (filePath is null)
                return Results.NotFound(new { message = "IncontroPrintBridge.apk no disponible en el servidor." });

            return Results.File(
                filePath,
                contentType: "application/vnd.android.package-archive",
                fileDownloadName: "IncontroPrintBridge.apk");
        })
        .WithTags("Impresora")
        .AllowAnonymous();

        app.MapPost("/api/print/forward-remote", async (
            ForwardRemotePrintRequest req,
            ImpresoraService service,
            IHttpClientFactory httpClientFactory,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Base64))
                return Results.BadRequest(new { message = "Base64 requerido." });

            ImpresoraConfigDto cfg = await service.GetConfigAsync(ct);
            string baseUrl = string.IsNullOrWhiteSpace(cfg.RemoteAgentUrl)
                ? "http://localhost:5155"
                : cfg.RemoteAgentUrl.Trim().TrimEnd('/');

            using HttpClient client = httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(4);

            HttpResponseMessage resp = await client.PostAsJsonAsync(
                $"{baseUrl}/api/print/raw",
                new
                {
                    base64 = req.Base64,
                    printerIp = req.PrinterIp ?? cfg.IpImpresora,
                    printerPort = req.PrinterPort ?? cfg.Puerto
                },
                ct);

            string body = await resp.Content.ReadAsStringAsync(ct);
            return resp.IsSuccessStatusCode
                ? Results.Ok(new { printed = true, target = baseUrl, detail = body })
                : Results.Problem($"PrintAgent remoto devolvió HTTP {(int)resp.StatusCode}", statusCode: 502);
        })
        .WithTags("Impresora")
        .RequireAuthorization("PosAccess");

        return app;
    }
}
