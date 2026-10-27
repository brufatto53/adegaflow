export type UserRole = "owner" | "manager" | "cashier";

export interface UserPermissions {
  can_give_discount: boolean;
  max_discount_percent: number;
  can_cancel_sales: boolean;
  can_change_prices: boolean;
  can_adjust_stock: boolean;
  can_view_financial: boolean;
  can_manage_users: boolean;
}

export type PosIntegrationMode =
  | "USB_DIRECT_PDV"
  | "WINDOWS_BRIDGE_AGENT"
  | "EXTERNAL_WEBHOOK_API";

export type PosSyncStatus = "SUCCESS" | "DUPLICATE_IGNORED" | "ERROR" | "PENDING";

export interface PosSyncLog {
  id: string;
  organization_id: string;
  external_sale_id: string;
  operation_type: "SALE" | "CANCELLATION" | "HEARTBEAT";
  event_type?: string;
  status: PosSyncStatus;
  sale_id?: string | null;
  sale_number?: string | null;
  total_amount?: number;
  items_summary?: string | null;
  error_message?: string | null;
  message?: string | null;
  source_system?: string | null;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  document?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  logo_url?: string | null;
  allow_negative_stock: boolean;
  default_min_stock: number;
  receipt_footer?: string | null;
  // Configurações de Integração com Caixa Físico
  pos_integration_mode?: PosIntegrationMode;
  pos_api_key?: string | null;
  pos_watched_folder?: string | null;
  pos_agent_last_heartbeat?: string | null;
  pos_agent_hostname?: string | null;
  pos_last_sync_at?: string | null;
  pos_last_sync_status?: PosSyncStatus | null;
  pos_last_sync_error?: string | null;
  public_app_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppUser {
  id: string;
  organization_id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  permissions: UserPermissions;
  active: boolean;
  password_hash?: string;
  created_at: string;
  updated_at: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  permissions: UserPermissions;
  organization_id: string;
}

export interface AuthSession {
  user: AuthUser;
  organization: Organization;
  token: string;
  created_at: string;
}

export interface ProductCategory {
  id: string;
  organization_id: string;
  name: string;
  description?: string | null;
  color?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  organization_id: string;
  name: string;
  contact_name?: string | null;
  document?: string | null;
  phone: string;
  email?: string | null;
  commercial_info?: string | null;
  notes?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type ProductUnit = "UN" | "CX" | "FD" | "PCT" | "GF" | "LT" | "L" | "ML" | "KG";

export interface Product {
  id: string;
  organization_id: string;
  name: string;
  internal_code: string;
  barcode?: string | null;
  category_id: string;
  category_name: string;
  brand: string;
  unit: ProductUnit;
  cost_price: number;
  sale_price: number;
  estimated_margin_percent: number;
  stock_quantity: number;
  min_stock: number;
  supplier_id?: string | null;
  supplier_name?: string | null;
  expiry_date?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type StockMovementType =
  | "ENTRY"
  | "SALE"
  | "MANUAL_EXIT"
  | "ADJUSTMENT"
  | "LOSS"
  | "CANCELLATION_RETURN";

export type LossSubtype = "AVARIA" | "VENCIMENTO" | "PERDA" | "QUEBRA";

export interface StockMovement {
  id: string;
  organization_id: string;
  product_id: string;
  product_name: string;
  product_code: string;
  category_name: string;
  type: StockMovementType;
  quantity: number;
  previous_stock: number;
  new_stock: number;
  unit_cost: number;
  total_cost: number;
  supplier_id?: string | null;
  supplier_name?: string | null;
  sale_id?: string | null;
  reason: string;
  loss_subtype?: LossSubtype | null;
  user_id: string;
  user_name: string;
  created_at: string;
}

export type SinglePaymentMethod = "CASH" | "PIX" | "DEBIT_CARD" | "CREDIT_CARD";
export type PaymentMethod = SinglePaymentMethod | "SPLIT";
export type SaleStatus = "COMPLETED" | "CANCELED";

export interface SaleItem {
  product_id: string;
  product_name: string;
  internal_code: string;
  barcode?: string | null;
  category_name: string;
  unit: string;
  quantity: number;
  unit_cost: number;
  unit_price: number;
  subtotal: number;
  stock_managed?: boolean; // false para Venda Rápida sem movimentação de estoque
  is_custom_item?: boolean; // true para itens avulsos livres (gelo, dose, serviços)
}

export interface SalePayment {
  method: SinglePaymentMethod;
  amount: number;
  cash_received?: number;
  change_amount?: number;
}

export interface Sale {
  id: string;
  sale_number: string;
  idempotency_key: string;
  external_sale_id?: string | null;
  origin?: "PDV_WEB" | "POS_EXTERNAL" | "QUICK_SALE";
  is_quick_sale?: boolean; // Flag explícita para vendas rápidas sem estoque
  organization_id: string;
  cash_session_id?: string | null;
  items: SaleItem[];
  total_items_count: number;
  subtotal: number;
  discount_type: "FIXED" | "PERCENT" | "NONE";
  discount_value: number;
  discount_amount: number;
  total_amount: number;
  total_cost: number;
  estimated_gross_profit: number;
  payment_method: PaymentMethod;
  payments: SalePayment[];
  cash_received: number;
  change_amount: number;
  status: SaleStatus;
  operator_id: string;
  operator_name: string;
  customer_name?: string | null;
  notes?: string | null;
  canceled_at?: string | null;
  canceled_by_id?: string | null;
  canceled_by_name?: string | null;
  cancellation_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export type CashMovementType =
  | "OPENING"
  | "SALE_CASH"
  | "REFUND_CASH"
  | "SANGRIA"
  | "SUPRIMENTO"
  | "EXPENSE_CASH";

export interface CashMovement {
  id: string;
  session_id: string;
  organization_id: string;
  type: CashMovementType;
  amount: number;
  description: string;
  sale_id?: string | null;
  user_id: string;
  user_name: string;
  created_at: string;
}

export interface CashRegisterSession {
  id: string;
  organization_id: string;
  status: "OPEN" | "CLOSED";
  opened_by_id: string;
  opened_by_name: string;
  opened_at: string;
  opening_balance: number;
  cash_sales_total: number;
  pix_sales_total: number;
  debit_sales_total: number;
  credit_sales_total: number;
  cash_refunds_total: number;
  sangrias_total: number;
  suprimentos_total: number;
  expected_cash_balance: number;
  counted_cash_balance?: number | null;
  difference_amount?: number | null;
  closed_by_id?: string | null;
  closed_by_name?: string | null;
  closed_at?: string | null;
  closing_notes?: string | null;
  movements: CashMovement[];
  updated_at: string;
}

export type ExpenseStatus = "pending" | "paid" | "overdue" | "canceled";

export type ExpensePaymentMethod =
  | SinglePaymentMethod
  | "BOLETO"
  | "TRANSFER";

export interface Expense {
  id: string;
  organization_id: string;
  description: string;
  category: string;
  amount: number;
  due_date: string;
  paid_at?: string | null;
  payment_method?: ExpensePaymentMethod | null;
  status: ExpenseStatus;
  supplier_id?: string | null;
  supplier_name?: string | null;
  notes?: string | null;
  paid_from_cash_session_id?: string | null;
  created_by_id: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export type AuditActionType =
  | "PRICE_CHANGE"
  | "SALE_CANCELED"
  | "STOCK_MANUAL_MOVE"
  | "DISCOUNT_APPLIED"
  | "CASH_SESSION_OPEN"
  | "CASH_SESSION_CLOSE"
  | "CASH_SANGRIA"
  | "CASH_SUPRIMENTO"
  | "USER_PERMISSION_UPDATE"
  | "USER_CREATED"
  | "EXPENSE_PAID"
  | "SETTINGS_UPDATE"
  | "POS_EXTERNAL_SYNC"
  | "DEVICE_CONNECTED"
  | "DEVICE_REVOKED";

export interface AuditLog {
  id: string;
  organization_id: string;
  action: AuditActionType;
  entity_type:
    | "PRODUCT"
    | "SALE"
    | "STOCK"
    | "CASH_REGISTER"
    | "USER"
    | "EXPENSE"
    | "ORGANIZATION"
    | "DEVICE_SESSION";
  entity_id: string;
  description: string;
  details?: Record<string, unknown>;
  user_id: string;
  user_name: string;
  user_role: UserRole;
  created_at: string;
}

export function getDefaultPermissionsForRole(role: UserRole): UserPermissions {
  if (role === "owner") {
    return {
      can_give_discount: true,
      max_discount_percent: 100,
      can_cancel_sales: true,
      can_change_prices: true,
      can_adjust_stock: true,
      can_view_financial: true,
      can_manage_users: true,
    };
  }
  if (role === "manager") {
    return {
      can_give_discount: true,
      max_discount_percent: 25,
      can_cancel_sales: true,
      can_change_prices: true,
      can_adjust_stock: true,
      can_view_financial: true,
      can_manage_users: false,
    };
  }
  // cashier
  return {
    can_give_discount: true,
    max_discount_percent: 5,
    can_cancel_sales: false,
    can_change_prices: false,
    can_adjust_stock: false,
    can_view_financial: false,
    can_manage_users: false,
  };
}

// ==========================================
// CADASTRO EM MASSA (PLANILHA & GRID RÁPIDO)
// ==========================================

export type BatchDuplicateMode = "IGNORE" | "UPDATE" | "CREATE_NEW_CODE";

export interface BatchProductInput {
  name: string;
  internal_code?: string;
  barcode?: string;
  category_name?: string;
  brand?: string;
  unit?: ProductUnit;
  cost_price?: number;
  sale_price: number;
  stock_quantity?: number;
  min_stock?: number;
  supplier_name?: string;
}

export interface BatchImportResult {
  total_processed: number;
  created_count: number;
  updated_count: number;
  ignored_count: number;
  errors: Array<{ line: number; message: string; data?: Partial<BatchProductInput> }>;
  created_ids: string[];
}

// ==========================================
// ACESSO REMOTO POR QR CODE & SESSÕES MÓVEIS
// ==========================================

export interface DevicePairingToken {
  id: string;
  token: string;
  organization_id: string;
  user_id: string;
  user_name: string;
  created_at: string;
  expires_at: string; // 5 minutos de validade estrita
  used: boolean;
  used_at?: string | null;
  device_name?: string | null;
}

export interface DeviceSession {
  id: string;
  organization_id: string;
  user_id: string;
  user_name: string;
  device_name: string;
  user_agent: string;
  ip_address: string;
  session_token: string;
  status: "ACTIVE" | "REVOKED";
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at?: string | null;
}

