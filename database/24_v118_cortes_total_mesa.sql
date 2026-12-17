-- ============================================================
-- Migración 24 (v118): TotalMesa en pos.CortesCaja para historial Corte Z
-- Idempotente con sección comentada de ROLLBACK
-- ============================================================
IF COL_LENGTH(N'pos.CortesCaja', N'TotalMesa') IS NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja]
    ADD [TotalMesa] DECIMAL(12,2) NOT NULL
        CONSTRAINT [DF_pos_CortesCaja_TotalMesa] DEFAULT (0);
END
GO

/*
-- ROLLBACK:
IF COL_LENGTH(N'pos.CortesCaja', N'TotalMesa') IS NOT NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja] DROP CONSTRAINT [DF_pos_CortesCaja_TotalMesa];
    ALTER TABLE [pos].[CortesCaja] DROP COLUMN [TotalMesa];
END
GO
*/
