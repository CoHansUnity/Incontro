using System.Text;
using PanaderiaPOS.PrintAgent.Models;

namespace PanaderiaPOS.PrintAgent.Services;

/// <summary>
/// Formats 80mm ESC/POS thermal tickets with highlighted channel banner, kitchen/bar separators, balances, and paper cut.
/// </summary>
public static class EscPosTicketBuilder
{
    private const int LineWidth = 42;

    private static readonly byte[] EscInit = [0x1B, 0x40];
    private static readonly byte[] AlignCenter = [0x1B, 0x61, 0x01];
    private static readonly byte[] AlignLeft = [0x1B, 0x61, 0x00];
    private static readonly byte[] DoubleSizeOn = [0x1D, 0x21, 0x11];
    private static readonly byte[] NormalSize = [0x1D, 0x21, 0x00];
    private static readonly byte[] ReverseOn = [0x1D, 0x42, 0x01];
    private static readonly byte[] ReverseOff = [0x1D, 0x42, 0x00];
    private static readonly byte[] BoldOn = [0x1B, 0x45, 0x01];
    private static readonly byte[] BoldOff = [0x1B, 0x45, 0x00];
    private static readonly byte[] CutPaper = [0x1D, 0x56, 0x42, 0x00];

    public static (byte[] RawBytes, string PreviewText) Build(PrintTicketRequest req)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Encoding cp850 = Encoding.GetEncoding(850);

        using var ms = new MemoryStream();
        var preview = new StringBuilder();

        void WriteBytes(byte[] bytes) => ms.Write(bytes, 0, bytes.Length);
        void WriteLine(string text = "")
        {
            byte[] encoded = cp850.GetBytes(text + "\n");
            ms.Write(encoded, 0, encoded.Length);
            preview.AppendLine(text);
        }

        string banner = string.Equals(req.TipoCanal, "Domicilio", StringComparison.OrdinalIgnoreCase)
            ? "*** DOMICILIO ***"
            : "*** MOSTRADOR ***";

        WriteBytes(EscInit);
        WriteBytes(AlignCenter);
        WriteBytes(ReverseOn);
        WriteBytes(DoubleSizeOn);
        WriteLine(banner);
        WriteBytes(NormalSize);
        WriteBytes(ReverseOff);

        WriteLine("PANADERIA INCONTRO");
        WriteBytes(AlignLeft);
        WriteLine(new string('-', LineWidth));
        WriteLine($"Folio: {req.FolioDisplay}   Estado: {req.Estado}");
        WriteLine($"Fecha: {req.FechaCreacion:yyyy-MM-dd HH:mm}");
        if (!string.IsNullOrWhiteSpace(req.CajeraNombre))
            WriteLine($"Atendio: {req.CajeraNombre}");

        if (string.Equals(req.TipoCanal, "Domicilio", StringComparison.OrdinalIgnoreCase))
        {
            WriteLine(new string('-', LineWidth));
            WriteBytes(BoldOn);
            WriteLine("DATOS DE ENTREGA:");
            WriteBytes(BoldOff);
            WriteLine($"Cliente: {req.ClienteNombre ?? "N/D"}");
            if (!string.IsNullOrWhiteSpace(req.ClienteTelefono))
                WriteLine($"Tel: {req.ClienteTelefono}");
            if (!string.IsNullOrWhiteSpace(req.ClienteDireccion))
                WriteLine($"Dir: {req.ClienteDireccion}");
        }

        WriteLine(new string('-', LineWidth));

        bool hasCocina = req.Items.Any(i => string.Equals(i.DestinoImpresion, "Cocina", StringComparison.OrdinalIgnoreCase));
        bool hasBarra = req.Items.Any(i => string.Equals(i.DestinoImpresion, "Barra", StringComparison.OrdinalIgnoreCase));
        bool splitByDestino = hasCocina && hasBarra;

        if (splitByDestino)
        {
            WriteGroup("COCINA", req.Items.Where(i => string.Equals(i.DestinoImpresion, "Cocina", StringComparison.OrdinalIgnoreCase)));
            WriteGroup("BARRA", req.Items.Where(i => string.Equals(i.DestinoImpresion, "Barra", StringComparison.OrdinalIgnoreCase)));
        }
        else
        {
            foreach (PrintTicketItem item in req.Items)
                WriteItemLine(item);
        }

        WriteLine(new string('-', LineWidth));
        WriteLine(FormatTotal("SUBTOTAL:", $"${req.Subtotal:0.00}"));

        if (req.Anticipo > 0 && req.SaldoPendiente > 0)
        {
            WriteLine(FormatTotal("ANTICIPO:", $"${req.Anticipo:0.00}"));
            WriteBytes(BoldOn);
            WriteLine(FormatTotal("SALDO PENDIENTE:", $"${req.SaldoPendiente:0.00}"));
            WriteBytes(BoldOff);
        }
        else if (req.SaldoPendiente > 0)
        {
            WriteBytes(BoldOn);
            WriteLine(FormatTotal("POR COBRAR:", $"${req.SaldoPendiente:0.00}"));
            WriteBytes(BoldOff);
        }
        else
        {
            WriteLine(FormatTotal($"PAGADO ({req.MetodoPago ?? "Efectivo"}):", $"${req.Subtotal:0.00}"));
        }

        if (string.Equals(req.MetodoPago, "Transferencia", StringComparison.OrdinalIgnoreCase))
        {
            if (!string.IsNullOrWhiteSpace(req.BancoTransferencia))
                WriteLine($"Banco: {req.BancoTransferencia}");
            if (!string.IsNullOrWhiteSpace(req.ReferenciaTransferencia))
                WriteLine($"Ref./Rastreo: {req.ReferenciaTransferencia}");
            if (!string.IsNullOrWhiteSpace(req.TitularTransferencia))
                WriteLine($"Titular: {req.TitularTransferencia}");
            if (!req.TransferenciaVerificada)
            {
                WriteBytes(BoldOn);
                WriteLine("*** PENDIENTE DE VALIDAR ***");
                WriteBytes(BoldOff);
            }
        }

        WriteLine();
        WriteBytes(AlignCenter);
        WriteLine("Gracias por su preferencia!");
        WriteLine();
        WriteLine();
        WriteBytes(CutPaper);

        return (ms.ToArray(), preview.ToString());

        void WriteGroup(string title, IEnumerable<PrintTicketItem> groupItems)
        {
            WriteBytes(BoldOn);
            WriteLine($"=== [ {title} ] ===");
            WriteBytes(BoldOff);
            foreach (PrintTicketItem item in groupItems)
                WriteItemLine(item);
        }

        void WriteItemLine(PrintTicketItem item)
        {
            string left = $"{item.Cantidad:0.##}x {item.Nombre}";
            string right = $"${item.Importe:0.00}";
            int maxLeft = LineWidth - right.Length - 1;
            if (left.Length > maxLeft) left = left[..maxLeft];
            WriteLine(left.PadRight(LineWidth - right.Length) + right);
        }
    }

    public static (byte[] RawBytes, string PreviewText) BuildCorte(PrintCorteRequest req)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Encoding cp850 = Encoding.GetEncoding(850);

        using var ms = new MemoryStream();
        var preview = new StringBuilder();

        void WriteBytes(byte[] bytes) => ms.Write(bytes, 0, bytes.Length);
        void WriteLine(string text = "")
        {
            byte[] encoded = cp850.GetBytes(text + "\n");
            ms.Write(encoded, 0, encoded.Length);
            preview.AppendLine(text);
        }

        string title = string.Equals(req.TipoCorte, "Z", StringComparison.OrdinalIgnoreCase)
            ? "*** CORTE Z (FINAL) ***"
            : "*** CORTE X (PARCIAL) ***";

        WriteBytes(EscInit);
        WriteBytes(AlignCenter);
        WriteBytes(ReverseOn);
        WriteBytes(DoubleSizeOn);
        WriteLine(title);
        WriteBytes(NormalSize);
        WriteBytes(ReverseOff);
        WriteLine("PANADERIA INCONTRO");
        WriteBytes(AlignLeft);
        WriteLine(new string('-', LineWidth));
        WriteLine($"Fecha: {req.FechaCorte:yyyy-MM-dd HH:mm}");
        WriteLine($"Cajera/Resp: {req.Usuario}");
        WriteLine($"Folios: #{req.FolioInicial} a #{req.FolioFinal}");
        WriteLine(new string('-', LineWidth));
        WriteLine(FormatTotal("MOSTRADOR:", $"${req.TotalMostrador:0.00}"));
        WriteLine(FormatTotal("DOMICILIO:", $"${req.TotalDomicilio:0.00}"));
        WriteLine(new string('-', LineWidth));
        WriteLine(FormatTotal("EFECTIVO:", $"${req.TotalEfectivo:0.00}"));
        WriteLine(FormatTotal("TRANSFERENCIA:", $"${req.TotalTransferencia:0.00}"));
        WriteLine(FormatTotal("TARJETA:", $"${req.TotalTarjeta:0.00}"));
        WriteLine(FormatTotal("PRECIO ABIERTO:", $"${req.TotalPrecioAbierto:0.00}"));
        WriteLine(new string('-', LineWidth));
        WriteLine($"Pagados: {req.FoliosPagadosCount} | Pendientes: {req.FoliosPendientesCount} | Cancelados: {req.FoliosCanceladosCount}");
        if (!string.IsNullOrWhiteSpace(req.Notas))
            WriteLine($"Notas: {req.Notas}");
        WriteLine();
        WriteLine();
        WriteBytes(CutPaper);

        return (ms.ToArray(), preview.ToString());
    }

    private static string FormatTotal(string label, string amount)
    {
        int pad = Math.Max(1, LineWidth - label.Length - amount.Length);
        return label + new string(' ', pad) + amount;
    }
}
