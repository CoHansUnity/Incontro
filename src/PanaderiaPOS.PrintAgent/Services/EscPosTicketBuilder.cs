using System.Globalization;
using System.Text;
using PanaderiaPOS.PrintAgent.Models;

namespace PanaderiaPOS.PrintAgent.Services;

/// <summary>
/// Formats 80mm ESC/POS customer receipts, GS V 1 partial cuts, BARRA/COCINA comandas, and Corte X/Z reports.
/// </summary>
public static class EscPosTicketBuilder
{
    private const int LineWidth = 42;

    private static readonly byte[] EscInit = [0x1B, 0x40];
    private static readonly byte[] AlignCenter = [0x1B, 0x61, 0x01];
    private static readonly byte[] AlignLeft = [0x1B, 0x61, 0x00];
    private static readonly byte[] DoubleWidthOn = [0x1D, 0x21, 0x10];
    private static readonly byte[] DoubleSizeOn = [0x1D, 0x21, 0x11];
    private static readonly byte[] DoubleHeightOn = [0x1D, 0x21, 0x01];
    private static readonly byte[] NormalSize = [0x1D, 0x21, 0x00];
    private static readonly byte[] BoldOn = [0x1B, 0x45, 0x01];
    private static readonly byte[] BoldOff = [0x1B, 0x45, 0x00];
    private static readonly byte[] PartialCut = [0x1D, 0x56, 0x01];
    private static readonly byte[] CutPaper = [0x1D, 0x56, 0x42, 0x00];

    private static readonly byte[] IncontroLogoRaster = BuildIncontroLogoRaster();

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

        bool isParaLlevar = IsTakeoutChannel(req.TipoCanal);
        string folioNorm = req.FolioDisplay.StartsWith('#') ? req.FolioDisplay : $"#{req.FolioDisplay}";
        string fechaStr = req.FechaCreacion.ToString("dd/MM/yyyy hh:mm:ss tt", CultureInfo.InvariantCulture);

        // =====================================================
        // 1. TICKET DEL CLIENTE (80mm)
        // =====================================================
        WriteBytes(EscInit);
        WriteBytes(AlignCenter);
        WriteBytes(IncontroLogoRaster);
        WriteLine();

        WriteBytes(BoldOn);
        WriteBytes(DoubleWidthOn);
        WriteLine("INCONTRO");
        WriteBytes(NormalSize);
        WriteBytes(BoldOff);

        WriteLine("RFC: IMA9612046S8");
        WriteLine("FRAY ANDRES DE URDANETA NO. 1970-B");
        WriteLine("COL. JARDINES DE LA CRUZ 2DA. SECCION");
        WriteLine("GUADALAJARA, JALISCO, MEXICO CP 44950");
        WriteBytes(AlignLeft);
        WriteLine(new string('-', LineWidth));

        WriteLine($"FOLIO: {folioNorm}");
        WriteLine($"FECHA: {fechaStr}");
        WriteLine($"CAJERO: {req.CajeraNombre ?? "Cajera"}");

        if (isParaLlevar)
        {
            bool isDomicilio = string.Equals(req.TipoCanal, "Domicilio", StringComparison.OrdinalIgnoreCase);
            WriteBytes(AlignCenter);
            WriteBytes(BoldOn);
            WriteLine(isDomicilio ? "*** ENVIO A DOMICILIO ***" : "*** PARA LLEVAR ***");
            WriteBytes(BoldOff);
            WriteBytes(AlignLeft);
            if (isDomicilio)
            {
                WriteBytes(BoldOn);
                WriteBytes(DoubleSizeOn);
                int largeWidth = Math.Max(16, LineWidth / 2);
                if (!string.IsNullOrWhiteSpace(req.ClienteNombre))
                {
                    foreach (string ln in WrapText($"CLIENTE: {req.ClienteNombre}", largeWidth))
                        WriteLine(ln);
                }
                if (!string.IsNullOrWhiteSpace(req.ClienteTelefono))
                {
                    foreach (string ln in WrapText($"TEL: {req.ClienteTelefono}", largeWidth))
                        WriteLine(ln);
                }
                WriteBytes(NormalSize);
                WriteBytes(BoldOff);
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(req.ClienteNombre))
                    WriteLine($"CLIENTE: {req.ClienteNombre}");
                if (!string.IsNullOrWhiteSpace(req.ClienteTelefono))
                    WriteLine($"TEL: {req.ClienteTelefono}");
            }
        }
        else
        {
            WriteLine("CANAL: MOSTRADOR");
        }

        WriteLine(new string('-', LineWidth));
        WriteBytes(BoldOn);
        WriteLine("CANT  DESCRIPCION                 IMPORTE");
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));

        foreach (PrintTicketItem item in req.Items)
        {
            string qty = item.Cantidad % 1m == 0m
                ? ((int)item.Cantidad).ToString(CultureInfo.InvariantCulture)
                : item.Cantidad.ToString("0.###", CultureInfo.InvariantCulture);
            string qtyCol = qty.PadRight(5);
            string priceCol = $"${item.Importe:0.00}";
            int descWidth = LineWidth - 6 - priceCol.Length;
            string rawName = (item.Nombre ?? "Articulo").Trim();
            string[] nameParts = rawName.Split(" | ", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            string name = nameParts.Length > 0 ? nameParts[0] : rawName;

            if (name.Length <= descWidth)
            {
                WriteLine($"{qtyCol} {name.PadRight(descWidth)} {priceCol}");
            }
            else
            {
                WriteLine($"{qtyCol} {name[..descWidth]} {priceCol}");
                string rest = name[descWidth..].TrimStart();
                while (rest.Length > 0)
                {
                    int take = Math.Min(descWidth, rest.Length);
                    WriteLine($"      {rest[..take]}");
                    rest = rest[take..].TrimStart();
                }
            }

            for (int pIdx = 1; pIdx < nameParts.Length; pIdx++)
            {
                foreach (string ln in WrapText(nameParts[pIdx], LineWidth - 6))
                    WriteLine($"      {ln}");
            }

            if (!string.IsNullOrWhiteSpace(item.Notas))
            {
                WriteLine($"      > {item.Notas.Trim()}");
            }
        }

        WriteLine(new string('-', LineWidth));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("TOTAL:", $"${req.Subtotal:0.00}"));
        WriteBytes(BoldOff);

        string totalLetras = !string.IsNullOrWhiteSpace(req.TicketDocument?.TotalesDesglose?.TotalEnLetras)
            ? req.TicketDocument.TotalesDesglose.TotalEnLetras
            : ConvertAmountToSpanishWords(req.Subtotal);
        foreach (string line in WrapText($"SON: {totalLetras}", LineWidth))
            WriteLine(line);

        WriteLine(new string('-', LineWidth));
        string metodo = !string.IsNullOrWhiteSpace(req.TicketDocument?.Pagos?.FormaPago)
            ? req.TicketDocument.Pagos.FormaPago.Trim()
            : (string.IsNullOrWhiteSpace(req.MetodoPago) ? "Efectivo" : req.MetodoPago.Trim());
        string metodoDisplay = string.Equals(metodo, "Transferencia", StringComparison.OrdinalIgnoreCase)
            ? "Transferencia"
            : metodo.ToUpperInvariant();
        WriteLine($"FORMA DE PAGO: {metodoDisplay}");

        if (string.Equals(metodo, "Transferencia", StringComparison.OrdinalIgnoreCase))
        {
            if (!string.IsNullOrWhiteSpace(req.BancoTransferencia))
                WriteLine($"BANCO: {req.BancoTransferencia}");
            if (!string.IsNullOrWhiteSpace(req.ReferenciaTransferencia) &&
                !string.Equals(req.ReferenciaTransferencia.Trim(), "WhatsApp Verificado", StringComparison.OrdinalIgnoreCase))
                WriteLine($"REF./RASTREO: {req.ReferenciaTransferencia}");
            if (!req.TransferenciaVerificada)
                WriteLine("*** PENDIENTE DE VALIDAR ***");
        }

        if (req.EfectivoRecibido.HasValue)
            WriteLine(FormatTotal("EFECTIVO RECIBIDO:", $"${req.EfectivoRecibido.Value:0.00}"));
        if (req.Cambio.HasValue)
            WriteLine(FormatTotal("CAMBIO:", $"${req.Cambio.Value:0.00}"));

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

        WriteLine();
        WriteBytes(AlignCenter);
        WriteLine("ESTE NO ES UN COMPROBANTE FISCAL");
        WriteLine("GRACIAS POR SU PREFERENCIA");
        WriteLine();
        WriteLine();

        // =====================================================
        // 2. CORTE PARCIAL (GS V 1) + COMANDAS INTERNAS
        // =====================================================
        var stationGroups = new List<(string Station, List<PrintTicketItem> Items)>();
        var barraItems = req.Items
            .Where(i => string.Equals(i.DestinoImpresion, "Barra", StringComparison.OrdinalIgnoreCase))
            .ToList();
        var cocinaItems = req.Items
            .Where(i => !string.Equals(i.DestinoImpresion, "Barra", StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (barraItems.Count > 0) stationGroups.Add(("BARRA", barraItems));
        if (cocinaItems.Count > 0) stationGroups.Add(("COCINA", cocinaItems));

        if (stationGroups.Count == 0)
        {
            WriteBytes(CutPaper);
            return (ms.ToArray(), preview.ToString());
        }

        for (int idx = 0; idx < stationGroups.Count; idx++)
        {
            WriteBytes(PartialCut);
            preview.AppendLine("--- [ CORTE PARCIAL GS V 1 ] ---");

            (string station, List<PrintTicketItem> items) = stationGroups[idx];

            WriteBytes(EscInit);
            WriteBytes(AlignCenter);
            WriteBytes(BoldOn);
            if (isParaLlevar)
            {
                WriteBytes(DoubleSizeOn);
                WriteLine("*** PARA LLEVAR ***");
                WriteBytes(NormalSize);
            }
            else
            {
                WriteLine("Para llevar en mostrador");
            }
            WriteBytes(BoldOff);

            WriteBytes(AlignLeft);
            WriteLine($"ESTACION: {station}   FOLIO: {folioNorm}");
            WriteLine($"FECHA: {fechaStr}");
            WriteLine($"CAJERO: {req.CajeraNombre ?? "Cajera"}");
            if (!string.IsNullOrWhiteSpace(req.ClienteNombre))
                WriteLine($"CLIENTE: {req.ClienteNombre}");
            WriteLine(new string('=', LineWidth));

            foreach (PrintTicketItem item in items)
            {
                string qty = item.Cantidad % 1m == 0m
                    ? ((int)item.Cantidad).ToString(CultureInfo.InvariantCulture)
                    : item.Cantidad.ToString("0.###", CultureInfo.InvariantCulture);

                string rawName = (item.Nombre ?? "Articulo").Trim();
                string[] nameParts = rawName.Split(" | ", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                string baseName = nameParts.Length > 0 ? nameParts[0] : rawName;

                WriteBytes(BoldOn);
                WriteBytes(DoubleHeightOn);
                WriteLine($"{qty} {baseName}");
                for (int pIdx = 1; pIdx < nameParts.Length; pIdx++)
                {
                    WriteLine($"  > {nameParts[pIdx]}");
                }
                WriteBytes(NormalSize);
                WriteBytes(BoldOff);

                if (!string.IsNullOrWhiteSpace(item.Notas))
                    WriteLine($"  > {item.Notas.Trim()}");
            }

            WriteLine(new string('=', LineWidth));
            WriteLine();
            WriteLine();
        }

        WriteBytes(CutPaper);
        return (ms.ToArray(), preview.ToString());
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

        string tipo = string.Equals(req.TipoCorte, "Z", StringComparison.OrdinalIgnoreCase) ? "Z" : "X";
        DateTime fechaIni = req.FechaInicio ?? req.FechaCorte.Date;
        DateTime fechaFin = req.FechaCorte;

        decimal otros = Math.Max(0m, req.TotalPrecioAbierto);
        decimal saldoFinalCaja = req.TotalEfectivo + req.TotalTarjeta + req.TotalTransferencia + otros
            + req.DepositosEfectivo - req.RetirosEfectivo - req.PropinasPagadas;
        decimal efectivoFinal = req.TotalEfectivo + req.DepositosEfectivo - req.RetirosEfectivo - req.PropinasPagadas;
        decimal totalFormasPago = req.TotalEfectivo + req.TotalTarjeta + req.TotalTransferencia;

        decimal declEfectivo = req.DeclaradoEfectivo ?? efectivoFinal;
        decimal declTarjeta = req.DeclaradoTarjeta ?? req.TotalTarjeta;
        decimal declTransfer = req.DeclaradoTransferencia ?? req.TotalTransferencia;
        decimal declOtros = req.DeclaradoOtros ?? 0m;
        decimal declTotal = declEfectivo + declTarjeta + declTransfer + declOtros;
        decimal diferencia = declTotal - (efectivoFinal + req.TotalTarjeta + req.TotalTransferencia);

        WriteBytes(EscInit);
        WriteBytes(AlignCenter);
        WriteBytes(BoldOn);
        WriteBytes(DoubleWidthOn);
        WriteLine("INCONTRO");
        WriteBytes(NormalSize);
        WriteBytes(BoldOff);
        WriteLine("RFC: IMA9612046S8");
        WriteLine("FRAY ANDRES DE URDANETA NO. 1970-B");
        WriteLine("COL. JARDINES DE LA CRUZ 2DA. SECCION");
        WriteLine("GUADALAJARA, JALISCO, MEXICO CP 44950");
        WriteLine();

        WriteBytes(BoldOn);
        WriteLine($"CORTE DE CAJA {tipo}");
        WriteBytes(BoldOff);
        WriteBytes(AlignLeft);
        WriteLine(new string('-', LineWidth));
        WriteLine($"DEL: {fechaIni:dd/MM/yyyy HH:mm}");
        WriteLine($"AL : {fechaFin:dd/MM/yyyy HH:mm}");
        WriteLine($"TURNO / CAJERA: {req.Usuario}");
        WriteLine($"CAJA - ESTACION: {req.Estacion ?? "CAJA 01"}");
        WriteLine(new string('-', LineWidth));

        WriteBytes(BoldOn);
        WriteLine("CAJA");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("+EFECTIVO:", $"${req.TotalEfectivo:0.00}"));
        WriteLine(FormatTotal("+TARJETA:", $"${req.TotalTarjeta:0.00}"));
        WriteLine(FormatTotal("+TRANSFER:", $"${req.TotalTransferencia:0.00}"));
        WriteLine(FormatTotal("+OTROS:", $"${otros:0.00}"));
        WriteLine(FormatTotal("+DEPOSITOS EFECTIVO:", $"${req.DepositosEfectivo:0.00}"));
        WriteLine(FormatTotal("-RETIROS EFECTIVO:", $"${req.RetirosEfectivo:0.00}"));
        WriteLine(FormatTotal("-PROPINAS PAGADAS:", $"${req.PropinasPagadas:0.00}"));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("=SALDO FINAL:", $"${saldoFinalCaja:0.00}"));
        WriteLine(FormatTotal("EFECTIVO FINAL:", $"${efectivoFinal:0.00}"));
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));

        WriteBytes(BoldOn);
        WriteLine("FORMA DE PAGO VENTAS");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("EFECTIVO:", $"${req.TotalEfectivo:0.00}"));
        WriteLine(FormatTotal("TARJETA DEBITO/CREDITO:", $"${req.TotalTarjeta:0.00}"));
        WriteLine(FormatTotal("TRANSFERENCIA:", $"${req.TotalTransferencia:0.00}"));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("TOTAL FORMAS DE PAGO:", $"${totalFormasPago:0.00}"));
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));

        WriteBytes(BoldOn);
        WriteLine("FORMA DE PAGO PROPINA");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("TARJETA DEBITO/CREDITO:", $"${req.PropinasTarjeta:0.00}"));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("TOTAL FORMAS PAGO PROPINA:", $"${req.PropinasTarjeta:0.00}"));
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));

        WriteLine(FormatTotal("FOLIO INICIAL:", $"#{req.FolioInicial}"));
        WriteLine(FormatTotal("FOLIO FINAL:", $"#{req.FolioFinal}"));
        WriteLine(new string('-', LineWidth));

        WriteBytes(BoldOn);
        WriteLine("DECLARACION DE CAJERO");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("EFECTIVO:", $"${declEfectivo:0.00}"));
        WriteLine(FormatTotal("TARJETA:", $"${declTarjeta:0.00}"));
        WriteLine(FormatTotal("TRANSFER:", $"${declTransfer:0.00}"));
        WriteLine(FormatTotal("OTROS:", $"${declOtros:0.00}"));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("TOTAL:", $"${declTotal:0.00}"));
        string diffPrefix = diferencia >= 0 ? "+" : "-";
        WriteLine(FormatTotal("SOBRANTE(+) O FALTANTE(-):", $"{diffPrefix}${Math.Abs(diferencia):0.00}"));
        WriteBytes(BoldOff);

        if (!string.IsNullOrWhiteSpace(req.Notas))
        {
            WriteLine(new string('-', LineWidth));
            WriteLine($"NOTAS: {req.Notas.Trim()}");
        }

        WriteLine();
        WriteLine();
        WriteBytes(CutPaper);

        return (ms.ToArray(), preview.ToString());
    }

    private static bool IsTakeoutChannel(string? canal) =>
        string.Equals(canal, "Para Llevar", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(canal, "Domicilio", StringComparison.OrdinalIgnoreCase);

    private static string FormatTotal(string label, string amount)
    {
        int pad = Math.Max(1, LineWidth - label.Length - amount.Length);
        return label + new string(' ', pad) + amount;
    }

    private static IEnumerable<string> WrapText(string text, int maxWidth)
    {
        string remaining = text.Trim();
        while (remaining.Length > maxWidth)
        {
            int split = remaining.LastIndexOf(' ', maxWidth);
            if (split <= 0) split = maxWidth;
            yield return remaining[..split].TrimEnd();
            remaining = remaining[split..].TrimStart();
        }
        if (remaining.Length > 0)
            yield return remaining;
    }

    /// <summary>
    /// Generates an ESC/POS GS v 0 1-bit monochrome raster (240x64 px) of the Incontro emblem.
    /// </summary>
    private static byte[] BuildIncontroLogoRaster()
    {
        const int widthPx = 240;
        const int heightPx = 64;
        const int bytesPerRow = widthPx / 8; // 30 bytes
        int cx = widthPx / 2;
        int cy = heightPx / 2;

        byte[] raster = new byte[8 + (bytesPerRow * heightPx)];
        raster[0] = 0x1D; // GS
        raster[1] = 0x76; // v
        raster[2] = 0x30; // 0
        raster[3] = 0x00; // Normal
        raster[4] = (byte)(bytesPerRow & 0xFF);
        raster[5] = (byte)((bytesPerRow >> 8) & 0xFF);
        raster[6] = (byte)(heightPx & 0xFF);
        raster[7] = (byte)((heightPx >> 8) & 0xFF);

        for (int y = 0; y < heightPx; y++)
        {
            for (int x = 0; x < widthPx; x++)
            {
                int dx = x - cx;
                int dy = y - cy;
                double dist = Math.Sqrt(dx * dx + dy * dy);

                bool outerRing = dist >= 27.0 && dist <= 30.0;
                bool innerRing = dist >= 23.0 && dist <= 24.5;
                bool serifTop = Math.Abs(dy + 11) <= 2 && Math.Abs(dx) <= 9;
                bool serifBottom = Math.Abs(dy - 11) <= 2 && Math.Abs(dx) <= 9;
                bool stem = Math.Abs(dx) <= 3 && Math.Abs(dy) <= 12;

                if (outerRing || innerRing || serifTop || serifBottom || stem)
                {
                    int idx = 8 + (y * bytesPerRow) + (x / 8);
                    raster[idx] |= (byte)(0x80 >> (x % 8));
                }
            }
        }

        return raster;
    }

    private static string ConvertAmountToSpanishWords(decimal amount)
    {
        long entero = (long)Math.Floor(Math.Max(0m, amount));
        int centavos = (int)Math.Round((Math.Max(0m, amount) - entero) * 100m, MidpointRounding.AwayFromZero);
        if (centavos == 100)
        {
            entero += 1;
            centavos = 0;
        }

        string words = NumberToSpanishWords(entero);
        return $"{words} PESOS {centavos:00}/100 M.N.";
    }

    private static string NumberToSpanishWords(long n)
    {
        if (n == 0) return "CERO";
        if (n == 1) return "UN";
        if (n < 1000) return ConvertHundreds(n);
        if (n < 1_000_000)
        {
            long miles = n / 1000;
            long resto = n % 1000;
            string milesTxt = miles == 1 ? "MIL" : $"{ConvertHundreds(miles)} MIL";
            return resto == 0 ? milesTxt : $"{milesTxt} {ConvertHundreds(resto)}";
        }
        long millones = n / 1_000_000;
        long rest = n % 1_000_000;
        string millTxt = millones == 1 ? "UN MILLON" : $"{ConvertHundreds(millones)} MILLONES";
        return rest == 0 ? millTxt : $"{millTxt} {NumberToSpanishWords(rest)}";
    }

    private static string ConvertHundreds(long n)
    {
        string[] unidades = ["", "UN", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE"];
        string[] especiales = ["DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISEIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE"];
        string[] decenas = ["", "", "VEINTE", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
        string[] centenas = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];

        if (n == 100) return "CIEN";
        var parts = new List<string>();
        long c = n / 100;
        long r = n % 100;
        if (c > 0) parts.Add(centenas[c]);

        if (r > 0)
        {
            if (r < 10) parts.Add(unidades[r]);
            else if (r < 20) parts.Add(especiales[r - 10]);
            else if (r < 30) parts.Add(r == 20 ? "VEINTE" : $"VEINTI{unidades[r - 20]}");
            else
            {
                long d = r / 10;
                long u = r % 10;
                parts.Add(u == 0 ? decenas[d] : $"{decenas[d]} Y {unidades[u]}");
            }
        }

        return string.Join(' ', parts);
    }
}
