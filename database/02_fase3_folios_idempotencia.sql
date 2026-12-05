USE [PanaderiaPOS_DB];
GO

IF COL_LENGTH(N'pos.Folios', N'ClienteUuid') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
        ADD [ClienteUuid] NVARCHAR(64) NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_pos_Folios_ClienteUuid' AND object_id = OBJECT_ID(N'pos.Folios'))
BEGIN
    CREATE UNIQUE INDEX [UX_pos_Folios_ClienteUuid]
        ON [pos].[Folios] ([ClienteUuid])
        WHERE [ClienteUuid] IS NOT NULL;
END
GO

IF COL_LENGTH(N'pos.Folios', N'ClienteId') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
        ADD [ClienteId] INT NULL,
            [ClienteNombre] NVARCHAR(120) NULL,
            [ClienteTelefono] NVARCHAR(30) NULL,
            [ClienteDireccion] NVARCHAR(300) NULL;

    ALTER TABLE [pos].[Folios]
        ADD CONSTRAINT [FK_pos_Folios_Clientes] FOREIGN KEY ([ClienteId]) REFERENCES [pos].[Clientes]([Id]);
END
GO

ALTER TABLE [pos].[AuditoriaFolios]
    ALTER COLUMN [ValorAnterior] NVARCHAR(MAX) NULL;
GO

ALTER TABLE [pos].[AuditoriaFolios]
    ALTER COLUMN [ValorNuevo] NVARCHAR(MAX) NULL;
GO
