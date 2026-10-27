import { NextRequest, NextResponse } from "next/server";
import { getMongoCollections, isMongoConfigured } from "@/services/mongodb/client";
import {
  TenantData,
  RESERVED_SLUGS,
  createDefaultCategoriesForOrg,
} from "@/services/tenant-store";
import {
  checkRateLimit,
  getClientIp,
  isSafeIdentifier,
  sanitizeMongoPayload,
} from "@/lib/security";

/**
 * GET /api/tenants/sync
 * Retorna os dados completos e em tempo real do estabelecimento direto do MongoDB 7.0.
 */
export async function GET(req: NextRequest) {
  try {
    if (!isMongoConfigured()) {
      return NextResponse.json({ success: true, configured: false, data: null });
    }

    const { searchParams } = new URL(req.url);
    const organizationId =
      searchParams.get("organizationId") ||
      searchParams.get("orgId") ||
      searchParams.get("tenant_id") ||
      searchParams.get("tenantId");
    const slug = searchParams.get("slug");

    if (organizationId !== null && !isSafeIdentifier(organizationId)) {
      return NextResponse.json(
        { success: false, error: "Identificador de estabelecimento inválido." },
        { status: 400 }
      );
    }

    if (slug !== null && !isSafeIdentifier(slug)) {
      return NextResponse.json(
        { success: false, error: "Slug de estabelecimento inválido." },
        { status: 400 }
      );
    }

    const {
      organizations,
      users,
      categories,
      suppliers,
      products,
      stockMovements,
      sales,
      cashSessions,
      expenses,
      auditLogs,
      posSyncLogs,
    } = await getMongoCollections();

    if (!organizationId && !slug) {
      const allOrgs = await organizations
        .find({}, { projection: { _id: 0 } })
        .sort({ created_at: -1 })
        .limit(100)
        .toArray();
      return NextResponse.json({ success: true, configured: true, organizations: allOrgs });
    }

    const org = organizationId
      ? await organizations.findOne({ id: organizationId.trim() }, { projection: { _id: 0 } })
      : await organizations.findOne(
          { slug: (slug || "").trim().toLowerCase() },
          { projection: { _id: 0 } }
        );

    if (!org) {
      return NextResponse.json({ success: false, configured: true, data: null }, { status: 404 });
    }

    const targetOrgId = org.id;
    const [
      orgUsers,
      orgCategories,
      orgSuppliers,
      orgProducts,
      orgMovements,
      orgSales,
      orgCashSessions,
      orgExpenses,
      orgAuditLogs,
      orgPosSyncLogs,
    ] = await Promise.all([
      users
        .find({ organization_id: targetOrgId }, { projection: { _id: 0, password_hash: 0 } })
        .toArray(),
      categories.find({ organization_id: targetOrgId }, { projection: { _id: 0 } }).toArray(),
      suppliers.find({ organization_id: targetOrgId }, { projection: { _id: 0 } }).toArray(),
      products.find({ organization_id: targetOrgId }, { projection: { _id: 0 } }).toArray(),
      stockMovements
        .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
        .sort({ created_at: -1 })
        .toArray(),
      sales
        .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
        .sort({ created_at: -1 })
        .toArray(),
      cashSessions
        .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
        .sort({ opened_at: -1 })
        .toArray(),
      expenses
        .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
        .sort({ due_date: -1 })
        .toArray(),
      auditLogs
        .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
        .sort({ created_at: -1 })
        .limit(300)
        .toArray(),
      posSyncLogs
        .find({ organization_id: targetOrgId }, { projection: { _id: 0 } })
        .sort({ created_at: -1 })
        .limit(200)
        .toArray(),
    ]);

    const tenantData: TenantData = {
      organization: org,
      users: orgUsers,
      categories:
        orgCategories.length > 0 ? orgCategories : createDefaultCategoriesForOrg(targetOrgId),
      suppliers: orgSuppliers,
      products: orgProducts,
      stockMovements: orgMovements,
      sales: orgSales,
      cashSessions: orgCashSessions,
      expenses: orgExpenses,
      auditLogs: orgAuditLogs,
      posSyncLogs: orgPosSyncLogs,
    };

    return NextResponse.json({
      success: true,
      configured: true,
      serverTimestamp: new Date().toISOString(),
      data: tenantData,
      products: tenantData.products,
      categories: tenantData.categories,
      stock_movements: tenantData.stockMovements,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Erro ao consultar MongoDB";
    return NextResponse.json(
      {
        success: false,
        error: "Serviço de banco de dados temporariamente indisponível.",
        details: message,
      },
      { status: 503 }
    );
  }
}

/**
 * POST /api/tenants/sync
 * Persiste os dados da adega no MongoDB de forma estritamente isolada por organization_id,
 * preservando registros financeiros, saldos de estoque e logs de auditoria.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`tenant-sync:${ip}`, 180, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Muitas sincronizações em sequência. Aguarde alguns segundos." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json({
        success: true,
        configured: false,
        synced: false,
        persisted: false,
      });
    }

    const rawBody = await req.json();
    const body = sanitizeMongoPayload(rawBody) as { tenantData?: TenantData };
    const tenantData = body?.tenantData;

    if (
      !tenantData ||
      !tenantData.organization ||
      !isSafeIdentifier(tenantData.organization.id) ||
      typeof tenantData.organization.name !== "string" ||
      !tenantData.organization.name.trim()
    ) {
      return NextResponse.json(
        { success: false, error: "Dados do estabelecimento inválidos ou malformados." },
        { status: 400 }
      );
    }

    const orgId = tenantData.organization.id.trim();
    const rawSlug = (tenantData.organization.slug || orgId)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]/g, "");

    if (!rawSlug || RESERVED_SLUGS.has(rawSlug)) {
      return NextResponse.json(
        { success: false, error: "O slug informado é reservado pelo sistema." },
        { status: 400 }
      );
    }

    const {
      organizations,
      users,
      categories,
      suppliers,
      products,
      stockMovements,
      sales,
      cashSessions,
      expenses,
      auditLogs,
    } = await getMongoCollections();

    const slugOwner = await organizations.findOne({ slug: rawSlug, id: { $ne: orgId } });
    const safeSlug = slugOwner ? `${rawSlug}-${orgId.slice(-4)}` : rawSlug;

    const existingOrg = await organizations.findOne({ id: orgId });

    const safeOrg = {
      ...existingOrg,
      ...tenantData.organization,
      id: orgId,
      name: tenantData.organization.name.replace(/[<>]/g, "").trim(),
      slug: safeSlug,
      allow_negative_stock: Boolean(tenantData.organization.allow_negative_stock),
      default_min_stock: Number(tenantData.organization.default_min_stock) || 5,
      pos_integration_mode:
        tenantData.organization.pos_integration_mode ||
        existingOrg?.pos_integration_mode ||
        "USB_DIRECT_PDV",
      pos_api_key:
        tenantData.organization.pos_api_key ||
        existingOrg?.pos_api_key ||
        process.env.POS_INTEGRATION_SECRET ||
        "adegaflow-pos-key-2026",
      pos_watched_folder:
        tenantData.organization.pos_watched_folder ||
        existingOrg?.pos_watched_folder ||
        "C:\\Users\\Computador\\.gemini\\antigravity\\scratch\\adegaflow\\pos-outbox\\pending",
      pos_agent_last_heartbeat: existingOrg?.pos_agent_last_heartbeat || null,
      pos_agent_hostname: existingOrg?.pos_agent_hostname || null,
      pos_last_sync_at: existingOrg?.pos_last_sync_at || null,
      pos_last_sync_status: existingOrg?.pos_last_sync_status || null,
      pos_last_sync_error: existingOrg?.pos_last_sync_error || null,
      updated_at: new Date().toISOString(),
    };

    await organizations.updateOne({ id: orgId }, { $set: safeOrg }, { upsert: true });

    const safeUsers = Array.isArray(tenantData.users)
      ? tenantData.users.filter((u) => isSafeIdentifier(u?.id))
      : [];
    const safeCategories = Array.isArray(tenantData.categories)
      ? tenantData.categories.filter((c) => isSafeIdentifier(c?.id))
      : [];
    const safeSuppliers = Array.isArray(tenantData.suppliers)
      ? tenantData.suppliers.filter((s) => isSafeIdentifier(s?.id))
      : [];
    const safeProducts = Array.isArray(tenantData.products)
      ? tenantData.products.filter((p) => isSafeIdentifier(p?.id))
      : [];
    const safeMovements = Array.isArray(tenantData.stockMovements)
      ? tenantData.stockMovements.filter((m) => isSafeIdentifier(m?.id))
      : [];
    const safeSales = Array.isArray(tenantData.sales)
      ? tenantData.sales.filter((s) => isSafeIdentifier(s?.id))
      : [];
    const safeCashSessions = Array.isArray(tenantData.cashSessions)
      ? tenantData.cashSessions.filter((cs) => isSafeIdentifier(cs?.id))
      : [];
    const safeExpenses = Array.isArray(tenantData.expenses)
      ? tenantData.expenses.filter((e) => isSafeIdentifier(e?.id))
      : [];
    const safeAuditLogs = Array.isArray(tenantData.auditLogs)
      ? tenantData.auditLogs.filter((a) => isSafeIdentifier(a?.id))
      : [];

    await Promise.all([
      (async () => {
        for (const u of safeUsers) {
          const { password_hash: _ph, ...userClean } = u;
          void _ph;
          await users.updateOne(
            { id: u.id },
            { $set: { ...userClean, organization_id: orgId } },
            { upsert: true }
          );
        }
      })(),
      (async () => {
        if (safeCategories.length > 0) {
          await categories.bulkWrite(
            safeCategories.map((c) => ({
              updateOne: {
                filter: { id: c.id, organization_id: orgId },
                update: { $set: { ...c, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
      (async () => {
        if (safeSuppliers.length > 0) {
          await suppliers.bulkWrite(
            safeSuppliers.map((s) => ({
              updateOne: {
                filter: { id: s.id, organization_id: orgId },
                update: { $set: { ...s, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
      (async () => {
        if (safeProducts.length > 0) {
          await products.bulkWrite(
            safeProducts.map((p) => ({
              updateOne: {
                filter: { id: p.id, organization_id: orgId },
                update: { $set: { ...p, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
      (async () => {
        if (safeMovements.length > 0) {
          await stockMovements.bulkWrite(
            safeMovements.map((m) => ({
              updateOne: {
                filter: { id: m.id, organization_id: orgId },
                update: { $setOnInsert: { ...m, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
      (async () => {
        if (safeSales.length > 0) {
          await sales.bulkWrite(
            safeSales.map((s) => ({
              updateOne: {
                filter: { id: s.id, organization_id: orgId },
                update: { $set: { ...s, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
      (async () => {
        if (safeCashSessions.length > 0) {
          await cashSessions.bulkWrite(
            safeCashSessions.map((cs) => ({
              updateOne: {
                filter: { id: cs.id, organization_id: orgId },
                update: { $set: { ...cs, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
      (async () => {
        if (safeExpenses.length > 0) {
          await expenses.bulkWrite(
            safeExpenses.map((e) => ({
              updateOne: {
                filter: { id: e.id, organization_id: orgId },
                update: { $set: { ...e, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
      (async () => {
        if (safeAuditLogs.length > 0) {
          await auditLogs.bulkWrite(
            safeAuditLogs.map((a) => ({
              updateOne: {
                filter: { id: a.id, organization_id: orgId },
                update: { $setOnInsert: { ...a, organization_id: orgId } },
                upsert: true,
              },
            }))
          );
        }
      })(),
    ]);

    return NextResponse.json({
      success: true,
      configured: true,
      synced: true,
      persisted: true,
      organizationId: orgId,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Erro ao sincronizar com MongoDB";
    return NextResponse.json(
      { success: false, error: "Falha ao persistir dados no MongoDB.", details: message },
      { status: 503 }
    );
  }
}
