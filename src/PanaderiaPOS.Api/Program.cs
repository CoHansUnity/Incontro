using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Data.SqlClient;
using Microsoft.IdentityModel.Tokens;
using PanaderiaPOS.Api.Data;
using PanaderiaPOS.Api.Endpoints;
using PanaderiaPOS.Api.Services;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<SqlConnectionFactory>();
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<LoginLockoutService>();
builder.Services.AddScoped<SchemaMigrationService>();
builder.Services.AddScoped<UserSeedService>();
builder.Services.AddScoped<ExcelImportService>();
builder.Services.AddScoped<ClienteExcelService>();
builder.Services.AddScoped<FolioService>();
builder.Services.AddScoped<LiquidadosCorteXService>();
builder.Services.AddScoped<CorteService>();
builder.Services.AddScoped<TerminalService>();
builder.Services.AddScoped<ImpresoraService>();
builder.Services.AddScoped<CajaService>();
builder.Services.AddScoped<ExcelReportService>();
builder.Services.AddScoped<ExcelFueraConsecutivoReportService>();
builder.Services.AddScoped<LicenciaOfflineService>();
builder.Services.AddSingleton<HubNegocioSyncService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<HubNegocioSyncService>());
builder.Services.AddHttpClient();

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

IConfigurationSection jwtSection = builder.Configuration.GetSection("Jwt");
string signingKey = jwtSection["SigningKey"]
    ?? throw new InvalidOperationException("Jwt:SigningKey is not configured.");

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtSection["Issuer"],
            ValidateAudience = true,
            ValidAudience = jwtSection["Audience"],
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero
        };
    });

builder.Services.AddAuthorizationBuilder()
    .AddPolicy("PosAccess", policy => policy.RequireRole("Cajera", "Administrador", "SuperAdmin"))
    .AddPolicy("AdminAccess", policy => policy.RequireRole("Administrador", "SuperAdmin"))
    .AddPolicy("SuperAdminAccess", policy => policy.RequireRole("SuperAdmin"));

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { message = "Demasiados intentos. Espera 1 minuto antes de volver a intentar." },
            cancellationToken);
    };

    options.AddPolicy("auth-login-policy", httpContext =>
    {
        string ip = ClientIpResolver.Resolve(httpContext);
        string dev = httpContext.Request.Headers["X-Device-Token"].FirstOrDefault()
            ?? httpContext.Request.Headers["X-Terminal-Token"].FirstOrDefault()
            ?? "none";
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"{ip}:{dev}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });

    options.AddPolicy("auth-pairing-policy", httpContext =>
    {
        string ip = ClientIpResolver.Resolve(httpContext);
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: ip,
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 3,
                Window = TimeSpan.FromHours(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });
});

WebApplication app = builder.Build();

const int maxStartupDbAttempts = 12;
for (int attempt = 1; attempt <= maxStartupDbAttempts; attempt++)
{
    try
    {
        using IServiceScope scope = app.Services.CreateScope();
        SchemaMigrationService migrator = scope.ServiceProvider.GetRequiredService<SchemaMigrationService>();
        await migrator.EnsureSchemaUpgradesAsync();

        UserSeedService seeder = scope.ServiceProvider.GetRequiredService<UserSeedService>();
        await seeder.EnsureDefaultUsersAsync();
        break;
    }
    catch (SqlException ex) when (attempt < maxStartupDbAttempts)
    {
        app.Logger.LogWarning(
            ex,
            "SQL Server aún no está listo al iniciar (intento {Attempt}/{MaxAttempts}). Reintentando en 5s...",
            attempt,
            maxStartupDbAttempts);
        await Task.Delay(TimeSpan.FromSeconds(5));
    }
    catch (SqlException ex)
    {
        app.Logger.LogError(
            ex,
            "No se pudo inicializar/migrar la base de datos tras {MaxAttempts} intentos (60s). El host continuará activo sin abortar w3wp.exe.",
            maxStartupDbAttempts);
    }
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseDefaultFiles();
var contentTypeProvider = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
contentTypeProvider.Mappings[".apk"] = "application/vnd.android.package-archive";
contentTypeProvider.Mappings[".zip"] = "application/zip";

StaticFileOptions staticFileOptions = new()
{
    ContentTypeProvider = contentTypeProvider,
    OnPrepareResponse = ctx =>
    {
        string fileName = ctx.File.Name;
        string reqPath = ctx.Context.Request.Path.Value ?? string.Empty;

        if (fileName.EndsWith(".html", StringComparison.OrdinalIgnoreCase) ||
            fileName.EndsWith(".js", StringComparison.OrdinalIgnoreCase) ||
            fileName.EndsWith(".css", StringComparison.OrdinalIgnoreCase))
        {
            string? contentType = ctx.Context.Response.ContentType;
            if (!string.IsNullOrWhiteSpace(contentType) &&
                !contentType.Contains("charset=", StringComparison.OrdinalIgnoreCase))
            {
                ctx.Context.Response.ContentType = $"{contentType}; charset=utf-8";
            }
        }

        if (fileName.Equals("sw.js", StringComparison.OrdinalIgnoreCase) ||
            fileName.Equals("index.html", StringComparison.OrdinalIgnoreCase) ||
            fileName.Equals("manifest.webmanifest", StringComparison.OrdinalIgnoreCase) ||
            reqPath == "/")
        {
            ctx.Context.Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
            ctx.Context.Response.Headers["Pragma"] = "no-cache";
            ctx.Context.Response.Headers["Expires"] = "0";
        }
        else if (fileName.EndsWith(".html", StringComparison.OrdinalIgnoreCase) ||
                 fileName.EndsWith(".js", StringComparison.OrdinalIgnoreCase) ||
                 fileName.EndsWith(".css", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers["Cache-Control"] = "no-cache, must-revalidate";
            ctx.Context.Response.Headers["Pragma"] = "no-cache";
        }
    }
};
app.UseStaticFiles(staticFileOptions);

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapHealthEndpoints();
app.MapAuthEndpoints();
app.MapPosEndpoints();
app.MapAdminEndpoints();
app.MapCatalogoEndpoints();
app.MapClientesEndpoints();
app.MapFolioEndpoints();
app.MapCorteEndpoints();
app.MapSoporteEndpoints();
app.MapUsuariosEndpoints();
app.MapImpresoraEndpoints();
app.MapCajaEndpoints();
app.MapReportesEndpoints();
app.MapGet("/favicon.ico", () => Results.Redirect("/favicon.svg", permanent: false)).AllowAnonymous();
app.MapFallbackToFile("index.html", staticFileOptions);

app.Run();
