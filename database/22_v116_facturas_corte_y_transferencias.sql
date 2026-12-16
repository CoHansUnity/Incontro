-- ============================================================================
-- Migración 22 (v116): Facturas en Corte Z, Bandeja de Facturas y Transferencias
-- Idempotente con sección comentada de ROLLBACK al final.
-- ============================================================================
USE [PanaderiaPOS_DB];
GO

-- 1. Columnas históricas de facturación en [pos].[CortesCaja]
IF COL_LENGTH(N'pos.CortesCaja', N'FacturasPedidas') IS NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja]
        ADD [FacturasPedidas] INT NOT NULL CONSTRAINT [DF_pos_CortesCaja_FacturasPedidas] DEFAULT (0);
END
GO

IF COL_LENGTH(N'pos.CortesCaja', N'TotalFacturado') IS NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja]
        ADD [TotalFacturado] DECIMAL(12,2) NOT NULL CONSTRAINT [DF_pos_CortesCaja_TotalFacturado] DEFAULT (0.00);
END
GO

-- 2. Columnas de gestión de facturas en [pos].[Folios]
IF COL_LENGTH(N'pos.Folios', N'Facturada') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
        ADD [Facturada] BIT NOT NULL CONSTRAINT [DF_pos_Folios_Facturada] DEFAULT (0);
END
GO

IF COL_LENGTH(N'pos.Folios', N'FechaFacturada') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
        ADD [FechaFacturada] DATETIME2 NULL;
END
GO

-- Sincronizar registros previos que ya tuvieran FacturaEmitida = 1
IF COL_LENGTH(N'pos.Folios', N'FacturaEmitida') IS NOT NULL
BEGIN
    UPDATE [pos].[Folios]
    SET [Facturada] = 1,
        [FechaFacturada] = ISNULL([FechaFacturada], ISNULL([FechaSolicitudFactura], GETUTCDATE()))
    WHERE ISNULL([FacturaEmitida], 0) = 1
      AND ISNULL([Facturada], 0) = 0;
END
GO

-- 3. Índice filtrado para bandeja de facturas en Administración
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_pos_Folios_RequiereFactura_Facturada'
      AND object_id = OBJECT_ID(N'pos.Folios')
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_pos_Folios_RequiereFactura_Facturada]
        ON [pos].[Folios]([RequiereFactura], [Facturada], [FechaCreacion] DESC)
        WHERE [RequiereFactura] = 1;
END
GO

/*
-- ============================================================================
-- ROLLBACK (comentado por seguridad)
-- ============================================================================
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pos_Folios_RequiereFactura_Facturada' AND object_id = OBJECT_ID(N'pos.Folios'))
    DROP INDEX [IX_pos_Folios_RequiereFactura_Facturada] ON [pos].[Folios];
IF COL_LENGTH(N'pos.Folios', N'FechaFacturada') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FechaFacturada];
IF COL_LENGTH(N'pos.Folios', N'Facturada') IS NOT NULL
    BEGIN
        ALTER TABLE [pos].[Folios] DROP CONSTRAINT IF EXISTS [DF_pos_Folios_Facturada];
        ALTER TABLE [pos].[Folios] DROP COLUMN [Facturada];
    END
IF COL_LENGTH(N'pos.CortesCaja', N'TotalFacturado') IS NOT NULL
    BEGIN
        ALTER TABLE [pos].[CortesCaja] DROP CONSTRAINT IF EXISTS [DF_pos_CortesCaja_TotalFacturado];
        ALTER TABLE [pos].[CortesCaja] DROP COLUMN [TotalFacturado];
    END
IF COL_LENGTH(N'pos.CortesCaja', N'FacturasPedidas') IS NOT NULL
    BEGIN
        ALTER TABLE [pos].[CortesCaja] DROP CONSTRAINT IF EXISTS [DF_pos_CortesCaja_FacturasPedidas];
        ALTER TABLE [pos].[CortesCaja] DROP COLUMN [FacturasPedidas];
    END
*/
