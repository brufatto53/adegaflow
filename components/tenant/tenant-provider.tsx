"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  Organization,
  AppUser,
  AuthUser,
  UserRole,
  UserPermissions,
  ProductCategory,
  Supplier,
  Product,
  ProductUnit,
  StockMovement,
  StockMovementType,
  LossSubtype,
  Sale,
  SalePayment,
  PaymentMethod,
  CashRegisterSession,
  Expense,
  ExpensePaymentMethod,
  ExpenseStatus,
  AuditLog,
  PosSyncLog,
  BatchDuplicateMode,
  BatchProductInput,
  BatchImportResult,
} from "@/types/database";
import { tenantStore, TenantData } from "@/services/tenant-store";

interface TenantContextType {
  currentUser: AuthUser | null;
  currentOrganization: Organization | null;
  allOrganizations: Organization[];
  users: AppUser[];
  categories: ProductCategory[];
  suppliers: Supplier[];
  products: Product[];
  stockMovements: StockMovement[];
  sales: Sale[];
  cashSessions: CashRegisterSession[];
  openCashSession: CashRegisterSession | null;
  expenses: Expense[];
  auditLogs: AuditLog[];
  posSyncLogs: PosSyncLog[];
  isLoading: boolean;
  isRealtimeConnected: boolean;
  lastRealtimeSyncAt: string | null;
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (open: boolean) => void;
  // Auth & Org
  login: (email: string, password: string) => { user: AuthUser; organization: Organization };
  register: (adegaName: string, email: string, password: string) => { user: AuthUser; organization: Organization };
  logout: () => void;
  requestPasswordReset: (email: string) => { success: boolean; message: string };
  switchOrganization: (orgId: string) => void;
  createOrganization: (name: string, slug?: string) => Organization;
  updateOrganization: (updates: Partial<Organization>) => Organization;
  switchActiveOperator: (userId: string) => AuthUser;
  isSlugAvailable: (slug: string) => boolean;
  // Categorias
  addCategory: (data: { name: string; description?: string; color?: string }) => ProductCategory;
  updateCategory: (id: string, updates: Partial<ProductCategory>) => ProductCategory;
  deleteCategory: (id: string) => void;
  // Fornecedores
  addSupplier: (data: {
    name: string;
    contact_name?: string;
    document?: string;
    phone: string;
    email?: string;
    commercial_info?: string;
    notes?: string;
  }) => Supplier;
  updateSupplier: (id: string, updates: Partial<Supplier>) => Supplier;
  deleteSupplier: (id: string) => void;
  // Produtos
  addProduct: (data: {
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
  }) => Product;
  updateProduct: (
    id: string,
    updates: Partial<Product> & { stock_adjustment_reason?: string }
  ) => Product;
  toggleProductStatus: (id: string) => Product;
  findProductByBarcodeOrCode: (codeInput: string) => Product | null;
  batchAddProducts: (
    productsInput: BatchProductInput[],
    duplicateMode?: BatchDuplicateMode
  ) => BatchImportResult;
  // Estoque
  recordStockMovement: (params: {
    product_id: string;
    type: Exclude<StockMovementType, "SALE" | "CANCELLATION_RETURN">;
    quantity: number;
    unit_cost?: number;
    supplier_id?: string | null;
    reason: string;
    loss_subtype?: LossSubtype | null;
    update_product_cost?: boolean;
  }) => { movement: StockMovement; product: Product };
  // PDV e Vendas
  createSale: (params: {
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
  }) => Sale;
  cancelSale: (saleId: string, reason: string) => Sale;
  // Fluxo de Caixa (Sessões)
  openNewCashSession: (openingBalance: number) => CashRegisterSession;
  recordCashMovement: (params: {
    type: "SANGRIA" | "SUPRIMENTO";
    amount: number;
    description: string;
  }) => CashRegisterSession;
  closeCurrentCashSession: (params: {
    counted_cash_balance: number;
    closing_notes?: string;
  }) => CashRegisterSession;
  // Despesas
  addExpense: (data: {
    description: string;
    category: string;
    amount: number;
    due_date: string;
    status?: ExpenseStatus;
    payment_method?: ExpensePaymentMethod | null;
    supplier_id?: string | null;
    notes?: string;
    pay_from_open_cash?: boolean;
  }) => Expense;
  payExpense: (
    expenseId: string,
    params: { payment_method: ExpensePaymentMethod; pay_from_open_cash?: boolean }
  ) => Expense;
  updateExpense: (expenseId: string, updates: Partial<Expense>) => Expense;
  // Usuários e Permissões
  addUser: (data: {
    name: string;
    email: string;
    phone?: string;
    password?: string;
    role: UserRole;
    permissions?: Partial<UserPermissions>;
  }) => AppUser;
  updateUserPermissions: (
    targetUserId: string,
    updates: {
      name?: string;
      role?: UserRole;
      active?: boolean;
      permissions?: Partial<UserPermissions>;
    }
  ) => AppUser;
  refreshTenant: () => void;
  syncFromServerNow: () => Promise<void>;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const [currentOrg, setCurrentOrg] = useState<Organization | null>(null);
  const [allOrgs, setAllOrgs] = useState<Organization[]>([]);
  const [tenantData, setTenantData] = useState<TenantData | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(true);
  const [lastRealtimeSyncAt, setLastRealtimeSyncAt] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const syncStateFromStore = useCallback((orgId: string) => {
    const refreshed = tenantStore.getTenantData(orgId);
    if (refreshed) {
      setTenantData(refreshed);
      setCurrentOrg(refreshed.organization);
    }
    setAllOrgs(tenantStore.getAllOrganizations());
    setCurrentUser(tenantStore.getCurrentUser());
  }, []);

  const pullFromServer = useCallback(async (orgId: string) => {
    if (typeof fetch !== "function" || !orgId) return;
    try {
      const res = await fetch(
        `/api/tenants/sync?organizationId=${encodeURIComponent(orgId)}&_t=${Date.now()}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        setIsRealtimeConnected(false);
        return;
      }
      const resBody = await res.json();
      if (resBody?.success && resBody?.data?.organization?.id === orgId) {
        tenantStore.hydrateTenantFromServer(resBody.data);
        setTenantData(resBody.data);
        setCurrentOrg(resBody.data.organization);
        setAllOrgs(tenantStore.getAllOrganizations());
        setCurrentUser(tenantStore.getCurrentUser());
        setIsRealtimeConnected(true);
        setLastRealtimeSyncAt(resBody.serverTimestamp || new Date().toISOString());
      }
    } catch {
      setIsRealtimeConnected(false);
    }
  }, []);

  const loadData = useCallback(() => {
    setIsLoading(true);
    const data = tenantStore.getOrCreateDefaultTenant();
    setTenantData(data);
    setCurrentOrg(data.organization);
    setAllOrgs(tenantStore.getAllOrganizations());
    setCurrentUser(tenantStore.getCurrentUser());
    setIsLoading(false);

    if (data.organization?.id) {
      void pullFromServer(data.organization.id);
    }
  }, [pullFromServer]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, [loadData]);

  // Sincronização em tempo real:
  // 1) Polling rápido a cada 3 segundos no MongoDB (/api/tenants/sync) para capturar vendas do caixa físico
  //    e alterações feitas em outros computadores na rede.
  // 2) BroadcastChannel entre abas abertas no mesmo computador para atualização instantânea (< 10ms).
  // 3) Sincronização ao focar a janela (focus / visibilitychange).
  useEffect(() => {
    const orgId = currentOrg?.id;
    if (!orgId) return;

    const interval = setInterval(() => {
      void pullFromServer(orgId);
    }, 3000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void pullFromServer(orgId);
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel("adegaflow_realtime_sync");
        channel.onmessage = (event) => {
          if (event.data?.orgId === orgId) {
            syncStateFromStore(orgId);
            setLastRealtimeSyncAt(event.data.updatedAt || new Date().toISOString());
          }
        };
      } catch {
        // Ignora se BroadcastChannel não estiver disponível
      }
    }

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      if (channel) {
        channel.close();
      }
    };
  }, [currentOrg?.id, pullFromServer, syncStateFromStore]);

  const syncFromServerNow = async () => {
    if (!currentOrg?.id) return;
    await pullFromServer(currentOrg.id);
  };

  const login = (email: string, password: string) => {
    const res = tenantStore.login(email, password);
    syncStateFromStore(res.organization.id);
    return res;
  };

  const register = (adegaName: string, email: string, password: string) => {
    const res = tenantStore.register(adegaName, email, password);
    syncStateFromStore(res.organization.id);
    return res;
  };

  const logout = () => {
    tenantStore.logout();
    setCurrentUser(null);
  };

  const requestPasswordReset = (email: string) => {
    return tenantStore.requestPasswordReset(email);
  };

  const switchOrganization = (orgId: string) => {
    const data = tenantStore.getTenantData(orgId);
    if (data) {
      tenantStore.setCurrentOrgId(orgId);
      setTenantData(data);
      setCurrentOrg(data.organization);
      setCurrentUser(tenantStore.getCurrentUser());
      void pullFromServer(orgId);
    }
  };

  const createOrganization = (name: string, slug?: string) => {
    const newOrg = tenantStore.createOrganization(name, slug);
    syncStateFromStore(newOrg.id);
    return newOrg;
  };

  const updateOrganization = (updates: Partial<Organization>) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const updated = tenantStore.updateOrganization(currentOrg.id, updates, currentUser);
    syncStateFromStore(currentOrg.id);
    return updated;
  };

  const switchActiveOperator = (userId: string) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const user = tenantStore.switchActiveOperator(currentOrg.id, userId);
    setCurrentUser(user);
    return user;
  };

  const isSlugAvailable = (slug: string) => {
    if (!currentOrg) return true;
    return tenantStore.isSlugAvailable(slug, currentOrg.id);
  };

  // Categorias
  const addCategory = (data: { name: string; description?: string; color?: string }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const cat = tenantStore.addCategory(currentOrg.id, data, currentUser);
    syncStateFromStore(currentOrg.id);
    return cat;
  };

  const updateCategory = (id: string, updates: Partial<ProductCategory>) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const cat = tenantStore.updateCategory(currentOrg.id, id, updates);
    syncStateFromStore(currentOrg.id);
    return cat;
  };

  const deleteCategory = (id: string) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    tenantStore.deleteCategory(currentOrg.id, id);
    syncStateFromStore(currentOrg.id);
  };

  // Fornecedores
  const addSupplier = (data: {
    name: string;
    contact_name?: string;
    document?: string;
    phone: string;
    email?: string;
    commercial_info?: string;
    notes?: string;
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const sup = tenantStore.addSupplier(currentOrg.id, data);
    syncStateFromStore(currentOrg.id);
    return sup;
  };

  const updateSupplier = (id: string, updates: Partial<Supplier>) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const sup = tenantStore.updateSupplier(currentOrg.id, id, updates);
    syncStateFromStore(currentOrg.id);
    return sup;
  };

  const deleteSupplier = (id: string) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    tenantStore.deleteSupplier(currentOrg.id, id);
    syncStateFromStore(currentOrg.id);
  };

  // Produtos
  const addProduct = (data: {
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
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const prod = tenantStore.addProduct(currentOrg.id, data, currentUser);
    syncStateFromStore(currentOrg.id);
    return prod;
  };

  const updateProduct = (
    id: string,
    updates: Partial<Product> & { stock_adjustment_reason?: string }
  ) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const prod = tenantStore.updateProduct(currentOrg.id, id, updates, currentUser);
    syncStateFromStore(currentOrg.id);
    return prod;
  };

  const toggleProductStatus = (id: string) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const prod = tenantStore.toggleProductStatus(currentOrg.id, id);
    syncStateFromStore(currentOrg.id);
    return prod;
  };

  const findProductByBarcodeOrCode = (codeInput: string) => {
    if (!currentOrg) return null;
    return tenantStore.findProductByBarcodeOrCode(currentOrg.id, codeInput);
  };

  const batchAddProducts = (
    productsInput: BatchProductInput[],
    duplicateMode: BatchDuplicateMode = "IGNORE"
  ) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const result = tenantStore.batchAddProducts(currentOrg.id, productsInput, duplicateMode, currentUser);
    syncStateFromStore(currentOrg.id);
    return result;
  };

  // Estoque
  const recordStockMovement = (params: {
    product_id: string;
    type: Exclude<StockMovementType, "SALE" | "CANCELLATION_RETURN">;
    quantity: number;
    unit_cost?: number;
    supplier_id?: string | null;
    reason: string;
    loss_subtype?: LossSubtype | null;
    update_product_cost?: boolean;
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const res = tenantStore.recordStockMovement(currentOrg.id, params, currentUser);
    syncStateFromStore(currentOrg.id);
    return res;
  };

  // Vendas PDV
  const createSale = (params: {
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
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const sale = tenantStore.createSale(currentOrg.id, params, currentUser);
    syncStateFromStore(currentOrg.id);
    setLastRealtimeSyncAt(new Date().toISOString());
    return sale;
  };

  const cancelSale = (saleId: string, reason: string) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const sale = tenantStore.cancelSale(currentOrg.id, saleId, reason, currentUser);
    syncStateFromStore(currentOrg.id);
    setLastRealtimeSyncAt(new Date().toISOString());
    return sale;
  };

  // Caixa
  const openNewCashSession = (openingBalance: number) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const sess = tenantStore.openCashSession(currentOrg.id, openingBalance, currentUser);
    syncStateFromStore(currentOrg.id);
    return sess;
  };

  const recordCashMovement = (params: {
    type: "SANGRIA" | "SUPRIMENTO";
    amount: number;
    description: string;
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const sess = tenantStore.recordCashMovement(currentOrg.id, params, currentUser);
    syncStateFromStore(currentOrg.id);
    return sess;
  };

  const closeCurrentCashSession = (params: {
    counted_cash_balance: number;
    closing_notes?: string;
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const sess = tenantStore.closeCashSession(currentOrg.id, params, currentUser);
    syncStateFromStore(currentOrg.id);
    return sess;
  };

  // Despesas
  const addExpense = (data: {
    description: string;
    category: string;
    amount: number;
    due_date: string;
    status?: ExpenseStatus;
    payment_method?: ExpensePaymentMethod | null;
    supplier_id?: string | null;
    notes?: string;
    pay_from_open_cash?: boolean;
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const exp = tenantStore.addExpense(currentOrg.id, data, currentUser);
    syncStateFromStore(currentOrg.id);
    return exp;
  };

  const payExpense = (
    expenseId: string,
    params: { payment_method: ExpensePaymentMethod; pay_from_open_cash?: boolean }
  ) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const exp = tenantStore.payExpense(currentOrg.id, expenseId, params, currentUser);
    syncStateFromStore(currentOrg.id);
    return exp;
  };

  const updateExpense = (expenseId: string, updates: Partial<Expense>) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const exp = tenantStore.updateExpense(currentOrg.id, expenseId, updates);
    syncStateFromStore(currentOrg.id);
    return exp;
  };

  // Usuários e Permissões
  const addUser = (data: {
    name: string;
    email: string;
    phone?: string;
    password?: string;
    role: UserRole;
    permissions?: Partial<UserPermissions>;
  }) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const u = tenantStore.addUser(currentOrg.id, data, currentUser);
    syncStateFromStore(currentOrg.id);
    return u;
  };

  const updateUserPermissions = (
    targetUserId: string,
    updates: {
      name?: string;
      role?: UserRole;
      active?: boolean;
      permissions?: Partial<UserPermissions>;
    }
  ) => {
    if (!currentOrg) throw new Error("Nenhum estabelecimento ativo.");
    const u = tenantStore.updateUserPermissions(currentOrg.id, targetUserId, updates, currentUser);
    syncStateFromStore(currentOrg.id);
    return u;
  };

  const refreshTenant = () => {
    if (!currentOrg) return;
    syncStateFromStore(currentOrg.id);
    void pullFromServer(currentOrg.id);
  };

  const cashSessionsList = tenantData?.cashSessions || [];
  const openCashSession = cashSessionsList.find((s) => s.status === "OPEN") || null;

  return (
    <TenantContext.Provider
      value={{
        currentUser,
        currentOrganization: currentOrg,
        allOrganizations: allOrgs,
        users: tenantData?.users || [],
        categories: tenantData?.categories || [],
        suppliers: tenantData?.suppliers || [],
        products: tenantData?.products || [],
        stockMovements: tenantData?.stockMovements || [],
        sales: tenantData?.sales || [],
        cashSessions: cashSessionsList,
        openCashSession,
        expenses: tenantData?.expenses || [],
        auditLogs: tenantData?.auditLogs || [],
        posSyncLogs: tenantData?.posSyncLogs || [],
        isLoading,
        isRealtimeConnected,
        lastRealtimeSyncAt,
        isMobileMenuOpen,
        setIsMobileMenuOpen,
        login,
        register,
        logout,
        requestPasswordReset,
        switchOrganization,
        createOrganization,
        updateOrganization,
        switchActiveOperator,
        isSlugAvailable,
        addCategory,
        updateCategory,
        deleteCategory,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        addProduct,
        batchAddProducts,
        updateProduct,
        toggleProductStatus,
        findProductByBarcodeOrCode,
        recordStockMovement,
        createSale,
        cancelSale,
        openNewCashSession,
        recordCashMovement,
        closeCurrentCashSession,
        addExpense,
        payExpense,
        updateExpense,
        addUser,
        updateUserPermissions,
        refreshTenant,
        syncFromServerNow,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error("useTenant deve ser utilizado dentro de um TenantProvider");
  }
  return context;
}
