using System.Net.Sockets;

namespace PanaderiaPOS.PrintAgent.Services;

/// <summary>
/// Sends raw ESC/POS bytes to an Ethernet thermal printer on TCP 9100 or simulates output in DryRun mode.
/// </summary>
public sealed class TcpPrinterSender
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<TcpPrinterSender> _logger;

    public TcpPrinterSender(IConfiguration configuration, ILogger<TcpPrinterSender> logger)
    {
        _configuration = configuration;
        _logger = logger;
    }

    public async Task<(bool Simulated, string Target, string? SavedFile)> SendAsync(
        byte[] rawBytes,
        string previewText,
        string folioDisplay,
        CancellationToken ct)
    {
        IConfigurationSection section = _configuration.GetSection("Printer");
        bool dryRun = section.GetValue("DryRun", true);
        string ip = section["IpAddress"] ?? "192.168.100.200";
        int port = section.GetValue("Port", 9100);

        if (dryRun)
        {
            string dir = section["DryRunLogDirectory"] ?? "tickets";
            Directory.CreateDirectory(dir);
            string safeFolio = folioDisplay.Replace("#", "").Replace("/", "_");
            string filePath = Path.Combine(dir, $"ticket_{safeFolio}_{DateTime.Now:yyyyMMdd_HHmmss}.txt");
            await File.WriteAllTextAsync(filePath, previewText, ct);

            _logger.LogInformation("[DRY-RUN] Ticket {Folio} ({Bytes} bytes ESC/POS):\n{Preview}",
                folioDisplay, rawBytes.Length, previewText);

            return (true, $"DryRun:{filePath}", filePath);
        }

        using var client = new TcpClient();
        await client.ConnectAsync(ip, port, ct);
        await using NetworkStream stream = client.GetStream();
        await stream.WriteAsync(rawBytes, ct);
        await stream.FlushAsync(ct);

        _logger.LogInformation("Ticket {Folio} enviado a {Ip}:{Port} ({Bytes} bytes)", folioDisplay, ip, port, rawBytes.Length);
        return (false, $"{ip}:{port}", null);
    }

    public async Task<(bool Simulated, string Target, string? SavedFile)> SendRawAsync(
        byte[] rawBytes,
        string? printerIp,
        int? printerPort,
        string label,
        CancellationToken ct)
    {
        IConfigurationSection section = _configuration.GetSection("Printer");
        bool dryRun = section.GetValue("DryRun", true);
        string ip = string.IsNullOrWhiteSpace(printerIp) ? (section["IpAddress"] ?? "192.168.100.200") : printerIp.Trim();
        int port = printerPort is > 0 and <= 65535 ? printerPort.Value : section.GetValue("Port", 9100);

        if (dryRun)
        {
            string dir = section["DryRunLogDirectory"] ?? "tickets";
            Directory.CreateDirectory(dir);
            string safe = label.Replace("#", "").Replace("/", "_");
            string filePath = Path.Combine(dir, $"raw_{safe}_{DateTime.Now:yyyyMMdd_HHmmss}.bin");
            await File.WriteAllBytesAsync(filePath, rawBytes, ct);
            return (true, $"DryRun:{ip}:{port}", filePath);
        }

        using var client = new TcpClient();
        await client.ConnectAsync(ip, port, ct);
        await using NetworkStream stream = client.GetStream();
        await stream.WriteAsync(rawBytes, ct);
        await stream.FlushAsync(ct);
        return (false, $"{ip}:{port}", null);
    }
}
