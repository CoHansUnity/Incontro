using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Issues role-scoped JWT tokens with 10-min SuperAdmin, 3-min Administrador, and 8h Cajera lifetimes.
/// </summary>
public sealed class JwtTokenService
{
    private readonly IConfiguration _configuration;

    public JwtTokenService(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public AuthSessionResponse CreateToken(UsuarioRecord user)
    {
        IConfigurationSection jwtSection = _configuration.GetSection("Jwt");
        string issuer = jwtSection["Issuer"] ?? "PanaderiaPOS.Api";
        string audience = jwtSection["Audience"] ?? "PanaderiaPOS.Client";
        string signingKey = jwtSection["SigningKey"]
            ?? throw new InvalidOperationException("Jwt:SigningKey is not configured.");

        int expirationMinutes;
        string schemaScope;

        if (string.Equals(user.Rol, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
        {
            expirationMinutes = jwtSection.GetValue("SuperAdminExpirationMinutes", 10);
            schemaScope = "pos,admin,superadmin";
        }
        else if (string.Equals(user.Rol, "Administrador", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(user.Rol, "Maestro", StringComparison.OrdinalIgnoreCase))
        {
            expirationMinutes = jwtSection.GetValue("AdministradorExpirationMinutes", 3);
            schemaScope = "pos,admin";
        }
        else
        {
            expirationMinutes = jwtSection.GetValue("CajeraExpirationMinutes", 480);
            schemaScope = "pos";
        }

        DateTime expiresAtUtc = DateTime.UtcNow.AddMinutes(expirationMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Nombre),
            new(ClaimTypes.Role, user.Rol),
            new("schema_scope", schemaScope)
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expiresAtUtc,
            signingCredentials: credentials);

        string encoded = new JwtSecurityTokenHandler().WriteToken(token);
        return new AuthSessionResponse(encoded, user.Id, user.Nombre, user.Rol, expiresAtUtc);
    }
}
