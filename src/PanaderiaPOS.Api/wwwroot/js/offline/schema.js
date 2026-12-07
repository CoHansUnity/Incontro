export const IDB_DB_NAME = 'PanaderiaPOS_OfflineDB';
export const IDB_DB_VERSION = 2;

export const IDB_STORES = {
  categorias: { keyPath: 'id', indexes: [{ name: 'nombre', keyPath: 'nombre', unique: false }] },
  productos: {
    keyPath: 'id',
    indexes: [
      { name: 'codigo', keyPath: 'codigo', unique: false },
      { name: 'categoriaId', keyPath: 'categoriaId', unique: false }
    ]
  },
  clientes: { keyPath: 'id', indexes: [{ name: 'telefono', keyPath: 'telefono', unique: false }] },
  folios: { keyPath: 'localId', indexes: [{ name: 'estado', keyPath: 'estado', unique: false }] },
  folioDetalles: { keyPath: 'localId', indexes: [{ name: 'folioLocalId', keyPath: 'folioLocalId', unique: false }] },
  syncOutbox: { keyPath: 'id', autoIncrement: true },
  auditMirror24h: {
    keyPath: 'clientRequestId',
    indexes: [{ name: 'savedAt', keyPath: 'savedAt', unique: false }]
  },
  meta: { keyPath: 'key' }
};

export const OFFLINE_SQLITE_SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS Categorias (
  Id INTEGER PRIMARY KEY,
  Nombre TEXT NOT NULL,
  DestinoImpresion TEXT NOT NULL CHECK (DestinoImpresion IN ('Cocina', 'Barra')),
  Activo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS Productos (
  Id INTEGER PRIMARY KEY,
  Codigo TEXT NOT NULL UNIQUE,
  Nombre TEXT NOT NULL,
  Precio REAL NOT NULL,
  CategoriaId INTEGER NOT NULL,
  EsPrecioAbierto INTEGER NOT NULL DEFAULT 0,
  Activo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS Clientes (
  Id INTEGER PRIMARY KEY,
  Nombre TEXT NOT NULL,
  Telefono TEXT,
  Direccion TEXT,
  Notas TEXT
);

CREATE TABLE IF NOT EXISTS Folios (
  LocalId TEXT PRIMARY KEY,
  ServerId INTEGER,
  NumeroFolioConsecutivo INTEGER,
  TipoCanal TEXT NOT NULL CHECK (TipoCanal IN ('Mostrador', 'Domicilio')),
  Estado TEXT NOT NULL CHECK (Estado IN ('Abierta', 'EnRuta', 'Pagada', 'Cancelada')),
  Subtotal REAL NOT NULL DEFAULT 0,
  Anticipo REAL NOT NULL DEFAULT 0,
  SaldoPendiente REAL NOT NULL DEFAULT 0,
  MetodoPago TEXT CHECK (MetodoPago IS NULL OR MetodoPago IN ('Efectivo', 'Transferencia', 'Tarjeta')),
  FechaCreacion TEXT NOT NULL,
  FechaCierre TEXT,
  CajeraId INTEGER NOT NULL,
  SyncStatus TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS FolioDetalles (
  LocalId TEXT PRIMARY KEY,
  FolioLocalId TEXT NOT NULL,
  ProductoId INTEGER,
  DescripcionLibre TEXT,
  Cantidad REAL NOT NULL,
  PrecioUnitario REAL NOT NULL,
  Importe REAL NOT NULL,
  FOREIGN KEY (FolioLocalId) REFERENCES Folios(LocalId) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS SyncOutbox (
  Id INTEGER PRIMARY KEY AUTOINCREMENT,
  EntityType TEXT NOT NULL,
  EntityLocalId TEXT NOT NULL,
  Operation TEXT NOT NULL,
  PayloadJson TEXT NOT NULL,
  CreatedAt TEXT NOT NULL,
  Attempts INTEGER NOT NULL DEFAULT 0
);
`;
