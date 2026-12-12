/*
===============================================================================
  Incontro (PanaderiaPOS_DB) — Punto 6 (v79)
  Crea la tabla pos.FolioPagos para soportar pagos individuales y mixtos
  en liquidación de folios, dejando preparado EsAnticipo (BIT DEFAULT 0).
  Script 100% idempotente. Incluye sección de ROLLBACK al final.
===============================================================================
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N'pos.FolioPagos', N'U') IS NULL
    BEGIN
        CREATE TABLE [pos].[FolioPagos] (
            [FolioPagoId]   INT IDENTITY(1,1) NOT NULL CONSTRAINT [PK_FolioPagos] PRIMARY KEY,
            [FolioId]       INT NOT NULL CONSTRAINT [FK_FolioPagos_Folios] FOREIGN KEY REFERENCES [pos].[Folios]([Id]) ON DELETE CASCADE,
            [MetodoPago]    NVARCHAR(40) NOT NULL,
            [Monto]         DECIMAL(18,2) NOT NULL,
            [MontoRecibido] DECIMAL(18,2) NULL,
            [Cambio]        DECIMAL(18,2) NULL,
            [EsAnticipo]    BIT NOT NULL CONSTRAINT [DF_FolioPagos_EsAnticipo] DEFAULT (0),
            [FechaPago]     DATETIME2 NOT NULL CONSTRAINT [DF_FolioPagos_FechaPago] DEFAULT (GETUTCDATE()),
            [UsuarioId]     INT NULL,
            [UsuarioNombre] NVARCHAR(120) NULL,
            [Banco]         NVARCHAR(60) NULL,
            [Referencia]    NVARCHAR(80) NULL
        );

        CREATE INDEX [IX_FolioPagos_FolioId] ON [pos].[FolioPagos]([FolioId]);
        CREATE INDEX [IX_FolioPagos_FechaPago] ON [pos].[FolioPagos]([FechaPago]);
        PRINT 'Tabla pos.FolioPagos creada correctamente.';
    END
    ELSE
    BEGIN
        PRINT 'Tabla pos.FolioPagos ya existe.';
    END

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

/*
===============================================================================
  SECCIÓN DE ROLLBACK MANUAL (Solo ejecutar si se desea revertir)
===============================================================================
BEGIN TRANSACTION;
IF OBJECT_ID(N'pos.FolioPagos', N'U') IS NOT NULL
BEGIN
    DROP TABLE [pos].[FolioPagos];
END
COMMIT TRANSACTION;
*/
