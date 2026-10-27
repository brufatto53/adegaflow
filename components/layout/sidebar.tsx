"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Boxes,
  ArrowLeftRight,
  Receipt,
  DollarSign,
  TrendingDown,
  Truck,
  BarChart3,
  Users,
  Settings,
  Cable,
  ScanBarcode,
  Wine,
  X,
  AlertTriangle,
  Radio,
  Smartphone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTenant } from "@/components/tenant/tenant-provider";
import { TenantSwitcher } from "@/components/tenant/tenant-switcher";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Caixa / PDV", href: "/caixa", icon: ShoppingCart, highlight: true },
  { name: "Integração Caixa", href: "/integracao-caixa", icon: Cable },
  { name: "Produtos", href: "/produtos", icon: Package },
  { name: "Estoque", href: "/estoque", icon: Boxes, showStockAlert: true },
  { name: "Estoque Remoto", href: "/estoque-remoto", icon: Smartphone },
  { name: "Movimentações", href: "/movimentacoes", icon: ArrowLeftRight },
  { name: "Vendas", href: "/vendas", icon: Receipt },
  { name: "Financeiro", href: "/financeiro", icon: DollarSign },
  { name: "Despesas", href: "/despesas", icon: TrendingDown },
  { name: "Fornecedores", href: "/fornecedores", icon: Truck },
  { name: "Relatórios", href: "/relatorios", icon: BarChart3 },
  { name: "Usuários", href: "/usuarios", icon: Users },
  { name: "Configurações", href: "/configuracoes", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const {
    products,
    isRealtimeConnected,
    lastRealtimeSyncAt,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
  } = useTenant();

  const lowOrZeroStockCount = products.filter(
    (p) => p.active && p.stock_quantity <= p.min_stock
  ).length;

  const outOfStockCount = products.filter(
    (p) => p.active && p.stock_quantity <= 0
  ).length;

  const sidebarContent = (
    <aside className="w-64 border-r border-zinc-800/80 bg-[#0c0e12] flex flex-col justify-between shrink-0 min-h-screen select-none">
      <div>
        {/* Brand & Logo */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-zinc-800/80">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/20 text-black">
              <Wine className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-wider text-white flex items-center gap-1">
                ADEGA<span className="text-amber-400">FLOW</span>
              </span>
              <span className="text-[10px] uppercase tracking-widest text-zinc-500 block -mt-1 font-semibold">
                PDV & Estoque Real-Time
              </span>
            </div>
          </Link>

          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tenant Switcher */}
        <TenantSwitcher />

        {/* Navigation Links */}
        <nav className="p-3 space-y-1">
          {navigation.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/dashboard" && pathname?.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => setIsMobileMenuOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all duration-150 group",
                  isActive
                    ? "bg-amber-500/15 text-amber-400 border border-amber-500/30 shadow-sm shadow-amber-500/5 font-semibold"
                    : item.highlight
                    ? "text-amber-300 bg-amber-500/5 border border-amber-500/15 hover:bg-amber-500/15"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 transition-colors shrink-0",
                    isActive || item.highlight
                      ? "text-amber-400"
                      : "text-zinc-400 group-hover:text-zinc-200"
                  )}
                />
                <span className="truncate">{item.name}</span>

                {item.showStockAlert && lowOrZeroStockCount > 0 && (
                  <span
                    className={cn(
                      "ml-auto inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold border",
                      outOfStockCount > 0
                        ? "bg-red-500/20 text-red-300 border-red-500/40"
                        : "bg-amber-500/20 text-amber-300 border-amber-500/30"
                    )}
                  >
                    <AlertTriangle className="h-2.5 w-2.5" />
                    {lowOrZeroStockCount}
                  </span>
                )}

                {isActive && (!item.showStockAlert || lowOrZeroStockCount === 0) && (
                  <span className="ml-auto w-1.5 h-1.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400" />
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Status de Integração Caixa & Estoque em Tempo Real */}
      <div className="p-3">
        <div className="rounded-xl border border-amber-500/20 bg-gradient-to-b from-amber-500/10 to-transparent p-3.5 relative overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Radio
                className={cn(
                  "h-3.5 w-3.5",
                  isRealtimeConnected ? "text-emerald-400 animate-pulse" : "text-amber-400"
                )}
              />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                {isRealtimeConnected ? "Estoque Sincronizado" : "Modo Local Ativo"}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-zinc-400 mb-2.5 leading-snug">
            Leitor USB contínuo ativo no PDV e conector do caixa físico pronto.
            {lastRealtimeSyncAt && (
              <span className="block text-[10px] text-zinc-500 mt-0.5">
                Último sync: {new Date(lastRealtimeSyncAt).toLocaleTimeString("pt-BR")}
              </span>
            )}
          </p>
          <Link
            href="/integracao-caixa"
            onClick={() => setIsMobileMenuOpen(false)}
            className="inline-flex w-full items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold bg-amber-500 text-black hover:bg-amber-400 transition-colors"
          >
            <ScanBarcode className="h-3.5 w-3.5" /> Painel do Caixa Físico
          </Link>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <div className="hidden lg:block">{sidebarContent}</div>

      {/* Mobile Drawer Sidebar */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div className="relative z-50 flex">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
