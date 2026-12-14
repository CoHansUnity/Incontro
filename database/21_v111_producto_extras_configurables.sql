-- Migración v111: Extras configurables por producto (gratuitos o con costo)
-- Idempotente y segura para re-ejecución.

USE [PanaderiaPOS_DB];
GO

-- 1. Bandera TieneExtras en [pos].[Productos]
IF COL_LENGTH(N'pos.Productos', N'TieneExtras') IS NULL
BEGIN
    ALTER TABLE [pos].[Productos]
    ADD [TieneExtras] BIT NOT NULL CONSTRAINT [DF_pos_Productos_TieneExtras] DEFAULT (0);
END
GO

-- 2. Tabla [pos].[ProductoExtras]
IF OBJECT_ID(N'pos.ProductoExtras', N'U') IS NULL
BEGIN
    CREATE TABLE [pos].[ProductoExtras] (
        [Id] INT IDENTITY(1,1) NOT NULL CONSTRAINT [PK_pos_ProductoExtras] PRIMARY KEY,
        [ProductoId] INT NOT NULL,
        [Nombre] NVARCHAR(100) NOT NULL,
        [Precio] DECIMAL(10,2) NOT NULL CONSTRAINT [DF_pos_ProductoExtras_Precio] DEFAULT (0.00),
        [EsGratis] AS (CASE WHEN [Precio] <= 0 THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END) PERSISTED,
        [PermiteCantidad] BIT NOT NULL CONSTRAINT [DF_pos_ProductoExtras_PermiteCantidad] DEFAULT (0),
        [Orden] INT NOT NULL CONSTRAINT [DF_pos_ProductoExtras_Orden] DEFAULT (0),
        [Activo] BIT NOT NULL CONSTRAINT [DF_pos_ProductoExtras_Activo] DEFAULT (1),
        [FechaCreacion] DATETIME2 NOT NULL CONSTRAINT [DF_pos_ProductoExtras_FechaCreacion] DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [FK_pos_ProductoExtras_Productos] FOREIGN KEY ([ProductoId]) REFERENCES [pos].[Productos]([Id])
    );
END
GO

-- 3. Índice para consulta rápida de extras activos por producto
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_pos_ProductoExtras_ProductoId_Activo'
      AND object_id = OBJECT_ID(N'pos.ProductoExtras')
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_pos_ProductoExtras_ProductoId_Activo]
    ON [pos].[ProductoExtras]([ProductoId], [Activo], [Orden]);
END
GO

/*
-- ROLLBACK MANUAL:
DROP INDEX IF EXISTS [IX_pos_ProductoExtras_ProductoId_Activo] ON [pos].[ProductoExtras];
DROP TABLE IF EXISTS [pos].[ProductoExtras];
ALTER TABLE [pos].[Productos] DROP CONSTRAINT IF EXISTS [DF_pos_Productos_TieneExtras];
ALTER TABLE [pos].[Productos] DROP COLUMN IF EXISTS [TieneExtras];
*/
