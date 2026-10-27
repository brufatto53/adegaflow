"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Header } from "@/components/layout/header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useTenant } from "@/components/tenant/tenant-provider";
import {
  formatCurrencyBRL,
  roundCurrency,
  calculateSuggestedReplenishment,
} from "@/lib/utils";
import {
  Boxes,
  ArrowDownCircle,
  ArrowUpCircle,
  Sliders,
  AlertTriangle,
  Flame,
  Search,
  CheckCircle2,
  AlertCircle,
  ArrowLeftRight,
} from "lucide-react";
import { LossSubtype, Product, StockMovementType } from "@/types/database";

export default function EstoquePage() {
  const {
    products,
    categories,
    suppliers,
    recordStockMovement,
    updateProduct,
  } = useTenant();

  const [activeTab, setActiveTab] = useState<"all" | "replenish">("all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Modal de Movimentação de Estoque (Entrada, Saída Manual, Ajuste, Perda/Avaria/Vencido)
  const [isMovModalOpen, setIsMovModalOpen] = useState(false);
  const [movType, setMovType] = useState<
    Exclude<StockMovementType, "SALE" | "CANCELLATION_RETURN">
  >("ENTRY");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [quantityInput, setQuantityInput] = useState("1");
  const [unitCostInput, setUnitCostInput] = useState("");
  const [supplierIdInput, setSupplierIdInput] = useState("");
  const [lossSubtype, setLossSubtype] = useState<LossSubtype>("AVARIA");
  const [reasonInput, setReasonInput] = useState("");

  // Modal de Configuração Rápida de Estoque Mínimo
  const [editingMinStockProduct, setEditingMinStockProduct] = useState<Product | null>(null);
  const [minStockVal, setMinStockVal] = useState("5");

  const inventorySummary = useMemo(() => {
    const activeProds = products.filter((p) => p.active);
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalSaleValue = 0;

    for (const p of activeProds) {
      const qty = Math.max(0, p.stock_quantity);
      totalUnits += qty;
      totalCostValue = roundCurrency(totalCostValue + p.cost_price * qty);
      totalSaleValue = roundCurrency(totalSaleValue + p.sale_price * qty);
    }

    const outOfStock = activeProds.filter((p) => p.stock_quantity <= 0);
    const lowStock = activeProds.filter(
      (p) => p.stock_quantity > 0 && p.stock_quantity <= p.min_stock
    );
    const needReplenishment = activeProds.filter((p) => p.stock_quantity <= p.min_stock);

    return {
      totalUnits,
      totalCostValue,
      totalSaleValue,
      outOfStockCount: outOfStock.length,
      lowStockCount: lowStock.length,
      needReplenishment,
    };
  }, [products]);

  const displayedProducts = useMemo(() => {
    const base =
      activeTab === "replenish"
        ? inventorySummary.needReplenishment
        : products.filter((p) => p.active);

    return base.filter((p) => {
      if (categoryFilter !== "all" && p.category_id !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.internal_code.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, activeTab, inventorySummary.needReplenishment, categoryFilter, search]);

  const openMovementModal = (
    type: Exclude<StockMovementType, "SALE" | "CANCELLATION_RETURN">,
    preselectedProduct?: Product
  ) => {
    const targetProd = preselectedProduct || products[0];
    setMovType(type);
    setSelectedProductId(targetProd?.id || "");
    setQuantityInput(type === "ADJUSTMENT" ? String(targetProd?.stock_quantity || 0) : "12");
    setUnitCostInput(targetProd ? String(targetProd.cost_price) : "");
    setSupplierIdInput(targetProd?.supplier_id || "");
    setLossSubtype("AVARIA");
    setReasonInput(
      type === "ENTRY"
        ? "Entrada de mercadoria / Nota Fiscal de fornecedor"
        : type === "ADJUSTMENT"
        ? "Contagem de inventário físico"
        : ""
    );
    setIsMovModalOpen(true);
  };

  const handleSubmitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    try {
      const res = recordStockMovement({
        product_id: selectedProductId,
        type: movType,
        quantity: Math.floor(Number(quantityInput)),
        unit_cost: unitCostInput ? Number(unitCostInput.replace(",", ".")) : undefined,
        supplier_id: supplierIdInput || null,
        reason: reasonInput,
        loss_subtype: movType === "LOSS" ? lossSubtype : null,
      });

      setFeedback({
        type: "success",
        text: `Movimentação registrada! Novo saldo de "${res.product.name}": ${res.product.stock_quantity} ${res.product.unit}.`,
      });
      setIsMovModalOpen(false);
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao registrar movimentação.",
      });
    }
  };

  const handleSaveMinStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMinStockProduct) return;
    try {
      updateProduct(editingMinStockProduct.id, {
        min_stock: Math.max(0, Math.floor(Number(minStockVal) || 0)),
      });
      setFeedback({
        type: "success",
        text: `Estoque mínimo de "${editingMinStockProduct.name}" atualizado para ${minStockVal} ${editingMinStockProduct.unit}.`,
      });
      setEditingMinStockProduct(null);
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao atualizar estoque mínimo.",
      });
    }
  };

  return (
    <>
      <Header
        title="Controle de Estoque & Reposição"
        subtitle="Entradas de mercadorias, baixas manuais, inventário, perdas/avarias e alertas de estoque mínimo"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="gold"
              onClick={() => openMovementModal("ENTRY")}
            >
              <ArrowDownCircle className="h-3.5 w-3.5" /> Entrada de Mercadoria
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openMovementModal("MANUAL_EXIT")}
            >
              <ArrowUpCircle className="h-3.5 w-3.5" /> Saída Manual
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openMovementModal("ADJUSTMENT")}
            >
              <Sliders className="h-3.5 w-3.5" /> Ajuste Inventário
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => openMovementModal("LOSS")}
            >
              <Flame className="h-3.5 w-3.5" /> Perda / Avaria
            </Button>
          </div>
        }
      />

      <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl">
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
              feedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button onClick={() => setFeedback(null)} className="text-zinc-400 hover:text-white">
              ✕
            </button>
          </div>
        )}

        {/* Indicadores do Estoque */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5">
            <span className="text-xs font-semibold uppercase text-zinc-400">
              Custo Total em Estoque
            </span>
            <p className="text-2xl font-extrabold text-white mt-2">
              {formatCurrencyBRL(inventorySummary.totalCostValue)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              {inventorySummary.totalUnits} unidades armazenadas
            </p>
          </Card>

          <Card className="p-5">
            <span className="text-xs font-semibold uppercase text-zinc-400">
              Valor Potencial de Venda
            </span>
            <p className="text-2xl font-extrabold text-amber-400 mt-2">
              {formatCurrencyBRL(inventorySummary.totalSaleValue)}
            </p>
            <p className="text-xs text-emerald-400 mt-1">
              Margem potencial:{" "}
              {formatCurrencyBRL(
                inventorySummary.totalSaleValue - inventorySummary.totalCostValue
              )}
            </p>
          </Card>

          <Card
            onClick={() => setActiveTab("replenish")}
            className="p-5 cursor-pointer border-amber-500/30 hover:border-amber-400"
          >
            <span className="text-xs font-semibold uppercase text-amber-300">
              Estoque Baixo (Atenção)
            </span>
            <p className="text-2xl font-extrabold text-amber-400 mt-2">
              {inventorySummary.lowStockCount} produtos
            </p>
            <p className="text-xs text-zinc-400 mt-1 underline">
              Atingiram o estoque mínimo
            </p>
          </Card>

          <Card
            onClick={() => setActiveTab("replenish")}
            className="p-5 cursor-pointer border-rose-500/30 hover:border-rose-400"
          >
            <span className="text-xs font-semibold uppercase text-rose-300">
              Sem Estoque (Esgotados)
            </span>
            <p className="text-2xl font-extrabold text-rose-400 mt-2">
              {inventorySummary.outOfStockCount} produtos
            </p>
            <p className="text-xs text-zinc-400 mt-1 underline">
              Reposição urgente necessária
            </p>
          </Card>
        </div>

        {/* Abas: Todos os Produtos vs Produtos que Precisam ser Repostos */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "all"
                  ? "bg-amber-500 text-black shadow-md"
                  : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
              }`}
            >
              Saldo Geral de Estoque ({products.filter((p) => p.active).length})
            </button>
            <button
              onClick={() => setActiveTab("replenish")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === "replenish"
                  ? "bg-rose-500 text-white shadow-md"
                  : "bg-zinc-900 text-rose-400 hover:bg-rose-500/10 border border-rose-500/30"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Precisam de Reposição ({inventorySummary.needReplenishment.length})
            </button>
          </div>

          <Link href="/movimentacoes">
            <Button variant="outline-gold" size="sm">
              <ArrowLeftRight className="h-3.5 w-3.5" /> Ver Histórico Auditável de Movimentações
            </Button>
          </Link>
        </div>

        {/* Busca e Filtro */}
        <Card className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-8 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar produto no estoque por nome, código interno ou código de barras..."
                className="pl-9"
              />
            </div>
            <div className="md:col-span-4">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-white"
              >
                <option value="all">Todas as Categorias</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Card>

        {/* Tabela de Controle de Estoque */}
        <Card className="overflow-hidden p-0">
          <CardHeader className="p-4 border-b border-zinc-800">
            <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
              <Boxes className="h-4 w-4 text-amber-400" />
              {activeTab === "replenish"
                ? "Lista de Reposição Obrigatória (Abaixo ou Igual ao Mínimo)"
                : "Posição Atual de Estoque por Produto"}
            </CardTitle>
            <CardDescription className="text-xs">
              Toda alteração de saldo gera automaticamente um registro auditável com usuário, data e motivo.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-0 overflow-x-auto">
            {displayedProducts.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-400">
                {activeTab === "replenish"
                  ? "Excelente! Nenhum produto está abaixo do estoque mínimo no momento."
                  : "Nenhum produto encontrado para este filtro."}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400 uppercase text-[10px]">
                    <th className="py-3 px-4">Código / EAN</th>
                    <th className="py-3 px-4">Nome do Produto</th>
                    <th className="py-3 px-4">Categoria / Fornecedor</th>
                    <th className="py-3 px-4">Quantidade Atual</th>
                    <th className="py-3 px-4">Estoque Mínimo</th>
                    <th className="py-3 px-4">Sugestão Reposição</th>
                    <th className="py-3 px-4">Situação</th>
                    <th className="py-3 px-4 text-right">Operações Rápidas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {displayedProducts.map((product) => {
                    const isZero = product.stock_quantity <= 0;
                    const isLow =
                      product.stock_quantity > 0 &&
                      product.stock_quantity <= product.min_stock;
                    const suggestedBuy = calculateSuggestedReplenishment(
                      product.stock_quantity,
                      product.min_stock
                    );

                    return (
                      <tr
                        key={product.id}
                        className={
                          isZero
                            ? "bg-rose-950/25 hover:bg-rose-950/35"
                            : isLow
                            ? "bg-amber-950/15 hover:bg-amber-950/25"
                            : "hover:bg-zinc-900/40"
                        }
                      >
                        <td className="py-3 px-4 font-mono">
                          <span className="font-bold text-amber-400 block">
                            {product.internal_code}
                          </span>
                          {product.barcode && (
                            <span className="text-[10px] text-zinc-500">
                              EAN: {product.barcode}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-white">{product.name}</p>
                          <p className="text-[11px] text-zinc-400">
                            Custo: {formatCurrencyBRL(product.cost_price)} | Venda:{" "}
                            {formatCurrencyBRL(product.sale_price)}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-zinc-200">{product.category_name}</span>
                          {product.supplier_name && (
                            <span className="block text-[10px] text-zinc-500">
                              Forn: {product.supplier_name}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-sm font-extrabold ${
                              isZero
                                ? "text-rose-400"
                                : isLow
                                ? "text-amber-400"
                                : "text-emerald-400"
                            }`}
                          >
                            {product.stock_quantity} {product.unit}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMinStockProduct(product);
                              setMinStockVal(String(product.min_stock));
                            }}
                            className="text-zinc-300 hover:text-amber-400 underline font-medium"
                          >
                            {product.min_stock} {product.unit} (Configurar)
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          {suggestedBuy > 0 ? (
                            <span className="font-extrabold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-md">
                              +{suggestedBuy} {product.unit}
                            </span>
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {isZero ? (
                            <Badge variant="danger">SEM ESTOQUE (ESGOTADO)</Badge>
                          ) : isLow ? (
                            <Badge variant="warning">ESTOQUE BAIXO</Badge>
                          ) : (
                            <Badge variant="success">Estoque Regular</Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="gold"
                              onClick={() => openMovementModal("ENTRY", product)}
                            >
                              + Repor
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openMovementModal("ADJUSTMENT", product)}
                            >
                              Inventário
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openMovementModal("LOSS", product)}
                              className="text-rose-400 hover:text-rose-300"
                            >
                              Perda
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Modal de Operação de Estoque */}
      <Modal
        isOpen={isMovModalOpen}
        onClose={() => setIsMovModalOpen(false)}
        title={
          movType === "ENTRY"
            ? "Entrada / Reposição de Mercadorias"
            : movType === "MANUAL_EXIT"
            ? "Saída Manual de Produtos"
            : movType === "ADJUSTMENT"
            ? "Ajuste de Inventário Contado"
            : "Registro de Perda, Avaria ou Produto Vencido"
        }
        description="Esta operação atualizará o saldo imediatamente e ficará gravada no histórico de auditoria."
      >
        <form onSubmit={handleSubmitMovement} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-zinc-300 block mb-1">
              Tipo de Movimentação
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: "ENTRY", label: "Entrada (+)" },
                  { id: "MANUAL_EXIT", label: "Saída (-)" },
                  { id: "ADJUSTMENT", label: "Inventário (=)" },
                  { id: "LOSS", label: "Perda / Avaria (-)" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMovType(t.id)}
                  className={`py-2 px-2 rounded-lg font-bold border text-[11px] ${
                    movType === t.id
                      ? "bg-amber-500 text-black border-amber-400"
                      : "bg-zinc-900 text-zinc-400 border-zinc-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="font-semibold text-zinc-300 block mb-1">Produto *</label>
            <select
              required
              value={selectedProductId}
              onChange={(e) => {
                const p = products.find((x) => x.id === e.target.value);
                setSelectedProductId(e.target.value);
                if (p) {
                  setUnitCostInput(String(p.cost_price));
                  setSupplierIdInput(p.supplier_id || "");
                  if (movType === "ADJUSTMENT") {
                    setQuantityInput(String(p.stock_quantity));
                  }
                }
              }}
              className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-white"
            >
              <option value="">Selecione um produto...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.internal_code}] {p.name} (Saldo atual: {p.stock_quantity} {p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                {movType === "ADJUSTMENT"
                  ? "Novo Saldo Físico Contado *"
                  : "Quantidade a Movimentar *"}
              </label>
              <Input
                type="number"
                step="1"
                min={movType === "ADJUSTMENT" ? "0" : "1"}
                required
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
              />
            </div>

            {movType === "ENTRY" && (
              <div>
                <label className="font-semibold text-zinc-300 block mb-1">
                  Custo Unitário de Aquisição (R$)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={unitCostInput}
                  onChange={(e) => setUnitCostInput(e.target.value)}
                />
              </div>
            )}

            {movType === "LOSS" && (
              <div>
                <label className="font-semibold text-zinc-300 block mb-1">
                  Classificação da Perda *
                </label>
                <select
                  value={lossSubtype}
                  onChange={(e) => setLossSubtype(e.target.value as LossSubtype)}
                  className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-white"
                >
                  <option value="AVARIA">Avaria / Garrafa ou Lata Danificada</option>
                  <option value="VENCIMENTO">Produto Vencido (Validade Expirada)</option>
                  <option value="QUEBRA">Quebra no Manuseio / Geladeira</option>
                  <option value="PERDA">Outras Perdas de Inventário</option>
                </select>
              </div>
            )}
          </div>

          {movType === "ENTRY" && (
            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Fornecedor da Entrada (Opcional)
              </label>
              <select
                value={supplierIdInput}
                onChange={(e) => setSupplierIdInput(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-white"
              >
                <option value="">Sem fornecedor específico</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="font-semibold text-zinc-300 block mb-1">
              Motivo / Justificativa Obrigatória *
            </label>
            <Input
              required
              placeholder="Ex: Nota fiscal nº 452, Garrafa quebrada na reposição, Contagem semanal..."
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsMovModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit">Confirmar Movimentação</Button>
          </div>
        </form>
      </Modal>

      {/* Modal de Estoque Mínimo Individual */}
      <Modal
        isOpen={Boolean(editingMinStockProduct)}
        onClose={() => setEditingMinStockProduct(null)}
        title={`Configurar Estoque Mínimo — ${editingMinStockProduct?.name || ""}`}
        description="Você receberá alertas automáticos quando o saldo atingir ou ficar abaixo deste limite."
      >
        <form onSubmit={handleSaveMinStock} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">
              Quantidade Mínima de Segurança ({editingMinStockProduct?.unit})
            </label>
            <Input
              type="number"
              step="1"
              min="0"
              required
              value={minStockVal}
              onChange={(e) => setMinStockVal(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditingMinStockProduct(null)}
            >
              Cancelar
            </Button>
            <Button type="submit">Salvar Limite</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
