using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Issues role-scoped JWT tokens with 3-minute short expiration for Maestro and shift expiration for Cajera.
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

        int expirationMinutes = string.Equals(user.Rol, "Maestro", StringComparison.OrdinalIgnoreCase)
            ? jwtSection.GetValue("MaestroExpirationMinutes", 3)
            : jwtSection.GetValue("CajeraExpirationMinutes", 480);

        DateTime expiresAtUtc = DateTime.UtcNow.AddMinutes(expirationMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Nombre),
            new(ClaimTypes.Role, user.Rol),
            new("schema_scope", string.Equals(user.Rol, "Maestro", StringComparison.OrdinalIgnoreCase) ? "pos,admin" : "pos")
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
