using PanaderiaPOS.PrintAgent.Models;
using PanaderiaPOS.PrintAgent.Services;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

string? listenUrl = builder.Configuration["ListenUrl"];
if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("APP_POOL_ID")) &&
    string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ASPNETCORE_PORT")) &&
    string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ASPNETCORE_APPL_PATH")))
{
    builder.WebHost.UseUrls(listenUrl ?? "http://0.0.0.0:5155");
}

builder.Services.AddSingleton<TcpPrinterSender>();
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod());
});

WebApplication app = builder.Build();
app.UseCors();

app.MapGet("/health", (IConfiguration cfg) => Results.Ok(new
{
    status = "ok",
    service = "PanaderiaPOS.PrintAgent",
    dryRun = cfg.GetValue("Printer:DryRun", true),
    printerTarget = $"{cfg["Printer:IpAddress"]}:{cfg.GetValue("Printer:Port", 9100)}"
}));

async Task<IResult> HandlePrintTicket(
    PrintTicketRequest req,
    TcpPrinterSender sender,
    CancellationToken ct)
{
    (byte[] rawBytes, string preview) = EscPosTicketBuilder.Build(req);
    (bool simulated, string target, string? savedFile) = await sender.SendAsync(rawBytes, preview, req.FolioDisplay, ct);

    return Results.Ok(new
    {
        printed = true,
        simulated,
        target,
        savedFile,
        bytes = rawBytes.Length,
        preview
    });
}

async Task<IResult> HandlePrintCorte(
    PrintCorteRequest req,
    TcpPrinterSender sender,
    CancellationToken ct)
{
    (byte[] rawBytes, string preview) = EscPosTicketBuilder.BuildCorte(req);
    string label = $"CORTE-{req.TipoCorte}-{req.FolioFinal}";
    (bool simulated, string target, string? savedFile) = await sender.SendAsync(rawBytes, preview, label, ct);

    return Results.Ok(new
    {
        printed = true,
        simulated,
        target,
        savedFile,
        bytes = rawBytes.Length,
        preview
    });
}

async Task<IResult> HandlePrintRaw(
    PrintRawRequest req,
    TcpPrinterSender sender,
    CancellationToken ct)
{
    if (string.IsNullOrWhiteSpace(req.Base64))
        return Results.BadRequest(new { message = "Base64 requerido." });

    byte[] rawBytes = Convert.FromBase64String(req.Base64);
    (bool simulated, string target, string? savedFile) = await sender.SendRawAsync(
        rawBytes, req.PrinterIp, req.PrinterPort, "RAW", ct);

    return Results.Ok(new
    {
        printed = true,
        simulated,
        target,
        savedFile,
        bytes = rawBytes.Length
    });
}

app.MapPost("/print/ticket", HandlePrintTicket);
app.MapPost("/api/print/ticket", HandlePrintTicket);
app.MapPost("/print/corte", HandlePrintCorte);
app.MapPost("/api/print/corte", HandlePrintCorte);
app.MapPost("/print/raw", HandlePrintRaw);
app.MapPost("/api/print/raw", HandlePrintRaw);

app.Run();
