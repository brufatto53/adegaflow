"use client";

import { useState, useRef, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShoppingCart,
  Radio,
  User,
  LogOut,
  ChevronDown,
  Building,
  Menu,
  Wallet,
  Check,
  Monitor,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTenant } from "@/components/tenant/tenant-provider";
import { formatCurrencyBRL } from "@/lib/utils";
import { DesktopNetworkModal } from "@/components/desktop/desktop-network-modal";
import { DeviceConnectModal } from "@/components/mobile/device-connect-modal";

interface HeaderProps {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function Header({ title, subtitle, actions }: HeaderProps) {
  const router = useRouter();
  const {
    currentOrganization,
    currentUser,
    users,
    openCashSession,
    isRealtimeConnected,
    switchActiveOperator,
    logout,
    setIsMobileMenuOpen,
  } = useTenant();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isDesktopModalOpen, setIsDesktopModalOpen] = useState(false);
  const [isMobileConnectModalOpen, setIsMobileConnectModalOpen] = useState(false);
  const isDesktopApp = useSyncExternalStore(
    () => () => {},
    () => typeof window !== "undefined" && Boolean((window as unknown as { adegaFlowDesktop?: unknown }).adegaFlowDesktop),
    () => false
  );
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  const displayName =
    currentUser?.name || currentOrganization?.name || "Proprietário Administrador";
  const displayEmail =
    currentUser?.email || currentOrganization?.email || "admin@adegaflow.com.br";

  const roleLabel =
    currentUser?.role === "owner"
      ? "Proprietário / Admin"
      : currentUser?.role === "manager"
      ? "Gerente"
      : "Operador de Caixa";

  return (
    <header className="min-h-16 border-b border-zinc-800/80 bg-[#0a0c0f]/90 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-30 gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="lg:hidden p-2 rounded-lg border border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:text-amber-400"
          aria-label="Abrir Menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          {title && (
            <h1 className="text-base sm:text-xl font-bold tracking-tight text-white truncate">
              {title}
            </h1>
          )}
          {subtitle && (
            <p className="text-xs text-zinc-400 truncate hidden sm:block">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        {actions}

        {/* Status do Caixa Físico */}
        <Link
          href="/financeiro"
          className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${
            openCashSession
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
              : "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
          }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          <span>
            {openCashSession
              ? `Caixa Aberto: ${formatCurrencyBRL(openCashSession.expected_cash_balance)}`
              : "Caixa Fechado"}
          </span>
        </Link>

        {/* Botão Rápido PDV */}
        <Link href="/caixa" className="hidden sm:inline-flex">
          <Button size="sm" variant="gold" className="font-bold">
            <ShoppingCart className="h-3.5 w-3.5" /> Abrir PDV
          </Button>
        </Link>

        {/* Atalho Estoque Remoto */}
        <Link
          href="/estoque-remoto"
          className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-zinc-800 bg-zinc-900/70 hover:border-amber-500/30 text-zinc-300 text-xs transition-colors"
          title="Consultar estoque em tempo real pelo celular ou terminal"
        >
          <Smartphone className="h-3.5 w-3.5 text-amber-400" />
          <span>Estoque Remoto</span>
        </Link>

        {/* Botão Conectar Celular / QR Code */}
        <button
          type="button"
          onClick={() => setIsMobileConnectModalOpen(true)}
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-medium transition-colors"
          title="Conectar smartphone via QR Code para acesso remoto ao estoque e financeiro"
        >
          <Smartphone className="h-3.5 w-3.5 text-amber-400" />
          <span>Conectar Celular</span>
        </button>

        {/* Sincronização em Tempo Real Badge */}
        <Link
          href="/integracao-caixa"
          className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-zinc-800 bg-zinc-900/70 hover:border-amber-500/30 text-zinc-300 text-xs transition-colors"
        >
          <Radio
            className={`h-3.5 w-3.5 ${
              isRealtimeConnected ? "text-emerald-400 animate-pulse" : "text-amber-400"
            }`}
          />
          <span>{isRealtimeConnected ? "Tempo Real Ativo" : "Sincronizando..."}</span>
        </Link>

        {/* Indicador Desktop / Rede Local */}
        {isDesktopApp && (
          <button
            onClick={() => setIsDesktopModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-medium transition-colors"
            title="Ver IPs de Rede e Configuração Multi-computador"
          >
            <Monitor className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden md:inline">Rede Desktop</span>
          </button>
        )}

        {/* User Profile & Operator Switcher Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex items-center gap-2 p-1 rounded-lg hover:bg-zinc-800/50 transition-colors border border-transparent hover:border-zinc-800 text-left"
          >
            <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-amber-600 to-amber-400 flex items-center justify-center text-black font-semibold text-xs shadow-inner">
              <User className="h-4 w-4" />
            </div>
            <div className="hidden lg:block text-left">
              <p className="text-xs font-semibold text-zinc-100 truncate max-w-[130px]">
                {displayName}
              </p>
              <p className="text-[10px] text-amber-400/90 font-medium">{roleLabel}</p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-zinc-500 hidden lg:block" />
          </button>

          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-xl border border-zinc-800 bg-[#101216] p-2 shadow-2xl z-50 text-xs space-y-1">
              <div className="px-3 py-2 border-b border-zinc-800/80">
                <p className="font-semibold text-white truncate">{displayName}</p>
                <p className="text-[11px] text-zinc-400 truncate">{displayEmail}</p>
                <div className="flex items-center gap-1 mt-1 text-[10px] text-amber-400 font-medium">
                  <Building className="h-3 w-3" />
                  <span className="truncate">{currentOrganization?.name}</span>
                </div>
              </div>

              {users.length > 1 && (
                <div className="py-1 border-b border-zinc-800/80">
                  <p className="px-3 py-1 text-[10px] uppercase tracking-wider font-bold text-zinc-500">
                    Trocar Operador em Turno
                  </p>
                  {users
                    .filter((u) => u.active)
                    .map((u) => {
                      const isCurrent = u.id === currentUser?.id;
                      return (
                        <button
                          key={u.id}
                          onClick={() => {
                            switchActiveOperator(u.id);
                            setIsDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-left transition-colors ${
                            isCurrent
                              ? "bg-amber-500/10 text-amber-300 font-semibold"
                              : "text-zinc-300 hover:bg-zinc-800"
                          }`}
                        >
                          <div className="truncate">
                            <span className="block truncate">{u.name}</span>
                            <span className="text-[10px] text-zinc-500 uppercase">{u.role}</span>
                          </div>
                          {isCurrent && <Check className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                        </button>
                      );
                    })}
                </div>
              )}

              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-400 hover:bg-rose-500/10 transition-colors font-medium"
              >
                <LogOut className="h-3.5 w-3.5" /> Sair da Conta
              </button>
            </div>
          )}
        </div>
      </div>

      {isDesktopApp && (
        <DesktopNetworkModal
          isOpen={isDesktopModalOpen}
          onClose={() => setIsDesktopModalOpen(false)}
        />
      )}

      <DeviceConnectModal
        isOpen={isMobileConnectModalOpen}
        onClose={() => setIsMobileConnectModalOpen(false)}
      />
    </header>
  );
}
