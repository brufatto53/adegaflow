import { MongoClient, Db, Collection } from "mongodb";
import {
  Organization,
  AppUser,
  ProductCategory,
  Supplier,
  Product,
  StockMovement,
  Sale,
  CashRegisterSession,
  Expense,
  AuditLog,
  PosSyncLog,
  DevicePairingToken,
  DeviceSession,
} from "@/types/database";

declare global {
  var _adegaMongoClientPromise: Promise<MongoClient> | undefined;
  var _adegaMongoIndexesEnsured: boolean | undefined;
}

function getMongoUri(): string {
  return process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/adegaflow";
}

function getMongoDbName(): string {
  return process.env.MONGODB_DB_NAME || "adegaflow";
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/adegaflow");
}

/**
 * Gerencia o pool global de conexões do MongoDB 7.0 para o AdegaFlow,
 * isolado na base de dados 'adegaflow' (separada do BarberFlow).
 */
export async function getMongoClient(): Promise<MongoClient> {
  if (!global._adegaMongoClientPromise) {
    const uri = getMongoUri();
    const isProd = process.env.NODE_ENV === "production";
    const client = new MongoClient(uri, {
      maxPoolSize: isProd ? 25 : 10,
      minPoolSize: isProd ? 2 : 0,
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      socketTimeoutMS: 30000,
    });

    global._adegaMongoClientPromise = client.connect().catch((err) => {
      global._adegaMongoClientPromise = undefined;
      global._adegaMongoIndexesEnsured = false;
      throw err;
    });
  }

  return global._adegaMongoClientPromise;
}

export async function closeMongoClient(): Promise<void> {
  if (global._adegaMongoClientPromise) {
    try {
      const client = await global._adegaMongoClientPromise;
      await client.close();
    } catch {
      // Ignora erro ao fechar conexão já encerrada
    } finally {
      global._adegaMongoClientPromise = undefined;
      global._adegaMongoIndexesEnsured = false;
    }
  }
}

export async function getMongoDb(): Promise<Db> {
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());

  if (!global._adegaMongoIndexesEnsured) {
    global._adegaMongoIndexesEnsured = true;
    ensureMongoIndexes(db).catch(() => {
      global._adegaMongoIndexesEnsured = false;
    });
  }

  return db;
}

export async function getMongoCollections(): Promise<{
  db: Db;
  organizations: Collection<Organization>;
  users: Collection<AppUser>;
  categories: Collection<ProductCategory>;
  suppliers: Collection<Supplier>;
  products: Collection<Product>;
  stockMovements: Collection<StockMovement>;
  sales: Collection<Sale>;
  cashSessions: Collection<CashRegisterSession>;
  expenses: Collection<Expense>;
  auditLogs: Collection<AuditLog>;
  posSyncLogs: Collection<PosSyncLog>;
  devicePairingTokens: Collection<DevicePairingToken>;
  deviceSessions: Collection<DeviceSession>;
}> {
  const db = await getMongoDb();
  return {
    db,
    organizations: db.collection<Organization>("organizations"),
    users: db.collection<AppUser>("users"),
    categories: db.collection<ProductCategory>("categories"),
    suppliers: db.collection<Supplier>("suppliers"),
    products: db.collection<Product>("products"),
    stockMovements: db.collection<StockMovement>("stock_movements"),
    sales: db.collection<Sale>("sales"),
    cashSessions: db.collection<CashRegisterSession>("cash_sessions"),
    expenses: db.collection<Expense>("expenses"),
    auditLogs: db.collection<AuditLog>("audit_logs"),
    posSyncLogs: db.collection<PosSyncLog>("pos_sync_logs"),
    devicePairingTokens: db.collection<DevicePairingToken>("device_pairing_tokens"),
    deviceSessions: db.collection<DeviceSession>("device_sessions"),
  };
}

/**
 * Cria automaticamente todos os índices de performance, unicidade, idempotência de PDV
 * e sincronização com o caixa físico no MongoDB
 */
export async function ensureMongoIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection("organizations").createIndex({ id: 1 }, { unique: true }),
    db.collection("organizations").createIndex({ slug: 1 }, { unique: true }),

    db.collection("users").createIndex({ id: 1 }, { unique: true }),
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("users").createIndex({ organization_id: 1 }),

    db.collection("categories").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("categories").createIndex({ organization_id: 1, active: 1 }),

    db.collection("suppliers").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("suppliers").createIndex({ organization_id: 1, active: 1 }),

    db.collection("products").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("products").createIndex({ organization_id: 1, internal_code: 1 }, { unique: true }),
    db.collection("products").createIndex({ organization_id: 1, barcode: 1 }, { sparse: true }),
    db.collection("products").createIndex({ organization_id: 1, active: 1, stock_quantity: 1 }),

    db.collection("stock_movements").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("stock_movements").createIndex({ organization_id: 1, created_at: -1 }),
    db.collection("stock_movements").createIndex({ organization_id: 1, product_id: 1, created_at: -1 }),

    db.collection("sales").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("sales").createIndex({ organization_id: 1, idempotency_key: 1 }, { unique: true }),
    db.collection("sales").createIndex({ organization_id: 1, external_sale_id: 1 }, { sparse: true }),
    db.collection("sales").createIndex({ organization_id: 1, created_at: -1 }),
    db.collection("sales").createIndex({ organization_id: 1, sale_number: 1 }),

    db.collection("cash_sessions").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("cash_sessions").createIndex({ organization_id: 1, status: 1, opened_at: -1 }),

    db.collection("expenses").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("expenses").createIndex({ organization_id: 1, due_date: -1 }),
    db.collection("expenses").createIndex({ organization_id: 1, status: 1 }),

    db.collection("audit_logs").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("audit_logs").createIndex({ organization_id: 1, created_at: -1 }),

    db.collection("pos_sync_logs").createIndex({ id: 1, organization_id: 1 }, { unique: true }),
    db.collection("pos_sync_logs").createIndex({ organization_id: 1, created_at: -1 }),
    db.collection("pos_sync_logs").createIndex({ organization_id: 1, external_sale_id: 1 }),

    db.collection("device_pairing_tokens").createIndex({ token: 1 }, { unique: true }),
    db.collection("device_pairing_tokens").createIndex({ organization_id: 1, created_at: -1 }),
    db.collection("device_pairing_tokens").createIndex({ expires_at: 1 }),

    db.collection("device_sessions").createIndex({ session_token: 1 }, { unique: true }),
    db.collection("device_sessions").createIndex({ organization_id: 1, status: 1 }),
    db.collection("device_sessions").createIndex({ user_id: 1 }),
  ]);
}
