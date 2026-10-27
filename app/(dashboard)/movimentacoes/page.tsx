"use client";

import { useState, useMemo } from "react";
import { Header } from "@/components/layout/header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { useTenant } from "@/components/tenant/tenant-provider";
import {
  formatCurrencyBRL,
  formatDateTimeBR,
  getLocalDateString,
  translateStockMovementType,
} from "@/lib/utils";
import { ArrowLeftRight, Search, Download } from "lucide-react";

export default function MovimentacoesPage() {
  const { stockMovements, products, categories } = useTenant();

  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const filteredMovements = useMemo(() => {
    return stockMovements.filter((m) => {
      if (productFilter !== "all" && m.product_id !== productFilter) return false;
      if (categoryFilter !== "all" && m.category_name !== categoryFilter) return false;
      if (typeFilter !== "all" && m.type !== typeFilter) return false;

      const movDate = getLocalDateString(new Date(m.created_at));
      if (startDate && movDate < startDate) return false;
      if (endDate && movDate > endDate) return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        m.product_name.toLowerCase().includes(q) ||
        m.product_code.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        m.user_name.toLowerCase().includes(q) ||
        (m.supplier_name && m.supplier_name.toLowerCase().includes(q))
      );
    });
  }, [stockMovements, productFilter, categoryFilter, typeFilter, startDate, endDate, search]);

  const handleExportCsv = () => {
    const headers = [
      "ID",
      "Data/Hora",
      "Codigo",
      "Produto",
      "Categoria",
      "Tipo",
      "Quantidade",
      "Saldo Anterior",
      "Novo Saldo",
      "Custo Unitario",
      "Custo Total",
      "Fornecedor",
      "Motivo",
      "Responsavel",
    ];
    const rows = filteredMovements.map((m) => [
      m.id,
      formatDateTimeBR(m.created_at),
      m.product_code,
      `"${m.product_name.replace(/"/g, '""')}"`,
      `"${m.category_name}"`,
      translateStockMovementType(m.type),
      m.quantity,
      m.previous_stock,
      m.new_stock,
      m.unit_cost.toFixed(2),
      m.total_cost.toFixed(2),
      `"${m.supplier_name || "-"}"`,
      `"${m.reason.replace(/"/g, '""')}"`,
      `"${m.user_name}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `movimentacoes-estoque-${getLocalDateString()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <>
      <Header
        title="Histórico Auditável de Movimentações"
        subtitle="Trilha completa de entradas, vendas, estornos, ajustes de inventário e perdas"
        actions={
          <Button
            size="sm"
            variant="outline-gold"
            onClick={handleExportCsv}
            disabled={filteredMovements.length === 0}
          >
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </Button>
        }
      />

      <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl">
        {/* Filtros Avançados */}
        <Card className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por produto, código, motivo ou operador..."
                className="pl-9"
              />
            </div>

            <div>
              <select
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-white"
              >
                <option value="all">Todos os Produtos</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-white"
              >
                <option value="all">Todas as Categorias</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-white"
              >
                <option value="all">Todos os Tipos</option>
                <option value="ENTRY">Entrada de Mercadoria</option>
                <option value="SALE">Baixa por Venda (PDV)</option>
                <option value="CANCELLATION_RETURN">Estorno de Venda</option>
                <option value="MANUAL_EXIT">Saída Manual</option>
                <option value="ADJUSTMENT">Ajuste de Inventário</option>
                <option value="LOSS">Perda / Avaria / Vencido</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/70 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Período:</span>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 text-xs w-36"
              />
              <span className="text-zinc-500">até</span>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-8 text-xs w-36"
              />
              {(startDate || endDate || productFilter !== "all" || typeFilter !== "all") && (
                <button
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                    setProductFilter("all");
                    setCategoryFilter("all");
                    setTypeFilter("all");
                    setSearch("");
                  }}
                  className="text-amber-400 hover:underline ml-2"
                >
                  Limpar filtros
                </button>
              )}
            </div>
            <span className="text-zinc-400">
              Exibindo <strong className="text-white">{filteredMovements.length}</strong>{" "}
              movimentação(ões)
            </span>
          </div>
        </Card>

        {filteredMovements.length === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="Nenhuma movimentação encontrada"
            description="Todas as entradas de fornecedores, vendas no PDV, estornos, baixas manuais e ajustes aparecem aqui automaticamente."
          />
        ) : (
          <Card className="overflow-hidden p-0">
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400 uppercase text-[10px]">
                    <th className="py-3 px-4">Data / Hora</th>
                    <th className="py-3 px-4">Produto</th>
                    <th className="py-3 px-4">Operação</th>
                    <th className="py-3 px-4">Qtd</th>
                    <th className="py-3 px-4">Saldo Ant. → Novo</th>
                    <th className="py-3 px-4">Custo Total</th>
                    <th className="py-3 px-4">Motivo / Justificativa</th>
                    <th className="py-3 px-4">Responsável</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {filteredMovements.map((mov) => {
                    const isPositive = mov.new_stock >= mov.previous_stock;
                    const badgeVariant =
                      mov.type === "ENTRY" || mov.type === "CANCELLATION_RETURN"
                        ? "success"
                        : mov.type === "LOSS"
                        ? "danger"
                        : mov.type === "SALE"
                        ? "gold"
                        : "warning";

                    return (
                      <tr key={mov.id} className="hover:bg-zinc-900/40">
                        <td className="py-3 px-4 text-zinc-300 whitespace-nowrap">
                          {formatDateTimeBR(mov.created_at)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-white block">{mov.product_name}</span>
                          <span className="text-[10px] font-mono text-zinc-500">
                            {mov.product_code} • {mov.category_name}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant={badgeVariant}>
                            {translateStockMovementType(mov.type)}
                            {mov.loss_subtype ? ` (${mov.loss_subtype})` : ""}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 font-bold">
                          <span className={isPositive ? "text-emerald-400" : "text-rose-400"}>
                            {isPositive ? `+${mov.quantity}` : `-${mov.quantity}`}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-300">
                          {mov.previous_stock} →{" "}
                          <strong className="text-white">{mov.new_stock}</strong>
                        </td>
                        <td className="py-3 px-4 text-zinc-300">
                          {formatCurrencyBRL(mov.total_cost)}
                        </td>
                        <td className="py-3 px-4 text-zinc-300 max-w-xs">
                          <p className="line-clamp-2">{mov.reason}</p>
                          {mov.supplier_name && (
                            <span className="text-[10px] text-amber-400 block">
                              Fornecedor: {mov.supplier_name}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-zinc-400">{mov.user_name}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </main>
    </>
  );
}
