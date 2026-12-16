using System.Globalization;
using System.Text;
using PanaderiaPOS.Api.Models;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Centralized ESC/POS binary generator for 80mm Incontro customer receipts, GS V 1 partial cuts, station comandas, Corte X/Z, and test payloads.
/// </summary>
public static class EscPosPayloadBuilder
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

    public static byte[] BuildFolioTicketBytes(
        FolioDto folio,
        string? cajeraNombre,
        bool corteParcial = true,
        bool imprimirComandas = true,
        ILogger? logger = null)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Encoding cp850 = Encoding.GetEncoding(850);
        using var ms = new MemoryStream();

        void WriteBytes(byte[] bytes) => ms.Write(bytes, 0, bytes.Length);
        void WriteLine(string text = "")
        {
            byte[] encoded = cp850.GetBytes(text + "\n");
            ms.Write(encoded, 0, encoded.Length);
        }

        bool isParaLlevar = IsTakeoutChannel(folio.TipoCanal);
        bool isMesaComerAqui = string.Equals(folio.TipoCanal, "Mesa", StringComparison.OrdinalIgnoreCase);
        string folioNorm = $"#{folio.NumeroFolioConsecutivo:D4}";
        string fechaStr = folio.FechaCreacion.ToString("dd/MM/yyyy hh:mm:ss tt", CultureInfo.InvariantCulture);
        string cajero = string.IsNullOrWhiteSpace(cajeraNombre) ? "Cajera" : cajeraNombre.Trim();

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
        if (folio.FolioOrigenId.HasValue)
        {
            WriteBytes(BoldOn);
            WriteLine($"REEMPLAZA FOLIO #{folio.FolioOrigenId.Value}");
            WriteBytes(BoldOff);
        }
        WriteLine($"FECHA: {fechaStr}");
        WriteLine($"CAJERO: {cajero}");
        if (!string.IsNullOrWhiteSpace(folio.TomadoPorNombre))
            WriteLine($"ATENDIO: {folio.TomadoPorNombre}");

        bool isDomicilio = string.Equals(folio.CasoOperativo, "Domicilio", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(folio.TipoCanal, "Domicilio", StringComparison.OrdinalIgnoreCase);
        bool isDomicilioPorCobrar = isDomicilio && folio.SaldoPendiente > 0m;
        string? clienteOrden = !string.IsNullOrWhiteSpace(folio.NombreClienteOrden)
            ? folio.NombreClienteOrden.Trim()
            : (!string.IsNullOrWhiteSpace(folio.ClienteNombre) ? folio.ClienteNombre.Trim() : null);

        string? telOrden = !string.IsNullOrWhiteSpace(folio.TelefonoClienteOrden)
            ? folio.TelefonoClienteOrden.Trim()
            : (!string.IsNullOrWhiteSpace(folio.ClienteTelefono) ? folio.ClienteTelefono.Trim() : null);

        if (isDomicilio)
        {
            WriteBytes(AlignCenter);
            WriteBytes(BoldOn);
            WriteLine(isDomicilioPorCobrar ? "*** POR COBRAR AL ENTREGAR ***" : "*** ENVIO A DOMICILIO ***");
            WriteBytes(BoldOff);
            WriteBytes(AlignLeft);

            // Bloque grande (doble ancho/alto) para contacto y direccion del repartidor
            WriteBytes(BoldOn);
            WriteBytes(DoubleSizeOn);
            int largeWidth = Math.Max(16, LineWidth / 2);
            if (!string.IsNullOrWhiteSpace(clienteOrden))
            {
                foreach (string ln in WrapText($"CLIENTE: {clienteOrden}", largeWidth))
                    WriteLine(ln);
            }
            if (!string.IsNullOrWhiteSpace(folio.ClienteTelefono))
            {
                foreach (string ln in WrapText($"TEL: {folio.ClienteTelefono}", largeWidth))
                    WriteLine(ln);
            }
            if (!string.IsNullOrWhiteSpace(folio.ClienteDireccion))
            {
                foreach (string ln in WrapText($"DIR: {folio.ClienteDireccion}", largeWidth))
                    WriteLine(ln);
            }
            WriteBytes(NormalSize);
            WriteBytes(BoldOff);
        }
        else if (isMesaComerAqui)
        {
            WriteBytes(AlignCenter);
            WriteBytes(BoldOn);
            WriteLine("*** MESA / COMER AQUI ***");
            WriteBytes(BoldOff);
            WriteBytes(AlignLeft);
            if (!string.IsNullOrWhiteSpace(clienteOrden))
            {
                WriteBytes(BoldOn);
                WriteLine($"CLIENTE: {clienteOrden}");
                WriteBytes(BoldOff);
            }
            if (!string.IsNullOrWhiteSpace(telOrden))
                WriteLine($"TEL: {telOrden}");
        }
        else if (isParaLlevar)
        {
            WriteBytes(AlignCenter);
            WriteBytes(BoldOn);
            WriteLine("*** PARA LLEVAR ***");
            WriteBytes(BoldOff);
            WriteBytes(AlignLeft);
            if (!string.IsNullOrWhiteSpace(clienteOrden))
            {
                WriteBytes(BoldOn);
                WriteLine($"CLIENTE: {clienteOrden}");
                WriteBytes(BoldOff);
            }
            if (!string.IsNullOrWhiteSpace(folio.ClienteTelefono))
                WriteLine($"TEL: {folio.ClienteTelefono}");
        }
        else
        {
            WriteLine("CANAL: MOSTRADOR");
            if (!string.IsNullOrWhiteSpace(clienteOrden))
            {
                WriteBytes(BoldOn);
                WriteLine($"CLIENTE: {clienteOrden}");
                WriteBytes(BoldOff);
            }
            if (!string.IsNullOrWhiteSpace(telOrden))
                WriteLine($"TEL: {telOrden}");
        }

        WriteLine(new string('-', LineWidth));
        WriteBytes(BoldOn);
        WriteLine("CANT  DESCRIPCION                 IMPORTE");
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));

        foreach (FolioDetalleDto item in folio.Detalles)
        {
            string qty = item.Cantidad % 1m == 0m
                ? ((int)item.Cantidad).ToString(CultureInfo.InvariantCulture)
                : item.Cantidad.ToString("0.###", CultureInfo.InvariantCulture);
            string qtyCol = qty.PadRight(5);
            string priceCol = $"${item.Importe:0.00}";
            int descWidth = LineWidth - 6 - priceCol.Length;
            string rawName = (item.DescripcionLibre ?? item.ProductoNombre ?? "Articulo").Trim();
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
        }

        WriteLine(new string('-', LineWidth));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("TOTAL:", $"${folio.Subtotal:0.00}"));
        WriteBytes(BoldOff);

        foreach (string line in WrapText($"SON: {ConvertAmountToSpanishWords(folio.Subtotal)}", LineWidth))
            WriteLine(line);

        WriteLine(new string('-', LineWidth));
        string? rawMetodo = folio.SaldoPendiente <= 0m && !string.IsNullOrWhiteSpace(folio.MetodoPagoLiquidacion)
            ? folio.MetodoPagoLiquidacion
            : folio.MetodoPago;
        string metodo = string.IsNullOrWhiteSpace(rawMetodo) ? "Efectivo" : rawMetodo.Trim();
        string metodoDisplay = string.Equals(metodo, "Transferencia", StringComparison.OrdinalIgnoreCase)
            ? "Transferencia"
            : metodo.ToUpperInvariant();
        WriteLine($"FORMA DE PAGO: {metodoDisplay}");

        if (folio.Pagos is { Count: > 1 })
        {
            foreach (FolioPagoDto p in folio.Pagos)
            {
                WriteLine(FormatTotal($"  PAGO {p.MetodoPago.ToUpperInvariant()}:", $"${p.Monto:0.00}"));
            }
        }

        if (string.Equals(metodo, "Transferencia", StringComparison.OrdinalIgnoreCase))
        {
            var (montoTransferido, propinaRepartidor) = ParseTransferNotes(folio.Notas);
            if (montoTransferido.HasValue)
                WriteLine(FormatTotal("MONTO TRANSFERIDO:", $"${montoTransferido.Value:0.00}"));
            if (propinaRepartidor.HasValue && propinaRepartidor.Value > 0m)
            {
                WriteBytes(BoldOn);
                WriteLine(FormatTotal("PROPINA REPARTIDOR:", $"${propinaRepartidor.Value:0.00}"));
                WriteBytes(BoldOff);
            }
            if (!string.IsNullOrWhiteSpace(folio.BancoTransferencia))
                WriteLine($"BANCO: {folio.BancoTransferencia}");
            if (!folio.TransferenciaVerificada)
                WriteLine("*** PENDIENTE DE VALIDAR ***");
        }

        if (folio.EfectivoRecibido.HasValue)
            WriteLine(FormatTotal("EFECTIVO RECIBIDO:", $"${folio.EfectivoRecibido.Value:0.00}"));
        if (folio.Cambio.HasValue)
            WriteLine(FormatTotal("CAMBIO:", $"${folio.Cambio.Value:0.00}"));

        if (folio.PagoConEfectivo.HasValue)
        {
            WriteBytes(BoldOn);
            WriteLine(FormatTotal("PAGA CON:", $"${folio.PagoConEfectivo.Value:0.00}"));
            WriteLine(FormatTotal("VUELTO REPARTIDOR:", $"${(folio.VueltoDomicilio ?? 0m):0.00}"));
            WriteBytes(BoldOff);
        }

        if (!string.IsNullOrWhiteSpace(folio.CondicionPago))
            WriteLine($"CONDICION: {folio.CondicionPago.ToUpperInvariant()}");
        if (folio.RequiereFactura)
            WriteLine("REQUIERE FACTURA: SI");
        if (!string.IsNullOrWhiteSpace(folio.AutorizadoPorNombre))
            WriteLine($"AUTORIZADO POR: {folio.AutorizadoPorNombre}");
        if (!string.IsNullOrWhiteSpace(folio.NumeroMesa))
            WriteLine($"*** MESA #{folio.NumeroMesa} ***");

        if (string.Equals(folio.CasoOperativo, "PasteleriaEspecial", StringComparison.OrdinalIgnoreCase))
        {
            WriteLine(new string('-', LineWidth));
            WriteBytes(BoldOn);
            WriteLine("*** PEDIDO ESPECIAL PASTELERIA ***");
            WriteBytes(BoldOff);
            if (folio.FechaHoraEntrega.HasValue)
                WriteLine($"ENTREGA: {folio.FechaHoraEntrega.Value:dd/MM/yyyy HH:mm}");
            if (!string.IsNullOrWhiteSpace(folio.DetallesPastelJson))
            {
                try
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(folio.DetallesPastelJson);
                    foreach (var prop in doc.RootElement.EnumerateObject())
                    {
                        string val = prop.Value.GetString() ?? prop.Value.ToString();
                        if (!string.IsNullOrWhiteSpace(val))
                        {
                            foreach (string ln in WrapText($"{prop.Name.ToUpperInvariant()}: {val}", LineWidth))
                                WriteLine(ln);
                        }
                    }
                }
                catch (Exception ex)
                {
                    logger?.LogWarning(ex, "Error al parsear DetallesPastelJson para Folio #{NumeroFolio}", folio.NumeroFolioConsecutivo);
                }
            }
        }

        if (folio.Anticipo > 0 && folio.SaldoPendiente > 0)
        {
            WriteLine(FormatTotal("ANTICIPO:", $"${folio.Anticipo:0.00}"));
            WriteBytes(BoldOn);
            WriteLine(FormatTotal("SALDO PENDIENTE:", $"${folio.SaldoPendiente:0.00}"));
            WriteBytes(BoldOff);
        }
        else if (folio.SaldoPendiente > 0)
        {
            WriteBytes(BoldOn);
            string lbl = string.Equals(folio.CasoOperativo, "Domicilio", StringComparison.OrdinalIgnoreCase)
                ? "TOTAL A COBRAR:"
                : "POR COBRAR:";
            WriteLine(FormatTotal(lbl, $"${folio.SaldoPendiente:0.00}"));
            WriteBytes(BoldOff);
        }

        WriteLine();
        WriteBytes(AlignCenter);
        WriteLine("ESTE NO ES UN COMPROBANTE FISCAL");
        WriteLine("GRACIAS POR SU PREFERENCIA");
        WriteLine();
        WriteLine();

        bool isMesaAbierta = string.Equals(folio.EstadoPago, "AbiertaMesa", StringComparison.OrdinalIgnoreCase);
        bool isPendienteValidacion = string.Equals(folio.Estado, "PendienteValidacionCaja", StringComparison.OrdinalIgnoreCase);
        bool soloComanda = isMesaAbierta || isPendienteValidacion;
        if (soloComanda)
        {
            ms.SetLength(0);
        }

        if ((!imprimirComandas && !isPendienteValidacion) || folio.Detalles.Count == 0)
        {
            if (isPendienteValidacion)
            {
                WriteBytes(EscInit);
                WriteBytes(AlignCenter);
                WriteBytes(BoldOn);
                WriteLine("PENDIENTE DE VALIDACION EN CAJA");
                WriteBytes(BoldOff);
                WriteBytes(AlignLeft);
                WriteLine($"FOLIO: {folioNorm}   FECHA: {fechaStr}");
                WriteLine($"VENDEDOR: {folio.VendedorNombre ?? cajero}");
                if (!string.IsNullOrWhiteSpace(clienteOrden))
                    WriteLine($"CLIENTE: {clienteOrden}");
                WriteLine(new string('-', LineWidth));
            }
            WriteBytes(corteParcial ? PartialCut : CutPaper);
            return ms.ToArray();
        }

        var stationGroups = new List<(string Station, List<FolioDetalleDto> Items)>();
        var barraItems = folio.Detalles
            .Where(i => string.Equals(i.DestinoImpresion, "Barra", StringComparison.OrdinalIgnoreCase))
            .ToList();
        var cocinaItems = folio.Detalles
            .Where(i => !string.Equals(i.DestinoImpresion, "Barra", StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (barraItems.Count > 0) stationGroups.Add(("BARRA", barraItems));
        if (cocinaItems.Count > 0) stationGroups.Add(("COCINA", cocinaItems));

        foreach ((string station, List<FolioDetalleDto> items) in stationGroups)
        {
            if (!soloComanda)
                WriteBytes(corteParcial ? PartialCut : CutPaper);

            WriteBytes(EscInit);
            WriteBytes(AlignCenter);
            WriteBytes(BoldOn);
            if (isPendienteValidacion)
            {
                WriteLine("PENDIENTE DE VALIDACION EN CAJA");
            }
            if (!string.IsNullOrWhiteSpace(folio.NumeroMesa))
            {
                WriteBytes(DoubleSizeOn);
                WriteLine($"*** MESA #{folio.NumeroMesa} ***");
                WriteBytes(NormalSize);
            }
            else if (string.Equals(folio.CasoOperativo, "PasteleriaEspecial", StringComparison.OrdinalIgnoreCase))
            {
                WriteBytes(DoubleSizeOn);
                WriteLine("*** PASTELERIA ***");
                WriteBytes(NormalSize);
            }
            else if (isMesaComerAqui)
            {
                WriteBytes(DoubleSizeOn);
                WriteLine("*** MESA / COMER AQUI ***");
                WriteBytes(NormalSize);
            }
            else if (isParaLlevar)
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
            if (folio.FolioOrigenId.HasValue)
            {
                WriteBytes(BoldOn);
                WriteLine($"REEMPLAZA FOLIO #{folio.FolioOrigenId.Value}");
                WriteBytes(BoldOff);
            }
            WriteLine($"FECHA: {fechaStr}");
            WriteLine($"CAJERO: {cajero}");
            if (!string.IsNullOrWhiteSpace(clienteOrden))
            {
                WriteBytes(BoldOn);
                WriteLine($"CLIENTE: {clienteOrden}");
                WriteBytes(BoldOff);
            }
            if (!string.IsNullOrWhiteSpace(telOrden))
                WriteLine($"TEL: {telOrden}");
            if (folio.PagoConEfectivo.HasValue)
            {
                WriteBytes(BoldOn);
                WriteLine(FormatTotal("PAGA CON:", $"${folio.PagoConEfectivo.Value:0.00}"));
                WriteLine(FormatTotal("VUELTO REPARTIDOR:", $"${(folio.VueltoDomicilio ?? 0m):0.00}"));
                WriteBytes(BoldOff);
            }
            if (folio.FechaHoraEntrega.HasValue)
                WriteLine($"ENTREGA: {folio.FechaHoraEntrega.Value:dd/MM/yyyy HH:mm}");
            WriteLine(new string('=', LineWidth));

            foreach (FolioDetalleDto item in items)
            {
                string qty = item.Cantidad % 1m == 0m
                    ? ((int)item.Cantidad).ToString(CultureInfo.InvariantCulture)
                    : item.Cantidad.ToString("0.###", CultureInfo.InvariantCulture);
                string rawName = (item.DescripcionLibre ?? item.ProductoNombre ?? "Articulo").Trim();
                string[] nameParts = rawName.Split(" | ", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                string baseName = nameParts.Length > 0 ? nameParts[0] : rawName;

                WriteBytes(BoldOn);
                WriteBytes(DoubleHeightOn);
                WriteLine($"{qty} {baseName}");
                WriteBytes(NormalSize);
                WriteBytes(BoldOff);
                for (int pIdx = 1; pIdx < nameParts.Length; pIdx++)
                {
                    string part = nameParts[pIdx];
                    bool isVariantOrFlavor =
                        part.StartsWith("Sabor:", StringComparison.OrdinalIgnoreCase) ||
                        part.StartsWith("Tamaño:", StringComparison.OrdinalIgnoreCase) ||
                        part.StartsWith("Tamano:", StringComparison.OrdinalIgnoreCase) ||
                        part.StartsWith("Presentación:", StringComparison.OrdinalIgnoreCase) ||
                        part.StartsWith("Presentacion:", StringComparison.OrdinalIgnoreCase);

                    if (isVariantOrFlavor)
                    {
                        WriteBytes(BoldOn);
                        WriteBytes(DoubleSizeOn);
                        WriteLine($"  > {part}");
                        WriteBytes(NormalSize);
                        WriteBytes(BoldOff);
                    }
                    else
                    {
                        WriteBytes(NormalSize);
                        WriteBytes(BoldOff);
                        WriteLine($"  > {part}");
                    }
                }
            }

            WriteLine(new string('=', LineWidth));
            WriteLine();
            WriteLine();
        }

        WriteBytes(CutPaper);
        return ms.ToArray();
    }

    public static TicketDocumentDto BuildFolioTicketDocument(
        FolioDto folio,
        string? cajeraNombre,
        ILogger? logger = null)
    {
        var encabezado = new TicketEncabezadoDto(
            "INCONTRO",
            "IMA9612046S8",
            [
                "FRAY ANDRES DE URDANETA NO. 1970-B",
                "COL. JARDINES DE LA CRUZ 2DA. SECCION",
                "GUADALAJARA, JALISCO, MEXICO CP 44950"
            ]);

        bool isDomicilio = string.Equals(folio.CasoOperativo, "Domicilio", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(folio.TipoCanal, "Domicilio", StringComparison.OrdinalIgnoreCase);

        var pastelLineas = new List<string>();
        if (string.Equals(folio.CasoOperativo, "PasteleriaEspecial", StringComparison.OrdinalIgnoreCase) &&
            !string.IsNullOrWhiteSpace(folio.DetallesPastelJson))
        {
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(folio.DetallesPastelJson);
                foreach (var prop in doc.RootElement.EnumerateObject())
                {
                    string val = prop.Value.GetString() ?? prop.Value.ToString();
                    if (!string.IsNullOrWhiteSpace(val))
                        pastelLineas.Add($"{prop.Name.ToUpperInvariant()}: {val}");
                }
            }
            catch (Exception ex)
            {
                logger?.LogWarning(ex, "Error al parsear DetallesPastelJson en BuildFolioTicketDocument para Folio #{NumeroFolio}", folio.NumeroFolioConsecutivo);
            }
        }

        var meta = new TicketMetadatosFolioDto(
            $"#{folio.NumeroFolioConsecutivo:D4}",
            folio.FechaCreacion.ToString("dd/MM/yyyy hh:mm:ss tt", CultureInfo.InvariantCulture),
            string.IsNullOrWhiteSpace(cajeraNombre) ? "Cajera" : cajeraNombre.Trim(),
            string.IsNullOrWhiteSpace(folio.TomadoPorNombre) ? (string.IsNullOrWhiteSpace(cajeraNombre) ? "Cajera" : cajeraNombre.Trim()) : folio.TomadoPorNombre.Trim(),
            folio.TipoCanal,
            folio.NumeroMesa,
            isDomicilio,
            !string.IsNullOrWhiteSpace(folio.NombreClienteOrden) ? folio.NombreClienteOrden.Trim() : folio.ClienteNombre,
            !string.IsNullOrWhiteSpace(folio.TelefonoClienteOrden) ? folio.TelefonoClienteOrden.Trim() : folio.ClienteTelefono,
            folio.ClienteDireccion,
            folio.EsProgramado,
            folio.FechaHoraEntrega?.ToString("dd/MM/yyyy hh:mm tt", CultureInfo.InvariantCulture),
            folio.CasoOperativo,
            pastelLineas,
            folio.RequiereFactura,
            folio.FacturaNombre,
            folio.FacturaTelefono,
            folio.Estado);

        var partidas = folio.Detalles.Select(d => new TicketPartidaDto(
            d.Cantidad,
            d.ProductoNombre ?? "Artículo",
            d.DescripcionLibre,
            d.PrecioUnitario,
            d.Importe,
            d.DestinoImpresion ?? "Cocina")).ToList();

        string? saldoEtiqueta = null;
        if (folio.Anticipo > 0m && folio.SaldoPendiente > 0m)
            saldoEtiqueta = "SALDO PENDIENTE:";
        else if (folio.SaldoPendiente > 0m)
            saldoEtiqueta = isDomicilio ? "TOTAL A COBRAR:" : "POR COBRAR:";

        var totales = new TicketTotalesDesgloseDto(
            folio.Subtotal,
            ConvertAmountToSpanishWords(folio.Subtotal),
            folio.Anticipo,
            folio.SaldoPendiente,
            saldoEtiqueta);

        var (montoTransferido, propinaRepartidor) = ParseTransferNotes(folio.Notas);
        var pagosDetalle = (folio.Pagos ?? [])
            .Select(p => new TicketPagoItemDto(p.MetodoPago, p.Monto))
            .ToList();

        string formaPago = pagosDetalle.Count > 1
            ? string.Join(" / ", pagosDetalle.Select(p => p.MetodoPago).Distinct(StringComparer.OrdinalIgnoreCase))
            : (folio.MetodoPagoLiquidacion ?? folio.MetodoPago ?? "Efectivo");

        var pagos = new TicketPagosDto(
            formaPago,
            pagosDetalle,
            folio.EfectivoRecibido,
            folio.Cambio,
            montoTransferido,
            propinaRepartidor ?? 0m,
            folio.BancoTransferencia,
            folio.ReferenciaTransferencia,
            folio.PagoConEfectivo,
            folio.VueltoDomicilio);

        var pie = new List<string> { "ESTE NO ES UN COMPROBANTE FISCAL", "GRACIAS POR SU PREFERENCIA" };
        if (folio.RequiereFactura)
            pie.Insert(0, "*** FACTURA SOLICITADA ***");

        return new TicketDocumentDto("Folio", encabezado, meta, partidas, totales, pagos, pie, null);
    }

    public static TicketDocumentDto BuildCorteTicketDocument(CorteResumenDto corte)
    {
        var encabezado = new TicketEncabezadoDto(
            "INCONTRO",
            "IMA9612046S8",
            [
                "FRAY ANDRES DE URDANETA NO. 1970-B",
                "COL. JARDINES DE LA CRUZ 2DA. SECCION",
                "GUADALAJARA, JALISCO, MEXICO CP 44950"
            ]);

        decimal totalGeneral = corte.TotalEfectivo + corte.TotalTransferencia + corte.TotalTarjeta;
        decimal efectivoEsperado = corte.EfectivoEsperado > 0m || corte.FondoInicial > 0m || corte.EntradasEfectivo > 0m || corte.SalidasEfectivo > 0m
            ? corte.EfectivoEsperado
            : (corte.FondoInicial + corte.TotalEfectivo + corte.EntradasEfectivo - corte.SalidasEfectivo);

        var corteResumen = new TicketCorteResumenDto(
            corte.Id,
            string.Equals(corte.TipoCorte, "Z", StringComparison.OrdinalIgnoreCase) ? "Z" : "X",
            corte.TurnoEtiqueta,
            corte.FechaCorte.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture),
            corte.Usuario,
            corte.FolioInicial,
            corte.FolioFinal,
            corte.FoliosPagadosCount,
            corte.FoliosPendientesCount,
            corte.FoliosCanceladosCount,
            corte.FondoInicial,
            corte.TotalMostrador,
            corte.TotalDomicilio,
            corte.TotalEfectivo,
            corte.TotalTransferencia,
            corte.TotalTarjeta,
            corte.TotalPrecioAbierto,
            totalGeneral,
            corte.EntradasEfectivo,
            corte.SalidasEfectivo,
            efectivoEsperado,
            corte.FondoSalidaContado,
            corte.Diferencia,
            corte.TotalFacturacionDescontada,
            corte.FacturasPedidas ?? [],
            corte.SaldosPendientesPorCobrar,
            corte.FoliosConSaldoPendienteCount,
            corte.Notas);

        return new TicketDocumentDto(
            "Corte",
            encabezado,
            null,
            [],
            null,
            null,
            ["DOCUMENTO DE CONTROL INTERNO", "INCONTRO POS"],
            corteResumen);
    }

    public static byte[] BuildCorteBytes(CorteResumenDto corte)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Encoding cp850 = Encoding.GetEncoding(850);
        using var ms = new MemoryStream();

        void WriteBytes(byte[] bytes) => ms.Write(bytes, 0, bytes.Length);
        void WriteLine(string text = "")
        {
            byte[] encoded = cp850.GetBytes(text + "\n");
            ms.Write(encoded, 0, encoded.Length);
        }

        string tipo = string.Equals(corte.TipoCorte, "Z", StringComparison.OrdinalIgnoreCase) ? "Z" : "X";
        DateTime fechaIni = corte.FechaCorte.Date;
        DateTime fechaFin = corte.FechaCorte;

        decimal otros = Math.Max(0m, corte.TotalPrecioAbierto);
        decimal fondoInicial = corte.FondoInicial;
        decimal entradas = corte.EntradasEfectivo;
        decimal salidas = corte.SalidasEfectivo;
        decimal efectivoEsperado = corte.EfectivoEsperado > 0m || fondoInicial > 0m || entradas > 0m || salidas > 0m
            ? corte.EfectivoEsperado
            : (fondoInicial + corte.TotalEfectivo + entradas - salidas);
        decimal fondoContado = corte.FondoSalidaContado ?? efectivoEsperado;
        decimal diferencia = corte.FondoSalidaContado.HasValue
            ? (fondoContado - efectivoEsperado)
            : corte.Diferencia;
        decimal saldoFinalCaja = corte.TotalEfectivo + corte.TotalTarjeta + corte.TotalTransferencia + otros + entradas - salidas;
        decimal totalFormasPago = corte.TotalEfectivo + corte.TotalTarjeta + corte.TotalTransferencia;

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
        WriteLine($"TURNO / CAJERA: {corte.Usuario}");
        WriteLine("CAJA - ESTACION: CAJA 01");
        WriteLine(new string('-', LineWidth));

        WriteBytes(BoldOn);
        WriteLine("CAJA");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("FONDO INICIAL:", $"${fondoInicial:0.00}"));
        WriteLine(FormatTotal("+VENTAS EFECTIVO:", $"${corte.TotalEfectivo:0.00}"));
        WriteLine(FormatTotal("+TARJETA:", $"${corte.TotalTarjeta:0.00}"));
        WriteLine(FormatTotal("+TRANSFER:", $"${corte.TotalTransferencia:0.00}"));
        WriteLine(FormatTotal("+OTROS:", $"${otros:0.00}"));
        WriteLine(FormatTotal("+ENTRADAS EFECTIVO:", $"${entradas:0.00}"));
        WriteLine(FormatTotal("-SALIDAS EFECTIVO:", $"${salidas:0.00}"));
        WriteLine(FormatTotal("-PROPINAS PAGADAS:", "$0.00"));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("=EFECTIVO ESPERADO:", $"${efectivoEsperado:0.00}"));
        WriteLine(FormatTotal("FONDO SALIDA CONTADO:", $"${fondoContado:0.00}"));
        WriteLine(FormatTotal("=SALDO FINAL:", $"${saldoFinalCaja:0.00}"));
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));

        if (corte.MovimientosCaja is { Count: > 0 })
        {
            WriteBytes(BoldOn);
            WriteLine("DETALLE ENTRADAS / SALIDAS");
            WriteBytes(BoldOff);
            foreach (MovimientoCajaDto m in corte.MovimientosCaja)
            {
                DateTime mLocal = m.FechaCreacion.Kind == DateTimeKind.Utc
                    ? m.FechaCreacion.AddHours(-6)
                    : m.FechaCreacion;
                string sign = m.Tipo == "Entrada" ? "+$" : "-$";
                string left = $"{mLocal:HH:mm} {m.Motivo}";
                if (left.Length > 34) left = left[..34];
                WriteLine(FormatTotal(left, $"{sign}{m.Monto:0.00}"));
            }
            WriteLine(new string('-', LineWidth));
        }

        WriteBytes(BoldOn);
        WriteLine("FORMA DE PAGO VENTAS");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("EFECTIVO:", $"${corte.TotalEfectivo:0.00}"));
        WriteLine(FormatTotal("TARJETA DEBITO/CREDITO:", $"${corte.TotalTarjeta:0.00}"));
        WriteLine(FormatTotal("TRANSFERENCIA:", $"${corte.TotalTransferencia:0.00}"));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("TOTAL FORMAS DE PAGO:", $"${totalFormasPago:0.00}"));
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));

        WriteBytes(BoldOn);
        WriteLine("VENTAS POR CANAL");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("MOSTRADOR:", $"${corte.TotalMostrador:0.00}"));
        WriteLine(FormatTotal("MESA (COMER AQUI):", $"${corte.TotalMesa:0.00}"));
        WriteLine(FormatTotal("NOTAS AMARILLAS (PROG):", $"${corte.TotalProgramados:0.00}"));
        WriteLine(FormatTotal("DOMICILIO:", $"${corte.TotalDomicilio:0.00}"));
        decimal totalCanales = corte.TotalMostrador + corte.TotalMesa + corte.TotalProgramados + corte.TotalDomicilio;
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("TOTAL VENTAS CORTE:", $"${totalCanales:0.00}"));
        WriteBytes(BoldOff);
        if (corte.TotalFacturasExcluidas > 0m)
        {
            WriteLine(FormatTotal("FACTURAS EXCLUIDAS:", $"${corte.TotalFacturasExcluidas:0.00}"));
            WriteBytes(BoldOn);
            WriteLine(FormatTotal("TOTAL GRAL (C/FACT):", $"${corte.TotalGeneralConFacturas:0.00}"));
            WriteBytes(BoldOff);
        }
        WriteLine(new string('-', LineWidth));

        WriteLine(FormatTotal("FOLIO INICIAL:", $"#{corte.FolioInicial}"));
        WriteLine(FormatTotal("FOLIO FINAL:", $"#{corte.FolioFinal}"));
        WriteLine(new string('-', LineWidth));

        string diffSign = diferencia >= 0 ? "+" : "-";
        WriteBytes(BoldOn);
        WriteLine("ARQUEO DE CAJA");
        WriteBytes(BoldOff);
        WriteLine(FormatTotal("EFECTIVO ESPERADO:", $"${efectivoEsperado:0.00}"));
        WriteLine(FormatTotal("FONDO SALIDA CONTADO:", $"${fondoContado:0.00}"));
        WriteBytes(BoldOn);
        WriteLine(FormatTotal("SOBRANTE(+) O FALTANTE(-):", $"{diffSign}${Math.Abs(diferencia):0.00}"));
        WriteBytes(BoldOff);

        if (corte.TotalFacturacionDescontada > 0m)
        {
            WriteLine(FormatTotal("VENTAS A FACTURACION:", $"-${corte.TotalFacturacionDescontada:0.00}"));
        }

        if (corte.FoliosConSaldoPendienteCount > 0)
        {
            WriteLine(new string('-', LineWidth));
            WriteBytes(BoldOn);
            WriteLine($"POR COBRAR PENDIENTE: {corte.FoliosConSaldoPendienteCount} (${corte.SaldosPendientesPorCobrar:0.00})");
            WriteBytes(BoldOff);
        }

        if (corte.VentasPorVendedor is { Count: > 0 })
        {
            WriteLine(new string('-', LineWidth));
            WriteBytes(BoldOn);
            WriteLine("VENTAS POR EMPLEADO");
            WriteBytes(BoldOff);
            foreach (VentaPorVendedorDto v in corte.VentasPorVendedor)
            {
                string left = $"{v.Nombre} ({v.CantidadFolios})";
                if (left.Length > 32) left = left[..32];
                WriteLine(FormatTotal(left, $"${v.TotalVendido:0.00}"));
            }
        }

        decimal totalFacturasDia = corte.FacturasPedidas is { Count: > 0 }
            ? corte.FacturasPedidas.Sum(f => f.Monto)
            : Math.Max(corte.TotalFacturasExcluidas, corte.TotalFacturacionDescontada);

        if (tipo == "Z" && (corte.FacturasPedidas is { Count: > 0 } || totalFacturasDia > 0m))
        {
            WriteLine(new string('-', LineWidth));
            WriteBytes(BoldOn);
            WriteLine("FACTURAS REQUERIDAS DEL DIA");
            WriteBytes(BoldOff);
            if (corte.FacturasPedidas is { Count: > 0 })
            {
                foreach (FacturaCorteItemDto fac in corte.FacturasPedidas)
                {
                    WriteLine(FormatTotal($"{fac.Origen.ToUpperInvariant()} #{fac.NumeroFolioConsecutivo}", $"${fac.Monto:0.00}"));
                }
            }
            WriteBytes(BoldOn);
            WriteLine(FormatTotal("MONTO TOTAL FACTURAS:", $"${totalFacturasDia:0.00}"));
            WriteBytes(BoldOff);
        }

        WriteLine();
        WriteLine();
        WriteBytes(CutPaper);
        return ms.ToArray();
    }

    public static byte[] BuildMovimientoCajaBytes(MovimientoCajaDto mov)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Encoding cp850 = Encoding.GetEncoding(850);
        using var ms = new MemoryStream();

        void WriteBytes(byte[] bytes) => ms.Write(bytes, 0, bytes.Length);
        void WriteLine(string text = "")
        {
            byte[] encoded = cp850.GetBytes(text + "\n");
            ms.Write(encoded, 0, encoded.Length);
        }

        DateTime localDt = mov.FechaCreacion.Kind == DateTimeKind.Utc
            ? TimeZoneInfo.ConvertTimeFromUtc(mov.FechaCreacion, TimeZoneInfo.FindSystemTimeZoneById("Central Standard Time (Mexico)"))
            : mov.FechaCreacion;
        bool isEntrada = string.Equals(mov.Tipo, "Entrada", StringComparison.OrdinalIgnoreCase);

        WriteBytes(EscInit);
        WriteBytes(AlignCenter);
        WriteBytes(BoldOn);
        WriteBytes(DoubleWidthOn);
        WriteLine("INCONTRO");
        WriteBytes(NormalSize);
        WriteLine("VALE DE MOVIMIENTO DE CAJA");
        WriteLine(isEntrada ? "*** ENTRADA DE EFECTIVO ***" : "*** SALIDA DE EFECTIVO ***");
        WriteBytes(BoldOff);
        WriteBytes(AlignLeft);
        WriteLine(new string('-', LineWidth));
        WriteLine($"FOLIO VALE : #{mov.Id}");
        WriteLine($"FECHA/HORA : {localDt:dd/MM/yyyy HH:mm}");
        WriteLine($"CAJERA     : {mov.CajeroNombre}");
        if (!string.IsNullOrWhiteSpace(mov.UsuarioAutorizaNombre))
            WriteLine($"AUTORIZA   : {mov.UsuarioAutorizaNombre}");
        WriteLine(new string('-', LineWidth));
        WriteBytes(BoldOn);
        WriteBytes(DoubleWidthOn);
        WriteLine(FormatTotal("MONTO:", $"${mov.Monto:0.00}"));
        WriteBytes(NormalSize);
        WriteBytes(BoldOff);
        WriteLine(new string('-', LineWidth));
        WriteBytes(BoldOn);
        WriteLine("MOTIVO / NOTA:");
        WriteBytes(BoldOff);
        foreach (string line in WrapText(mov.Motivo, LineWidth))
        {
            WriteLine(line);
        }
        WriteLine();
        WriteLine();
        WriteBytes(AlignCenter);
        WriteLine("_______________________________");
        WriteLine("FIRMA DE CONFORMIDAD");
        WriteLine();
        WriteLine();
        WriteBytes(CutPaper);
        return ms.ToArray();
    }

    public static byte[] BuildTestPayloadBytes(ImpresoraConfigDto cfg)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Encoding cp850 = Encoding.GetEncoding(850);
        using var ms = new MemoryStream();

        void WriteBytes(byte[] bytes) => ms.Write(bytes, 0, bytes.Length);
        void WriteLine(string text = "")
        {
            byte[] encoded = cp850.GetBytes(text + "\n");
            ms.Write(encoded, 0, encoded.Length);
        }

        WriteBytes(EscInit);
        WriteBytes(AlignCenter);
        WriteBytes(IncontroLogoRaster);
        WriteLine();
        WriteBytes(BoldOn);
        WriteBytes(DoubleWidthOn);
        WriteLine("INCONTRO");
        WriteBytes(NormalSize);
        WriteLine("PRUEBA DE IMPRESION 80MM");
        WriteBytes(BoldOff);
        WriteBytes(AlignLeft);
        WriteLine(new string('-', LineWidth));
        WriteLine($"MODO: {cfg.ModoImpresion}");
        WriteLine($"DESTINO: {cfg.IpImpresora}:{cfg.Puerto}");
        WriteLine($"FECHA: {DateTime.Now:dd/MM/yyyy hh:mm:ss tt}");
        WriteLine($"CORTE PARCIAL: {(cfg.CorteParcial ? "SI (GS V 1)" : "NO")}");
        WriteLine($"COMANDAS: {(cfg.ImprimirComandas ? "BARRA / COCINA" : "DESACTIVADAS")}");
        WriteLine(new string('-', LineWidth));
        WriteBytes(AlignCenter);
        WriteLine("CONEXION VERIFICADA CON EXITO");
        WriteLine();
        WriteLine();
        WriteBytes(cfg.CorteParcial ? PartialCut : CutPaper);
        return ms.ToArray();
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

    private static byte[] BuildIncontroLogoRaster()
    {
        const int widthPx = 240;
        const int heightPx = 64;
        const int bytesPerRow = widthPx / 8;
        int cx = widthPx / 2;
        int cy = heightPx / 2;

        byte[] raster = new byte[8 + (bytesPerRow * heightPx)];
        raster[0] = 0x1D;
        raster[1] = 0x76;
        raster[2] = 0x30;
        raster[3] = 0x00;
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
        return $"{NumberToSpanishWords(entero)} PESOS {centavos:00}/100 M.N.";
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

    private static (decimal? MontoTransferido, decimal? PropinaRepartidor) ParseTransferNotes(string? notas)
    {
        if (string.IsNullOrWhiteSpace(notas))
            return (null, null);

        decimal? monto = null;
        decimal? propina = null;

        var mTransfer = System.Text.RegularExpressions.Regex.Match(
            notas,
            @"Transferencia:\s*\$?(\d+(?:\.\d{1,2})?)",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        if (mTransfer.Success && decimal.TryParse(mTransfer.Groups[1].Value, NumberStyles.Number, CultureInfo.InvariantCulture, out decimal tVal))
            monto = tVal;

        var mTip = System.Text.RegularExpressions.Regex.Match(
            notas,
            @"Propina(?:\s+repartidor)?:\s*\$?(\d+(?:\.\d{1,2})?)",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        if (mTip.Success && decimal.TryParse(mTip.Groups[1].Value, NumberStyles.Number, CultureInfo.InvariantCulture, out decimal pVal))
            propina = pVal;

        return (monto, propina);
    }
}
