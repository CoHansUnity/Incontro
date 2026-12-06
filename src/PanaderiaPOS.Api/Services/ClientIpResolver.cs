using System.Net;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Resolves the real client IP address, trusting Cloudflare/proxy headers only when the socket originates from loopback.
/// </summary>
public static class ClientIpResolver
{
    public static string Resolve(HttpContext httpContext)
    {
        IPAddress? remoteIp = httpContext.Connection.RemoteIpAddress;
        if (remoteIp is null)
        {
            return "unknown";
        }

        bool isLoopback = IPAddress.IsLoopback(remoteIp) ||
                          (remoteIp.IsIPv4MappedToIPv6 && IPAddress.IsLoopback(remoteIp.MapToIPv4()));

        if (isLoopback)
        {
            string? cfIp = httpContext.Request.Headers["CF-Connecting-IP"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(cfIp) && IPAddress.TryParse(cfIp.Trim(), out IPAddress? parsedCf))
            {
                return parsedCf.ToString();
            }

            string? forwarded = httpContext.Request.Headers["X-Forwarded-For"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(forwarded))
            {
                string firstIp = forwarded.Split(',')[0].Trim();
                if (IPAddress.TryParse(firstIp, out IPAddress? parsedFwd))
                {
                    return parsedFwd.ToString();
                }
            }
        }

        return remoteIp.IsIPv4MappedToIPv6 ? remoteIp.MapToIPv4().ToString() : remoteIp.ToString();
    }
}
