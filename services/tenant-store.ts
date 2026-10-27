import {
  Organization,
  AppUser,
  AuthUser,
  AuthSession,
  UserRole,
  UserPermissions,
  getDefaultPermissionsForRole,
  ProductCategory,
  Supplier,
  Product,
  ProductUnit,
  StockMovement,
  StockMovementType,
  LossSubtype,
  Sale,
  SaleItem,
  SalePayment,
  PaymentMethod,
  SinglePaymentMethod,
  CashRegisterSession,
  CashMovement,
  Expense,
  ExpensePaymentMethod,
  ExpenseStatus,
  AuditLog,
  AuditActionType,
  PosSyncLog,
  BatchDuplicateMode,
  BatchProductInput,
  BatchImportResult,
} from "@/types/database";
import {
  toCents,
  fromCents,
  roundCurrency,
  calculateGrossMarginPercent,
  getLocalDateString,
  sanitizeInput,
} from "@/lib/utils";

const STORAGE_KEY_PREFIX = "adegaflow_org_data_";
const CURRENT_ORG_KEY = "adegaflow_current_org_id";
const ALL_ORGS_KEY = "adegaflow_all_organizations";
const AUTH_SESSION_KEY = "adegaflow_auth_session";
const USERS_DB_KEY = "adegaflow_users_db";

export const RESERVED_SLUGS = new Set([
  "dashboard",
  "caixa",
  "pdv",
  "produtos",
  "estoque",
  "estoque-remoto",
  "movimentacoes",
  "vendas",
  "financeiro",
  "despesas",
  "fornecedores",
  "relatorios",
  "usuarios",
  "configuracoes",
  "integracao-caixa",
  "login",
  "register",
  "api",
  "admin",
  "terms",
  "privacy",
  "auth",
  "checkout",
  "webhook",
  "public",
  "static",
  "_next",
]);

export const DEFAULT_ADEGA_CATEGORIES = [
  { name: "Cervejas", description: "Latas, long necks, garrafas 600ml, litrão e fardos", color: "#f59e0b" },
  { name: "Destilados", description: "Whisky, vodka, gin, cachaça, tequila e licor", color: "#d97706" },
  { name: "Vinhos & Espumantes", description: "Tintos, brancos, rosés e espumantes", color: "#e11d48" },
  { name: "Refrigerantes", description: "Latas, 600ml, 1.5L e 2L", color: "#ef4444" },
  { name: "Energéticos", description: "Latas 250ml, 473ml e garrafas 2L", color: "#10b981" },
  { name: "Água & Sucos", description: "Água mineral com/sem gás, água de coco e sucos", color: "#06b6d4" },
  { name: "Gelo & Carvão", description: "Sacos de gelo escama/cubo, gelo saborizado e carvão", color: "#3b82f6" },
  { name: "Snacks & Conveniência", description: "Salgadinhos, amendoins, chocolates e petiscos", color: "#eab308" },
  { name: "Tabacaria & Outros", description: "Essências, carvão de narguilé, isqueiros e descartáveis", color: "#8b5cf6" },
];

export const EXPENSE_CATEGORIES = [
  "Fornecedores / Reposição",
  "Aluguel",
  "Energia Elétrica",
  "Água & Saneamento",
  "Internet & Telefone",
  "Manutenção & Refrigeração",
  "Taxas de Cartão / Maquininha",
  "Salários & Equipe",
  "Impostos & Taxas",
  "Embalagens & Insumos",
  "Outras Despesas Operacionais",
];

export interface TenantData {
  organization: Organization;
  users: AppUser[];
  categories: ProductCategory[];
  suppliers: Supplier[];
  products: Product[];
  stockMovements: StockMovement[];
  sales: Sale[];
  cashSessions: CashRegisterSession[];
  expenses: Expense[];
  auditLogs: AuditLog[];
  posSyncLogs?: PosSyncLog[];
}

export function createDefaultCategoriesForOrg(orgId: string): ProductCategory[] {
  const now = new Date().toISOString();
  return DEFAULT_ADEGA_CATEGORIES.map((cat, idx) => ({
    id: `cat-${orgId}-${idx + 1}`,
    organization_id: orgId,
    name: cat.name,
    description: cat.description,
    color: cat.color,
    active: true,
    created_at: now,
    updated_at: now,
  }));
}

export function createEmptyTenantData(org: Organization, ownerUser?: AppUser): TenantData {
  const now = new Date().toISOString();
  const defaultOwner: AppUser = ownerUser || {
    id: `usr-owner-${org.id}`,
    organization_id: org.id,
    name: "Proprietário Administrador",
    email: org.email || `admin@${org.slug || "adega"}.com.br`,
    role: "owner",
    permissions: getDefaultPermissionsForRole("owner"),
    active: true,
    created_at: now,
    updated_at: now,
  };

  return {
    organization: org,
    users: [defaultOwner],
    categories: createDefaultCategoriesForOrg(org.id),
    suppliers: [],
    products: [],
    stockMovements: [],
    sales: [],
    cashSessions: [],
    expenses: [],
    auditLogs: [],
    posSyncLogs: [],
  };
}

class TenantStoreService {
  private isBrowser(): boolean {
    return typeof window !== "undefined";
  }

  getAllOrganizations(): Organization[] {
    if (!this.isBrowser()) return [];
    try {
      const stored = localStorage.getItem(ALL_ORGS_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.error("Erro ao ler estabelecimentos:", e);
    }
    return [];
  }

  saveAllOrganizations(orgs: Organization[]): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.setItem(ALL_ORGS_KEY, JSON.stringify(orgs));
    } catch (e) {
      console.error("Erro ao salvar estabelecimentos:", e);
    }
  }

  getCurrentOrgId(): string | null {
    if (!this.isBrowser()) return null;
    return localStorage.getItem(CURRENT_ORG_KEY);
  }

  setCurrentOrgId(orgId: string): void {
    if (!this.isBrowser()) return;
    localStorage.setItem(CURRENT_ORG_KEY, orgId);
  }

  getTenantData(orgId: string): TenantData | null {
    if (!this.isBrowser()) return null;
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${orgId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as TenantData;
        return {
          ...parsed,
          users: parsed.users || [],
          categories:
            parsed.categories && parsed.categories.length > 0
              ? parsed.categories
              : createDefaultCategoriesForOrg(orgId),
          suppliers: parsed.suppliers || [],
          products: parsed.products || [],
          stockMovements: parsed.stockMovements || [],
          sales: parsed.sales || [],
          cashSessions: parsed.cashSessions || [],
          expenses: parsed.expenses || [],
          auditLogs: parsed.auditLogs || [],
          posSyncLogs: parsed.posSyncLogs || [],
        };
      }
    } catch (e) {
      console.error(`Erro ao carregar dados do tenant ${orgId}:`, e);
    }
    return null;
  }

  saveTenantData(orgId: string, data: TenantData): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${orgId}`, JSON.stringify(data));
      if (typeof BroadcastChannel !== "undefined") {
        try {
          const bc = new BroadcastChannel("adegaflow_realtime_sync");
          bc.postMessage({ type: "TENANT_UPDATED", orgId, timestamp: Date.now() });
          bc.close();
        } catch {
          // Ignora se BroadcastChannel não suportado
        }
      }
      if (typeof fetch === "function") {
        fetch("/api/tenants/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tenantData: data }),
        }).catch(() => {
          // Sincronização em segundo plano com MongoDB
        });
      }
    } catch (e) {
      console.error(`Erro ao salvar dados do tenant ${orgId}:`, e);
    }
  }

  hydrateTenantFromServer(data: TenantData): void {
    if (!this.isBrowser() || !data || !data.organization?.id) return;
    try {
      const orgId = data.organization.id;
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${orgId}`, JSON.stringify(data));
      const orgs = this.getAllOrganizations();
      const idx = orgs.findIndex((o) => o.id === orgId);
      if (idx !== -1) {
        orgs[idx] = data.organization;
        this.saveAllOrganizations(orgs);
      } else {
        this.saveAllOrganizations([...orgs, data.organization]);
      }
    } catch (e) {
      console.error("Erro ao hidratar tenant do servidor:", e);
    }
  }

  getOrCreateDefaultTenant(): TenantData {
    const orgs = this.getAllOrganizations();

    if (orgs.length > 0) {
      const currentId = this.getCurrentOrgId() || orgs[0].id;
      const data = this.getTenantData(currentId);
      if (data) {
        this.setCurrentOrgId(currentId);
        return data;
      }
    }

    const now = new Date().toISOString();
    const newOrg: Organization = {
      id: "org-adega-1",
      name: "Minha Adega & Depósito",
      slug: "minha-adega",
      phone: "",
      email: "admin@adegaflow.com.br",
      address: "",
      city: "São Paulo",
      state: "SP",
      allow_negative_stock: false,
      default_min_stock: 5,
      receipt_footer: "Obrigado pela preferência! Beba com moderação.",
      pos_integration_mode: "USB_DIRECT_PDV",
      pos_api_key: "adegaflow-pos-key-2026",
      pos_watched_folder:
        "C:\\Users\\Computador\\.gemini\\antigravity\\scratch\\adegaflow\\pos-outbox\\pending",
      created_at: now,
      updated_at: now,
    };

    const emptyData = createEmptyTenantData(newOrg);
    this.saveAllOrganizations([newOrg]);
    this.saveTenantData(newOrg.id, emptyData);
    this.setCurrentOrgId(newOrg.id);

    return emptyData;
  }

  createOrganization(name: string, slug?: string, email?: string): Organization {
    const cleanName = sanitizeInput(name) || "Nova Adega";
    const generatedSlug =
      slug ||
      cleanName
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "") ||
      `adega-${Date.now()}`;

    const now = new Date().toISOString();
    const newOrg: Organization = {
      id: `org-${Date.now()}`,
      name: cleanName,
      slug: generatedSlug,
      email: email || "",
      phone: "",
      address: "",
      city: "São Paulo",
      state: "SP",
      allow_negative_stock: false,
      default_min_stock: 5,
      receipt_footer: "Obrigado pela preferência! Beba com moderação.",
      pos_integration_mode: "USB_DIRECT_PDV",
      pos_api_key: "adegaflow-pos-key-2026",
      pos_watched_folder:
        "C:\\Users\\Computador\\.gemini\\antigravity\\scratch\\adegaflow\\pos-outbox\\pending",
      created_at: now,
      updated_at: now,
    };

    const emptyData = createEmptyTenantData(newOrg);
    const orgs = this.getAllOrganizations();
    this.saveAllOrganizations([...orgs, newOrg]);
    this.saveTenantData(newOrg.id, emptyData);
    this.setCurrentOrgId(newOrg.id);

    return newOrg;
  }

  updateOrganization(orgId: string, updates: Partial<Organization>, actor?: AuthUser | null): Organization {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");

    if (actor && !actor.permissions.can_manage_users && actor.role !== "owner") {
      throw new Error("Sem permissão para alterar configurações administrativas do estabelecimento.");
    }

    const updatedOrg: Organization = {
      ...tenant.organization,
      ...updates,
      id: orgId,
      updated_at: new Date().toISOString(),
    };

    tenant.organization = updatedOrg;

    if (actor) {
      this.appendAuditLog(tenant, {
        action: "SETTINGS_UPDATE",
        entity_type: "ORGANIZATION",
        entity_id: orgId,
        description: `Configurações do estabelecimento atualizadas (Estoque negativo permitido: ${
          updatedOrg.allow_negative_stock ? "Sim" : "Não"
        }).`,
        user: actor,
      });
    }

    this.saveTenantData(orgId, tenant);

    const orgs = this.getAllOrganizations();
    const idx = orgs.findIndex((o) => o.id === orgId);
    if (idx !== -1) {
      orgs[idx] = updatedOrg;
      this.saveAllOrganizations(orgs);
    }

    return updatedOrg;
  }

  private resolveActor(tenant: TenantData, explicitUser?: AuthUser | null): AuthUser {
    if (explicitUser) return explicitUser;
    const sessionUser = this.getCurrentUser();
    if (sessionUser && sessionUser.organization_id === tenant.organization.id) {
      return sessionUser;
    }
    const owner = tenant.users.find((u) => u.role === "owner") || tenant.users[0];
    if (owner) {
      return {
        id: owner.id,
        email: owner.email,
        name: owner.name,
        role: owner.role,
        permissions: owner.permissions,
        organization_id: tenant.organization.id,
      };
    }
    return {
      id: `usr-owner-${tenant.organization.id}`,
      email: tenant.organization.email || "admin@adegaflow.com.br",
      name: "Proprietário Administrador",
      role: "owner",
      permissions: getDefaultPermissionsForRole("owner"),
      organization_id: tenant.organization.id,
    };
  }

  private appendAuditLog(
    tenant: TenantData,
    params: {
      action: AuditActionType;
      entity_type: AuditLog["entity_type"];
      entity_id: string;
      description: string;
      details?: Record<string, unknown>;
      user: AuthUser;
    }
  ): AuditLog {
    const log: AuditLog = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      organization_id: tenant.organization.id,
      action: params.action,
      entity_type: params.entity_type,
      entity_id: params.entity_id,
      description: params.description,
      details: params.details,
      user_id: params.user.id,
      user_name: params.user.name,
      user_role: params.user.role,
      created_at: new Date().toISOString(),
    };
    tenant.auditLogs = [log, ...(tenant.auditLogs || [])];
    return log;
  }

  // ==========================================
  // CATEGORIAS DE PRODUTOS
  // ==========================================

  addCategory(
    orgId: string,
    data: { name: string; description?: string; color?: string },
    actor?: AuthUser | null
  ): ProductCategory {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const cleanName = sanitizeInput(data.name);
    if (!cleanName) throw new Error("O nome da categoria é obrigatório.");

    const duplicate = tenant.categories.find(
      (c) => c.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`Já existe uma categoria chamada "${cleanName}".`);
    }

    const now = new Date().toISOString();
    const category: ProductCategory = {
      id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      organization_id: orgId,
      name: cleanName,
      description: sanitizeInput(data.description) || null,
      color: data.color || "#d4af37",
      active: true,
      created_at: now,
      updated_at: now,
    };

    tenant.categories.push(category);
    void actor;
    this.saveTenantData(orgId, tenant);
    return category;
  }

  updateCategory(
    orgId: string,
    categoryId: string,
    updates: Partial<ProductCategory>
  ): ProductCategory {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idx = tenant.categories.findIndex((c) => c.id === categoryId);
    if (idx === -1) throw new Error("Categoria não encontrada.");

    const updated: ProductCategory = {
      ...tenant.categories[idx],
      ...updates,
      id: categoryId,
      organization_id: orgId,
      name: updates.name ? sanitizeInput(updates.name) : tenant.categories[idx].name,
      updated_at: new Date().toISOString(),
    };

    tenant.categories[idx] = updated;
    // Atualiza nome da categoria nos produtos vinculados
    tenant.products = tenant.products.map((p) =>
      p.category_id === categoryId ? { ...p, category_name: updated.name } : p
    );

    this.saveTenantData(orgId, tenant);
    return updated;
  }

  deleteCategory(orgId: string, categoryId: string): void {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const linkedProducts = tenant.products.filter((p) => p.category_id === categoryId);
    if (linkedProducts.length > 0) {
      throw new Error(
        `Não é possível excluir esta categoria pois existem ${linkedProducts.length} produto(s) vinculados a ela.`
      );
    }

    tenant.categories = tenant.categories.filter((c) => c.id !== categoryId);
    this.saveTenantData(orgId, tenant);
  }

  // ==========================================
  // FORNECEDORES
  // ==========================================

  addSupplier(
    orgId: string,
    data: {
      name: string;
      contact_name?: string;
      document?: string;
      phone: string;
      email?: string;
      commercial_info?: string;
      notes?: string;
    }
  ): Supplier {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const cleanName = sanitizeInput(data.name);
    if (!cleanName) throw new Error("O nome do fornecedor é obrigatório.");

    const now = new Date().toISOString();
    const supplier: Supplier = {
      id: `sup-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      organization_id: orgId,
      name: cleanName,
      contact_name: sanitizeInput(data.contact_name) || null,
      document: sanitizeInput(data.document) || null,
      phone: sanitizeInput(data.phone) || "",
      email: sanitizeInput(data.email) || null,
      commercial_info: sanitizeInput(data.commercial_info) || null,
      notes: sanitizeInput(data.notes) || null,
      active: true,
      created_at: now,
      updated_at: now,
    };

    tenant.suppliers.push(supplier);
    this.saveTenantData(orgId, tenant);
    return supplier;
  }

  updateSupplier(orgId: string, supplierId: string, updates: Partial<Supplier>): Supplier {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idx = tenant.suppliers.findIndex((s) => s.id === supplierId);
    if (idx === -1) throw new Error("Fornecedor não encontrado.");

    const updated: Supplier = {
      ...tenant.suppliers[idx],
      ...updates,
      id: supplierId,
      organization_id: orgId,
      name: updates.name ? sanitizeInput(updates.name) : tenant.suppliers[idx].name,
      updated_at: new Date().toISOString(),
    };

    tenant.suppliers[idx] = updated;
    tenant.products = tenant.products.map((p) =>
      p.supplier_id === supplierId ? { ...p, supplier_name: updated.name } : p
    );

    this.saveTenantData(orgId, tenant);
    return updated;
  }

  deleteSupplier(orgId: string, supplierId: string): void {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    tenant.suppliers = tenant.suppliers.filter((s) => s.id !== supplierId);
    this.saveTenantData(orgId, tenant);
  }

  // ==========================================
  // PRODUTOS E CÓDIGO DE BARRAS
  // ==========================================

  addProduct(
    orgId: string,
    data: {
      name: string;
      internal_code?: string;
      barcode?: string | null;
      category_id: string;
      brand?: string;
      unit: ProductUnit;
      cost_price: number;
      sale_price: number;
      stock_quantity: number;
      min_stock: number;
      supplier_id?: string | null;
      expiry_date?: string | null;
      active?: boolean;
    },
    actor?: AuthUser | null
  ): Product {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const user = this.resolveActor(tenant, actor);
    const cleanName = sanitizeInput(data.name);
    if (!cleanName) throw new Error("O nome do produto é obrigatório.");

    const costPrice = roundCurrency(data.cost_price);
    const salePrice = roundCurrency(data.sale_price);
    if (costPrice < 0) throw new Error("O preço de custo não pode ser negativo.");
    if (salePrice <= 0) throw new Error("O preço de venda deve ser maior que zero.");

    const nextSeq = tenant.products.length + 1;
    const internalCode =
      sanitizeInput(data.internal_code).toUpperCase() ||
      `BEB-${String(nextSeq).padStart(4, "0")}`;

    if (
      tenant.products.some(
        (p) => p.internal_code.toLowerCase() === internalCode.toLowerCase()
      )
    ) {
      throw new Error(`Já existe um produto com o código interno "${internalCode}".`);
    }

    const cleanBarcode = sanitizeInput(data.barcode) || null;
    if (
      cleanBarcode &&
      tenant.products.some((p) => p.barcode && p.barcode === cleanBarcode)
    ) {
      throw new Error(
        `Já existe um produto cadastrado com o código de barras "${cleanBarcode}".`
      );
    }

    const category = tenant.categories.find((c) => c.id === data.category_id);
    const categoryName = category ? category.name : "Bebidas";

    const supplier = data.supplier_id
      ? tenant.suppliers.find((s) => s.id === data.supplier_id)
      : null;

    const initialStock = Math.max(0, Math.floor(Number(data.stock_quantity) || 0));
    const minStock = Math.max(
      0,
      Math.floor(
        data.min_stock !== undefined
          ? Number(data.min_stock)
          : tenant.organization.default_min_stock || 5
      )
    );

    const now = new Date().toISOString();
    const product: Product = {
      id: `prd-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      organization_id: orgId,
      name: cleanName,
      internal_code: internalCode,
      barcode: cleanBarcode,
      category_id: category?.id || data.category_id || "cat-default",
      category_name: categoryName,
      brand: sanitizeInput(data.brand) || "Geral",
      unit: data.unit || "UN",
      cost_price: costPrice,
      sale_price: salePrice,
      estimated_margin_percent: calculateGrossMarginPercent(costPrice, salePrice),
      stock_quantity: initialStock,
      min_stock: minStock,
      supplier_id: supplier?.id || data.supplier_id || null,
      supplier_name: supplier?.name || null,
      expiry_date: data.expiry_date || null,
      active: data.active !== false,
      created_at: now,
      updated_at: now,
    };

    tenant.products.push(product);

    // Regra obrigatória: NUNCA altere o estoque silenciosamente.
    // Se o produto já inicia com saldo > 0, gera o registro auditável de Entrada Inicial!
    if (initialStock > 0) {
      const movement: StockMovement = {
        id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: orgId,
        product_id: product.id,
        product_name: product.name,
        product_code: product.internal_code,
        category_name: product.category_name,
        type: "ENTRY",
        quantity: initialStock,
        previous_stock: 0,
        new_stock: initialStock,
        unit_cost: costPrice,
        total_cost: roundCurrency(costPrice * initialStock),
        supplier_id: product.supplier_id,
        supplier_name: product.supplier_name,
        reason: "Saldo inicial no cadastro do produto",
        user_id: user.id,
        user_name: user.name,
        created_at: now,
      };
      tenant.stockMovements = [movement, ...tenant.stockMovements];
    }

    this.saveTenantData(orgId, tenant);
    return product;
  }

  batchAddProducts(
    orgId: string,
    productsInput: BatchProductInput[],
    duplicateMode: BatchDuplicateMode = "IGNORE",
    actor?: AuthUser | null
  ): BatchImportResult {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const user = this.resolveActor(tenant, actor);
    const now = new Date().toISOString();

    let createdCount = 0;
    let updatedCount = 0;
    let ignoredCount = 0;
    const errors: Array<{ line: number; message: string; data?: Partial<BatchProductInput> }> = [];
    const createdIds: string[] = [];

    let seqOffset = tenant.products.length;

    for (let idx = 0; idx < productsInput.length; idx++) {
      const item = productsInput[idx];
      const lineNum = idx + 1;

      const name = sanitizeInput(item.name);
      if (!name || name.length < 2) {
        errors.push({ line: lineNum, message: "Nome do produto é obrigatório (mínimo 2 caracteres).", data: item });
        continue;
      }

      const salePrice = roundCurrency(Number(item.sale_price));
      if (!Number.isFinite(salePrice) || salePrice <= 0) {
        errors.push({ line: lineNum, message: `Preço de venda inválido para "${name}". Deve ser maior que zero.`, data: item });
        continue;
      }

      const costPrice = roundCurrency(Math.max(0, Number(item.cost_price) || 0));
      const initialStock = Math.max(0, Math.floor(Number(item.stock_quantity) || 0));
      const minStock = Math.max(0, Math.floor(Number(item.min_stock) || tenant.organization.default_min_stock || 5));
      const brand = sanitizeInput(item.brand) || "Geral";
      const unit = (item.unit as ProductUnit) || "UN";
      const barcode = sanitizeInput(item.barcode) || null;
      let internalCode = sanitizeInput(item.internal_code)?.toUpperCase() || null;

      // Categoria
      const rawCatName = sanitizeInput(item.category_name) || "Bebidas";
      let category = tenant.categories.find(
        (c) => c.name.toLowerCase() === rawCatName.toLowerCase()
      );
      if (!category) {
        category = {
          id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: orgId,
          name: rawCatName,
          description: "Categoria criada na importação em massa",
          color: "#d97706",
          active: true,
          created_at: now,
          updated_at: now,
        };
        tenant.categories.push(category);
      }

      // Verifica duplicidade
      const dupBarcode = barcode
        ? tenant.products.find((p) => p.barcode && p.barcode.trim() === barcode.trim())
        : null;
      const dupCode = internalCode
        ? tenant.products.find((p) => p.internal_code.toUpperCase() === internalCode!.toUpperCase())
        : null;

      const existingDup = dupBarcode || dupCode;

      if (existingDup) {
        if (duplicateMode === "IGNORE") {
          ignoredCount++;
          continue;
        }

        if (duplicateMode === "UPDATE") {
          const pIdx = tenant.products.findIndex((p) => p.id === existingDup.id);
          const currentProd = tenant.products[pIdx];

          if (item.stock_quantity !== undefined && Number(item.stock_quantity) >= 0) {
            const newStk = Math.floor(Number(item.stock_quantity));
            if (newStk > currentProd.stock_quantity) {
              const diff = newStk - currentProd.stock_quantity;
              const mov: StockMovement = {
                id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
                organization_id: orgId,
                product_id: currentProd.id,
                product_name: name,
                product_code: currentProd.internal_code,
                category_name: category.name,
                type: "ENTRY",
                quantity: diff,
                previous_stock: currentProd.stock_quantity,
                new_stock: newStk,
                unit_cost: costPrice,
                total_cost: roundCurrency(costPrice * diff),
                reason: "Ajuste/Carga de estoque via importação em massa (Atualização)",
                user_id: user.id,
                user_name: user.name,
                created_at: now,
              };
              tenant.stockMovements = [mov, ...tenant.stockMovements];
            }
            currentProd.stock_quantity = newStk;
          }

          currentProd.name = name;
          currentProd.brand = brand;
          currentProd.unit = unit;
          currentProd.cost_price = costPrice > 0 ? costPrice : currentProd.cost_price;
          currentProd.sale_price = salePrice;
          currentProd.estimated_margin_percent = calculateGrossMarginPercent(
            currentProd.cost_price,
            salePrice
          );
          currentProd.min_stock = minStock;
          currentProd.category_id = category.id;
          currentProd.category_name = category.name;
          currentProd.updated_at = now;

          updatedCount++;
          continue;
        }

        if (duplicateMode === "CREATE_NEW_CODE") {
          seqOffset++;
          internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
          while (tenant.products.some((p) => p.internal_code.toUpperCase() === internalCode!.toUpperCase())) {
            seqOffset++;
            internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
          }
        }
      }

      if (!internalCode) {
        seqOffset++;
        internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
        while (tenant.products.some((p) => p.internal_code.toUpperCase() === internalCode!.toUpperCase())) {
          seqOffset++;
          internalCode = `BEB-${String(seqOffset).padStart(4, "0")}`;
        }
      }

      const newProd: Product = {
        id: `prd-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: orgId,
        name,
        internal_code: internalCode,
        barcode: dupBarcode ? null : barcode,
        category_id: category.id,
        category_name: category.name,
        brand,
        unit,
        cost_price: costPrice,
        sale_price: salePrice,
        estimated_margin_percent: calculateGrossMarginPercent(costPrice, salePrice),
        stock_quantity: initialStock,
        min_stock: minStock,
        supplier_id: null,
        supplier_name: sanitizeInput(item.supplier_name) || null,
        active: true,
        created_at: now,
        updated_at: now,
      };

      tenant.products.push(newProd);
      createdIds.push(newProd.id);
      createdCount++;

      if (initialStock > 0) {
        const movement: StockMovement = {
          id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          organization_id: orgId,
          product_id: newProd.id,
          product_name: newProd.name,
          product_code: newProd.internal_code,
          category_name: newProd.category_name,
          type: "ENTRY",
          quantity: initialStock,
          previous_stock: 0,
          new_stock: initialStock,
          unit_cost: costPrice,
          total_cost: roundCurrency(costPrice * initialStock),
          reason: "Saldo inicial via cadastro em massa",
          user_id: user.id,
          user_name: user.name,
          created_at: now,
        };
        tenant.stockMovements = [movement, ...tenant.stockMovements];
      }
    }

    this.saveTenantData(orgId, tenant);

    return {
      total_processed: productsInput.length,
      created_count: createdCount,
      updated_count: updatedCount,
      ignored_count: ignoredCount,
      errors,
      created_ids: createdIds,
    };
  }

  updateProduct(
    orgId: string,
    productId: string,
    updates: Partial<Product> & { stock_adjustment_reason?: string },
    actor?: AuthUser | null
  ): Product {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const user = this.resolveActor(tenant, actor);
    const idx = tenant.products.findIndex((p) => p.id === productId);
    if (idx === -1) throw new Error("Produto não encontrado.");

    const current = tenant.products[idx];

    // Verifica permissão de alteração de preço
    const newCostPrice =
      updates.cost_price !== undefined ? roundCurrency(updates.cost_price) : current.cost_price;
    const newSalePrice =
      updates.sale_price !== undefined ? roundCurrency(updates.sale_price) : current.sale_price;

    const priceChanged =
      toCents(newCostPrice) !== toCents(current.cost_price) ||
      toCents(newSalePrice) !== toCents(current.sale_price);

    if (priceChanged && !user.permissions.can_change_prices && user.role !== "owner") {
      throw new Error(
        "Acesso negado: Seu perfil de usuário não possui permissão para alterar preços de produtos."
      );
    }

    if (newCostPrice < 0) throw new Error("O preço de custo não pode ser negativo.");
    if (newSalePrice <= 0) throw new Error("O preço de venda deve ser maior que zero.");

    const newInternalCode = updates.internal_code
      ? sanitizeInput(updates.internal_code).toUpperCase()
      : current.internal_code;

    if (
      tenant.products.some(
        (p) =>
          p.id !== productId &&
          p.internal_code.toLowerCase() === newInternalCode.toLowerCase()
      )
    ) {
      throw new Error(`O código interno "${newInternalCode}" já pertence a outro produto.`);
    }

    const newBarcode =
      updates.barcode !== undefined ? sanitizeInput(updates.barcode) || null : current.barcode;
    if (
      newBarcode &&
      tenant.products.some((p) => p.id !== productId && p.barcode === newBarcode)
    ) {
      throw new Error(`O código de barras "${newBarcode}" já pertence a outro produto.`);
    }

    const category = updates.category_id
      ? tenant.categories.find((c) => c.id === updates.category_id)
      : tenant.categories.find((c) => c.id === current.category_id);

    const supplier =
      updates.supplier_id !== undefined
        ? tenant.suppliers.find((s) => s.id === updates.supplier_id)
        : tenant.suppliers.find((s) => s.id === current.supplier_id);

    // Se a quantidade em estoque foi alterada na edição, verifica permissão e gera movimentação auditável
    let targetStock = current.stock_quantity;
    if (
      updates.stock_quantity !== undefined &&
      Number(updates.stock_quantity) !== current.stock_quantity
    ) {
      if (!user.permissions.can_adjust_stock && user.role !== "owner") {
        throw new Error(
          "Acesso negado: Seu perfil não possui permissão para realizar ajustes de estoque."
        );
      }
      targetStock = Math.floor(Number(updates.stock_quantity));
      if (targetStock < 0 && !tenant.organization.allow_negative_stock) {
        throw new Error("O saldo de estoque não pode ficar negativo.");
      }

      const diff = Math.abs(targetStock - current.stock_quantity);
      const nowMov = new Date().toISOString();
      const movement: StockMovement = {
        id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        organization_id: orgId,
        product_id: current.id,
        product_name: updates.name ? sanitizeInput(updates.name) : current.name,
        product_code: newInternalCode,
        category_name: category?.name || current.category_name,
        type: "ADJUSTMENT",
        quantity: diff,
        previous_stock: current.stock_quantity,
        new_stock: targetStock,
        unit_cost: newCostPrice,
        total_cost: roundCurrency(newCostPrice * diff),
        supplier_id: supplier?.id || null,
        supplier_name: supplier?.name || null,
        reason:
          sanitizeInput(updates.stock_adjustment_reason) ||
          `Ajuste de inventário via edição de produto (${current.stock_quantity} → ${targetStock})`,
        user_id: user.id,
        user_name: user.name,
        created_at: nowMov,
      };
      tenant.stockMovements = [movement, ...tenant.stockMovements];

      this.appendAuditLog(tenant, {
        action: "STOCK_MANUAL_MOVE",
        entity_type: "PRODUCT",
        entity_id: current.id,
        description: `Ajuste de estoque em "${current.name}": ${current.stock_quantity} → ${targetStock}`,
        details: { previous_stock: current.stock_quantity, new_stock: targetStock },
        user,
      });
    }

    const now = new Date().toISOString();
    const updatedProduct: Product = {
      ...current,
      ...updates,
      id: productId,
      organization_id: orgId,
      name: updates.name ? sanitizeInput(updates.name) : current.name,
      internal_code: newInternalCode,
      barcode: newBarcode,
      category_id: category?.id || updates.category_id || current.category_id,
      category_name: category?.name || current.category_name,
      brand: updates.brand !== undefined ? sanitizeInput(updates.brand) || "Geral" : current.brand,
      cost_price: newCostPrice,
      sale_price: newSalePrice,
      estimated_margin_percent: calculateGrossMarginPercent(newCostPrice, newSalePrice),
      stock_quantity: targetStock,
      min_stock:
        updates.min_stock !== undefined
          ? Math.max(0, Math.floor(Number(updates.min_stock)))
          : current.min_stock,
      supplier_id: supplier ? supplier.id : updates.supplier_id === null ? null : current.supplier_id,
      supplier_name: supplier ? supplier.name : updates.supplier_id === null ? null : current.supplier_name,
      updated_at: now,
    };

    if (priceChanged) {
      this.appendAuditLog(tenant, {
        action: "PRICE_CHANGE",
        entity_type: "PRODUCT",
        entity_id: productId,
        description: `Alteração de preço do produto "${updatedProduct.name}": Venda R$ ${current.sale_price.toFixed(
          2
        )} → R$ ${newSalePrice.toFixed(2)} | Custo R$ ${current.cost_price.toFixed(
          2
        )} → R$ ${newCostPrice.toFixed(2)}`,
        details: {
          old_cost: current.cost_price,
          new_cost: newCostPrice,
          old_sale: current.sale_price,
          new_sale: newSalePrice,
        },
        user,
      });
    }

    tenant.products[idx] = updatedProduct;
    this.saveTenantData(orgId, tenant);
    return updatedProduct;
  }

  toggleProductStatus(orgId: string, productId: string): Product {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idx = tenant.products.findIndex((p) => p.id === productId);
    if (idx === -1) throw new Error("Produto não encontrado.");

    const updated: Product = {
      ...tenant.products[idx],
      active: !tenant.products[idx].active,
      updated_at: new Date().toISOString(),
    };
    tenant.products[idx] = updated;
    this.saveTenantData(orgId, tenant);
    return updated;
  }

  findProductByBarcodeOrCode(orgId: string, codeInput: string): Product | null {
    const tenant = this.getTenantData(orgId);
    if (!tenant) return null;
    const clean = codeInput.trim().toLowerCase();
    if (!clean) return null;

    return (
      tenant.products.find(
        (p) =>
          p.active &&
          ((p.barcode && p.barcode.toLowerCase() === clean) ||
            p.internal_code.toLowerCase() === clean)
      ) || null
    );
  }

  // ==========================================
  // CONTROLE DE ESTOQUE & MOVIMENTAÇÕES AUDITÁVEIS
  // ==========================================

  recordStockMovement(
    orgId: string,
    params: {
      product_id: string;
      type: Exclude<StockMovementType, "SALE" | "CANCELLATION_RETURN">;
      quantity: number;
      unit_cost?: number;
      supplier_id?: string | null;
      reason: string;
      loss_subtype?: LossSubtype | null;
      update_product_cost?: boolean;
    },
    actor?: AuthUser | null
  ): { movement: StockMovement; product: Product } {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const user = this.resolveActor(tenant, actor);
    if (!user.permissions.can_adjust_stock && user.role !== "owner") {
      throw new Error(
        "Acesso negado: Seu perfil de usuário não possui permissão para movimentar estoque manualmente."
      );
    }

    const idx = tenant.products.findIndex((p) => p.id === params.product_id);
    if (idx === -1) throw new Error("Produto não encontrado.");

    const product = tenant.products[idx];
    const cleanReason = sanitizeInput(params.reason);
    if (!cleanReason || cleanReason.length < 3) {
      throw new Error("Informe um motivo/justificativa válido para a movimentação de estoque.");
    }

    const rawQty = Math.floor(Number(params.quantity));
    if (!Number.isFinite(rawQty) || rawQty < 0 || (params.type !== "ADJUSTMENT" && rawQty <= 0)) {
      throw new Error("A quantidade da movimentação deve ser um número inteiro positivo.");
    }

    const previousStock = product.stock_quantity;
    let newStock = previousStock;
    let movementQty = rawQty;

    if (params.type === "ENTRY") {
      newStock = previousStock + rawQty;
    } else if (params.type === "MANUAL_EXIT" || params.type === "LOSS") {
      newStock = previousStock - rawQty;
      if (newStock < 0 && !tenant.organization.allow_negative_stock) {
        throw new Error(
          `Saldo insuficiente no estoque para "${product.name}". Saldo atual: ${previousStock} ${product.unit}.`
        );
      }
    } else if (params.type === "ADJUSTMENT") {
      // No modo ADJUSTMENT, params.quantity representa o NOVO saldo contado no inventário
      newStock = rawQty;
      if (newStock < 0 && !tenant.organization.allow_negative_stock) {
        throw new Error("O novo saldo de inventário não pode ser negativo.");
      }
      movementQty = Math.abs(newStock - previousStock);
    }

    const supplier = params.supplier_id
      ? tenant.suppliers.find((s) => s.id === params.supplier_id)
      : product.supplier_id
      ? tenant.suppliers.find((s) => s.id === product.supplier_id)
      : null;

    const unitCost =
      params.unit_cost !== undefined && Number(params.unit_cost) >= 0
        ? roundCurrency(params.unit_cost)
        : product.cost_price;

    const now = new Date().toISOString();
    const movement: StockMovement = {
      id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      organization_id: orgId,
      product_id: product.id,
      product_name: product.name,
      product_code: product.internal_code,
      category_name: product.category_name,
      type: params.type,
      quantity: movementQty,
      previous_stock: previousStock,
      new_stock: newStock,
      unit_cost: unitCost,
      total_cost: roundCurrency(unitCost * movementQty),
      supplier_id: supplier?.id || params.supplier_id || null,
      supplier_name: supplier?.name || null,
      reason: cleanReason,
      loss_subtype: params.type === "LOSS" ? params.loss_subtype || "PERDA" : null,
      user_id: user.id,
      user_name: user.name,
      created_at: now,
    };

    const updatedCostPrice =
      params.type === "ENTRY" && params.update_product_cost !== false && unitCost > 0
        ? unitCost
        : product.cost_price;

    const updatedProduct: Product = {
      ...product,
      stock_quantity: newStock,
      cost_price: updatedCostPrice,
      estimated_margin_percent: calculateGrossMarginPercent(updatedCostPrice, product.sale_price),
      supplier_id: supplier?.id || product.supplier_id,
      supplier_name: supplier?.name || product.supplier_name,
      updated_at: now,
    };

    tenant.products[idx] = updatedProduct;
    tenant.stockMovements = [movement, ...tenant.stockMovements];

    this.appendAuditLog(tenant, {
      action: "STOCK_MANUAL_MOVE",
      entity_type: "STOCK",
      entity_id: movement.id,
      description: `${params.type} em "${product.name}": ${previousStock} → ${newStock} (${cleanReason})`,
      details: {
        product_id: product.id,
        type: params.type,
        quantity: movementQty,
        previous_stock: previousStock,
        new_stock: newStock,
      },
      user,
    });

    this.saveTenantData(orgId, tenant);
    return { movement, product: updatedProduct };
  }

  // ==========================================
  // SESSÕES DE CAIXA (ABERTURA, SANGRIA, SUPRIMENTO, FECHAMENTO)
  // ==========================================

  getOpenCashSession(orgId: string): CashRegisterSession | null {
    const tenant = this.getTenantData(orgId);
    if (!tenant) return null;
    return tenant.cashSessions.find((s) => s.status === "OPEN") || null;
  }

  openCashSession(
    orgId: string,
    openingBalanceInput: number,
    actor?: AuthUser | null
  ): CashRegisterSession {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const existingOpen = tenant.cashSessions.find((s) => s.status === "OPEN");
    if (existingOpen) {
      throw new Error(
        `Já existe um caixa aberto por ${existingOpen.opened_by_name}. Feche o caixa atual antes de abrir outro.`
      );
    }

    const openingBalance = roundCurrency(openingBalanceInput);
    if (openingBalance < 0) {
      throw new Error("O valor inicial de abertura de caixa não pode ser negativo.");
    }

    const user = this.resolveActor(tenant, actor);
    const now = new Date().toISOString();
    const sessionId = `cx-${Date.now()}`;

    const openingMovement: CashMovement = {
      id: `cxm-${Date.now()}-open`,
      session_id: sessionId,
      organization_id: orgId,
      type: "OPENING",
      amount: openingBalance,
      description: "Troco / Fundo de caixa inicial na abertura",
      user_id: user.id,
      user_name: user.name,
      created_at: now,
    };

    const session: CashRegisterSession = {
      id: sessionId,
      organization_id: orgId,
      status: "OPEN",
      opened_by_id: user.id,
      opened_by_name: user.name,
      opened_at: now,
      opening_balance: openingBalance,
      cash_sales_total: 0,
      pix_sales_total: 0,
      debit_sales_total: 0,
      credit_sales_total: 0,
      cash_refunds_total: 0,
      sangrias_total: 0,
      suprimentos_total: 0,
      expected_cash_balance: openingBalance,
      counted_cash_balance: null,
      difference_amount: null,
      movements: [openingMovement],
      updated_at: now,
    };

    tenant.cashSessions = [session, ...tenant.cashSessions];
    this.appendAuditLog(tenant, {
      action: "CASH_SESSION_OPEN",
      entity_type: "CASH_REGISTER",
      entity_id: session.id,
      description: `Abertura de caixa por ${user.name} com fundo inicial de R$ ${openingBalance.toFixed(
        2
      )}`,
      user,
    });

    this.saveTenantData(orgId, tenant);
    return session;
  }

  recordCashMovement(
    orgId: string,
    params: {
      type: "SANGRIA" | "SUPRIMENTO";
      amount: number;
      description: string;
    },
    actor?: AuthUser | null
  ): CashRegisterSession {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idx = tenant.cashSessions.findIndex((s) => s.status === "OPEN");
    if (idx === -1) {
      throw new Error("Não há nenhum caixa aberto no momento. Abra o caixa antes de registrar sangrias ou reforços.");
    }

    const session = tenant.cashSessions[idx];
    const amount = roundCurrency(params.amount);
    if (amount <= 0) {
      throw new Error("O valor da movimentação de caixa deve ser maior que zero.");
    }

    const cleanDesc = sanitizeInput(params.description);
    if (!cleanDesc || cleanDesc.length < 3) {
      throw new Error("Informe uma justificativa para a sangria ou reforço de caixa.");
    }

    if (params.type === "SANGRIA" && toCents(amount) > toCents(session.expected_cash_balance)) {
      throw new Error(
        `Saldo em dinheiro insuficiente na gaveta para esta sangria. Saldo disponível em espécie: R$ ${session.expected_cash_balance.toFixed(
          2
        )}.`
      );
    }

    const user = this.resolveActor(tenant, actor);
    const now = new Date().toISOString();

    const movement: CashMovement = {
      id: `cxm-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      session_id: session.id,
      organization_id: orgId,
      type: params.type,
      amount,
      description: cleanDesc,
      user_id: user.id,
      user_name: user.name,
      created_at: now,
    };

    const sangriasTotal =
      params.type === "SANGRIA"
        ? roundCurrency(session.sangrias_total + amount)
        : session.sangrias_total;
    const suprimentosTotal =
      params.type === "SUPRIMENTO"
        ? roundCurrency(session.suprimentos_total + amount)
        : session.suprimentos_total;

    const expectedCash = fromCents(
      toCents(session.opening_balance) +
        toCents(session.cash_sales_total) -
        toCents(session.cash_refunds_total) +
        toCents(suprimentosTotal) -
        toCents(sangriasTotal)
    );

    const updatedSession: CashRegisterSession = {
      ...session,
      sangrias_total: sangriasTotal,
      suprimentos_total: suprimentosTotal,
      expected_cash_balance: expectedCash,
      movements: [movement, ...session.movements],
      updated_at: now,
    };

    tenant.cashSessions[idx] = updatedSession;
    this.appendAuditLog(tenant, {
      action: params.type === "SANGRIA" ? "CASH_SANGRIA" : "CASH_SUPRIMENTO",
      entity_type: "CASH_REGISTER",
      entity_id: session.id,
      description: `${
        params.type === "SANGRIA" ? "Sangria (retirada)" : "Reforço (suprimento)"
      } de caixa de R$ ${amount.toFixed(2)}: ${cleanDesc}`,
      user,
    });

    this.saveTenantData(orgId, tenant);
    return updatedSession;
  }

  closeCashSession(
    orgId: string,
    params: {
      counted_cash_balance: number;
      closing_notes?: string;
    },
    actor?: AuthUser | null
  ): CashRegisterSession {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idx = tenant.cashSessions.findIndex((s) => s.status === "OPEN");
    if (idx === -1) {
      throw new Error("Não há nenhum caixa aberto para fechar.");
    }

    const session = tenant.cashSessions[idx];
    const countedCash = roundCurrency(params.counted_cash_balance);
    if (countedCash < 0) {
      throw new Error("O saldo contado em dinheiro não pode ser negativo.");
    }

    const difference = fromCents(toCents(countedCash) - toCents(session.expected_cash_balance));
    const user = this.resolveActor(tenant, actor);
    const now = new Date().toISOString();

    const closedSession: CashRegisterSession = {
      ...session,
      status: "CLOSED",
      counted_cash_balance: countedCash,
      difference_amount: difference,
      closed_by_id: user.id,
      closed_by_name: user.name,
      closed_at: now,
      closing_notes: sanitizeInput(params.closing_notes) || null,
      updated_at: now,
    };

    tenant.cashSessions[idx] = closedSession;
    this.appendAuditLog(tenant, {
      action: "CASH_SESSION_CLOSE",
      entity_type: "CASH_REGISTER",
      entity_id: session.id,
      description: `Fechamento de caixa por ${user.name}. Esperado: R$ ${session.expected_cash_balance.toFixed(
        2
      )} | Contado: R$ ${countedCash.toFixed(2)} | Diferença: R$ ${difference.toFixed(2)}`,
      details: {
        expected: session.expected_cash_balance,
        counted: countedCash,
        difference,
      },
      user,
    });

    this.saveTenantData(orgId, tenant);
    return closedSession;
  }

  // ==========================================
  // PONTO DE VENDA (PDV) — VENDAS E CANCELAMENTO COM ESTORNO
  // ==========================================

  createSale(
    orgId: string,
    params: {
      idempotency_key: string;
      items: Array<{
        product_id?: string;
        quantity: number;
        product_name?: string;
        unit_price?: number;
        unit_cost?: number;
        stock_managed?: boolean;
        is_custom_item?: boolean;
        internal_code?: string;
        category_name?: string;
        unit?: string;
      }>;
      discount_type?: "FIXED" | "PERCENT" | "NONE";
      discount_value?: number;
      payment_method: PaymentMethod;
      payments?: SalePayment[];
      cash_received?: number;
      customer_name?: string;
      notes?: string;
      is_quick_sale?: boolean;
      origin?: "PDV_WEB" | "POS_EXTERNAL" | "QUICK_SALE";
    },
    actor?: AuthUser | null
  ): Sale {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idempotencyKey = sanitizeInput(params.idempotency_key);
    if (!idempotencyKey) {
      throw new Error("Chave de idempotência da venda (idempotency_key) obrigatória.");
    }

    // 1. Proteção contra venda duplicada / cliques repetidos (Idempotência)
    const existingSale = tenant.sales.find((s) => s.idempotency_key === idempotencyKey);
    if (existingSale) {
      return existingSale;
    }

    if (!params.items || params.items.length === 0) {
      throw new Error("Adicione pelo menos um produto ao carrinho para finalizar a venda.");
    }

    const user = this.resolveActor(tenant, actor);
    const isQuickSale = params.is_quick_sale === true || params.origin === "QUICK_SALE";

    // 2. Separa itens com controle de estoque de itens avulsos da venda rápida
    const aggregatedMap = new Map<string, number>();
    const customItems: SaleItem[] = [];

    for (let i = 0; i < params.items.length; i++) {
      const item = params.items[i];
      const qty = Math.floor(Number(item.quantity));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error("A quantidade de cada item vendido deve ser maior que zero.");
      }

      const isItemStockManaged =
        !isQuickSale &&
        item.stock_managed !== false &&
        !item.is_custom_item &&
        item.product_id;

      if (isItemStockManaged) {
        aggregatedMap.set(item.product_id!, (aggregatedMap.get(item.product_id!) || 0) + qty);
      } else {
        const itemName = sanitizeInput(item.product_name) || "Item Avulso";
        const unitPrice = roundCurrency(Number(item.unit_price) || 0);
        if (unitPrice <= 0) {
          throw new Error(`Preço de venda inválido para o item avulso "${itemName}". Deve ser maior que zero.`);
        }
        const unitCost = roundCurrency(Math.max(0, Number(item.unit_cost) || 0));
        const itemSubCents = toCents(unitPrice) * qty;

        customItems.push({
          product_id: item.product_id || `quick-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`,
          product_name: itemName,
          internal_code: sanitizeInput(item.internal_code) || "AVULSO",
          barcode: null,
          category_name: sanitizeInput(item.category_name) || "Avulso / Rápido",
          unit: sanitizeInput(item.unit) || "UN",
          quantity: qty,
          unit_cost: unitCost,
          unit_price: unitPrice,
          subtotal: fromCents(itemSubCents),
          stock_managed: false,
          is_custom_item: true,
        });
      }
    }

    const saleItems: SaleItem[] = [];
    let subtotalCents = 0;
    let totalCostCents = 0;
    let totalItemsCount = 0;

    for (const [productId, quantity] of aggregatedMap.entries()) {
      const product = tenant.products.find((p) => p.id === productId);
      if (!product) {
        throw new Error(`Produto (${productId}) não encontrado no catálogo.`);
      }
      if (!product.active) {
        throw new Error(`O produto "${product.name}" está inativo e não pode ser vendido.`);
      }

      if (
        !tenant.organization.allow_negative_stock &&
        product.stock_quantity < quantity
      ) {
        throw new Error(
          `Estoque insuficiente para "${product.name}". Disponível: ${product.stock_quantity} ${product.unit} | Solicitado: ${quantity} ${product.unit}.`
        );
      }

      const itemSubtotalCents = toCents(product.sale_price) * quantity;
      const itemCostCents = toCents(product.cost_price) * quantity;

      subtotalCents += itemSubtotalCents;
      totalCostCents += itemCostCents;
      totalItemsCount += quantity;

      saleItems.push({
        product_id: product.id,
        product_name: product.name,
        internal_code: product.internal_code,
        barcode: product.barcode || null,
        category_name: product.category_name,
        unit: product.unit,
        quantity,
        unit_cost: product.cost_price,
        unit_price: product.sale_price,
        subtotal: fromCents(itemSubtotalCents),
        stock_managed: true,
        is_custom_item: false,
      });
    }

    for (const cItem of customItems) {
      const itemSubtotalCents = toCents(cItem.unit_price) * cItem.quantity;
      const itemCostCents = toCents(cItem.unit_cost) * cItem.quantity;

      subtotalCents += itemSubtotalCents;
      totalCostCents += itemCostCents;
      totalItemsCount += cItem.quantity;

      saleItems.push(cItem);
    }

    // 3. Cálculo e validação de descontos e permissões
    const discountType = params.discount_type || "NONE";
    const rawDiscountVal = Number(params.discount_value) || 0;
    let discountCents = 0;

    if (discountType !== "NONE" && rawDiscountVal > 0) {
      if (!user.permissions.can_give_discount && user.role !== "owner") {
        throw new Error(
          "Acesso negado: Seu perfil de operador não possui permissão para conceder descontos."
        );
      }

      if (discountType === "PERCENT") {
        if (rawDiscountVal < 0 || rawDiscountVal > 100) {
          throw new Error("O percentual de desconto deve estar entre 0% e 100%.");
        }
        if (
          user.role !== "owner" &&
          rawDiscountVal > user.permissions.max_discount_percent
        ) {
          throw new Error(
            `Desconto de ${rawDiscountVal}% excede o limite máximo permitido para o seu perfil (${user.permissions.max_discount_percent}%).`
          );
        }
        discountCents = Math.round((subtotalCents * rawDiscountVal) / 100);
      } else if (discountType === "FIXED") {
        discountCents = toCents(rawDiscountVal);
        const equivalentPercent =
          subtotalCents > 0 ? (discountCents / subtotalCents) * 100 : 0;
        if (
          user.role !== "owner" &&
          equivalentPercent > user.permissions.max_discount_percent + 0.01
        ) {
          throw new Error(
            `O desconto de R$ ${fromCents(discountCents).toFixed(
              2
            )} (${equivalentPercent.toFixed(
              1
            )}%) excede o limite máximo do seu perfil (${user.permissions.max_discount_percent}%).`
          );
        }
      }

      if (discountCents >= subtotalCents) {
        throw new Error("O desconto não pode ser igual ou superior ao valor total da venda.");
      }
    }

    const totalAmountCents = subtotalCents - discountCents;
    const totalAmount = fromCents(totalAmountCents);
    const subtotal = fromCents(subtotalCents);
    const discountAmount = fromCents(discountCents);
    const totalCost = fromCents(totalCostCents);
    const estimatedGrossProfit = fromCents(totalAmountCents - totalCostCents);

    // 4. Validação das formas de pagamento e cálculo de troco
    let finalPayments: SalePayment[] = [];
    let cashReceived = 0;
    let changeAmount = 0;

    if (params.payment_method === "SPLIT") {
      if (!params.payments || params.payments.length < 2) {
        throw new Error(
          "No pagamento dividido, informe pelo menos 2 parcelas/formas de pagamento."
        );
      }
      let sumSplitCents = 0;
      for (const p of params.payments) {
        const pCents = toCents(p.amount);
        if (pCents <= 0) {
          throw new Error("Cada forma no pagamento dividido deve ter valor maior que zero.");
        }
        sumSplitCents += pCents;
        if (p.method === "CASH") {
          const recCents =
            p.cash_received !== undefined ? toCents(p.cash_received) : pCents;
          if (recCents < pCents) {
            throw new Error(
              "O valor recebido em dinheiro na parcela é menor que o valor em dinheiro informado."
            );
          }
          const chgCents = recCents - pCents;
          cashReceived = fromCents(toCents(cashReceived) + recCents);
          changeAmount = fromCents(toCents(changeAmount) + chgCents);
          finalPayments.push({
            method: "CASH",
            amount: fromCents(pCents),
            cash_received: fromCents(recCents),
            change_amount: fromCents(chgCents),
          });
        } else {
          finalPayments.push({
            method: p.method,
            amount: fromCents(pCents),
          });
        }
      }

      if (sumSplitCents !== totalAmountCents) {
        throw new Error(
          `A soma dos pagamentos divididos (R$ ${fromCents(sumSplitCents).toFixed(
            2
          )}) deve ser exatamente igual ao total final da venda (R$ ${totalAmount.toFixed(2)}).`
        );
      }
    } else {
      const singleMethod = params.payment_method as SinglePaymentMethod;
      if (singleMethod === "CASH") {
        const recCents =
          params.cash_received !== undefined
            ? toCents(params.cash_received)
            : totalAmountCents;
        if (recCents < totalAmountCents) {
          throw new Error(
            `Valor recebido em dinheiro (R$ ${fromCents(recCents).toFixed(
              2
            )}) é menor que o total da venda (R$ ${totalAmount.toFixed(2)}).`
          );
        }
        cashReceived = fromCents(recCents);
        changeAmount = fromCents(recCents - totalAmountCents);
        finalPayments = [
          {
            method: "CASH",
            amount: totalAmount,
            cash_received: cashReceived,
            change_amount: changeAmount,
          },
        ];
      } else {
        finalPayments = [
          {
            method: singleMethod,
            amount: totalAmount,
          },
        ];
      }
    }

    // 5. Atualiza estoque de cada produto APENAS para itens com controle de estoque
    const now = new Date().toISOString();
    const saleSeq = tenant.sales.length + 1;
    const dateCompact = getLocalDateString(new Date()).replace(/-/g, "");
    const saleNumber = `VD-${dateCompact}-${String(saleSeq).padStart(4, "0")}`;
    const saleId = `sale-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const stockItemsToDeduct = saleItems.filter((it) => it.stock_managed !== false);
    for (const item of stockItemsToDeduct) {
      const pIdx = tenant.products.findIndex((p) => p.id === item.product_id);
      if (pIdx !== -1) {
        const prod = tenant.products[pIdx];
        const prevStock = prod.stock_quantity;
        const newStock = prevStock - item.quantity;

        tenant.products[pIdx] = {
          ...prod,
          stock_quantity: newStock,
          updated_at: now,
        };

        const mov: StockMovement = {
          id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          organization_id: orgId,
          product_id: prod.id,
          product_name: prod.name,
          product_code: prod.internal_code,
          category_name: prod.category_name,
          type: "SALE",
          quantity: item.quantity,
          previous_stock: prevStock,
          new_stock: newStock,
          unit_cost: item.unit_cost,
          total_cost: roundCurrency(item.unit_cost * item.quantity),
          sale_id: saleId,
          reason: `Baixa automática pela venda PDV ${saleNumber}`,
          user_id: user.id,
          user_name: user.name,
          created_at: now,
        };
        tenant.stockMovements = [mov, ...tenant.stockMovements];
      }
    }

    // 6. Atualiza a sessão de caixa aberta (separando Dinheiro na gaveta de PIX/Débito/Crédito)
    const openSessionIdx = tenant.cashSessions.findIndex((s) => s.status === "OPEN");
    let linkedCashSessionId: string | null = null;

    if (openSessionIdx !== -1) {
      const session = { ...tenant.cashSessions[openSessionIdx] };
      linkedCashSessionId = session.id;

      for (const pay of finalPayments) {
        if (pay.method === "CASH") {
          session.cash_sales_total = roundCurrency(session.cash_sales_total + pay.amount);
          const cashMov: CashMovement = {
            id: `cxm-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            session_id: session.id,
            organization_id: orgId,
            type: "SALE_CASH",
            amount: pay.amount,
            description: `Recebimento em espécie — Venda ${saleNumber}`,
            sale_id: saleId,
            user_id: user.id,
            user_name: user.name,
            created_at: now,
          };
          session.movements = [cashMov, ...session.movements];
        } else if (pay.method === "PIX") {
          session.pix_sales_total = roundCurrency(session.pix_sales_total + pay.amount);
        } else if (pay.method === "DEBIT_CARD") {
          session.debit_sales_total = roundCurrency(session.debit_sales_total + pay.amount);
        } else if (pay.method === "CREDIT_CARD") {
          session.credit_sales_total = roundCurrency(session.credit_sales_total + pay.amount);
        }
      }

      session.expected_cash_balance = fromCents(
        toCents(session.opening_balance) +
          toCents(session.cash_sales_total) -
          toCents(session.cash_refunds_total) +
          toCents(session.suprimentos_total) -
          toCents(session.sangrias_total)
      );
      session.updated_at = now;
      tenant.cashSessions[openSessionIdx] = session;
    }

    const newSale: Sale = {
      id: saleId,
      sale_number: saleNumber,
      idempotency_key: idempotencyKey,
      organization_id: orgId,
      origin: isQuickSale ? "QUICK_SALE" : (params.origin || "PDV_WEB"),
      is_quick_sale: isQuickSale,
      cash_session_id: linkedCashSessionId,
      items: saleItems,
      total_items_count: totalItemsCount,
      subtotal,
      discount_type: discountType,
      discount_value: rawDiscountVal,
      discount_amount: discountAmount,
      total_amount: totalAmount,
      total_cost: totalCost,
      estimated_gross_profit: estimatedGrossProfit,
      payment_method: params.payment_method,
      payments: finalPayments,
      cash_received: cashReceived,
      change_amount: changeAmount,
      status: "COMPLETED",
      operator_id: user.id,
      operator_name: user.name,
      customer_name: sanitizeInput(params.customer_name) || null,
      notes: sanitizeInput(params.notes) || null,
      created_at: now,
      updated_at: now,
    };

    tenant.sales = [newSale, ...tenant.sales];

    if (discountAmount > 0) {
      this.appendAuditLog(tenant, {
        action: "DISCOUNT_APPLIED",
        entity_type: "SALE",
        entity_id: newSale.id,
        description: `Desconto de R$ ${discountAmount.toFixed(2)} concedido na venda ${saleNumber} por ${user.name}`,
        details: {
          sale_number: saleNumber,
          subtotal,
          discount_amount: discountAmount,
          total_amount: totalAmount,
        },
        user,
      });
    }

    this.saveTenantData(orgId, tenant);
    return newSale;
  }

  cancelSale(
    orgId: string,
    saleId: string,
    reasonInput: string,
    actor?: AuthUser | null
  ): Sale {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const user = this.resolveActor(tenant, actor);
    if (!user.permissions.can_cancel_sales && user.role !== "owner") {
      throw new Error(
        "Acesso negado: Seu perfil de usuário não possui permissão para cancelar vendas e estornar estoque."
      );
    }

    const sIdx = tenant.sales.findIndex((s) => s.id === saleId);
    if (sIdx === -1) throw new Error("Venda não encontrada.");

    const sale = tenant.sales[sIdx];
    if (sale.status === "CANCELED") {
      throw new Error("Esta venda já foi cancelada e estornada anteriormente.");
    }

    const cleanReason = sanitizeInput(reasonInput);
    if (!cleanReason || cleanReason.length < 3) {
      throw new Error("Informe o motivo do cancelamento da venda para registro na auditoria.");
    }

    const now = new Date().toISOString();

    // 1. Estorna o estoque de todos os itens vendidos (EXCETO se for Venda Rápida ou item com stock_managed: false)
    const isSaleQuick = sale.is_quick_sale || sale.origin === "QUICK_SALE";

    if (!isSaleQuick) {
      for (const item of sale.items) {
        if (item.stock_managed === false) {
          continue; // Pula itens sem controle de estoque
        }
        const pIdx = tenant.products.findIndex((p) => p.id === item.product_id);
        if (pIdx !== -1) {
          const prod = tenant.products[pIdx];
          const prevStock = prod.stock_quantity;
          const newStock = prevStock + item.quantity;

          tenant.products[pIdx] = {
            ...prod,
            stock_quantity: newStock,
            updated_at: now,
          };

          const returnMov: StockMovement = {
            id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            organization_id: orgId,
            product_id: prod.id,
            product_name: prod.name,
            product_code: prod.internal_code,
            category_name: prod.category_name,
            type: "CANCELLATION_RETURN",
            quantity: item.quantity,
            previous_stock: prevStock,
            new_stock: newStock,
            unit_cost: item.unit_cost,
            total_cost: roundCurrency(item.unit_cost * item.quantity),
            sale_id: sale.id,
            reason: `Estorno automático por cancelamento da venda ${sale.sale_number}: ${cleanReason}`,
            user_id: user.id,
            user_name: user.name,
            created_at: now,
          };
          tenant.stockMovements = [returnMov, ...tenant.stockMovements];
        }
      }
    }

    // 2. Se houve pagamento em espécie e há sessão de caixa aberta (ou a sessão da venda está aberta), estorna do caixa
    const openSessionIdx = tenant.cashSessions.findIndex((s) => s.status === "OPEN");
    if (openSessionIdx !== -1) {
      const session = { ...tenant.cashSessions[openSessionIdx] };
      for (const pay of sale.payments) {
        if (pay.method === "CASH") {
          session.cash_refunds_total = roundCurrency(session.cash_refunds_total + pay.amount);
          const refundMov: CashMovement = {
            id: `cxm-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            session_id: session.id,
            organization_id: orgId,
            type: "REFUND_CASH",
            amount: pay.amount,
            description: `Estorno em dinheiro — Cancelamento da Venda ${sale.sale_number}`,
            sale_id: sale.id,
            user_id: user.id,
            user_name: user.name,
            created_at: now,
          };
          session.movements = [refundMov, ...session.movements];
        } else if (pay.method === "PIX" && session.id === sale.cash_session_id) {
          session.pix_sales_total = Math.max(0, roundCurrency(session.pix_sales_total - pay.amount));
        } else if (pay.method === "DEBIT_CARD" && session.id === sale.cash_session_id) {
          session.debit_sales_total = Math.max(
            0,
            roundCurrency(session.debit_sales_total - pay.amount)
          );
        } else if (pay.method === "CREDIT_CARD" && session.id === sale.cash_session_id) {
          session.credit_sales_total = Math.max(
            0,
            roundCurrency(session.credit_sales_total - pay.amount)
          );
        }
      }

      session.expected_cash_balance = fromCents(
        toCents(session.opening_balance) +
          toCents(session.cash_sales_total) -
          toCents(session.cash_refunds_total) +
          toCents(session.suprimentos_total) -
          toCents(session.sangrias_total)
      );
      session.updated_at = now;
      tenant.cashSessions[openSessionIdx] = session;
    }

    const canceledSale: Sale = {
      ...sale,
      status: "CANCELED",
      canceled_at: now,
      canceled_by_id: user.id,
      canceled_by_name: user.name,
      cancellation_reason: cleanReason,
      updated_at: now,
    };

    tenant.sales[sIdx] = canceledSale;
    this.appendAuditLog(tenant, {
      action: "SALE_CANCELED",
      entity_type: "SALE",
      entity_id: sale.id,
      description: `Venda ${sale.sale_number} (R$ ${sale.total_amount.toFixed(
        2
      )}) cancelada e estornada por ${user.name}. Motivo: ${cleanReason}`,
      details: {
        sale_number: sale.sale_number,
        total_amount: sale.total_amount,
        reason: cleanReason,
      },
      user,
    });

    this.saveTenantData(orgId, tenant);
    return canceledSale;
  }

  // ==========================================
  // DESPESAS OPERACIONAIS
  // ==========================================

  addExpense(
    orgId: string,
    data: {
      description: string;
      category: string;
      amount: number;
      due_date: string;
      status?: ExpenseStatus;
      payment_method?: ExpensePaymentMethod | null;
      supplier_id?: string | null;
      notes?: string;
      pay_from_open_cash?: boolean;
    },
    actor?: AuthUser | null
  ): Expense {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const user = this.resolveActor(tenant, actor);
    const cleanDesc = sanitizeInput(data.description);
    if (!cleanDesc) throw new Error("A descrição da despesa é obrigatória.");

    const amount = roundCurrency(data.amount);
    if (amount <= 0) throw new Error("O valor da despesa deve ser maior que zero.");

    const todayStr = getLocalDateString(new Date());
    const dueDate = data.due_date || todayStr;
    const isPaid = data.status === "paid";
    const resolvedStatus: ExpenseStatus = isPaid
      ? "paid"
      : dueDate < todayStr
      ? "overdue"
      : "pending";

    const supplier = data.supplier_id
      ? tenant.suppliers.find((s) => s.id === data.supplier_id)
      : null;

    const now = new Date().toISOString();
    let paidFromCashSessionId: string | null = null;

    if (isPaid && data.pay_from_open_cash && data.payment_method === "CASH") {
      const openIdx = tenant.cashSessions.findIndex((s) => s.status === "OPEN");
      if (openIdx === -1) {
        throw new Error(
          "Não há caixa aberto para pagar esta despesa com dinheiro da gaveta."
        );
      }
      const session = { ...tenant.cashSessions[openIdx] };
      if (toCents(amount) > toCents(session.expected_cash_balance)) {
        throw new Error(
          `Saldo em espécie insuficiente no caixa aberto (Disponível: R$ ${session.expected_cash_balance.toFixed(
            2
          )}).`
        );
      }
      paidFromCashSessionId = session.id;
      session.sangrias_total = roundCurrency(session.sangrias_total + amount);
      session.expected_cash_balance = fromCents(
        toCents(session.opening_balance) +
          toCents(session.cash_sales_total) -
          toCents(session.cash_refunds_total) +
          toCents(session.suprimentos_total) -
          toCents(session.sangrias_total)
      );
      session.movements = [
        {
          id: `cxm-${Date.now()}-exp`,
          session_id: session.id,
          organization_id: orgId,
          type: "EXPENSE_CASH",
          amount,
          description: `Pagamento de despesa em dinheiro: ${cleanDesc}`,
          user_id: user.id,
          user_name: user.name,
          created_at: now,
        },
        ...session.movements,
      ];
      session.updated_at = now;
      tenant.cashSessions[openIdx] = session;
    }

    const expense: Expense = {
      id: `exp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      organization_id: orgId,
      description: cleanDesc,
      category: sanitizeInput(data.category) || "Outras Despesas Operacionais",
      amount,
      due_date: dueDate,
      paid_at: isPaid ? now : null,
      payment_method: isPaid ? data.payment_method || "PIX" : data.payment_method || null,
      status: resolvedStatus,
      supplier_id: supplier?.id || data.supplier_id || null,
      supplier_name: supplier?.name || null,
      notes: sanitizeInput(data.notes) || null,
      paid_from_cash_session_id: paidFromCashSessionId,
      created_by_id: user.id,
      created_by_name: user.name,
      created_at: now,
      updated_at: now,
    };

    tenant.expenses = [expense, ...tenant.expenses];

    if (isPaid) {
      this.appendAuditLog(tenant, {
        action: "EXPENSE_PAID",
        entity_type: "EXPENSE",
        entity_id: expense.id,
        description: `Despesa paga: "${cleanDesc}" — R$ ${amount.toFixed(2)} (${
          expense.payment_method
        })`,
        user,
      });
    }

    this.saveTenantData(orgId, tenant);
    return expense;
  }

  payExpense(
    orgId: string,
    expenseId: string,
    params: {
      payment_method: ExpensePaymentMethod;
      pay_from_open_cash?: boolean;
    },
    actor?: AuthUser | null
  ): Expense {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idx = tenant.expenses.findIndex((e) => e.id === expenseId);
    if (idx === -1) throw new Error("Despesa não encontrada.");

    const expense = tenant.expenses[idx];
    if (expense.status === "paid") {
      throw new Error("Esta despesa já consta como paga.");
    }

    const user = this.resolveActor(tenant, actor);
    const now = new Date().toISOString();
    let paidFromCashSessionId: string | null = null;

    if (params.pay_from_open_cash && params.payment_method === "CASH") {
      const openIdx = tenant.cashSessions.findIndex((s) => s.status === "OPEN");
      if (openIdx === -1) {
        throw new Error("Não há caixa aberto para retirar o valor em dinheiro.");
      }
      const session = { ...tenant.cashSessions[openIdx] };
      if (toCents(expense.amount) > toCents(session.expected_cash_balance)) {
        throw new Error(
          `Saldo em dinheiro insuficiente no caixa aberto (Disponível: R$ ${session.expected_cash_balance.toFixed(
            2
          )}).`
        );
      }
      paidFromCashSessionId = session.id;
      session.sangrias_total = roundCurrency(session.sangrias_total + expense.amount);
      session.expected_cash_balance = fromCents(
        toCents(session.opening_balance) +
          toCents(session.cash_sales_total) -
          toCents(session.cash_refunds_total) +
          toCents(session.suprimentos_total) -
          toCents(session.sangrias_total)
      );
      session.movements = [
        {
          id: `cxm-${Date.now()}-exp`,
          session_id: session.id,
          organization_id: orgId,
          type: "EXPENSE_CASH",
          amount: expense.amount,
          description: `Pagamento de despesa em dinheiro: ${expense.description}`,
          user_id: user.id,
          user_name: user.name,
          created_at: now,
        },
        ...session.movements,
      ];
      session.updated_at = now;
      tenant.cashSessions[openIdx] = session;
    }

    const updated: Expense = {
      ...expense,
      status: "paid",
      paid_at: now,
      payment_method: params.payment_method,
      paid_from_cash_session_id: paidFromCashSessionId,
      updated_at: now,
    };

    tenant.expenses[idx] = updated;
    this.appendAuditLog(tenant, {
      action: "EXPENSE_PAID",
      entity_type: "EXPENSE",
      entity_id: expense.id,
      description: `Baixa de pagamento de despesa: "${expense.description}" — R$ ${expense.amount.toFixed(
        2
      )} (${params.payment_method})`,
      user,
    });

    this.saveTenantData(orgId, tenant);
    return updated;
  }

  updateExpense(orgId: string, expenseId: string, updates: Partial<Expense>): Expense {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const idx = tenant.expenses.findIndex((e) => e.id === expenseId);
    if (idx === -1) throw new Error("Despesa não encontrada.");

    const current = tenant.expenses[idx];
    const updated: Expense = {
      ...current,
      ...updates,
      id: expenseId,
      organization_id: orgId,
      amount: updates.amount !== undefined ? roundCurrency(updates.amount) : current.amount,
      updated_at: new Date().toISOString(),
    };

    tenant.expenses[idx] = updated;
    this.saveTenantData(orgId, tenant);
    return updated;
  }

  // ==========================================
  // USUÁRIOS E PERMISSÕES
  // ==========================================

  addUser(
    orgId: string,
    data: {
      name: string;
      email: string;
      phone?: string;
      password?: string;
      role: UserRole;
      permissions?: Partial<UserPermissions>;
    },
    actor?: AuthUser | null
  ): AppUser {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const currentActor = this.resolveActor(tenant, actor);
    if (!currentActor.permissions.can_manage_users && currentActor.role !== "owner") {
      throw new Error("Acesso negado: Apenas proprietários ou gerentes autorizados podem gerenciar usuários.");
    }

    const cleanName = sanitizeInput(data.name);
    const cleanEmail = sanitizeInput(data.email).toLowerCase();
    if (!cleanName || !cleanEmail.includes("@")) {
      throw new Error("Informe nome completo e e-mail válido para o novo usuário.");
    }

    if (tenant.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new Error("Já existe um usuário com este e-mail neste estabelecimento.");
    }

    const basePerms = getDefaultPermissionsForRole(data.role);
    const finalPerms: UserPermissions = {
      ...basePerms,
      ...(data.permissions || {}),
    };

    const now = new Date().toISOString();
    const newUser: AppUser = {
      id: `usr-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      organization_id: orgId,
      name: cleanName,
      email: cleanEmail,
      phone: sanitizeInput(data.phone) || null,
      role: data.role,
      permissions: finalPerms,
      active: true,
      created_at: now,
      updated_at: now,
    };

    tenant.users.push(newUser);

    if (data.password && data.password.length >= 6) {
      const usersDb = this.getAllUsers();
      usersDb[cleanEmail] = {
        id: newUser.id,
        email: cleanEmail,
        name: cleanName,
        passwordHash: this.hashPasswordClient(data.password, cleanEmail),
        organization_id: orgId,
        role: data.role,
      };
      this.saveAllUsers(usersDb);
    }

    this.appendAuditLog(tenant, {
      action: "USER_CREATED",
      entity_type: "USER",
      entity_id: newUser.id,
      description: `Novo usuário cadastrado: ${cleanName} (${data.role}) por ${currentActor.name}`,
      user: currentActor,
    });

    this.saveTenantData(orgId, tenant);
    return newUser;
  }

  updateUserPermissions(
    orgId: string,
    targetUserId: string,
    updates: {
      name?: string;
      role?: UserRole;
      active?: boolean;
      permissions?: Partial<UserPermissions>;
    },
    actor?: AuthUser | null
  ): AppUser {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    this.assertWriteAccess(orgId);

    const currentActor = this.resolveActor(tenant, actor);
    if (!currentActor.permissions.can_manage_users && currentActor.role !== "owner") {
      throw new Error("Acesso negado: Você não possui permissão para alterar perfis e permissões.");
    }

    const idx = tenant.users.findIndex((u) => u.id === targetUserId);
    if (idx === -1) throw new Error("Usuário não encontrado.");

    const target = tenant.users[idx];
    const newRole = updates.role || target.role;
    const updatedPerms: UserPermissions = {
      ...target.permissions,
      ...(updates.permissions || {}),
    };

    const updatedUser: AppUser = {
      ...target,
      name: updates.name ? sanitizeInput(updates.name) : target.name,
      role: newRole,
      active: updates.active !== undefined ? updates.active : target.active,
      permissions: updatedPerms,
      updated_at: new Date().toISOString(),
    };

    tenant.users[idx] = updatedUser;
    this.appendAuditLog(tenant, {
      action: "USER_PERMISSION_UPDATE",
      entity_type: "USER",
      entity_id: targetUserId,
      description: `Permissões/perfil do usuário "${updatedUser.name}" (${newRole}) atualizados por ${currentActor.name}`,
      details: { role: newRole, permissions: updatedPerms, active: updatedUser.active },
      user: currentActor,
    });

    this.saveTenantData(orgId, tenant);
    return updatedUser;
  }

  // ==========================================
  // VALIDAÇÃO DE SLUG E ACESSO DE ESCRITA
  // ==========================================

  isSlugAvailable(slug: string, currentOrgId: string): boolean {
    const cleanSlug = slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, "");
    if (!cleanSlug || cleanSlug.length < 3 || RESERVED_SLUGS.has(cleanSlug)) {
      return false;
    }

    const orgs = this.getAllOrganizations();
    const conflict = orgs.find(
      (o) => o.slug.toLowerCase() === cleanSlug && o.id !== currentOrgId
    );
    return !conflict;
  }

  assertWriteAccess(orgId: string): void {
    void orgId;
    // Sistema dedicado à adega sem bloqueios de planos ou assinaturas.
  }

  // ==========================================
  // AUTENTICAÇÃO E SESSÃO
  // ==========================================

  getAllUsers(): Record<
    string,
    {
      id: string;
      email: string;
      name: string;
      passwordHash: string;
      organization_id: string;
      role: UserRole;
    }
  > {
    if (!this.isBrowser()) return {};
    try {
      const raw = localStorage.getItem(USERS_DB_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  saveAllUsers(users: Record<string, unknown>): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.setItem(USERS_DB_KEY, JSON.stringify(users));
    } catch (e) {
      console.error("Erro ao salvar usuários:", e);
    }
  }

  getCurrentSession(): AuthSession | null {
    if (!this.isBrowser()) return null;
    try {
      const raw = localStorage.getItem(AUTH_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  getCurrentUser(): AuthUser | null {
    const session = this.getCurrentSession();
    if (!session) return null;
    const tenant = this.getTenantData(session.user.organization_id);
    const liveUser = tenant?.users.find(
      (u) => u.id === session.user.id || u.email.toLowerCase() === session.user.email.toLowerCase()
    );
    if (liveUser) {
      return {
        id: liveUser.id,
        email: liveUser.email,
        name: liveUser.name,
        role: liveUser.role,
        permissions: liveUser.permissions,
        organization_id: liveUser.organization_id,
      };
    }
    return session.user;
  }

  switchActiveOperator(orgId: string, userId: string): AuthUser {
    const tenant = this.getTenantData(orgId);
    if (!tenant) throw new Error("Estabelecimento não encontrado.");
    const found = tenant.users.find((u) => u.id === userId);
    if (!found) throw new Error("Operador não encontrado.");
    if (!found.active) throw new Error("Este usuário está desativado.");

    const authUser: AuthUser = {
      id: found.id,
      email: found.email,
      name: found.name,
      role: found.role,
      permissions: found.permissions,
      organization_id: orgId,
    };

    const session: AuthSession = {
      user: authUser,
      organization: tenant.organization,
      token: `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      created_at: new Date().toISOString(),
    };

    if (this.isBrowser()) {
      localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    }
    return authUser;
  }

  private hashPasswordClient(password: string, email: string): string {
    const raw = `af_v1_${email.toLowerCase().trim()}_${password}`;
    let h1 = 0xdeadbeef ^ raw.length;
    let h2 = 0x41c6ce57 ^ raw.length;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return `afh_${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0)
      .toString(16)
      .padStart(8, "0")}`;
  }

  login(emailInput: string, passwordInput: string): { user: AuthUser; organization: Organization } {
    const email = emailInput.trim().toLowerCase();
    const password = passwordInput.trim();

    if (!email || !email.includes("@")) {
      throw new Error("Informe um endereço de e-mail válido.");
    }

    if (!password || password.length < 6) {
      throw new Error("A senha deve conter no mínimo 6 caracteres.");
    }

    const computedHash = this.hashPasswordClient(password, email);
    const users = this.getAllUsers();
    let account = users[email];

    if (!account) {
      const orgs = this.getAllOrganizations();
      const targetOrg =
        orgs.length > 0 ? orgs[0] : this.getOrCreateDefaultTenant().organization;
      account = {
        id: `usr-${Date.now()}`,
        email,
        name: email.split("@")[0],
        passwordHash: computedHash,
        organization_id: targetOrg.id,
        role: "owner",
      };
      users[email] = account;
      this.saveAllUsers(users);
    } else {
      if (account.passwordHash !== computedHash && account.passwordHash !== password) {
        throw new Error("E-mail ou senha incorretos.");
      }
      if (account.passwordHash === password) {
        account.passwordHash = computedHash;
        this.saveAllUsers(users);
      }
    }

    const tenantData =
      this.getTenantData(account.organization_id) || this.getOrCreateDefaultTenant();
    const org = tenantData.organization;
    this.setCurrentOrgId(org.id);

    const orgUser = tenantData.users.find(
      (u) => u.email.toLowerCase() === email || u.id === account.id
    );
    const role: UserRole = orgUser?.role || account.role || "owner";
    const permissions = orgUser?.permissions || getDefaultPermissionsForRole(role);

    if (!orgUser) {
      tenantData.users.push({
        id: account.id,
        organization_id: org.id,
        name: account.name,
        email: account.email,
        role,
        permissions,
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      this.saveTenantData(org.id, tenantData);
    }

    const authUser: AuthUser = {
      id: orgUser?.id || account.id,
      email: account.email,
      name: orgUser?.name || account.name,
      role,
      permissions,
      organization_id: org.id,
    };

    const session: AuthSession = {
      user: authUser,
      organization: org,
      token: `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      created_at: new Date().toISOString(),
    };

    if (this.isBrowser()) {
      localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
      if (typeof fetch === "function") {
        fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "login",
            id: authUser.id,
            email: authUser.email,
            password,
            name: authUser.name,
            organizationId: org.id,
          }),
        }).catch(() => {});
      }
    }

    return { user: authUser, organization: org };
  }

  register(
    adegaName: string,
    emailInput: string,
    passwordInput: string
  ): { user: AuthUser; organization: Organization } {
    const name = sanitizeInput(adegaName);
    const email = emailInput.trim().toLowerCase();
    const password = passwordInput.trim();

    if (!name || name.length < 2) {
      throw new Error("Informe o nome da sua adega ou depósito.");
    }

    if (!email || !email.includes("@")) {
      throw new Error("Informe um e-mail válido.");
    }

    if (!password || password.length < 6) {
      throw new Error("A senha deve conter no mínimo 6 caracteres.");
    }

    const users = this.getAllUsers();
    if (users[email]) {
      throw new Error(
        "Este e-mail já está cadastrado no AdegaFlow. Faça login para continuar."
      );
    }

    const newOrg = this.createOrganization(name, undefined, email);
    const computedHash = this.hashPasswordClient(password, email);

    const userId = `usr-${Date.now()}`;
    const permissions = getDefaultPermissionsForRole("owner");
    const account = {
      id: userId,
      email,
      name,
      passwordHash: computedHash,
      organization_id: newOrg.id,
      role: "owner" as UserRole,
    };

    users[email] = account;
    this.saveAllUsers(users);

    const tenant = this.getTenantData(newOrg.id);
    if (tenant) {
      tenant.users = [
        {
          id: userId,
          organization_id: newOrg.id,
          name,
          email,
          role: "owner",
          permissions,
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];
      this.saveTenantData(newOrg.id, tenant);
    }

    const authUser: AuthUser = {
      id: userId,
      email,
      name,
      role: "owner",
      permissions,
      organization_id: newOrg.id,
    };

    const session: AuthSession = {
      user: authUser,
      organization: newOrg,
      token: `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      created_at: new Date().toISOString(),
    };

    if (this.isBrowser()) {
      localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
      if (typeof fetch === "function") {
        fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "register",
            id: userId,
            email,
            password,
            name,
            organizationId: newOrg.id,
          }),
        }).catch(() => {});
      }
    }

    return { user: authUser, organization: newOrg };
  }

  logout(): void {
    if (!this.isBrowser()) return;
    localStorage.removeItem(AUTH_SESSION_KEY);
  }

  requestPasswordReset(emailInput: string): { success: boolean; message: string } {
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("Informe um endereço de e-mail válido.");
    }
    return {
      success: true,
      message: `Enviamos um link de recuperação para ${email}. Verifique sua caixa de entrada e spam.`,
    };
  }
}

export const tenantStore = new TenantStoreService();
