using System.Net;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Resolves real client IP safely from Cloudflare/proxy headers only when originating from loopback (cloudflared).
/// </summary>
public static class ClientIpResolver
{
    public static string Resolve(HttpContext context)
    {
        IPAddress? remoteIp = context.Connection.RemoteIpAddress;
        if (remoteIp is not null && IsLoopbackAddress(remoteIp))
        {
            string? cfIp = context.Request.Headers["CF-Connecting-IP"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(cfIp) && IPAddress.TryParse(cfIp.Trim(), out IPAddress? parsedCf))
            {
                return parsedCf.ToString();
            }

            string? xff = context.Request.Headers["X-Forwarded-For"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(xff))
            {
                string first = xff.Split(',')[0].Trim();
                if (IPAddress.TryParse(first, out IPAddress? parsedXff))
                {
                    return parsedXff.ToString();
                }
            }
        }

        return remoteIp?.ToString() ?? "unknown";
    }

    private static bool IsLoopbackAddress(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip)) return true;
        return ip.IsIPv4MappedToIPv6 && IPAddress.IsLoopback(ip.MapToIPv4());
    }
}
