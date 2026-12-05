USE [PanaderiaPOS_DB];
GO

IF OBJECT_ID(N'pos.CortesCaja', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[CortesCaja] (
        [Id]                    INT IDENTITY(1,1) NOT NULL,
        [TipoCorte]             CHAR(1)           NOT NULL,
        [FolioInicial]          INT               NOT NULL,
        [FolioFinal]            INT               NOT NULL,
        [TotalMostrador]        DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_CortesCaja_TotalMostrador] DEFAULT (0),
        [TotalDomicilio]        DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_CortesCaja_TotalDomicilio] DEFAULT (0),
        [TotalEfectivo]         DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_CortesCaja_TotalEfectivo] DEFAULT (0),
        [TotalTransferencia]    DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_CortesCaja_TotalTransferencia] DEFAULT (0),
        [TotalTarjeta]          DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_CortesCaja_TotalTarjeta] DEFAULT (0),
        [TotalPrecioAbierto]    DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_CortesCaja_TotalPrecioAbierto] DEFAULT (0),
        [FoliosPagadosCount]    INT               NOT NULL CONSTRAINT [DF_CortesCaja_Pagados] DEFAULT (0),
        [FoliosPendientesCount] INT               NOT NULL CONSTRAINT [DF_CortesCaja_Pendientes] DEFAULT (0),
        [FoliosCanceladosCount] INT               NOT NULL CONSTRAINT [DF_CortesCaja_Cancelados] DEFAULT (0),
        [Usuario]               NVARCHAR(100)     NOT NULL,
        [FechaCorte]            DATETIME2(0)      NOT NULL CONSTRAINT [DF_CortesCaja_FechaCorte] DEFAULT (SYSDATETIME()),
        [Notas]                 NVARCHAR(500)     NULL,
        CONSTRAINT [PK_pos_CortesCaja] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_pos_CortesCaja_TipoCorte] CHECK ([TipoCorte] IN ('X', 'Z'))
    );
END
GO

IF OBJECT_ID(N'admin.TicketsSoporte', N'U') IS NULL
BEGIN
    CREATE TABLE [admin].[TicketsSoporte] (
        [Id]               INT IDENTITY(1,1) NOT NULL,
        [Titulo]           NVARCHAR(150)     NOT NULL,
        [Descripcion]      NVARCHAR(1000)    NOT NULL,
        [FolioRelacionado] INT               NULL,
        [Estado]           NVARCHAR(20)      NOT NULL CONSTRAINT [DF_TicketsSoporte_Estado] DEFAULT (N'Abierto'),
        [RespuestaSoporte] NVARCHAR(1000)    NULL,
        [CreadoPor]        NVARCHAR(100)     NOT NULL,
        [FechaCreacion]    DATETIME2(0)      NOT NULL CONSTRAINT [DF_TicketsSoporte_FechaCreacion] DEFAULT (SYSDATETIME()),
        [FechaRespuesta]   DATETIME2(0)      NULL,
        CONSTRAINT [PK_admin_TicketsSoporte] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_admin_TicketsSoporte_Estado] CHECK ([Estado] IN (N'Abierto', N'EnRevision', N'Resuelto'))
    );
END
GO
