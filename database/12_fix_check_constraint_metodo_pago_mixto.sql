-- 12_fix_check_constraint_metodo_pago_mixto.sql
-- Permite 'Mixto', 'Crédito', 'Cargo a Nómina' y combinaciones 'X / Y' en pos.Folios.MetodoPago

SET NOCOUNT ON;

IF OBJECT_ID(N'[pos].[CK_pos_Folios_MetodoPago]', N'C') IS NOT NULL
BEGIN
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_MetodoPago];
END
GO

IF OBJECT_ID(N'[pos].[CK_pos_Folios_MetodoPago]', N'C') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] WITH CHECK ADD CONSTRAINT [CK_pos_Folios_MetodoPago]
    CHECK (
        [MetodoPago] IS NULL
        OR [MetodoPago] IN (N'Efectivo', N'Tarjeta', N'Transferencia', N'Mixto', N'Crédito', N'Credito', N'Cargo a Nómina', N'Cargo a Nomina')
        OR [MetodoPago] LIKE N'% / %'
    );
END
GO

/*
-- ROLLBACK:
IF OBJECT_ID(N'[pos].[CK_pos_Folios_MetodoPago]', N'C') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_MetodoPago];
ALTER TABLE [pos].[Folios] WITH CHECK ADD CONSTRAINT [CK_pos_Folios_MetodoPago]
CHECK ([MetodoPago] IS NULL OR ([MetodoPago]=N'Tarjeta' OR [MetodoPago]=N'Transferencia' OR [MetodoPago]=N'Efectivo'));
*/
