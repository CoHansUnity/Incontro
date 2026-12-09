using Microsoft.Data.SqlClient;
using PanaderiaPOS.Api.Data;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Applies idempotent schema extensions at startup without altering existing data.
/// </summary>
public sealed class SchemaMigrationService
{
    private readonly SqlConnectionFactory _connectionFactory;

    public SchemaMigrationService(SqlConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task EnsureSchemaUpgradesAsync(CancellationToken ct = default)
    {
        await using SqlConnection conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        const string sql = """
            IF COL_LENGTH('pos.Folios', 'BancoTransferencia') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [BancoTransferencia] NVARCHAR(40) NULL;');

            IF COL_LENGTH('pos.Folios', 'ReferenciaTransferencia') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [ReferenciaTransferencia] NVARCHAR(60) NULL;');

            IF COL_LENGTH('pos.Folios', 'TitularTransferencia') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [TitularTransferencia] NVARCHAR(120) NULL;');

            IF COL_LENGTH('pos.Folios', 'TransferenciaVerificada') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [TransferenciaVerificada] BIT NOT NULL CONSTRAINT [DF_Folios_TransferenciaVerificada] DEFAULT (1);');

            IF COL_LENGTH('pos.Clientes', 'ReferenciasEntrega') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [ReferenciasEntrega] NVARCHAR(250) NULL;');

            IF COL_LENGTH('pos.Clientes', 'Email') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [Email] NVARCHAR(120) NULL;');

            IF COL_LENGTH('pos.Clientes', 'RFC') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [RFC] NVARCHAR(20) NULL;');

            IF COL_LENGTH('pos.Clientes', 'Activo') IS NULL
                EXEC(N'ALTER TABLE [pos].[Clientes] ADD [Activo] BIT NOT NULL CONSTRAINT [DF_Clientes_Activo] DEFAULT (1);');

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Folios_FechaCreacion_Estado' AND object_id = OBJECT_ID(N'[pos].[Folios]'))
                EXEC(N'CREATE NONCLUSTERED INDEX [IX_Folios_FechaCreacion_Estado] ON [pos].[Folios] ([FechaCreacion], [Estado]);');

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Folios_NumeroFolioConsecutivo' AND object_id = OBJECT_ID(N'[pos].[Folios]'))
                EXEC(N'CREATE NONCLUSTERED INDEX [IX_Folios_NumeroFolioConsecutivo] ON [pos].[Folios] ([NumeroFolioConsecutivo]);');

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_FolioDetalles_FolioId_ProductoId' AND object_id = OBJECT_ID(N'[pos].[FolioDetalles]'))
                EXEC(N'CREATE NONCLUSTERED INDEX [IX_FolioDetalles_FolioId_ProductoId] ON [pos].[FolioDetalles] ([FolioId], [ProductoId]);');

            IF COL_LENGTH('pos.Folios', 'Anticipo') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [Anticipo] DECIMAL(18, 2) NOT NULL CONSTRAINT [DF_Folios_Anticipo] DEFAULT (0);');

            IF COL_LENGTH('pos.Folios', 'SaldoPendiente') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [SaldoPendiente] DECIMAL(18, 2) NOT NULL CONSTRAINT [DF_Folios_SaldoPendiente] DEFAULT (0);');

            IF COL_LENGTH('pos.Folios', 'EstadoPago') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [EstadoPago] NVARCHAR(30) NOT NULL CONSTRAINT [DF_Folios_EstadoPago] DEFAULT (N''Pagado'');');

            IF COL_LENGTH('pos.Folios', 'FechaLiquidacion') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [FechaLiquidacion] DATETIME2 NULL;');

            IF COL_LENGTH('pos.Folios', 'MetodoPagoLiquidacion') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [MetodoPagoLiquidacion] NVARCHAR(40) NULL;');

            IF COL_LENGTH('pos.Folios', 'BancoLiquidacion') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [BancoLiquidacion] NVARCHAR(60) NULL;');

            IF COL_LENGTH('pos.Folios', 'ReferenciaLiquidacion') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [ReferenciaLiquidacion] NVARCHAR(80) NULL;');

            IF COL_LENGTH('pos.Folios', 'UsuarioLiquidacion') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [UsuarioLiquidacion] NVARCHAR(120) NULL;');

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Folios_EstadoPago_SaldoPendiente' AND object_id = OBJECT_ID(N'[pos].[Folios]'))
                EXEC(N'CREATE NONCLUSTERED INDEX [IX_Folios_EstadoPago_SaldoPendiente] ON [pos].[Folios] ([EstadoPago], [SaldoPendiente]);');

            EXEC(N'
                UPDATE [pos].[Folios]
                SET [EstadoPago] = CASE
                    WHEN [Estado] = N''Cancelada'' THEN N''Cancelado''
                    WHEN [SaldoPendiente] > 0 THEN N''Anticipo''
                    ELSE N''Pagado''
                END
                WHERE [EstadoPago] IS NULL
                   OR ([Subtotal] > 0 AND [SaldoPendiente] = 0 AND [Estado] <> N''Cancelada'' AND [EstadoPago] <> N''Pagado'')
                   OR ([SaldoPendiente] > 0 AND [Estado] <> N''Cancelada'' AND [EstadoPago] <> N''Anticipo'')
                   OR ([Estado] = N''Cancelada'' AND [EstadoPago] <> N''Cancelado'');
            ');

            IF COL_LENGTH('pos.Productos', 'Icono') IS NULL
                EXEC(N'ALTER TABLE [pos].[Productos] ADD [Icono] NVARCHAR(40) NULL;');

            IF COL_LENGTH('pos.Folios', 'EfectivoRecibido') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [EfectivoRecibido] DECIMAL(18,2) NULL;');

            IF COL_LENGTH('pos.Folios', 'Cambio') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [Cambio] DECIMAL(18,2) NULL;');

            IF OBJECT_ID(N'[pos].[Bancos]', N'U') IS NULL
            BEGIN
                CREATE TABLE [pos].[Bancos] (
                    [Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                    [Nombre] NVARCHAR(80) NOT NULL UNIQUE,
                    [Orden] INT NOT NULL CONSTRAINT [DF_Bancos_Orden] DEFAULT (100),
                    [Activo] BIT NOT NULL CONSTRAINT [DF_Bancos_Activo] DEFAULT (1),
                    [FechaCreacion] DATETIME2 NOT NULL CONSTRAINT [DF_Bancos_FechaCreacion] DEFAULT (GETUTCDATE())
                );
            END

            IF NOT EXISTS (SELECT 1 FROM [pos].[Bancos] WHERE [Nombre] = N'BBVA')
                INSERT INTO [pos].[Bancos] ([Nombre], [Orden], [Activo]) VALUES (N'BBVA', 1, 1);
            IF NOT EXISTS (SELECT 1 FROM [pos].[Bancos] WHERE [Nombre] = N'Banorte')
                INSERT INTO [pos].[Bancos] ([Nombre], [Orden], [Activo]) VALUES (N'Banorte', 2, 1);
            IF NOT EXISTS (SELECT 1 FROM [pos].[Bancos] WHERE [Nombre] = N'Banamex')
                INSERT INTO [pos].[Bancos] ([Nombre], [Orden], [Activo]) VALUES (N'Banamex', 3, 1);
            IF NOT EXISTS (SELECT 1 FROM [pos].[Bancos] WHERE [Nombre] = N'Santander')
                INSERT INTO [pos].[Bancos] ([Nombre], [Orden], [Activo]) VALUES (N'Santander', 4, 1);
            IF NOT EXISTS (SELECT 1 FROM [pos].[Bancos] WHERE [Nombre] = N'Mercado Pago')
                INSERT INTO [pos].[Bancos] ([Nombre], [Orden], [Activo]) VALUES (N'Mercado Pago', 5, 1);

            IF COL_LENGTH('pos.Folios', 'ClientRequestId') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [ClientRequestId] NVARCHAR(64) NULL;');

            IF COL_LENGTH('pos.Folios', 'Notas') IS NULL
                EXEC(N'ALTER TABLE [pos].[Folios] ADD [Notas] NVARCHAR(500) NULL;');

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Folios_ClientRequestId' AND object_id = OBJECT_ID(N'[pos].[Folios]'))
                EXEC(N'CREATE UNIQUE NONCLUSTERED INDEX [IX_Folios_ClientRequestId] ON [pos].[Folios] ([ClientRequestId]) WHERE [ClientRequestId] IS NOT NULL;');

            IF OBJECT_ID(N'[pos].[ImpresoraConfig]', N'U') IS NULL
            BEGIN
                CREATE TABLE [pos].[ImpresoraConfig] (
                    [Id] INT NOT NULL PRIMARY KEY CONSTRAINT [DF_ImpresoraConfig_Id] DEFAULT (1),
                    [ModoImpresion] NVARCHAR(32) NOT NULL CONSTRAINT [DF_ImpresoraConfig_Modo] DEFAULT (N'local-bridge'),
                    [IpImpresora] NVARCHAR(64) NOT NULL CONSTRAINT [DF_ImpresoraConfig_Ip] DEFAULT (N'192.168.1.200'),
                    [Puerto] INT NOT NULL CONSTRAINT [DF_ImpresoraConfig_Puerto] DEFAULT (9100),
                    [AnchoPapelMm] INT NOT NULL CONSTRAINT [DF_ImpresoraConfig_Ancho] DEFAULT (80),
                    [CorteParcial] BIT NOT NULL CONSTRAINT [DF_ImpresoraConfig_Corte] DEFAULT (1),
                    [ImprimirComandas] BIT NOT NULL CONSTRAINT [DF_ImpresoraConfig_Comandas] DEFAULT (1),
                    [RemoteAgentUrl] NVARCHAR(200) NULL,
                    [FechaActualizacion] DATETIME2 NOT NULL CONSTRAINT [DF_ImpresoraConfig_Fecha] DEFAULT (GETUTCDATE())
                );
            END

            IF NOT EXISTS (SELECT 1 FROM [pos].[ImpresoraConfig] WHERE [Id] = 1)
            BEGIN
                INSERT INTO [pos].[ImpresoraConfig] ([Id], [ModoImpresion], [IpImpresora], [Puerto], [AnchoPapelMm], [CorteParcial], [ImprimirComandas], [RemoteAgentUrl])
                VALUES (1, N'local-bridge', N'192.168.1.200', 9100, 80, 1, 1, N'http://localhost:5155');
            END

            IF OBJECT_ID(N'[pos].[TurnosCaja]', N'U') IS NULL
            BEGIN
                CREATE TABLE [pos].[TurnosCaja] (
                    [Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                    [CajeroId] INT NOT NULL,
                    [CajeroNombre] NVARCHAR(120) NOT NULL,
                    [TerminalNombre] NVARCHAR(120) NULL,
                    [FechaApertura] DATETIME2 NOT NULL CONSTRAINT [DF_TurnosCaja_FechaApertura] DEFAULT (GETUTCDATE()),
                    [FondoInicial] DECIMAL(18,2) NOT NULL CONSTRAINT [DF_TurnosCaja_FondoInicial] DEFAULT (0),
                    [DesgloseAperturaJson] NVARCHAR(MAX) NULL,
                    [NotaApertura] NVARCHAR(300) NULL,
                    [FechaCierre] DATETIME2 NULL,
                    [FondoSalidaContado] DECIMAL(18,2) NULL,
                    [DesgloseCierreJson] NVARCHAR(MAX) NULL,
                    [EfectivoEsperado] DECIMAL(18,2) NULL,
                    [Diferencia] DECIMAL(18,2) NULL,
                    [Estado] NVARCHAR(20) NOT NULL CONSTRAINT [DF_TurnosCaja_Estado] DEFAULT (N'Abierto'),
                    [CorteZId] INT NULL,
                    [ClientRequestId] NVARCHAR(64) NULL
                );
            END

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TurnosCaja_ClientRequestId' AND object_id = OBJECT_ID(N'[pos].[TurnosCaja]'))
                EXEC(N'CREATE UNIQUE NONCLUSTERED INDEX [IX_TurnosCaja_ClientRequestId] ON [pos].[TurnosCaja] ([ClientRequestId]) WHERE [ClientRequestId] IS NOT NULL;');

            IF OBJECT_ID(N'[pos].[MovimientosCaja]', N'U') IS NULL
            BEGIN
                CREATE TABLE [pos].[MovimientosCaja] (
                    [Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                    [TurnoId] INT NULL,
                    [Tipo] NVARCHAR(20) NOT NULL,
                    [Monto] DECIMAL(18,2) NOT NULL,
                    [Motivo] NVARCHAR(300) NOT NULL,
                    [CajeroId] INT NOT NULL,
                    [CajeroNombre] NVARCHAR(120) NOT NULL,
                    [FechaCreacion] DATETIME2 NOT NULL CONSTRAINT [DF_MovimientosCaja_FechaCreacion] DEFAULT (GETUTCDATE()),
                    [ClientRequestId] NVARCHAR(64) NULL
                );
            END

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_MovimientosCaja_ClientRequestId' AND object_id = OBJECT_ID(N'[pos].[MovimientosCaja]'))
                EXEC(N'CREATE UNIQUE NONCLUSTERED INDEX [IX_MovimientosCaja_ClientRequestId] ON [pos].[MovimientosCaja] ([ClientRequestId]) WHERE [ClientRequestId] IS NOT NULL;');

            IF OBJECT_ID(N'[pos].[CortesCaja]', N'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('pos.CortesCaja', 'TurnoId') IS NULL
                    EXEC(N'ALTER TABLE [pos].[CortesCaja] ADD [TurnoId] INT NULL;');
                IF COL_LENGTH('pos.CortesCaja', 'FondoInicial') IS NULL
                    EXEC(N'ALTER TABLE [pos].[CortesCaja] ADD [FondoInicial] DECIMAL(18,2) NOT NULL CONSTRAINT [DF_CortesCaja_FondoInicial] DEFAULT (0);');
                IF COL_LENGTH('pos.CortesCaja', 'FondoSalidaContado') IS NULL
                    EXEC(N'ALTER TABLE [pos].[CortesCaja] ADD [FondoSalidaContado] DECIMAL(18,2) NULL;');
            END

            IF OBJECT_ID(N'[pos].[Categorias]', N'U') IS NOT NULL AND COL_LENGTH('pos.Categorias', 'Orden') IS NULL
                EXEC(N'ALTER TABLE [pos].[Categorias] ADD [Orden] INT NOT NULL CONSTRAINT [DF_Categorias_Orden] DEFAULT (100);');

            IF OBJECT_ID(N'[pos].[Clientes]', N'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('pos.Clientes', 'TipoCliente') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Clientes] ADD [TipoCliente] NVARCHAR(32) NOT NULL CONSTRAINT [DF_Clientes_TipoCliente] DEFAULT (N''General'');');
                IF COL_LENGTH('pos.Clientes', 'PorcentajeDescuento') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Clientes] ADD [PorcentajeDescuento] DECIMAL(5,2) NOT NULL CONSTRAINT [DF_Clientes_PorcentajeDescuento] DEFAULT (0);');
                IF COL_LENGTH('pos.Clientes', 'UsaPrecioEspecial') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Clientes] ADD [UsaPrecioEspecial] BIT NOT NULL CONSTRAINT [DF_Clientes_UsaPrecioEspecial] DEFAULT (0);');
                IF COL_LENGTH('pos.Clientes', 'CondicionPago') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Clientes] ADD [CondicionPago] NVARCHAR(64) NULL;');
                IF COL_LENGTH('pos.Clientes', 'EfectoFiscal') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Clientes] ADD [EfectoFiscal] BIT NOT NULL CONSTRAINT [DF_Clientes_EfectoFiscal] DEFAULT (0);');
            END

            IF OBJECT_ID(N'[pos].[Folios]', N'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('pos.Folios', 'CasoOperativo') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [CasoOperativo] NVARCHAR(32) NOT NULL CONSTRAINT [DF_Folios_CasoOperativo] DEFAULT (N''Mostrador'');');
                IF COL_LENGTH('pos.Folios', 'OrigenPedido') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [OrigenPedido] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Folios_OrigenPedido] DEFAULT (N''Mostrador'');');
                IF COL_LENGTH('pos.Folios', 'EsProgramado') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [EsProgramado] BIT NOT NULL CONSTRAINT [DF_Folios_EsProgramado] DEFAULT (0);');
                IF COL_LENGTH('pos.Folios', 'FechaHoraEntrega') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [FechaHoraEntrega] DATETIME2 NULL;');
                IF COL_LENGTH('pos.Folios', 'NumeroMesa') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [NumeroMesa] NVARCHAR(20) NULL;');
                IF COL_LENGTH('pos.Folios', 'PagoConEfectivo') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [PagoConEfectivo] DECIMAL(18,2) NULL;');
                IF COL_LENGTH('pos.Folios', 'VueltoDomicilio') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [VueltoDomicilio] DECIMAL(18,2) NULL;');
                IF COL_LENGTH('pos.Folios', 'RequiereFactura') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [RequiereFactura] BIT NOT NULL CONSTRAINT [DF_Folios_RequiereFactura] DEFAULT (0);');
                IF COL_LENGTH('pos.Folios', 'CondicionPago') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [CondicionPago] NVARCHAR(64) NULL;');
                IF COL_LENGTH('pos.Folios', 'DetallesPastelJson') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [DetallesPastelJson] NVARCHAR(MAX) NULL;');
                IF COL_LENGTH('pos.Folios', 'AutorizadoPorUsuarioId') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [AutorizadoPorUsuarioId] INT NULL;');
                IF COL_LENGTH('pos.Folios', 'AutorizadoPorNombre') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [AutorizadoPorNombre] NVARCHAR(120) NULL;');
                IF COL_LENGTH('pos.Folios', 'TomadoPorUsuarioId') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [TomadoPorUsuarioId] INT NULL;');
                IF COL_LENGTH('pos.Folios', 'TomadoPorNombre') IS NULL
                BEGIN
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [TomadoPorNombre] NVARCHAR(120) NULL;');
                    EXEC(N'UPDATE f SET f.[TomadoPorUsuarioId] = f.[CajeraId], f.[TomadoPorNombre] = ISNULL(u.[Nombre], N''Mostrador'') FROM [pos].[Folios] f LEFT JOIN [admin].[Usuarios] u ON u.[Id] = f.[CajeraId] WHERE f.[TomadoPorNombre] IS NULL;');
                END
                IF COL_LENGTH('pos.Folios', 'Entregado') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [Entregado] BIT NOT NULL CONSTRAINT [DF_Folios_Entregado] DEFAULT (0);');
                IF COL_LENGTH('pos.Folios', 'FechaHoraConfirmacionEntrega') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [FechaHoraConfirmacionEntrega] DATETIME2 NULL;');
                IF COL_LENGTH('pos.Folios', 'EntregadoPorUsuarioId') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [EntregadoPorUsuarioId] INT NULL;');
                IF COL_LENGTH('pos.Folios', 'EntregadoPorNombre') IS NULL
                    EXEC(N'ALTER TABLE [pos].[Folios] ADD [EntregadoPorNombre] NVARCHAR(120) NULL;');
            END

            IF OBJECT_ID(N'[pos].[CortesCaja]', N'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('pos.CortesCaja', 'TurnoEtiqueta') IS NULL
                    EXEC(N'ALTER TABLE [pos].[CortesCaja] ADD [TurnoEtiqueta] NVARCHAR(40) NULL;');
            END

            IF OBJECT_ID(N'[admin].[Usuarios]', N'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('admin.Usuarios', 'PuedeAutorizarDescuentos') IS NULL
                    EXEC(N'ALTER TABLE [admin].[Usuarios] ADD [PuedeAutorizarDescuentos] BIT NOT NULL CONSTRAINT [DF_Usuarios_PuedeAutorizarDescuentos] DEFAULT (0);');
                IF NOT EXISTS (SELECT 1 FROM [admin].[Usuarios] WHERE [PuedeAutorizarDescuentos] = 1)
                    EXEC(N'UPDATE TOP (2) [admin].[Usuarios] SET [PuedeAutorizarDescuentos] = 1 WHERE [Activo] = 1 AND [Rol] IN (N''SuperAdmin'', N''Administrador'');');
            END

            IF OBJECT_ID(N'[admin].[ConfiguracionLicencia]', N'U') IS NULL
            BEGIN
                CREATE TABLE [admin].[ConfiguracionLicencia] (
                    [Id] INT NOT NULL CONSTRAINT [PK_ConfiguracionLicencia] PRIMARY KEY,
                    [EstadoLicencia] NVARCHAR(20) NOT NULL CONSTRAINT [DF_ConfiguracionLicencia_Estado] DEFAULT (N'Activa'),
                    [DiasVigenciaOffline] INT NOT NULL CONSTRAINT [DF_ConfiguracionLicencia_Dias] DEFAULT (7),
                    [SecretoFirma] NVARCHAR(128) NOT NULL,
                    [MensajeBloqueo] NVARCHAR(300) NOT NULL CONSTRAINT [DF_ConfiguracionLicencia_Mensaje] DEFAULT (N'Licencia offline expirada o suspendida. Conéctate a internet para validar tu terminal.'),
                    [ActualizadoUtc] DATETIME2 NOT NULL CONSTRAINT [DF_ConfiguracionLicencia_Actualizado] DEFAULT (SYSUTCDATETIME())
                );
            END

            IF NOT EXISTS (SELECT 1 FROM [admin].[ConfiguracionLicencia] WHERE [Id] = 1)
            BEGIN
                INSERT INTO [admin].[ConfiguracionLicencia]
                    ([Id], [EstadoLicencia], [DiasVigenciaOffline], [SecretoFirma], [MensajeBloqueo], [ActualizadoUtc])
                VALUES
                    (1, N'Activa', 7, @DefaultSecret, N'Licencia offline expirada o suspendida. Conéctate a internet para validar tu terminal.', SYSUTCDATETIME());
            END

            IF OBJECT_ID(N'[admin].[ConfiguracionLicencia]', N'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('admin.ConfiguracionLicencia', 'EstadoCobroHub') IS NULL
                    EXEC(N'ALTER TABLE [admin].[ConfiguracionLicencia] ADD [EstadoCobroHub] NVARCHAR(24) NULL;');
                IF COL_LENGTH('admin.ConfiguracionLicencia', 'ProximoVencimientoHub') IS NULL
                    EXEC(N'ALTER TABLE [admin].[ConfiguracionLicencia] ADD [ProximoVencimientoHub] NVARCHAR(20) NULL;');
                IF COL_LENGTH('admin.ConfiguracionLicencia', 'UltimoSyncHubUtc') IS NULL
                    EXEC(N'ALTER TABLE [admin].[ConfiguracionLicencia] ADD [UltimoSyncHubUtc] DATETIME2 NULL;');
            END

            IF OBJECT_ID(N'[admin].[TicketsSoporte]', N'U') IS NOT NULL
            BEGIN
                IF COL_LENGTH('admin.TicketsSoporte', 'Folio') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [Folio] NVARCHAR(32) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'Tipo') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [Tipo] NVARCHAR(32) NOT NULL CONSTRAINT [DF_TicketsSoporte_Tipo] DEFAULT (N''Error'');');
                IF COL_LENGTH('admin.TicketsSoporte', 'Modulo') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [Modulo] NVARCHAR(64) NOT NULL CONSTRAINT [DF_TicketsSoporte_Modulo] DEFAULT (N''Caja POS'');');
                IF COL_LENGTH('admin.TicketsSoporte', 'Prioridad') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [Prioridad] NVARCHAR(24) NOT NULL CONSTRAINT [DF_TicketsSoporte_Prioridad] DEFAULT (N''Media'');');
                IF COL_LENGTH('admin.TicketsSoporte', 'EvidenciaUrl') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [EvidenciaUrl] NVARCHAR(MAX) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'UsuarioNombre') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [UsuarioNombre] NVARCHAR(120) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'UsuarioRol') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [UsuarioRol] NVARCHAR(60) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'FechaVista') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [FechaVista] DATETIME2 NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'VistoPorNombre') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [VistoPorNombre] NVARCHAR(120) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'Dictamen') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [Dictamen] NVARCHAR(40) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'RespuestaEvaluacion') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [RespuestaEvaluacion] NVARCHAR(MAX) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'EvaluadoPorNombre') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [EvaluadoPorNombre] NVARCHAR(120) NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'FechaEvaluacion') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [FechaEvaluacion] DATETIME2 NULL;');
                IF COL_LENGTH('admin.TicketsSoporte', 'SincronizadoHub') IS NULL
                    EXEC(N'ALTER TABLE [admin].[TicketsSoporte] ADD [SincronizadoHub] BIT NOT NULL CONSTRAINT [DF_TicketsSoporte_SincronizadoHub] DEFAULT (0);');
            END

            DECLARE @CatIngId INT = (SELECT TOP 1 [Id] FROM [pos].[Categorias] WHERE [Nombre] = N'INGREDIENTES');
            IF @CatIngId IS NOT NULL
            BEGIN
                DECLARE @SaboresPizza TABLE (Codigo NVARCHAR(30), Nombre NVARCHAR(120));
                INSERT INTO @SaboresPizza (Codigo, Nombre) VALUES
                    (N'08004',  N'ALDEANA'),
                    (N'11003',  N'ARIANA'),
                    (N'11004',  N'CARNES FRIAS'),
                    (N'11005',  N'CLASICA'),
                    (N'11006',  N'ESPAÑOLA'),
                    (N'11007',  N'HAWAIANA'),
                    (N'11008',  N'ITALIANISIMA'),
                    (N'11009',  N'MEXICANA'),
                    (N'11010',  N'TONNO'),
                    (N'11011',  N'VEGETARIANA'),
                    (N'11012',  N'PEPERONI'),
                    (N'118005', N'ALEMANA');

                INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo])
                SELECT s.Codigo, s.Nombre, 0.00, @CatIngId, 0, 1
                FROM @SaboresPizza s
                WHERE NOT EXISTS (
                    SELECT 1 FROM [pos].[Productos] p
                    WHERE p.[Codigo] = s.Codigo OR UPPER(p.[Nombre]) = UPPER(s.Nombre)
                );
            END

            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pos_Clientes_Telefono' AND object_id = OBJECT_ID(N'pos.Clientes'))
                CREATE NONCLUSTERED INDEX [IX_pos_Clientes_Telefono] ON [pos].[Clientes]([Telefono]) INCLUDE ([Nombre], [Direccion], [Activo]);
            """;

        var defaultSecret = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("@DefaultSecret", defaultSecret);
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
