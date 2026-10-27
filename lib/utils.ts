import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Converte valor em reais para centavos inteiros exatos, eliminando erros de ponto flutuante (IEEE 754)
 */
export function toCents(value: number | string | undefined | null): number {
  const num = typeof value === "string" ? Number(value.replace(",", ".")) : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

/**
 * Converte centavos inteiros de volta para valor decimal com 2 casas exatas
 */
export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / 100;
}

/**
 * Arredonda qualquer valor monetário com precisão de centavos (2 casas decimais exatas)
 */
export function roundCurrency(value: number | string | undefined | null): number {
  return fromCents(toCents(value));
}

/**
 * Calcula a margem bruta estimada (%) de um produto: ((venda - custo) / venda) * 100
 */
export function calculateGrossMarginPercent(costPrice: number, salePrice: number): number {
  const costCents = toCents(costPrice);
  const saleCents = toCents(salePrice);
  if (saleCents <= 0) return 0;
  const margin = ((saleCents - costCents) / saleCents) * 100;
  return Math.round((margin + Number.EPSILON) * 100) / 100;
}

/**
 * Retorna a data local formatada como YYYY-MM-DD
 * Imune ao bug de virada de fuso horário em UTC-3
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Sanitiza entradas de texto para prevenir injeções de tags e scripts
 */
export function sanitizeInput(input: string | undefined | null): string {
  if (!input) return "";
  return String(input).replace(/[<>]/g, "").trim();
}

/**
 * Normaliza números de telefone removendo caracteres não numéricos
 */
export function normalizePhone(phone: string | undefined | null): string {
  if (!phone) return "";
  return String(phone).replace(/\D/g, "");
}

/**
 * Formatação segura de moeda BRL (imune a NaN ou valores indefinidos)
 */
export function formatCurrencyBRL(value: number | undefined | null): string {
  const safeVal = typeof value === "number" && Number.isFinite(value) ? roundCurrency(value) : 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(safeVal);
}

/**
 * Formatação segura de data dd/mm/aaaa (imune a crash com Invalid Date)
 */
export function formatDateBR(dateStringOrDate: string | Date | undefined | null): string {
  if (!dateStringOrDate) return "-";
  if (typeof dateStringOrDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStringOrDate)) {
    const [yyyy, mm, dd] = dateStringOrDate.split("-");
    return `${dd}/${mm}/${yyyy}`;
  }
  const date = typeof dateStringOrDate === "string" ? new Date(dateStringOrDate) : dateStringOrDate;
  if (isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

/**
 * Formatação segura de data e hora dd/mm/aaaa HH:mm
 */
export function formatDateTimeBR(dateStringOrDate: string | Date | undefined | null): string {
  if (!dateStringOrDate) return "-";
  const date = typeof dateStringOrDate === "string" ? new Date(dateStringOrDate) : dateStringOrDate;
  if (isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Formatação segura de hora HH:mm
 */
export function formatTimeBR(dateStringOrDate: string | Date | undefined | null): string {
  if (!dateStringOrDate) return "-";
  const date = typeof dateStringOrDate === "string" ? new Date(dateStringOrDate) : dateStringOrDate;
  if (isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function translatePaymentMethod(method?: string | null): string {
  switch (method) {
    case "CASH":
      return "Dinheiro";
    case "PIX":
      return "PIX";
    case "DEBIT_CARD":
      return "Cartão de Débito";
    case "CREDIT_CARD":
      return "Cartão de Crédito";
    case "SPLIT":
      return "Pagamento Dividido";
    case "BOLETO":
      return "Boleto";
    case "TRANSFER":
      return "Transferência / TED";
    default:
      return method || "-";
  }
}

export function translateStockMovementType(type?: string | null): string {
  switch (type) {
    case "ENTRY":
      return "Entrada de Mercadoria";
    case "SALE":
      return "Baixa por Venda (PDV)";
    case "MANUAL_EXIT":
      return "Saída Manual";
    case "ADJUSTMENT":
      return "Ajuste de Inventário";
    case "LOSS":
      return "Perda / Avaria / Vencido";
    case "CANCELLATION_RETURN":
      return "Estorno de Venda Cancelada";
    default:
      return type || "-";
  }
}

export const getPaymentMethodLabel = translatePaymentMethod;
export const getStockMovementTypeLabel = translateStockMovementType;

export function getUserRoleLabel(role?: string | null): string {
  switch (role) {
    case "owner":
      return "Proprietário / Admin";
    case "manager":
      return "Gerente";
    case "cashier":
      return "Operador de Caixa";
    default:
      return role || "Operador";
  }
}

/**
 * Calcula a quantidade sugerida para reposição quando um produto atinge ou fica abaixo do estoque mínimo.
 * Define o estoque-alvo seguro como o dobro do estoque mínimo (ou mínimo + 6 unidades) e retorna a diferença necessária.
 */
export function calculateSuggestedReplenishment(currentStock: number, minStock: number): number {
  const safeMin = Math.max(1, Math.floor(Number(minStock) || 5));
  const safeCurrent = Math.floor(Number(currentStock) || 0);
  if (safeCurrent > safeMin) return 0;
  const targetStock = Math.max(safeMin * 2, safeMin + 6);
  return Math.max(1, targetStock - Math.max(0, safeCurrent));
}


