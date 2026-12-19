-- ============================================================================
-- 25_v122_cortes_saldo_pendiente.sql
-- Persiste en [pos].[CortesCaja] el conteo y monto de folios Por Cobrar
-- pendientes al momento del corte, para que Administración (Cortes X/Z)
-- muestre e imprima "POR COBRAR PENDIENTE: N ($X.XX)" de forma consistente.
-- ============================================================================
SET NOCOUNT ON;

IF COL_LENGTH(N'pos.CortesCaja', N'FoliosConSaldoPendienteCount') IS NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja]
    ADD [FoliosConSaldoPendienteCount] INT NOT NULL
        CONSTRAINT [DF_pos_CortesCaja_FoliosConSaldoPendienteCount] DEFAULT (0);
END;

IF COL_LENGTH(N'pos.CortesCaja', N'SaldosPendientesPorCobrar') IS NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja]
    ADD [SaldosPendientesPorCobrar] DECIMAL(12,2) NOT NULL
        CONSTRAINT [DF_pos_CortesCaja_SaldosPendientesPorCobrar] DEFAULT (0.00);
END;
GO

/*
-- ROLLBACK MANUAL:
IF COL_LENGTH(N'pos.CortesCaja', N'SaldosPendientesPorCobrar') IS NOT NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja] DROP CONSTRAINT [DF_pos_CortesCaja_SaldosPendientesPorCobrar];
    ALTER TABLE [pos].[CortesCaja] DROP COLUMN [SaldosPendientesPorCobrar];
END;
IF COL_LENGTH(N'pos.CortesCaja', N'FoliosConSaldoPendienteCount') IS NOT NULL
BEGIN
    ALTER TABLE [pos].[CortesCaja] DROP CONSTRAINT [DF_pos_CortesCaja_FoliosConSaldoPendienteCount];
    ALTER TABLE [pos].[CortesCaja] DROP COLUMN [FoliosConSaldoPendienteCount];
END;
*/
