-- 13_fix_tickets_soporte_estado_check.sql
-- Permite estados actuales de Soporte ('Pendiente', 'Vista', 'Evaluada') además de los originales ('Abierto', 'EnRevision', 'Resuelto').
-- Idempotente y sin impacto en filas existentes.

SET NOCOUNT ON;

IF OBJECT_ID(N'[admin].[TicketsSoporte]', N'U') IS NOT NULL
BEGIN
    IF OBJECT_ID(N'[admin].[CK_admin_TicketsSoporte_Estado]', N'C') IS NOT NULL
    BEGIN
        ALTER TABLE [admin].[TicketsSoporte]
            DROP CONSTRAINT [CK_admin_TicketsSoporte_Estado];
    END

    ALTER TABLE [admin].[TicketsSoporte] WITH CHECK
        ADD CONSTRAINT [CK_admin_TicketsSoporte_Estado]
        CHECK ([Estado] IN (N'Abierto', N'EnRevision', N'Resuelto', N'Pendiente', N'Vista', N'Evaluada'));
END
GO

/*
-- ============================================================
-- ROLLBACK (comentado)
-- ============================================================
IF OBJECT_ID(N'[admin].[CK_admin_TicketsSoporte_Estado]', N'C') IS NOT NULL
BEGIN
    ALTER TABLE [admin].[TicketsSoporte]
        DROP CONSTRAINT [CK_admin_TicketsSoporte_Estado];
END

ALTER TABLE [admin].[TicketsSoporte] WITH NOCHECK
    ADD CONSTRAINT [CK_admin_TicketsSoporte_Estado]
    CHECK ([Estado] IN (N'Abierto', N'EnRevision', N'Resuelto'));
*/
