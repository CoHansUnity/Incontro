/*
===============================================================================
  Incontro (PanaderiaPOS_DB) — Bloque A (v75)
  1. Ampliar pos.FolioDetalles.DescripcionLibre a NVARCHAR(500)
  2. Crear categoría SABORES REFRESCO e insertar 6 sabores confirmados ($0.00)
  3. Actualizar KG CHOUX a $440.00 e insertar KG CHUNKS ($440.00) en PAN
  Script 100% idempotente. Incluye sección de ROLLBACK al final.
===============================================================================
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. Ampliar DescripcionLibre a NVARCHAR(500) si es menor a 500
    IF EXISTS (
        SELECT 1
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'pos'
          AND TABLE_NAME = 'FolioDetalles'
          AND COLUMN_NAME = 'DescripcionLibre'
          AND (CHARACTER_MAXIMUM_LENGTH IS NOT NULL AND CHARACTER_MAXIMUM_LENGTH < 500)
    )
    BEGIN
        ALTER TABLE [pos].[FolioDetalles]
        ALTER COLUMN [DescripcionLibre] NVARCHAR(500) NULL;
        PRINT 'pos.FolioDetalles.DescripcionLibre ampliado a NVARCHAR(500).';
    END
    ELSE
    BEGIN
        PRINT 'pos.FolioDetalles.DescripcionLibre ya tiene longitud >= 500.';
    END

    -- 2. Crear categoría SABORES REFRESCO si no existe
    DECLARE @CatSaboresRefrescoId INT;
    SELECT @CatSaboresRefrescoId = [Id]
    FROM [pos].[Categorias]
    WHERE UPPER(LTRIM(RTRIM([Nombre]))) = N'SABORES REFRESCO';

    IF @CatSaboresRefrescoId IS NULL
    BEGIN
        INSERT INTO [pos].[Categorias] ([Nombre], [DestinoImpresion], [Activo], [Orden])
        VALUES (N'SABORES REFRESCO', N'Barra', 1, 99);
        SET @CatSaboresRefrescoId = SCOPE_IDENTITY();
        PRINT 'Categoría SABORES REFRESCO creada.';
    END

    -- Insertar los 6 sabores confirmados de refresco (códigos de PRODUCTOS.xlsx)
    DECLARE @SaboresRefresco TABLE (Codigo NVARCHAR(40), Nombre NVARCHAR(120));
    INSERT INTO @SaboresRefresco (Codigo, Nombre) VALUES
        (N'22055', N'COCA COLA'),
        (N'22056', N'COCA COLA LIGHT'),
        (N'22057', N'SPRITE'),
        (N'22058', N'AGUA MINERAL'),
        (N'22059', N'SQUIRT'),
        (N'22060', N'SIDRAL MANZANA');

    INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo], [Icono])
    SELECT s.Codigo, s.Nombre, 0.00, @CatSaboresRefrescoId, 0, 1, N'bebida'
    FROM @SaboresRefresco s
    WHERE NOT EXISTS (
        SELECT 1 FROM [pos].[Productos] p
        WHERE p.[Codigo] = s.Codigo
           OR (UPPER(LTRIM(RTRIM(p.[Nombre]))) = s.Nombre AND p.[CategoriaId] = @CatSaboresRefrescoId)
    );

    -- 3. Actualizar KG CHOUX a $440.00 e insertar KG CHUNKS ($440.00) en PAN
    UPDATE [pos].[Productos]
    SET [Precio] = 440.00
    WHERE (UPPER(LTRIM(RTRIM([Nombre]))) = N'KG CHOUX' OR [Codigo] = N'25005')
      AND [Precio] <> 440.00;

    DECLARE @CatPanId INT;
    SELECT TOP 1 @CatPanId = [Id]
    FROM [pos].[Categorias]
    WHERE UPPER(LTRIM(RTRIM([Nombre]))) = N'PAN';

    IF @CatPanId IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM [pos].[Productos]
           WHERE UPPER(LTRIM(RTRIM([Nombre]))) = N'KG CHUNKS' OR [Codigo] = N'25007'
       )
    BEGIN
        INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo], [Icono])
        VALUES (N'25007', N'KG CHUNKS', 440.00, @CatPanId, 0, 1, N'pan');
        PRINT 'Producto KG CHUNKS ($440.00) insertado en categoría PAN.';
    END

    COMMIT TRANSACTION;
    PRINT 'Script 06_bloque_a_modificadores_gramaje_notas.sql ejecutado correctamente.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

/*
===============================================================================
  SECCIÓN DE ROLLBACK MANUAL (Solo ejecutar si se desea revertir Bloque A)
===============================================================================
BEGIN TRANSACTION;

-- 1. Eliminar KG CHUNKS
DELETE FROM [pos].[Productos]
WHERE [Codigo] = N'25007' AND UPPER(LTRIM(RTRIM([Nombre]))) = N'KG CHUNKS'
  AND NOT EXISTS (SELECT 1 FROM [pos].[FolioDetalles] d WHERE d.[ProductoId] = [pos].[Productos].[Id]);

-- 2. Restaurar precio anterior de KG CHOUX ($400.00)
UPDATE [pos].[Productos]
SET [Precio] = 400.00
WHERE [Codigo] = N'25005' AND UPPER(LTRIM(RTRIM([Nombre]))) = N'KG CHOUX';

-- 3. Eliminar sabores de refresco y categoría si no tienen folios asociados
DECLARE @CatId INT = (SELECT [Id] FROM [pos].[Categorias] WHERE [Nombre] = N'SABORES REFRESCO');
IF @CatId IS NOT NULL
BEGIN
    DELETE FROM [pos].[Productos]
    WHERE [CategoriaId] = @CatId
      AND NOT EXISTS (SELECT 1 FROM [pos].[FolioDetalles] d WHERE d.[ProductoId] = [pos].[Productos].[Id]);

    IF NOT EXISTS (SELECT 1 FROM [pos].[Productos] WHERE [CategoriaId] = @CatId)
        DELETE FROM [pos].[Categorias] WHERE [Id] = @CatId;
END

-- 4. Nota: Solo reducir DescripcionLibre a NVARCHAR(200) si ningún registro supera 200 caracteres:
-- IF NOT EXISTS (SELECT 1 FROM [pos].[FolioDetalles] WHERE LEN([DescripcionLibre]) > 200)
--     ALTER TABLE [pos].[FolioDetalles] ALTER COLUMN [DescripcionLibre] NVARCHAR(200) NULL;

COMMIT TRANSACTION;
*/
