-- ============================================================================
-- Migración 23 (v117): ImporteExacto en FolioDetalles para pesajes por importe ($)
-- Idempotente con sección comentada de ROLLBACK al final.
-- ============================================================================
USE [PanaderiaPOS_DB];
GO

IF COL_LENGTH(N'pos.FolioDetalles', N'ImporteExacto') IS NULL
BEGIN
    ALTER TABLE [pos].[FolioDetalles]
        ADD [ImporteExacto] DECIMAL(12,2) NULL;
END
GO

/*
-- ============================================================================
-- ROLLBACK (comentado por seguridad)
-- ============================================================================
IF COL_LENGTH(N'pos.FolioDetalles', N'ImporteExacto') IS NOT NULL
    ALTER TABLE [pos].[FolioDetalles] DROP COLUMN [ImporteExacto];
*/
