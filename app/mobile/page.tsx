"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Wine,
  LayoutDashboard,
  Boxes,
  DollarSign,
  Smartphone,
  RefreshCw,
  Search,
  Camera,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Wallet,
  Receipt,
  CreditCard,
  Banknote,
  QrCode,
  ShieldCheck,
  ChevronRight,
  X,
  Clock,
  LogOut,
  Download,
  AlertCircle,
  Package,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
  translatePaymentMethod,
  translateStockMovementType,
} from "@/lib/utils";
import { CameraScannerModal } from "@/components/mobile/camera-scanner-modal";

interface StoredSession {
  sessionToken: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
  device: {
    id: string;
    deviceName: string;
    createdAt: string;
    expiresAt: string;
  };
}

interface DashboardData {
  organization: { id: string; name: string; slug: string };
  serverTime: string;
  today: {
    totalSales: number;
    salesCount: number;
    averageTicket: number;
    estimatedGrossProfit: number;
    paymentMethods: {
      cash: number;
      pix: number;
      debitCard: number;
      creditCard: number;
    };
  };
  month: {
    totalSales: number;
    salesCount: number;
    paidExpenses: number;
    pendingExpenses: number;
  };
  cashRegister: {
    isOpen: boolean;
    openedAt?: string;
    openedByName?: string;
    openingBalance?: number;
    expectedCashBalance?: number;
    cashSalesTotal?: number;
    pixSalesTotal?: number;
    cardSalesTotal?: number;
  };
  stockAlerts: {
    totalActiveProducts: number;
    outOfStockCount: number;
    lowStockCount: number;
    criticalItems: Array<{
      id: string;
      name: string;
      category_name: string;
      stock_quantity: number;
      min_stock: number;
      sale_price: number;
      unit: string;
      isOutOfStock: boolean;
    }>;
  };
  recentSales: Array<{
    id: string;
    sale_number: string;
    total_amount: number;
    payment_method: string;
    items_count: number;
    customer_name: string;
    status: string;
    created_at: string;
  }>;
}

interface StockProduct {
  id: string;
  name: string;
  internal_code: string;
  barcode?: string;
  brand?: string;
  category_id: string;
  category_name: string;
  stock_quantity: number;
  min_stock: number;
  sale_price: number;
  cost_price: number;
  unit: string;
}

interface StockCategory {
  id: string;
  name: string;
}

interface StockMovement {
  id: string;
  type: string;
  quantity: number;
  previous_stock: number;
  new_stock: number;
  reason?: string;
  reference_type?: string;
  user_name?: string;
  created_at: string;
}

interface FinancialData {
  period: string;
  summary: {
    grossSales: number;
    salesCount: number;
    averageTicket: number;
    estimatedGrossProfit: number;
    canceledSales: {
      count: number;
      total: number;
    };
    expenses: {
      paid: number;
      pending: number;
      total: number;
    };
    methods: {
      cash: number;
      pix: number;
      debitCard: number;
      creditCard: number;
    };
  };
  salesList: Array<{
    id: string;
    sale_number: string;
    total_amount: number;
    subtotal: number;
    discount_amount: number;
    payment_method: string;
    status: string;
    customer_name: string;
    created_at: string;
    is_quick_sale: boolean;
    items: Array<{
      product_name: string;
      quantity: number;
      unit_price: number;
      total_price: number;
    }>;
  }>;
  expensesList: Array<{
    id: string;
    description: string;
    category: string;
    amount: number;
    status: string;
    due_date?: string;
    payment_method?: string;
  }>;
}

interface ConnectedDevice {
  id: string;
  device_name: string;
  user_name: string;
  user_agent?: string;
  ip_address: string;
  status: "ACTIVE" | "REVOKED";
  created_at: string;
  last_seen_at: string;
  revoked_at?: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function MobileAppPage() {
  const router = useRouter();

  // Sessão salva no dispositivo
  const [session, setSession] = useState<StoredSession | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  // Aba ativa: "dashboard" | "stock" | "financial" | "devices"
  const [activeTab, setActiveTab] = useState<"dashboard" | "stock" | "financial" | "devices">("dashboard");

  // Status de conexão e sincronização
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  // PWA Prompt
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPwaBanner, setShowPwaBanner] = useState(false);

  // Dados do Dashboard
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);

  // Dados do Estoque
  const [stockSearch, setStockSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [stockStatusFilter, setStockStatusFilter] = useState<"ALL" | "NORMAL" | "LOW" | "OUT_OF_STOCK">("ALL");
  const [stockProducts, setStockProducts] = useState<StockProduct[]>([]);
  const [stockCategories, setStockCategories] = useState<StockCategory[]>([]);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);

  // Modal de Detalhes do Produto e Histórico
  const [selectedProduct, setSelectedProduct] = useState<StockProduct | null>(null);
  const [productMovements, setProductMovements] = useState<StockMovement[]>([]);
  const [isLoadingMovements, setIsLoadingMovements] = useState(false);

  // Dados do Financeiro
  const [financialPeriod, setFinancialPeriod] = useState<"today" | "yesterday" | "7days" | "30days" | "this_month">("today");
  const [financialData, setFinancialData] = useState<FinancialData | null>(null);
  const [selectedSaleDetail, setSelectedSaleDetail] = useState<FinancialData["salesList"][0] | null>(null);

  // Dados dos Dispositivos
  const [devicesList, setDevicesList] = useState<ConnectedDevice[]>([]);
  const [isRevokingDevice, setIsRevokingDevice] = useState<string | null>(null);

  // 1. Carrega sessão do localStorage
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const stored = localStorage.getItem("adegaflow_mobile_session");
        if (stored) {
          const parsed = JSON.parse(stored) as StoredSession;
          if (parsed.sessionToken) {
            setSession(parsed);
          }
        }
      } catch {
        // Ignora erro de JSON
      } finally {
        setSessionLoaded(true);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Monitora conectividade de rede do navegador
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Captura evento de instalação PWA
  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowPwaBanner(true);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setShowPwaBanner(false);
    }
    setDeferredPrompt(null);
  };

  // 2. Requisições seguras com Token de Sessão
  const fetchWithAuth = useCallback(
    async (url: string, options: RequestInit = {}) => {
      if (!session?.sessionToken) return null;
      const headers = new Headers(options.headers || {});
      headers.set("Authorization", `Bearer ${session.sessionToken}`);
      headers.set("Content-Type", "application/json");

      try {
        const res = await fetch(url, { ...options, headers });
        const data = await res.json();

        // Se o dispositivo foi revogado no servidor, encerra sessão local
        if (res.status === 401 && (data.revoked || data.expired)) {
          localStorage.removeItem("adegaflow_mobile_session");
          setSession(null);
          router.push("/mobile/connect");
          return null;
        }

        setIsOffline(false);
        return data;
      } catch {
        setIsOffline(true);
        return null;
      }
    },
    [session, router]
  );

  // Carrega Dashboard
  const loadDashboard = useCallback(async () => {
    const data = await fetchWithAuth(`/api/mobile/dashboard?organizationId=${session?.organization?.id}`);
    if (data?.success) {
      setDashboardData(data);
      setLastSyncTime(new Date().toLocaleTimeString("pt-BR"));
    }
  }, [fetchWithAuth, session?.organization?.id]);

  // Carrega Estoque
  const loadStock = useCallback(async () => {
    const params = new URLSearchParams({
      organizationId: session?.organization?.id || "",
      q: stockSearch,
      category_id: selectedCategory,
      status: stockStatusFilter,
    });
    const data = await fetchWithAuth(`/api/mobile/stock?${params.toString()}`);
    if (data?.success) {
      setStockProducts(data.products || []);
      setStockCategories(data.categories || []);
      setLastSyncTime(new Date().toLocaleTimeString("pt-BR"));
    }
  }, [fetchWithAuth, session?.organization?.id, stockSearch, selectedCategory, stockStatusFilter]);

  // Carrega Financeiro
  const loadFinancial = useCallback(async () => {
    const params = new URLSearchParams({
      organizationId: session?.organization?.id || "",
      period: financialPeriod,
    });
    const data = await fetchWithAuth(`/api/mobile/financial?${params.toString()}`);
    if (data?.success) {
      setFinancialData(data);
      setLastSyncTime(new Date().toLocaleTimeString("pt-BR"));
    }
  }, [fetchWithAuth, session?.organization?.id, financialPeriod]);

  // Carrega Dispositivos
  const loadDevices = useCallback(async () => {
    const data = await fetchWithAuth(`/api/mobile/devices?organizationId=${session?.organization?.id}`);
    if (data?.success) {
      setDevicesList(data.devices || []);
      setLastSyncTime(new Date().toLocaleTimeString("pt-BR"));
    }
  }, [fetchWithAuth, session?.organization?.id]);

  // Atualização geral
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    if (activeTab === "dashboard") await loadDashboard();
    else if (activeTab === "stock") await loadStock();
    else if (activeTab === "financial") await loadFinancial();
    else if (activeTab === "devices") await loadDevices();
    setIsRefreshing(false);
  }, [activeTab, loadDashboard, loadStock, loadFinancial, loadDevices]);

  // Carrega dados conforme a aba
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      if (activeTab === "dashboard") void loadDashboard();
      else if (activeTab === "stock") void loadStock();
      else if (activeTab === "financial") void loadFinancial();
      else if (activeTab === "devices") void loadDevices();
    }, 0);
    return () => clearTimeout(timer);
  }, [session, activeTab, loadDashboard, loadStock, loadFinancial, loadDevices]);

  // Abre histórico de movimentações ao selecionar um produto
  const handleOpenProductHistory = async (product: StockProduct) => {
    setSelectedProduct(product);
    setIsLoadingMovements(true);
    const data = await fetchWithAuth(
      `/api/mobile/stock?organizationId=${session?.organization?.id}&product_id=${product.id}`
    );
    if (data?.success) {
      setProductMovements(data.movements || []);
    }
    setIsLoadingMovements(false);
  };

  // Revoga dispositivo
  const handleRevokeDevice = async (deviceId: string) => {
    if (!confirm("Tem certeza que deseja revogar o acesso deste celular?")) return;
    setIsRevokingDevice(deviceId);

    const res = await fetchWithAuth("/api/mobile/devices", {
      method: "DELETE",
      body: JSON.stringify({
        organizationId: session?.organization?.id,
        sessionId: deviceId,
        userId: session?.user?.id,
      }),
    });

    if (res?.success) {
      if (deviceId === session?.device?.id) {
        localStorage.removeItem("adegaflow_mobile_session");
        setSession(null);
        router.push("/mobile/connect");
      } else {
        await loadDevices();
      }
    }
    setIsRevokingDevice(null);
  };

  // Desconectar este aparelho
  const handleDisconnectSelf = () => {
    if (!confirm("Deseja desconectar este aparelho do AdegaFlow?")) return;
    localStorage.removeItem("adegaflow_mobile_session");
    setSession(null);
    router.push("/mobile/connect");
  };

  // Se a sessão ainda está carregando do localStorage
  if (!sessionLoaded) {
    return (
      <div className="min-h-screen bg-[#07090c] flex items-center justify-center text-amber-400">
        <RefreshCw className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  // Se não estiver conectado, exibe tela de boas-vindas com botão de QR Code
  if (!session) {
    return (
      <div className="min-h-screen bg-[#07090c] text-zinc-100 flex flex-col justify-between p-6 max-w-md mx-auto">
        <div className="pt-10 text-center">
          <div className="inline-flex items-center justify-center h-20 w-20 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 shadow-xl shadow-amber-500/20 text-black mb-4">
            <Wine className="h-10 w-10 stroke-[2.5]" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center justify-center gap-1.5">
            ADEGA<span className="text-amber-400">FLOW</span>
          </h1>
          <p className="text-xs uppercase tracking-widest text-zinc-400 mt-1 font-semibold">
            Portal do Proprietário
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-[#101216]/95 p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3 text-amber-400">
            <QrCode className="h-6 w-6" />
            <h2 className="text-base font-bold text-white">Vincular Celular via QR Code</h2>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Para acompanhar o estoque e o faturamento em tempo real pelo celular de qualquer lugar do mundo,
            conecte seu dispositivo através do painel do caixa no computador.
          </p>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs text-zinc-400 space-y-2">
            <p className="font-semibold text-zinc-300 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Como Conectar:
            </p>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-400">
              <li>No computador do caixa, clique em <strong>&quot;Conectar Celular&quot;</strong>.</li>
              <li>Aponte a câmera do seu celular para o QR Code gerado na tela.</li>
              <li>Toque no link ou confirme a conexão para abrir o painel.</li>
            </ol>
          </div>

          <Button
            onClick={() => router.push("/mobile/connect")}
            className="w-full py-3 h-auto text-sm font-bold bg-amber-500 hover:bg-amber-400 text-black shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2"
          >
            <QrCode className="h-4 w-4" /> Digitar ou Escanear Código
          </Button>
        </div>

        <div className="text-center text-[11px] text-zinc-500 pb-4">
          AdegaFlow Mobile • Acesso Criptografado 4G/5G
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07090c] text-zinc-100 flex flex-col pb-20 select-none">
      {/* 1. Header Fixo Superior */}
      <header className="sticky top-0 z-30 bg-[#0a0c10]/95 backdrop-blur-md border-b border-zinc-800/80 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-black font-bold shrink-0 shadow-md shadow-amber-500/20">
            <Wine className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-white truncate flex items-center gap-1">
              {session.organization.name}
            </h1>
            <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isOffline ? "bg-rose-500" : "bg-emerald-400 animate-pulse"
                }`}
              />
              <span>{isOffline ? "Offline" : "Ao Vivo"}</span>
              {lastSyncTime && <span className="text-zinc-500">• {lastSyncTime}</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:text-amber-400 hover:border-amber-500/30 transition-colors"
            title="Sincronizar dados agora"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin text-amber-400" : ""}`} />
          </button>
        </div>
      </header>

      {/* Alerta de Desconexão / Offline */}
      {isOffline && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between gap-2 text-xs text-amber-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>Dados podem estar desatualizados • Sem conexão com o servidor</span>
          </div>
          <button
            onClick={handleRefresh}
            className="px-2 py-0.5 rounded bg-amber-500 text-black text-[10px] font-bold shrink-0"
          >
            Reconectar
          </button>
        </div>
      )}

      {/* Banner de Instalação PWA */}
      {showPwaBanner && (
        <div className="bg-gradient-to-r from-amber-500/20 via-zinc-900 to-amber-500/20 border-b border-amber-500/30 px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-amber-500 text-black flex items-center justify-center shrink-0 font-bold">
              <Download className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">Instalar AdegaFlow no Celular</p>
              <p className="text-[10px] text-zinc-400 truncate">Acesse com 1 toque direto na tela inicial</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              onClick={handleInstallPwa}
              size="sm"
              className="h-7 text-xs font-bold bg-amber-500 text-black hover:bg-amber-400 px-3"
            >
              Instalar
            </Button>
            <button
              onClick={() => setShowPwaBanner(false)}
              className="p-1 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Conteúdo da Aba Ativa */}
      <main className="flex-1 p-4 space-y-4 max-w-lg mx-auto w-full">
        {/* ========================================================================= */}
        {/* ABA 1: DASHBOARD */}
        {/* ========================================================================= */}
        {activeTab === "dashboard" && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Status do Caixa Físico */}
            <div className="rounded-2xl border border-zinc-800 bg-[#101216]/90 p-4 shadow-lg backdrop-blur-sm">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Caixa Físico da Adega
                  </span>
                </div>
                {dashboardData?.cashRegister.isOpen ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                    <CheckCircle2 className="h-3 w-3" /> Aberto
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-800 text-zinc-400 border border-zinc-700">
                    Fechado
                  </span>
                )}
              </div>

              {dashboardData?.cashRegister.isOpen ? (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="bg-zinc-900/80 rounded-xl p-2.5 border border-zinc-800/80">
                    <span className="text-[10px] text-zinc-400 block">Saldo Atual em Dinheiro</span>
                    <span className="text-sm font-bold text-white">
                      {formatCurrencyBRL(dashboardData.cashRegister.expectedCashBalance)}
                    </span>
                  </div>
                  <div className="bg-zinc-900/80 rounded-xl p-2.5 border border-zinc-800/80">
                    <span className="text-[10px] text-zinc-400 block">Operador Atual</span>
                    <span className="text-sm font-semibold text-amber-300 truncate block">
                      {dashboardData.cashRegister.openedByName || "Operador"}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-400 pt-1">
                  Nenhum turno de caixa aberto no momento no computador da loja.
                </p>
              )}
            </div>

            {/* Cartão de Faturamento de Hoje */}
            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/15 via-[#13161c] to-[#0c0e12] p-5 shadow-xl relative overflow-hidden">
              <div className="flex items-center justify-between text-xs text-amber-300/90 font-medium mb-1">
                <span>VENDAS DE HOJE</span>
                <span className="text-[11px] text-zinc-400">
                  {dashboardData?.today.salesCount || 0} vendas
                </span>
              </div>
              <div className="text-3xl font-extrabold text-white tracking-tight">
                {formatCurrencyBRL(dashboardData?.today.totalSales || 0)}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-4 mt-3 border-t border-zinc-800/80">
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">
                    Ticket Médio
                  </span>
                  <span className="text-sm font-bold text-zinc-200">
                    {formatCurrencyBRL(dashboardData?.today.averageTicket || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">
                    Lucro Bruto Est.
                  </span>
                  <span className="text-sm font-bold text-emerald-400">
                    {formatCurrencyBRL(dashboardData?.today.estimatedGrossProfit || 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* Formas de Pagamento Hoje */}
            <div className="rounded-2xl border border-zinc-800 bg-[#101216]/90 p-4 shadow-lg">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3 flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-amber-400" />
                Recebimentos por Forma de Pagamento
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-zinc-900/70 rounded-xl p-2.5 border border-zinc-800/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-emerald-400 shrink-0" />
                    <div>
                      <span className="text-[10px] text-zinc-400 block">Dinheiro</span>
                      <span className="text-xs font-bold text-white">
                        {formatCurrencyBRL(dashboardData?.today.paymentMethods.cash || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-900/70 rounded-xl p-2.5 border border-zinc-800/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-teal-400 shrink-0" />
                    <div>
                      <span className="text-[10px] text-zinc-400 block">PIX</span>
                      <span className="text-xs font-bold text-white">
                        {formatCurrencyBRL(dashboardData?.today.paymentMethods.pix || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-900/70 rounded-xl p-2.5 border border-zinc-800/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-blue-400 shrink-0" />
                    <div>
                      <span className="text-[10px] text-zinc-400 block">Débito</span>
                      <span className="text-xs font-bold text-white">
                        {formatCurrencyBRL(dashboardData?.today.paymentMethods.debitCard || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-900/70 rounded-xl p-2.5 border border-zinc-800/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-purple-400 shrink-0" />
                    <div>
                      <span className="text-[10px] text-zinc-400 block">Crédito</span>
                      <span className="text-xs font-bold text-white">
                        {formatCurrencyBRL(dashboardData?.today.paymentMethods.creditCard || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Alerta de Estoque Crítico */}
            <div className="rounded-2xl border border-zinc-800 bg-[#101216]/90 p-4 shadow-lg">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Alertas de Estoque
                  </span>
                </div>
                <button
                  onClick={() => {
                    setStockStatusFilter("LOW");
                    setActiveTab("stock");
                  }}
                  className="text-xs text-amber-400 hover:underline flex items-center gap-0.5"
                >
                  Ver no Estoque <ChevronRight className="h-3 w-3" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 mb-3">
                <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5 text-center">
                  <span className="text-[10px] uppercase font-semibold text-rose-300 block">Esgotados</span>
                  <span className="text-xl font-black text-rose-400">
                    {dashboardData?.stockAlerts.outOfStockCount || 0}
                  </span>
                </div>
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5 text-center">
                  <span className="text-[10px] uppercase font-semibold text-amber-300 block">Estoque Baixo</span>
                  <span className="text-xl font-black text-amber-400">
                    {dashboardData?.stockAlerts.lowStockCount || 0}
                  </span>
                </div>
              </div>

              {/* Lista dos mais críticos */}
              {dashboardData?.stockAlerts.criticalItems &&
                dashboardData.stockAlerts.criticalItems.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-zinc-800/80">
                    {dashboardData.stockAlerts.criticalItems.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between py-1.5 text-xs border-b border-zinc-850 last:border-none"
                      >
                        <span className="text-zinc-300 truncate max-w-[200px]">{item.name}</span>
                        <span
                          className={`font-bold px-2 py-0.5 rounded text-[10px] ${
                            item.stock_quantity <= 0
                              ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                              : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          }`}
                        >
                          {item.stock_quantity} {item.unit} (mín: {item.min_stock})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
            </div>

            {/* Vendas Recentes */}
            <div className="rounded-2xl border border-zinc-800 bg-[#101216]/90 p-4 shadow-lg">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <Receipt className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Últimas Vendas
                  </span>
                </div>
                <button
                  onClick={() => setActiveTab("financial")}
                  className="text-xs text-amber-400 hover:underline flex items-center gap-0.5"
                >
                  Ver Todas <ChevronRight className="h-3 w-3" />
                </button>
              </div>

              {dashboardData?.recentSales && dashboardData.recentSales.length > 0 ? (
                <div className="space-y-2">
                  {dashboardData.recentSales.slice(0, 5).map((sale) => (
                    <div
                      key={sale.id}
                      className="bg-zinc-900/60 hover:bg-zinc-900 rounded-xl p-2.5 border border-zinc-800/70 flex items-center justify-between transition-colors"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">#{sale.sale_number}</span>
                          <span className="text-[10px] text-zinc-400">
                            • {formatTimeBR(sale.created_at)}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-400 block">
                          {translatePaymentMethod(sale.payment_method)} ({sale.items_count} itens)
                        </span>
                      </div>
                      <span className="text-sm font-bold text-amber-400">
                        {formatCurrencyBRL(sale.total_amount)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-400 text-center py-4">Nenhuma venda registrada hoje ainda.</p>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA 2: ESTOQUE EM TEMPO REAL */}
        {/* ========================================================================= */}
        {activeTab === "stock" && (
          <div className="space-y-3 animate-in fade-in duration-200">
            {/* Barra de Pesquisa e Botão Bipar com Câmera */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Buscar produto ou código..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700/80 text-white text-xs placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                />
                {stockSearch && (
                  <button
                    onClick={() => setStockSearch("")}
                    className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <Button
                onClick={() => setIsCameraScannerOpen(true)}
                size="sm"
                className="bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs px-3 rounded-xl flex items-center gap-1.5 shrink-0"
              >
                <Camera className="h-4 w-4" /> Bipar
              </Button>
            </div>

            {/* Filtros de Status (Chips) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
              <button
                onClick={() => setStockStatusFilter("ALL")}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  stockStatusFilter === "ALL"
                    ? "bg-amber-500 text-black"
                    : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                }`}
              >
                Todos ({stockProducts.length})
              </button>
              <button
                onClick={() => setStockStatusFilter("NORMAL")}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  stockStatusFilter === "NORMAL"
                    ? "bg-emerald-500 text-black"
                    : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                }`}
              >
                Normal
              </button>
              <button
                onClick={() => setStockStatusFilter("LOW")}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  stockStatusFilter === "LOW"
                    ? "bg-amber-400 text-black"
                    : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                }`}
              >
                Estoque Baixo
              </button>
              <button
                onClick={() => setStockStatusFilter("OUT_OF_STOCK")}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  stockStatusFilter === "OUT_OF_STOCK"
                    ? "bg-rose-500 text-white"
                    : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                }`}
              >
                Esgotados
              </button>
            </div>

            {/* Categorias (Horizontal Scroll) */}
            {stockCategories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
                <button
                  onClick={() => setSelectedCategory("all")}
                  className={`px-2.5 py-0.5 rounded-lg text-[10px] whitespace-nowrap ${
                    selectedCategory === "all"
                      ? "bg-zinc-700 text-white font-bold"
                      : "bg-zinc-900/60 text-zinc-400 border border-zinc-800"
                  }`}
                >
                  Todas Categorias
                </button>
                {stockCategories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-2.5 py-0.5 rounded-lg text-[10px] whitespace-nowrap ${
                      selectedCategory === cat.id
                        ? "bg-zinc-700 text-white font-bold"
                        : "bg-zinc-900/60 text-zinc-400 border border-zinc-800"
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            {/* Lista de Produtos no Estoque */}
            <div className="space-y-2 pt-1">
              {stockProducts.length > 0 ? (
                stockProducts.map((product) => {
                  const isOut = product.stock_quantity <= 0;
                  const isLow = product.stock_quantity <= product.min_stock && !isOut;

                  return (
                    <div
                      key={product.id}
                      onClick={() => handleOpenProductHistory(product)}
                      className="bg-[#101216] hover:bg-zinc-900/90 active:scale-[0.99] rounded-2xl p-3.5 border border-zinc-800 shadow-md flex items-center justify-between gap-3 cursor-pointer transition-all"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs font-bold text-white truncate">{product.name}</h4>
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-0.5 truncate">
                          {product.category_name} {product.brand ? `• ${product.brand}` : ""}
                          {product.barcode ? ` • Cód: ${product.barcode}` : ""}
                        </p>
                        <span className="text-xs font-bold text-amber-400 mt-1 block">
                          {formatCurrencyBRL(product.sale_price)}
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-xl text-xs font-bold ${
                            isOut
                              ? "bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse"
                              : isLow
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          }`}
                        >
                          {product.stock_quantity} {product.unit}
                        </span>
                        <span className="text-[10px] text-zinc-500 block mt-0.5">
                          Mín: {product.min_stock}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-10 bg-zinc-900/30 rounded-2xl border border-zinc-800">
                  <Package className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-zinc-400">Nenhum produto encontrado</p>
                  <p className="text-[11px] text-zinc-500 mt-1">Ajuste os filtros ou a busca acima.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA 3: FINANCEIRO */}
        {/* ========================================================================= */}
        {activeTab === "financial" && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Seletor de Período */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs no-scrollbar">
              {(
                [
                  { id: "today", label: "Hoje" },
                  { id: "yesterday", label: "Ontem" },
                  { id: "7days", label: "7 Dias" },
                  { id: "30days", label: "30 Dias" },
                  { id: "this_month", label: "Mês Atual" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  onClick={() => setFinancialPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    financialPeriod === p.id
                      ? "bg-amber-500 text-black"
                      : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* KPI Cards do Período */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-[#101216] rounded-2xl p-3.5 border border-zinc-800">
                <span className="text-[10px] uppercase font-bold text-zinc-400 flex items-center gap-1">
                  <TrendingUp className="h-3 w-3 text-emerald-400" /> Faturamento Bruto
                </span>
                <span className="text-lg font-black text-white mt-1 block">
                  {formatCurrencyBRL(financialData?.summary.grossSales || 0)}
                </span>
                <span className="text-[10px] text-zinc-500 mt-0.5 block">
                  {financialData?.summary.salesCount || 0} vendas concluídas
                </span>
              </div>

              <div className="bg-[#101216] rounded-2xl p-3.5 border border-zinc-800">
                <span className="text-[10px] uppercase font-bold text-zinc-400 flex items-center gap-1">
                  <TrendingDown className="h-3 w-3 text-rose-400" /> Despesas Pagas
                </span>
                <span className="text-lg font-black text-rose-400 mt-1 block">
                  {formatCurrencyBRL(financialData?.summary.expenses.paid || 0)}
                </span>
                <span className="text-[10px] text-zinc-500 mt-0.5 block">
                  Pendentes: {formatCurrencyBRL(financialData?.summary.expenses.pending || 0)}
                </span>
              </div>
            </div>

            {/* Conciliação por Forma de Pagamento */}
            <div className="rounded-2xl border border-zinc-800 bg-[#101216] p-4 shadow-lg">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3 flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-amber-400" />
                Vendas por Forma de Pagamento
              </h3>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 flex items-center gap-1.5">
                    <Banknote className="h-3.5 w-3.5 text-emerald-400" /> Dinheiro em Espécie
                  </span>
                  <span className="font-bold text-white">
                    {formatCurrencyBRL(financialData?.summary.methods.cash || 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 flex items-center gap-1.5">
                    <QrCode className="h-3.5 w-3.5 text-teal-400" /> Transferência PIX
                  </span>
                  <span className="font-bold text-white">
                    {formatCurrencyBRL(financialData?.summary.methods.pix || 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5 text-blue-400" /> Cartão de Débito
                  </span>
                  <span className="font-bold text-white">
                    {formatCurrencyBRL(financialData?.summary.methods.debitCard || 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5 text-purple-400" /> Cartão de Crédito
                  </span>
                  <span className="font-bold text-white">
                    {formatCurrencyBRL(financialData?.summary.methods.creditCard || 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* Vendas Canceladas se houver */}
            {Boolean(financialData?.summary.canceledSales.count) && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400" />
                  <span className="text-xs text-rose-200">
                    {financialData?.summary.canceledSales.count} vendas canceladas no período
                  </span>
                </div>
                <span className="text-xs font-bold text-rose-400">
                  {formatCurrencyBRL(financialData?.summary.canceledSales.total || 0)}
                </span>
              </div>
            )}

            {/* Lista Detalhada de Vendas */}
            <div className="rounded-2xl border border-zinc-800 bg-[#101216] p-4 shadow-lg">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3 flex items-center gap-1.5">
                <Receipt className="h-3.5 w-3.5 text-amber-400" />
                Histórico de Vendas ({financialData?.salesList.length || 0})
              </h3>

              <div className="space-y-2">
                {financialData?.salesList && financialData.salesList.length > 0 ? (
                  financialData.salesList.map((sale) => (
                    <div
                      key={sale.id}
                      onClick={() => setSelectedSaleDetail(sale)}
                      className="bg-zinc-900/60 hover:bg-zinc-900 rounded-xl p-3 border border-zinc-800/80 flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">#{sale.sale_number}</span>
                          <span className="text-[10px] text-zinc-400">
                            • {formatDateBR(sale.created_at)} {formatTimeBR(sale.created_at)}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-400 block mt-0.5">
                          {translatePaymentMethod(sale.payment_method)} • {sale.items.length} itens
                        </span>
                      </div>
                      <div className="text-right flex items-center gap-2">
                        <span className="text-xs font-bold text-amber-400">
                          {formatCurrencyBRL(sale.total_amount)}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-zinc-500 text-center py-4">Nenhuma venda encontrada no período.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA 4: DISPOSITIVOS & SEGURANÇA */}
        {/* ========================================================================= */}
        {activeTab === "devices" && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Aparelho Atual */}
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-bold text-white">Este Aparelho</span>
                </div>
                <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  Ativo Agora
                </span>
              </div>
              <p className="text-sm font-bold text-white">{session.device.deviceName}</p>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Conectado em: {formatDateTimeBR(session.device.createdAt)}
              </p>

              <div className="pt-3 mt-3 border-t border-amber-500/20 flex gap-2">
                <Button
                  onClick={handleDisconnectSelf}
                  size="sm"
                  variant="outline"
                  className="w-full text-xs text-rose-300 border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-200 flex items-center justify-center gap-1.5"
                >
                  <LogOut className="h-3.5 w-3.5" /> Desconectar deste Celular
                </Button>
              </div>
            </div>

            {/* Outros Celulares Vinculados */}
            <div className="rounded-2xl border border-zinc-800 bg-[#101216] p-4 shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Aparelhos Autorizados ({devicesList.length})
                  </span>
                </div>
                <button
                  onClick={loadDevices}
                  className="text-xs text-amber-400 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className="h-3 w-3" /> Atualizar
                </button>
              </div>

              <p className="text-xs text-zinc-400">
                Lista de smartphones que possuem autorização ativa para consultar o estoque e faturamento:
              </p>

              <div className="space-y-2 pt-1">
                {devicesList.map((dev) => {
                  const isCurrent = dev.id === session.device.id;
                  const isRevoked = dev.status === "REVOKED";

                  return (
                    <div
                      key={dev.id}
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                        isCurrent
                          ? "bg-amber-500/5 border-amber-500/30"
                          : isRevoked
                          ? "bg-zinc-900/30 border-zinc-800/50 opacity-60"
                          : "bg-zinc-900/70 border-zinc-800"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white truncate">{dev.device_name}</span>
                          {isCurrent && (
                            <span className="text-[9px] font-bold bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded">
                              Você
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-0.5">
                          IP: {dev.ip_address} • {formatDateBR(dev.created_at)}
                        </p>
                        {isRevoked ? (
                          <span className="text-[10px] text-rose-400 font-semibold block mt-0.5">
                            Revogado em {formatDateBR(dev.revoked_at)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-emerald-400 font-semibold block mt-0.5">
                            Ativo
                          </span>
                        )}
                      </div>

                      {!isRevoked && (
                        <Button
                          onClick={() => handleRevokeDevice(dev.id)}
                          disabled={isRevokingDevice === dev.id}
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px] text-rose-400 border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300 shrink-0 px-2"
                        >
                          Revogar
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Explicação de Segurança */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 text-xs text-zinc-400 space-y-2">
              <span className="font-bold text-zinc-300 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-amber-400" />
                Segurança Criptografada AdegaFlow
              </span>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-zinc-400">
                <li>O QR Code de emparelhamento é de <strong>uso único</strong> e expira em 5 minutos.</li>
                <li>Nenhuma senha ou credencial sensível fica exposta no QR Code.</li>
                <li>O acesso pode ser revogado a qualquer instante pelo dono da adega.</li>
              </ul>
            </div>
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* 3. MODAIS AUXILIARES */}
      {/* ========================================================================= */}

      {/* Modal Leitor de Código de Barras pela Câmera */}
      {isCameraScannerOpen && (
        <CameraScannerModal
          isOpen={isCameraScannerOpen}
          onClose={() => setIsCameraScannerOpen(false)}
          onDetected={(code) => {
            setStockSearch(code);
            setIsCameraScannerOpen(false);
          }}
        />
      )}

      {/* Modal / Gaveta de Detalhes do Produto e Histórico de Estoque */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-[#101216] border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between border-b border-zinc-800 pb-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">{selectedProduct.name}</h3>
                <p className="text-[11px] text-zinc-400">
                  {selectedProduct.category_name} • Cód: {selectedProduct.internal_code}
                </p>
              </div>
              <button
                onClick={() => setSelectedProduct(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-4">
              <div className="bg-zinc-900 rounded-xl p-2.5 border border-zinc-800 text-center">
                <span className="text-[10px] text-zinc-400 block">Estoque Atual</span>
                <span
                  className={`text-lg font-black ${
                    selectedProduct.stock_quantity <= 0
                      ? "text-rose-400"
                      : selectedProduct.stock_quantity <= selectedProduct.min_stock
                      ? "text-amber-400"
                      : "text-emerald-400"
                  }`}
                >
                  {selectedProduct.stock_quantity} {selectedProduct.unit}
                </span>
              </div>
              <div className="bg-zinc-900 rounded-xl p-2.5 border border-zinc-800 text-center">
                <span className="text-[10px] text-zinc-400 block">Preço de Venda</span>
                <span className="text-lg font-black text-amber-400">
                  {formatCurrencyBRL(selectedProduct.sale_price)}
                </span>
              </div>
            </div>

            <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              Últimas Movimentações no Estoque
            </h4>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[140px]">
              {isLoadingMovements ? (
                <div className="text-center py-6 text-amber-400">
                  <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-1" />
                  <span className="text-xs">Carregando histórico...</span>
                </div>
              ) : productMovements.length > 0 ? (
                productMovements.map((mov) => {
                  const isEntry = mov.type === "ENTRY" || mov.quantity > 0;

                  return (
                    <div
                      key={mov.id}
                      className="bg-zinc-900/60 rounded-xl p-2.5 border border-zinc-800/80 text-xs flex items-center justify-between"
                    >
                      <div>
                        <span className="font-semibold text-white block">
                          {translateStockMovementType(mov.type)}
                        </span>
                        <span className="text-[10px] text-zinc-400 block">
                          {formatDateTimeBR(mov.created_at)} {mov.user_name ? `• por ${mov.user_name}` : ""}
                        </span>
                      </div>
                      <div className="text-right">
                        <span
                          className={`font-black ${isEntry ? "text-emerald-400" : "text-rose-400"}`}
                        >
                          {isEntry ? "+" : ""}
                          {mov.quantity}
                        </span>
                        <span className="text-[10px] text-zinc-500 block">
                          Saldo: {mov.new_stock}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-zinc-500 text-center py-6">
                  Nenhuma movimentação registrada para este produto.
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-zinc-800 mt-3">
              <Button
                onClick={() => setSelectedProduct(null)}
                className="w-full text-xs font-bold bg-zinc-800 hover:bg-zinc-700 text-white"
              >
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Detalhes da Venda Selecionada */}
      {selectedSaleDetail && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-[#101216] border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between border-b border-zinc-800 pb-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Venda #{selectedSaleDetail.sale_number}</h3>
                <p className="text-[11px] text-zinc-400">
                  {formatDateTimeBR(selectedSaleDetail.created_at)} • {selectedSaleDetail.customer_name}
                </p>
              </div>
              <button
                onClick={() => setSelectedSaleDetail(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-900 rounded-xl p-3 border border-zinc-800 mb-3 text-xs">
              <div>
                <span className="text-[10px] text-zinc-400 block">Pagamento</span>
                <span className="font-bold text-white">
                  {translatePaymentMethod(selectedSaleDetail.payment_method)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-zinc-400 block">Total da Venda</span>
                <span className="text-base font-black text-amber-400">
                  {formatCurrencyBRL(selectedSaleDetail.total_amount)}
                </span>
              </div>
            </div>

            <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Receipt className="h-3.5 w-3.5 text-amber-400" />
              Itens da Venda ({selectedSaleDetail.items.length})
            </h4>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-[120px]">
              {selectedSaleDetail.items.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-zinc-900/60 rounded-xl p-2.5 border border-zinc-800/80 text-xs flex items-center justify-between"
                >
                  <div>
                    <span className="font-semibold text-white block">{item.product_name}</span>
                    <span className="text-[10px] text-zinc-400 block">
                      {item.quantity}x a {formatCurrencyBRL(item.unit_price)}
                    </span>
                  </div>
                  <span className="font-bold text-zinc-200">
                    {formatCurrencyBRL(item.total_price)}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-zinc-800 mt-3">
              <Button
                onClick={() => setSelectedSaleDetail(null)}
                className="w-full text-xs font-bold bg-zinc-800 hover:bg-zinc-700 text-white"
              >
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. BOTTOM NAVIGATION BAR FIXA INFERIOR */}
      {/* ========================================================================= */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#0a0c10]/95 backdrop-blur-lg border-t border-zinc-800/80 px-2 py-1.5 flex items-center justify-around max-w-lg mx-auto">
        <button
          onClick={() => setActiveTab("dashboard")}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all ${
            activeTab === "dashboard"
              ? "text-amber-400 font-bold scale-105"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <LayoutDashboard className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Início</span>
        </button>

        <button
          onClick={() => setActiveTab("stock")}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all ${
            activeTab === "stock"
              ? "text-amber-400 font-bold scale-105"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Boxes className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Estoque</span>
        </button>

        <button
          onClick={() => setActiveTab("financial")}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all ${
            activeTab === "financial"
              ? "text-amber-400 font-bold scale-105"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <DollarSign className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Financeiro</span>
        </button>

        <button
          onClick={() => setActiveTab("devices")}
          className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all ${
            activeTab === "devices"
              ? "text-amber-400 font-bold scale-105"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Smartphone className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Aparelhos</span>
        </button>
      </nav>
    </div>
  );
}
