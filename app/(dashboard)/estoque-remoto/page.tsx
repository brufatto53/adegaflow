"use client";

import { useState, useMemo, useEffect } from "react";
import { Header } from "@/components/layout/header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useTenant } from "@/components/tenant/tenant-provider";
import {
  formatCurrencyBRL,
  formatDateTimeBR,
  calculateSuggestedReplenishment,
} from "@/lib/utils";
import {
  Boxes,
  Search,
  RefreshCw,
  AlertTriangle,
  Flame,
  Clock,
  History,
  Smartphone,
  Copy,
  Check,
  ArrowDownCircle,
  ArrowUpCircle,
} from "lucide-react";
import { Product } from "@/types/database";

export default function EstoqueRemotoPage() {
  const {
    currentOrganization,
    products,
    categories,
    stockMovements,
    isRealtimeConnected,
    lastRealtimeSyncAt,
    syncFromServerNow,
  } = useTenant();

  // Estados de busca e filtros
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "NORMAL" | "LOW" | "OUT_OF_STOCK">("ALL");

  // Estado de sincronização
  const [isManualSyncing, setIsManualSyncing] = useState(false);

  // Modal de Histórico de Movimentações do Produto
  const [selectedProductForHistory, setSelectedProductForHistory] = useState<Product | null>(null);

  // Modal de Compartilhamento / Acesso Mobile
  const [isMobileAccessModalOpen, setIsMobileAccessModalOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Polling rápido em segundo plano a cada 2.5 segundos para garantir atualização instantânea (< 2s)
  useEffect(() => {
    const timer = setInterval(() => {
      void syncFromServerNow();
    }, 2500);

    return () => clearInterval(timer);
  }, [syncFromServerNow]);

  const handleManualSync = async () => {
    setIsManualSyncing(true);
    await syncFromServerNow();
    setTimeout(() => setIsManualSyncing(false), 500);
  };

  const displaySyncTime = lastRealtimeSyncAt
    ? new Date(lastRealtimeSyncAt).toLocaleTimeString("pt-BR")
    : "Agora";

  // Resumo do catálogo ativo
  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const stats = useMemo(() => {
    let normalCount = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const p of activeProducts) {
      if (p.stock_quantity <= 0) {
        outCount++;
      } else if (p.stock_quantity <= p.min_stock) {
        lowCount++;
      } else {
        normalCount++;
      }
    }

    return {
      total: activeProducts.length,
      normal: normalCount,
      low: lowCount,
      out: outCount,
    };
  }, [activeProducts]);

  // Filtragem dos produtos
  const filteredProducts = useMemo(() => {
    return activeProducts.filter((p) => {
      // Filtro de status
      if (statusFilter === "NORMAL" && (p.stock_quantity <= p.min_stock || p.stock_quantity <= 0)) {
        return false;
      }
      if (
        statusFilter === "LOW" &&
        (p.stock_quantity <= 0 || p.stock_quantity > p.min_stock)
      ) {
        return false;
      }
      if (statusFilter === "OUT_OF_STOCK" && p.stock_quantity > 0) {
        return false;
      }

      // Filtro de categoria
      if (selectedCategory !== "all" && p.category_id !== selectedCategory) {
        return false;
      }

      // Busca por texto
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.internal_code.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        p.brand.toLowerCase().includes(q) ||
        p.category_name.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, statusFilter, selectedCategory, search]);

  // Movimentações do produto selecionado
  const productMovements = useMemo(() => {
    if (!selectedProductForHistory) return [];
    return stockMovements
      .filter((m) => m.product_id === selectedProductForHistory.id)
      .slice(0, 20); // Últimas 20 movimentações
  }, [selectedProductForHistory, stockMovements]);

  const accessUrl = typeof window !== "undefined" ? `${window.location.origin}/estoque-remoto` : "";

  const handleCopyUrl = () => {
    if (!accessUrl) return;
    navigator.clipboard.writeText(accessUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <>
      <Header
        title="Painel de Estoque Remoto"
        subtitle="Acesso em tempo real pelo celular ou outro computador • Atualização automática contínua"
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline-gold"
              onClick={() => setIsMobileAccessModalOpen(true)}
              className="text-xs"
            >
              <Smartphone className="h-4 w-4 mr-1.5" /> Acessar no Celular
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleManualSync}
              disabled={isManualSyncing}
              className="text-xs"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 mr-1.5 ${isManualSyncing ? "animate-spin text-amber-400" : ""}`}
              />
              Atualizar Agora
            </Button>
          </div>
        }
      />

      <main className="p-3 sm:p-6 lg:p-8 space-y-5 max-w-7xl mx-auto pb-16">
        {/* Banner de Sincronização em Tempo Real */}
        <div className={`p-3 sm:p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
          isRealtimeConnected !== false
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
            : "border-amber-500/30 bg-amber-500/10 text-amber-300"
        }`}>
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-3 w-3">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                isRealtimeConnected !== false ? "bg-emerald-400" : "bg-amber-400"
              }`}></span>
              <span className={`relative inline-flex rounded-full h-3 w-3 ${
                isRealtimeConnected !== false ? "bg-emerald-500" : "bg-amber-500"
              }`}></span>
            </span>
            <span className="font-semibold">
              {isRealtimeConnected !== false ? "Conectado ao Banco Central" : "Sincronização Ativa"} ({currentOrganization?.name || "AdegaFlow"}) — Sincronizando a cada 2.5s
            </span>
          </div>

          <div className="flex items-center gap-4 text-emerald-200/80 font-mono text-[11px]">
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
              Última sincronização: <strong>{displaySyncTime}</strong>
            </span>
          </div>
        </div>

        {/* Métricas Rápidas (Cards Mobile-First) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`p-4 rounded-xl border text-left transition-all ${
              statusFilter === "ALL"
                ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50"
                : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700"
            }`}
          >
            <span className="text-[11px] uppercase tracking-wider text-zinc-400 block font-semibold">
              Total de Produtos
            </span>
            <div className="text-2xl font-black text-white mt-1">{stats.total}</div>
            <span className="text-[10px] text-zinc-500 mt-1 block">Catálogo cadastrado</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("NORMAL")}
            className={`p-4 rounded-xl border text-left transition-all ${
              statusFilter === "NORMAL"
                ? "border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/50"
                : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700"
            }`}
          >
            <span className="text-[11px] uppercase tracking-wider text-emerald-400 block font-semibold">
              Estoque Normal
            </span>
            <div className="text-2xl font-black text-emerald-400 mt-1">{stats.normal}</div>
            <span className="text-[10px] text-emerald-400/70 mt-1 block">Saldo saudável</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("LOW")}
            className={`p-4 rounded-xl border text-left transition-all ${
              statusFilter === "LOW"
                ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50"
                : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700"
            }`}
          >
            <span className="text-[11px] uppercase tracking-wider text-amber-400 block font-semibold flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" /> Estoque Baixo
            </span>
            <div className="text-2xl font-black text-amber-400 mt-1">{stats.low}</div>
            <span className="text-[10px] text-amber-400/70 mt-1 block">Abaixo do mínimo</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("OUT_OF_STOCK")}
            className={`p-4 rounded-xl border text-left transition-all ${
              statusFilter === "OUT_OF_STOCK"
                ? "border-rose-500 bg-rose-500/15 ring-1 ring-rose-500/50"
                : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700"
            }`}
          >
            <span className="text-[11px] uppercase tracking-wider text-rose-400 block font-semibold flex items-center gap-1">
              <Flame className="h-3 w-3" /> Esgotados
            </span>
            <div className="text-2xl font-black text-rose-400 mt-1">{stats.out}</div>
            <span className="text-[10px] text-rose-400/70 mt-1 block">Saldo zerado</span>
          </button>
        </div>

        {/* Filtros e Busca Rápida */}
        <Card className="p-4 border-zinc-800 bg-zinc-900/50 space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por nome do produto, código de barras EAN, código interno ou marca..."
              className="pl-10 h-10 text-sm bg-zinc-950 border-zinc-800 focus:border-amber-400"
            />
          </div>

          {/* Categorias Pills com Scroll Horizontal */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 text-xs">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`px-3 py-1 rounded-full font-semibold whitespace-nowrap transition-colors ${
                selectedCategory === "all"
                  ? "bg-amber-500 text-black"
                  : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
              }`}
            >
              Todas as Categorias ({activeProducts.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1 rounded-full font-semibold whitespace-nowrap transition-colors ${
                  selectedCategory === cat.id
                    ? "bg-amber-500 text-black"
                    : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </Card>

        {/* Lista de Produtos (Mobile Cards + Desktop Table) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>
              Exibindo <strong>{filteredProducts.length}</strong> produto(s) correspondente(s)
            </span>
            {statusFilter !== "ALL" && (
              <button
                onClick={() => setStatusFilter("ALL")}
                className="text-amber-400 hover:underline"
              >
                Limpar Filtro de Status
              </button>
            )}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="p-12 text-center border border-zinc-800 rounded-xl bg-zinc-900/40 text-zinc-500 space-y-2">
              <Boxes className="h-10 w-10 text-zinc-700 mx-auto" />
              <p className="text-sm font-semibold text-zinc-300">
                Nenhum produto encontrado para estes filtros
              </p>
              <p className="text-xs">
                Tente ajustar os termos da busca ou mudar a categoria selecionada.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredProducts.map((prod) => {
                const isOutOfStock = prod.stock_quantity <= 0;
                const isLow = prod.stock_quantity > 0 && prod.stock_quantity <= prod.min_stock;
                const replenishment = calculateSuggestedReplenishment(
                  prod.stock_quantity,
                  prod.min_stock
                );

                return (
                  <div
                    key={prod.id}
                    className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                      isOutOfStock
                        ? "border-rose-900/50 bg-rose-950/15"
                        : isLow
                        ? "border-amber-500/40 bg-amber-500/5"
                        : "border-zinc-800 bg-zinc-900/70"
                    }`}
                  >
                    <div>
                      {/* Topo do Card */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-1.5 py-0.5 rounded border border-zinc-800">
                            {prod.internal_code}
                          </span>
                          {prod.barcode && (
                            <span className="ml-1 text-[10px] font-mono text-zinc-500">
                              EAN: {prod.barcode}
                            </span>
                          )}
                        </div>

                        <Badge
                          variant={isOutOfStock ? "danger" : isLow ? "warning" : "success"}
                          className="text-[10px] font-bold"
                        >
                          {isOutOfStock
                            ? "SEM ESTOQUE"
                            : isLow
                            ? "ESTOQUE BAIXO"
                            : "NORMAL"}
                        </Badge>
                      </div>

                      {/* Nome do Produto */}
                      <h3 className="font-bold text-white text-sm line-clamp-2 leading-snug">
                        {prod.name}
                      </h3>

                      <div className="text-[11px] text-zinc-400 mt-1 flex items-center gap-2">
                        <span>{prod.category_name}</span>
                        <span>•</span>
                        <span>Marca: {prod.brand}</span>
                      </div>
                    </div>

                    {/* Bloco de Saldo e Preço */}
                    <div className="mt-4 pt-3 border-t border-zinc-800/80 space-y-2.5">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <span className="text-[10px] text-zinc-500 block">Preço de Venda</span>
                          <span className="text-base font-extrabold text-amber-400">
                            {formatCurrencyBRL(prod.sale_price)}
                          </span>
                        </div>

                        <div className="text-right">
                          <span className="text-[10px] text-zinc-500 block">Saldo em Estoque</span>
                          <div
                            className={`text-xl font-black ${
                              isOutOfStock
                                ? "text-rose-400"
                                : isLow
                                ? "text-amber-400"
                                : "text-emerald-400"
                            }`}
                          >
                            {prod.stock_quantity}{" "}
                            <span className="text-xs font-normal text-zinc-400">
                              {prod.unit}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Informação de Reposição e Mínimo */}
                      <div className="flex items-center justify-between text-[11px] bg-zinc-950/80 p-2 rounded-lg border border-zinc-800">
                        <span className="text-zinc-400">
                          Mínimo: <strong>{prod.min_stock} {prod.unit}</strong>
                        </span>

                        {(isOutOfStock || isLow) && (
                          <span className="text-amber-300 font-semibold flex items-center gap-1">
                            Repor: <strong>+{replenishment} {prod.unit}</strong>
                          </span>
                        )}
                      </div>

                      {/* Botão de Histórico */}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setSelectedProductForHistory(prod)}
                        className="w-full text-xs h-8 font-medium text-zinc-300 hover:text-white"
                      >
                        <History className="h-3.5 w-3.5 mr-1.5 text-amber-400" />
                        Ver Histórico de Movimentações
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* ======================================================================== */}
      {/* MODAL 1: HISTÓRICO DE MOVIMENTAÇÕES DO PRODUTO */}
      {/* ======================================================================== */}
      <Modal
        isOpen={Boolean(selectedProductForHistory)}
        onClose={() => setSelectedProductForHistory(null)}
        title={selectedProductForHistory ? `Movimentações — ${selectedProductForHistory.name}` : "Histórico"}
        description="Histórico recente de entradas, vendas no PDV, ajustes e perdas deste produto."
        maxWidth="max-w-2xl"
      >
        {selectedProductForHistory && (
          <div className="space-y-4">
            {/* Resumo do Produto no Topo do Modal */}
            <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-900/60 flex items-center justify-between text-xs">
              <div>
                <span className="text-zinc-400 block font-mono text-[11px]">
                  Código: {selectedProductForHistory.internal_code}
                  {selectedProductForHistory.barcode ? ` | EAN: ${selectedProductForHistory.barcode}` : ""}
                </span>
                <span className="font-bold text-white text-sm">
                  {selectedProductForHistory.name}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-zinc-400 block">Saldo Atual</span>
                <span className="text-base font-extrabold text-amber-400">
                  {selectedProductForHistory.stock_quantity} {selectedProductForHistory.unit}
                </span>
              </div>
            </div>

            {/* Lista de Movimentações */}
            <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
              {productMovements.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs">
                  Nenhuma movimentação registrada para este produto até o momento.
                </div>
              ) : (
                productMovements.map((mov) => {
                  const isPositive =
                    mov.type === "ENTRY" ||
                    mov.type === "CANCELLATION_RETURN" ||
                    (mov.type === "ADJUSTMENT" && mov.new_stock > mov.previous_stock);

                  return (
                    <div
                      key={mov.id}
                      className="p-3 rounded-xl border border-zinc-800/80 bg-zinc-950 flex items-center justify-between text-xs gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isPositive
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-rose-500/15 text-rose-400"
                          }`}
                        >
                          {isPositive ? (
                            <ArrowDownCircle className="h-4 w-4" />
                          ) : (
                            <ArrowUpCircle className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">
                            {mov.reason || mov.type}
                          </p>
                          <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                            {formatDateTimeBR(mov.created_at)} • Operador: {mov.user_name}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`font-mono font-bold text-sm ${
                            isPositive ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {isPositive ? `+${mov.quantity}` : `-${mov.quantity}`}
                        </span>
                        <span className="text-[10px] text-zinc-500 block font-mono">
                          {mov.previous_stock} → {mov.new_stock}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedProductForHistory(null)}
              >
                Fechar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ======================================================================== */}
      {/* MODAL 2: ACESSO NO CELULAR / OUTRO COMPUTADOR NA REDE */}
      {/* ======================================================================== */}
      <Modal
        isOpen={isMobileAccessModalOpen}
        onClose={() => setIsMobileAccessModalOpen(false)}
        title="Acessar Estoque no Celular ou Outro Computador"
        description="Consulte o catálogo e saldo de mercadorias em tempo real pelo seu smartphone conectado ao Wi-Fi da adega."
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 space-y-2">
            <span className="text-zinc-400 block font-semibold">
              Endereço de Acesso Direto:
            </span>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={accessUrl}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs font-mono text-amber-300 select-all focus:outline-none"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={handleCopyUrl}
                className="shrink-0"
              >
                {copiedUrl ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
            {copiedUrl && (
              <span className="text-[10px] text-emerald-400 block font-medium">
                Link copiado com sucesso!
              </span>
            )}
          </div>

          <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 text-zinc-300 space-y-2">
            <p className="font-bold text-amber-300">Como conectar seu celular:</p>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-300">
              <li>Conecte seu celular na mesma rede Wi-Fi deste computador.</li>
              <li>Abra o navegador do celular (Chrome, Safari, etc.).</li>
              <li>Digite o endereço acima ou compartilhe o link via WhatsApp.</li>
              <li>O estoque será sincronizado em tempo real sem precisar de login extra.</li>
            </ol>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsMobileAccessModalOpen(false)}
            >
              Fechar
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
