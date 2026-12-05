-- ============================================================================
-- Fase 1: Inicialización de Base de Datos PanaderiaPOS_DB
-- Motor: Microsoft SQL Server
-- Esquemas:
--   - pos: Operación diaria (Mostrador y Domicilio)
--   - admin: Gestión interna, seguridad y movimientos administrativos
-- ============================================================================

IF DB_ID(N'PanaderiaPOS_DB') IS NULL
BEGIN
    CREATE DATABASE [PanaderiaPOS_DB];
END
GO

USE [PanaderiaPOS_DB];
GO

-- Creación de esquemas aislados
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = N'pos')
    EXEC(N'CREATE SCHEMA [pos]');
GO

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = N'admin')
    EXEC(N'CREATE SCHEMA [admin]');
GO

-- ============================================================================
-- ESQUEMA: admin
-- ============================================================================

IF OBJECT_ID(N'admin.Usuarios', N'U') IS NULL
BEGIN
    CREATE TABLE [admin].[Usuarios] (
        [Id]       INT IDENTITY(1,1) NOT NULL,
        [Nombre]   NVARCHAR(100)     NOT NULL,
        [PinHash]  NVARCHAR(256)     NOT NULL,
        [Rol]      NVARCHAR(20)      NOT NULL,
        [Activo]   BIT               NOT NULL CONSTRAINT [DF_Usuarios_Activo] DEFAULT (1),
        CONSTRAINT [PK_admin_Usuarios] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_admin_Usuarios_Rol] CHECK ([Rol] IN (N'Cajera', N'Maestro'))
    );
END
GO

IF OBJECT_ID(N'admin.MovimientosInternos', N'U') IS NULL
BEGIN
    CREATE TABLE [admin].[MovimientosInternos] (
        [Id]           INT IDENTITY(1,1) NOT NULL,
        [Concepto]     NVARCHAR(150)     NOT NULL,
        [Tipo]         NVARCHAR(20)      NOT NULL,
        [Monto]        DECIMAL(12,2)     NOT NULL,
        [Beneficiario] NVARCHAR(120)     NOT NULL,
        [FechaHora]    DATETIME2(0)      NOT NULL CONSTRAINT [DF_MovimientosInternos_FechaHora] DEFAULT (SYSDATETIME()),
        [Notas]        NVARCHAR(500)     NULL,
        CONSTRAINT [PK_admin_MovimientosInternos] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_admin_MovimientosInternos_Tipo] CHECK ([Tipo] IN (N'Bono', N'HoraExtra', N'PagoSocio', N'Otro')),
        CONSTRAINT [CK_admin_MovimientosInternos_Monto] CHECK ([Monto] >= 0)
    );
END
GO

-- ============================================================================
-- ESQUEMA: pos
-- ============================================================================

IF OBJECT_ID(N'pos.Categorias', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[Categorias] (
        [Id]               INT IDENTITY(1,1) NOT NULL,
        [Nombre]           NVARCHAR(80)      NOT NULL,
        [DestinoImpresion] NVARCHAR(20)      NOT NULL,
        [Activo]           BIT               NOT NULL CONSTRAINT [DF_Categorias_Activo] DEFAULT (1),
        CONSTRAINT [PK_pos_Categorias] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_pos_Categorias_Nombre] UNIQUE ([Nombre]),
        CONSTRAINT [CK_pos_Categorias_DestinoImpresion] CHECK ([DestinoImpresion] IN (N'Cocina', N'Barra'))
    );
END
GO

IF OBJECT_ID(N'pos.Productos', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[Productos] (
        [Id]              INT IDENTITY(1,1) NOT NULL,
        [Codigo]          NVARCHAR(40)      NOT NULL,
        [Nombre]          NVARCHAR(120)     NOT NULL,
        [Precio]          DECIMAL(12,2)     NOT NULL,
        [CategoriaId]     INT               NOT NULL,
        [EsPrecioAbierto] BIT               NOT NULL CONSTRAINT [DF_Productos_EsPrecioAbierto] DEFAULT (0),
        [Activo]          BIT               NOT NULL CONSTRAINT [DF_Productos_Activo] DEFAULT (1),
        CONSTRAINT [PK_pos_Productos] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_pos_Productos_Codigo] UNIQUE ([Codigo]),
        CONSTRAINT [FK_pos_Productos_Categorias] FOREIGN KEY ([CategoriaId]) REFERENCES [pos].[Categorias]([Id]),
        CONSTRAINT [CK_pos_Productos_Precio] CHECK ([Precio] >= 0)
    );
END
GO

IF OBJECT_ID(N'pos.HistorialPrecios', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[HistorialPrecios] (
        [Id]             INT IDENTITY(1,1) NOT NULL,
        [ProductoId]     INT               NOT NULL,
        [PrecioAnterior] DECIMAL(12,2)     NOT NULL,
        [PrecioNuevo]    DECIMAL(12,2)     NOT NULL,
        [FechaCambio]    DATETIME2(0)      NOT NULL CONSTRAINT [DF_HistorialPrecios_FechaCambio] DEFAULT (SYSDATETIME()),
        [Usuario]        NVARCHAR(100)     NOT NULL,
        CONSTRAINT [PK_pos_HistorialPrecios] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_pos_HistorialPrecios_Productos] FOREIGN KEY ([ProductoId]) REFERENCES [pos].[Productos]([Id])
    );
END
GO

IF OBJECT_ID(N'pos.Clientes', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[Clientes] (
        [Id]        INT IDENTITY(1,1) NOT NULL,
        [Nombre]    NVARCHAR(120)     NOT NULL,
        [Telefono]  NVARCHAR(30)      NULL,
        [Direccion] NVARCHAR(300)     NULL,
        [Notas]     NVARCHAR(500)     NULL,
        CONSTRAINT [PK_pos_Clientes] PRIMARY KEY CLUSTERED ([Id])
    );
END
GO

IF OBJECT_ID(N'pos.Folios', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[Folios] (
        [Id]                     INT IDENTITY(1,1) NOT NULL,
        [NumeroFolioConsecutivo] INT               NOT NULL,
        [TipoCanal]              NVARCHAR(20)      NOT NULL,
        [Estado]                 NVARCHAR(20)      NOT NULL CONSTRAINT [DF_Folios_Estado] DEFAULT (N'Abierta'),
        [Subtotal]               DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_Folios_Subtotal] DEFAULT (0),
        [Anticipo]               DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_Folios_Anticipo] DEFAULT (0),
        [SaldoPendiente]         DECIMAL(12,2)     NOT NULL CONSTRAINT [DF_Folios_SaldoPendiente] DEFAULT (0),
        [MetodoPago]             NVARCHAR(20)      NULL,
        [FechaCreacion]          DATETIME2(0)      NOT NULL CONSTRAINT [DF_Folios_FechaCreacion] DEFAULT (SYSDATETIME()),
        [FechaCierre]            DATETIME2(0)      NULL,
        [CajeraId]               INT               NOT NULL,
        CONSTRAINT [PK_pos_Folios] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_pos_Folios_NumeroFolioConsecutivo] UNIQUE ([NumeroFolioConsecutivo]),
        CONSTRAINT [FK_pos_Folios_Usuarios] FOREIGN KEY ([CajeraId]) REFERENCES [admin].[Usuarios]([Id]),
        CONSTRAINT [CK_pos_Folios_TipoCanal] CHECK ([TipoCanal] IN (N'Mostrador', N'Domicilio')),
        CONSTRAINT [CK_pos_Folios_Estado] CHECK ([Estado] IN (N'Abierta', N'EnRuta', N'Pagada', N'Cancelada')),
        CONSTRAINT [CK_pos_Folios_MetodoPago] CHECK ([MetodoPago] IS NULL OR [MetodoPago] IN (N'Efectivo', N'Transferencia', N'Tarjeta'))
    );
END
GO

IF OBJECT_ID(N'pos.FolioDetalles', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[FolioDetalles] (
        [Id]               INT IDENTITY(1,1) NOT NULL,
        [FolioId]          INT               NOT NULL,
        [ProductoId]       INT               NULL,
        [DescripcionLibre] NVARCHAR(200)     NULL,
        [Cantidad]         DECIMAL(10,3)     NOT NULL,
        [PrecioUnitario]   DECIMAL(12,2)     NOT NULL,
        [Importe]          DECIMAL(12,2)     NOT NULL,
        CONSTRAINT [PK_pos_FolioDetalles] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_pos_FolioDetalles_Folios] FOREIGN KEY ([FolioId]) REFERENCES [pos].[Folios]([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_pos_FolioDetalles_Productos] FOREIGN KEY ([ProductoId]) REFERENCES [pos].[Productos]([Id]),
        CONSTRAINT [CK_pos_FolioDetalles_Cantidad] CHECK ([Cantidad] > 0),
        CONSTRAINT [CK_pos_FolioDetalles_PrecioUnitario] CHECK ([PrecioUnitario] >= 0)
    );
END
GO

IF OBJECT_ID(N'pos.AuditoriaFolios', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[AuditoriaFolios] (
        [Id]            INT IDENTITY(1,1) NOT NULL,
        [FolioId]       INT               NOT NULL,
        [Accion]        NVARCHAR(60)      NOT NULL,
        [ValorAnterior] NVARCHAR(500)     NULL,
        [ValorNuevo]    NVARCHAR(500)     NULL,
        [Motivo]        NVARCHAR(300)     NULL,
        [Usuario]       NVARCHAR(100)     NOT NULL,
        [FechaHora]     DATETIME2(0)      NOT NULL CONSTRAINT [DF_AuditoriaFolios_FechaHora] DEFAULT (SYSDATETIME()),
        CONSTRAINT [PK_pos_AuditoriaFolios] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_pos_AuditoriaFolios_Folios] FOREIGN KEY ([FolioId]) REFERENCES [pos].[Folios]([Id])
    );
END
GO

-- Índices de apoyo para consultas frecuentes
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pos_Folios_Estado_FechaCreacion' AND object_id = OBJECT_ID(N'pos.Folios'))
    CREATE INDEX [IX_pos_Folios_Estado_FechaCreacion] ON [pos].[Folios] ([Estado], [FechaCreacion] DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pos_FolioDetalles_FolioId' AND object_id = OBJECT_ID(N'pos.FolioDetalles'))
    CREATE INDEX [IX_pos_FolioDetalles_FolioId] ON [pos].[FolioDetalles] ([FolioId]);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pos_Productos_CategoriaId' AND object_id = OBJECT_ID(N'pos.Productos'))
    CREATE INDEX [IX_pos_Productos_CategoriaId] ON [pos].[Productos] ([CategoriaId]);
GO
