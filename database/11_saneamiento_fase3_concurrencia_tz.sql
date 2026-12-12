-- =============================================================================
-- 11_saneamiento_fase3_concurrencia_tz.sql
-- Fase 3 de Saneamiento Técnico (v90):
--   1. Secuencia nativa [pos].[SeqNumeroFolioConsecutivo] (NO CACHE)
--   2. Columna [RowVersion] ROWVERSION NOT NULL en [pos].[Folios]
-- 100% idempotente.
-- =============================================================================

SET NOCOUNT ON;

-- 1. Secuencia nativa para consecutivos de folios (NO CACHE para evitar saltos en failover)
IF NOT EXISTS (
    SELECT 1
    FROM sys.sequences s
    INNER JOIN sys.schemas sc ON sc.schema_id = s.schema_id
    WHERE sc.name = N'pos'
      AND s.name = N'SeqNumeroFolioConsecutivo'
)
BEGIN
    DECLARE @NextVal INT = (SELECT ISNULL(MAX([NumeroFolioConsecutivo]), 0) + 1 FROM [pos].[Folios]);
    DECLARE @Sql NVARCHAR(400) = N'CREATE SEQUENCE [pos].[SeqNumeroFolioConsecutivo] AS INT START WITH '
        + CAST(@NextVal AS NVARCHAR(20))
        + N' INCREMENT BY 1 NO CACHE;';
    EXEC sp_executesql @Sql;
END
GO

-- 2. Columna RowVersion para concurrencia optimista en [pos].[Folios]
IF COL_LENGTH(N'pos.Folios', N'RowVersion') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
        ADD [RowVersion] ROWVERSION NOT NULL;
END
GO

/*
-- =============================================================================
-- ROLLBACK (comentado)
-- =============================================================================
IF COL_LENGTH(N'pos.Folios', N'RowVersion') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [RowVersion];

IF EXISTS (
    SELECT 1 FROM sys.sequences s
    INNER JOIN sys.schemas sc ON sc.schema_id = s.schema_id
    WHERE sc.name = N'pos' AND s.name = N'SeqNumeroFolioConsecutivo'
)
    DROP SEQUENCE [pos].[SeqNumeroFolioConsecutivo];
*/
