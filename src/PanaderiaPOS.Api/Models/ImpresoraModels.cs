namespace PanaderiaPOS.Api.Models;

public sealed record ImpresoraConfigDto(
    int Id,
    string ModoImpresion,
    string IpImpresora,
    int Puerto,
    int AnchoPapelMm,
    bool CorteParcial,
    bool ImprimirComandas,
    string? RemoteAgentUrl,
    DateTime FechaActualizacion);

public sealed record UpdateImpresoraConfigRequest(
    string ModoImpresion,
    string IpImpresora,
    int Puerto,
    int AnchoPapelMm,
    bool CorteParcial,
    bool ImprimirComandas,
    string? RemoteAgentUrl);

public sealed record EscPosFolioResponse(
    string Base64,
    string PrinterIp,
    int PrinterPort,
    string ModoImpresion,
    int Folio,
    TicketDocumentDto? TicketDocument = null);

public sealed record EscPosCorteResponse(
    string Base64,
    string PrinterIp,
    int PrinterPort,
    string ModoImpresion,
    TicketDocumentDto? TicketDocument = null);

public sealed record ForwardRemotePrintRequest(
    string Base64,
    string? PrinterIp = null,
    int? PrinterPort = null);
