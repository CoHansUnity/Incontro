-- Migración v110: OfflinePinVerifier en admin.Usuarios y TelefonoClienteOrden en pos.Folios
-- Idempotente y segura para re-ejecución.

USE [PanaderiaPOS_DB];
GO

-- 1. Teléfono opcional en órdenes rápidas de Mostrador / Mesa
IF COL_LENGTH(N'pos.Folios', N'TelefonoClienteOrden') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
    ADD [TelefonoClienteOrden] NVARCHAR(30) NULL;
END
GO

-- 2. Verificador SHA-256 determinístico para validación offline de PIN en terminales vinculadas
IF COL_LENGTH(N'admin.Usuarios', N'OfflinePinVerifier') IS NULL
BEGIN
    ALTER TABLE [admin].[Usuarios]
    ADD [OfflinePinVerifier] NVARCHAR(128) NULL;
END
GO

/*
-- ROLLBACK MANUAL:
ALTER TABLE [admin].[Usuarios] DROP COLUMN IF EXISTS [OfflinePinVerifier];
ALTER TABLE [pos].[Folios] DROP COLUMN IF EXISTS [TelefonoClienteOrden];
*/
