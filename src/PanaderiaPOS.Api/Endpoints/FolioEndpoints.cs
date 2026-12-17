using System.Security.Claims;
using PanaderiaPOS.Api.Models;
using PanaderiaPOS.Api.Services;

namespace PanaderiaPOS.Api.Endpoints;

public static class FolioEndpoints
{
    public static IEndpointRouteBuilder MapFolioEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/api/folios").WithTags("Folios");

        group.MapPost("/", async (
            CreateFolioRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            if (!int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out int cajeraId))
                return Results.Unauthorized();

            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                (FolioDto folio, bool deduplicated) = await folioService.CreateFolioAsync(req, cajeraId, operatorName, ct);
                TicketDocumentDto ticketDocument = EscPosPayloadBuilder.BuildFolioTicketDocument(folio, operatorName);
                return deduplicated
                    ? Results.Ok(new { folio, deduplicated = true, ticketDocument })
                    : Results.Created($"/api/folios/{folio.Id}", new { folio, deduplicated = false, ticketDocument });
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/pendientes-cobro", async (FolioService folioService, CancellationToken ct) =>
        {
            PendientesCobroResponse result = await folioService.GetPendientesCobroAsync(ct);
            return Results.Ok(result);
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/pendientes-validacion", async (FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<FolioDto> list = await folioService.GetPendientesValidacionAsync(ct);
            return Results.Ok(list);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/{id:int}/validar-pago", async (
            int id,
            ValidarPagoCajaRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            if (!int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out int cajeraId))
                return Results.Unauthorized();

            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.ValidarPagoCajaAsync(id, req, cajeraId, operatorName, ct);
                string validador = updated.Pagos?.LastOrDefault()?.UsuarioNombre ?? operatorName;
                TicketDocumentDto ticketDocument = EscPosPayloadBuilder.BuildFolioTicketDocument(updated, validador);
                return Results.Ok(new { folio = updated, ticketDocument });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (UnauthorizedPinException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status401Unauthorized);
            }
            catch (UnauthorizedAccessException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/validar-pagos-caja-lote", async (
            ValidarPagoCajaLoteRequest req,
            FolioService folioService,
            CancellationToken ct) =>
        {
            try
            {
                var result = await folioService.ValidarPagosCajaLoteAsync(req, ct);
                var docs = result.Folios
                    .Select(f => EscPosPayloadBuilder.BuildFolioTicketDocument(f, result.AutorizadoPorNombre))
                    .ToList();
                return Results.Ok(new ValidarPagoCajaLoteResponse(
                    result.Folios,
                    result.TotalConfirmado,
                    result.AutorizadoPorUsuarioId,
                    result.AutorizadoPorNombre,
                    docs));
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (UnauthorizedPinException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status401Unauthorized);
            }
            catch (UnauthorizedAccessException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/facturas-pendientes", async (FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<FacturaPendienteDto> list = await folioService.GetFacturasPendientesAsync(ct);
            return Results.Ok(list);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/{id:int}/solicitar-factura", async (
            int id,
            SolicitarFacturaRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.SolicitarFacturaAsync(id, req, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/{id:int}/marcar-facturada", async (
            int id,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.MarcarFacturaEmitidaAsync(id, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/programados-pendientes", async (FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<FolioDto> result = await folioService.GetProgramadosPendientesAsync(ct);
            return Results.Ok(result);
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/{id:int}/anticipo", async (
            int id,
            DarAnticipoRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.DarAnticipoAsync(id, req, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/{id:int}/partidas", async (
            int id,
            AgregarPartidasPedidoRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.AgregarPartidasPedidoAsync(id, req, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/mesas-abiertas", async (FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<FolioDto> mesas = await folioService.GetMesasAbiertasAsync(ct);
            return Results.Ok(mesas);
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/numero/{numeroFolio:int}", async (
            int numeroFolio,
            FolioService folioService,
            CancellationToken ct) =>
        {
            FolioDto? folio = await folioService.GetFolioByNumeroAsync(numeroFolio, ct);
            return folio is null
                ? Results.NotFound(new { message = $"No existe el Folio #{numeroFolio}." })
                : Results.Ok(new { folio });
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/numero/{numeroFolio:int}/confirmar-entrega", async (
            int numeroFolio,
            HttpRequest httpRequest,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            if (!int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out int usuarioId))
                return Results.Unauthorized();

            ConfirmarEntregaRequest? req = null;
            if (httpRequest.ContentLength is > 0)
            {
                req = await httpRequest.ReadFromJsonAsync<ConfirmarEntregaRequest>(ct);
            }

            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                ConfirmarEntregaResponse result = await folioService.ConfirmarEntregaPorNumeroAsync(numeroFolio, usuarioId, operatorName, req?.Pin, ct);
                return Results.Ok(result);
            }
            catch (UnauthorizedPinException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status401Unauthorized);
            }
            catch (UnauthorizedAccessException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/{id:int}/agregar-mesa", async (
            int id,
            IReadOnlyList<FolioDetalleInput> detalles,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.AgregarPartidasMesaAsync(id, detalles, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPost("/reconcile-mirror", async (
            ReconcileMirrorRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            if (!int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out int cajeraId))
                return Results.Unauthorized();

            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            ReconcileMirrorResponse result = await folioService.ReconcileMirrorAsync(req, cajeraId, operatorName, ct);
            return Results.Ok(result);
        })
        .RequireAuthorization("PosAccess");

        async Task<IResult> HandleLiquidar(
            int id,
            LiquidarFolioRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct)
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.LiquidarFolioAsync(id, req, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (UnauthorizedPinException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status401Unauthorized);
            }
            catch (UnauthorizedAccessException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        }

        group.MapPatch("/{id:int}/liquidar", HandleLiquidar).RequireAuthorization("PosAccess");
        group.MapPost("/{id:int}/liquidar", HandleLiquidar).RequireAuthorization("PosAccess");

        group.MapPost("/liquidar-lote", async (
            LiquidarLoteRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                LiquidarLoteResponse result = await folioService.LiquidarLoteAsync(req, operatorName, ct);
                return Results.Ok(result);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPatch("/{id:int}/editar", async (
            int id,
            EditarFolioRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.EditarFolioAsync(id, req, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapPatch("/{id:int}/cancelar", async (
            int id,
            CancelarFolioRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                FolioDto updated = await folioService.CancelarFolioAsync(id, req, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (UnauthorizedPinException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status401Unauthorized);
            }
            catch (UnauthorizedAccessException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/activos", async (FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<FolioDto> activos = await folioService.GetFoliosActivosAsync(ct);
            return Results.Ok(activos);
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/liquidados-corte-x", async (int? corteId, LiquidadosCorteXService service, CancellationToken ct) =>
        {
            LiquidadosCorteXResponse res = await service.GetLiquidadosCorteXAsync(corteId, ct);
            return Results.Ok(res);
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/recientes", async (int? limit, FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<FolioRecienteDto> recientes = await folioService.GetFoliosRecientesAsync(limit ?? 25, ct);
            return Results.Ok(recientes);
        })
        .RequireAuthorization("PosAccess");

        group.MapGet("/buscar", async (
            DateTime? desde,
            DateTime? hasta,
            string? q,
            string? estado,
            int? page,
            int? pageSize,
            FolioService folioService,
            CancellationToken ct) =>
        {
            BuscarFoliosResponse res = await folioService.BuscarFoliosAsync(
                desde, hasta, q, estado, page ?? 1, pageSize ?? 50, ct);
            return Results.Ok(res);
        })
        .RequireAuthorization("PosAccess");

        app.MapGet("/api/bancos", async (FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<BancoDto> bancos = await folioService.GetBancosActivosAsync(ct);
            return Results.Ok(bancos);
        })
        .WithTags("Catalogo")
        .RequireAuthorization("PosAccess");

        app.MapGet("/api/pos/sugerencias-texto", async (FolioService folioService, CancellationToken ct) =>
        {
            PosSugerenciasTextoResponse res = await folioService.GetSugerenciasTextoAsync(ct);
            return Results.Ok(res);
        })
        .WithTags("POS")
        .RequireAuthorization("PosAccess");

        group.MapGet("/{id:int}/auditoria", async (int id, FolioService folioService, CancellationToken ct) =>
        {
            IReadOnlyList<AuditoriaFolioDto> audit = await folioService.GetAuditoriaByFolioIdAsync(id, ct);
            return Results.Ok(audit);
        })
        .RequireAuthorization("AdminAccess");

        group.MapPatch("/{id:int}/verificar-transferencia", async (
            int id,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Administrador";
            try
            {
                FolioDto updated = await folioService.VerifyTransferAsync(id, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        // Alias /api/pos/folios para compatibilidad
        RouteGroupBuilder posGroup = app.MapGroup("/api/pos/folios").WithTags("FoliosPOS");
        posGroup.MapPost("/", async (
            CreateFolioRequest req,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            if (!int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out int cajeraId))
                return Results.Unauthorized();

            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Cajera";
            try
            {
                (FolioDto folio, bool deduplicated) = await folioService.CreateFolioAsync(req, cajeraId, operatorName, ct);
                TicketDocumentDto ticketDocument = EscPosPayloadBuilder.BuildFolioTicketDocument(folio, operatorName);
                return deduplicated
                    ? Results.Ok(new { folio, deduplicated = true, ticketDocument })
                    : Results.Created($"/api/folios/{folio.Id}", new { folio, deduplicated = false, ticketDocument });
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return Results.Json(new { message = ex.Message }, statusCode: StatusCodes.Status403Forbidden);
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        posGroup.MapPatch("/{id:int}/verificar-transferencia", async (
            int id,
            ClaimsPrincipal user,
            FolioService folioService,
            CancellationToken ct) =>
        {
            string operatorName = user.FindFirstValue(ClaimTypes.Name) ?? "Administrador";
            try
            {
                FolioDto updated = await folioService.VerifyTransferAsync(id, operatorName, ct);
                return Results.Ok(updated);
            }
            catch (FolioConcurrenciaException ex)
            {
                return Results.Conflict(new { code = "FOLIO_MODIFICADO", message = ex.Message });
            }
            catch (TurnoNoAbiertoException ex)
            {
                return Results.Conflict(new { code = "TURNO_NO_ABIERTO", message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(new { message = ex.Message });
            }
        })
        .RequireAuthorization("PosAccess");

        return app;
    }
}
