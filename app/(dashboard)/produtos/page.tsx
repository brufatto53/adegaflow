"use client";

import { useState, useMemo } from "react";
import { Header } from "@/components/layout/header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { useTenant } from "@/components/tenant/tenant-provider";
import {
  formatCurrencyBRL,
  formatDateBR,
  calculateGrossMarginPercent,
  roundCurrency,
} from "@/lib/utils";
import {
  Package,
  Plus,
  Search,
  Edit3,
  Power,
  Barcode,
  Tag,
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  FileSpreadsheet,
} from "lucide-react";
import { Product, ProductUnit } from "@/types/database";
import { ProductBatchModal } from "@/components/products/product-batch-modal";

const UNITS: Array<{ value: ProductUnit; label: string }> = [
  { value: "UN", label: "UN (Unidade)" },
  { value: "LT", label: "LT (Lata)" },
  { value: "GF", label: "GF (Garrafa)" },
  { value: "FD", label: "FD (Fardo)" },
  { value: "CX", label: "CX (Caixa)" },
  { value: "PCT", label: "PCT (Pacote)" },
  { value: "L", label: "L (Litro)" },
  { value: "ML", label: "ML (Mililitro)" },
  { value: "KG", label: "KG (Quilo)" },
];

export default function ProdutosPage() {
  const {
    currentOrganization,
    products,
    categories,
    suppliers,
    addProduct,
    updateProduct,
    toggleProductStatus,
    addCategory,
  } = useTenant();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive" | "low_stock">(
    "all"
  );

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Modal de Produto (Criar / Editar)
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [name, setName] = useState("");
  const [internalCode, setInternalCode] = useState("");
  const [barcode, setBarcode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [brand, setBrand] = useState("");
  const [unit, setUnit] = useState<ProductUnit>("UN");
  const [costPrice, setCostPrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [stockQuantity, setStockQuantity] = useState("0");
  const [minStock, setMinStock] = useState(
    String(currentOrganization?.default_min_stock || 5)
  );
  const [supplierId, setSupplierId] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [stockAdjustmentReason, setStockAdjustmentReason] = useState("");

  // Modal Rápido de Nova Categoria
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  const openCreateModal = () => {
    setEditingProduct(null);
    setName("");
    setInternalCode(`BEB-${String(products.length + 1).padStart(4, "0")}`);
    setBarcode("");
    setCategoryId(categories[0]?.id || "");
    setBrand("");
    setUnit("UN");
    setCostPrice("");
    setSalePrice("");
    setStockQuantity("0");
    setMinStock(String(currentOrganization?.default_min_stock || 5));
    setSupplierId("");
    setExpiryDate("");
    setStockAdjustmentReason("");
    setIsProductModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setName(product.name);
    setInternalCode(product.internal_code);
    setBarcode(product.barcode || "");
    setCategoryId(product.category_id);
    setBrand(product.brand);
    setUnit(product.unit);
    setCostPrice(String(product.cost_price));
    setSalePrice(String(product.sale_price));
    setStockQuantity(String(product.stock_quantity));
    setMinStock(String(product.min_stock));
    setSupplierId(product.supplier_id || "");
    setExpiryDate(product.expiry_date || "");
    setStockAdjustmentReason("");
    setIsProductModalOpen(true);
  };

  const liveMargin = useMemo(() => {
    const c = Number(costPrice.replace(",", ".")) || 0;
    const s = Number(salePrice.replace(",", ".")) || 0;
    return {
      marginPercent: calculateGrossMarginPercent(c, s),
      unitProfit: roundCurrency(s - c),
    };
  }, [costPrice, salePrice]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter !== "all" && p.category_id !== categoryFilter) return false;
      if (statusFilter === "active" && !p.active) return false;
      if (statusFilter === "inactive" && p.active) return false;
      if (statusFilter === "low_stock" && p.stock_quantity > p.min_stock) return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.internal_code.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, statusFilter, search]);

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    try {
      const parsedCost = Number(costPrice.replace(",", ".")) || 0;
      const parsedSale = Number(salePrice.replace(",", ".")) || 0;
      const parsedStock = Math.floor(Number(stockQuantity) || 0);
      const parsedMin = Math.floor(Number(minStock) || 0);

      if (editingProduct) {
        updateProduct(editingProduct.id, {
          name,
          internal_code: internalCode,
          barcode: barcode.trim() || null,
          category_id: categoryId,
          brand,
          unit,
          cost_price: parsedCost,
          sale_price: parsedSale,
          stock_quantity: parsedStock,
          min_stock: parsedMin,
          supplier_id: supplierId || null,
          expiry_date: expiryDate || null,
          stock_adjustment_reason:
            parsedStock !== editingProduct.stock_quantity
              ? stockAdjustmentReason || "Ajuste manual via edição de produto"
              : undefined,
        });
        setFeedback({
          type: "success",
          text: `Produto "${name}" atualizado com sucesso!`,
        });
      } else {
        addProduct({
          name,
          internal_code: internalCode,
          barcode: barcode.trim() || null,
          category_id: categoryId || categories[0]?.id || "cat-default",
          brand,
          unit,
          cost_price: parsedCost,
          sale_price: parsedSale,
          stock_quantity: parsedStock,
          min_stock: parsedMin,
          supplier_id: supplierId || null,
          expiry_date: expiryDate || null,
          active: true,
        });
        setFeedback({
          type: "success",
          text: `Produto "${name}" cadastrado com sucesso!`,
        });
      }
      setIsProductModalOpen(false);
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao salvar produto.",
      });
    }
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      const created = addCategory({ name: newCategoryName.trim() });
      setCategoryId(created.id);
      setNewCategoryName("");
      setIsCatModalOpen(false);
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao criar categoria.",
      });
    }
  };

  return (
    <>
      <Header
        title="Cadastro e Controle de Produtos"
        subtitle="Gerencie catálogo, preços, margem bruta, código de barras e estoque mínimo"
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsBatchModalOpen(true)}
              className="border-amber-500/40 text-amber-300 hover:bg-amber-500/10 shadow-sm"
            >
              <FileSpreadsheet className="h-4 w-4 text-amber-400 mr-1.5" /> Cadastrar em Massa
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setIsCatModalOpen(true)}
            >
              <FolderPlus className="h-3.5 w-3.5 mr-1.5" /> Nova Categoria
            </Button>
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4 mr-1.5" /> Cadastrar Produto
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

        {/* Filtros e Pesquisa por Nome / Código / Scanner */}
        <Card className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, marca, código interno ou bipar código de barras..."
                className="pl-9"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-zinc-100"
              >
                <option value="all">Todas as Categorias ({categories.length})</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "all" | "active" | "inactive" | "low_stock")
                }
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-zinc-100"
              >
                <option value="all">Todos os Status ({products.length})</option>
                <option value="active">Somente Ativos</option>
                <option value="inactive">Inativos / Desativados</option>
                <option value="low_stock">Com Estoque Baixo / Zerado</option>
              </select>
            </div>
          </div>
        </Card>

        {/* Tabela de Produtos */}
        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Nenhum produto cadastrado ou encontrado"
            description="Cadastre suas bebidas, cervejas, destilados, gelo e conveniências com código de barras e cálculo automático de margem bruta."
            actionLabel="Cadastrar Primeiro Produto"
            onAction={openCreateModal}
          />
        ) : (
          <Card className="overflow-hidden p-0">
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400 uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4">Código / EAN</th>
                    <th className="py-3 px-4">Produto & Marca</th>
                    <th className="py-3 px-4">Categoria / Fornecedor</th>
                    <th className="py-3 px-4">Custo</th>
                    <th className="py-3 px-4">Venda</th>
                    <th className="py-3 px-4">Margem Bruta</th>
                    <th className="py-3 px-4">Estoque Atual</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {filteredProducts.map((product) => {
                    const isOut = product.stock_quantity <= 0;
                    const isLow =
                      product.stock_quantity > 0 &&
                      product.stock_quantity <= product.min_stock;

                    return (
                      <tr
                        key={product.id}
                        className={`hover:bg-zinc-900/40 transition-colors ${
                          !product.active ? "opacity-50" : ""
                        }`}
                      >
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-amber-400 block">
                            {product.internal_code}
                          </span>
                          {product.barcode && (
                            <span className="font-mono text-[10px] text-zinc-500 flex items-center gap-1 mt-0.5">
                              <Barcode className="h-3 w-3" /> {product.barcode}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-white">{product.name}</p>
                          <p className="text-[11px] text-zinc-400">
                            Marca: {product.brand} • Unid: {product.unit} • Cad:{" "}
                            {formatDateBR(product.created_at)}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant="outline">{product.category_name}</Badge>
                          {product.supplier_name && (
                            <span className="block text-[10px] text-zinc-500 mt-1">
                              Forn: {product.supplier_name}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-zinc-300">
                          {formatCurrencyBRL(product.cost_price)}
                        </td>
                        <td className="py-3 px-4 font-bold text-white">
                          {formatCurrencyBRL(product.sale_price)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-emerald-400">
                            {product.estimated_margin_percent.toFixed(1)}%
                          </span>
                          <span className="block text-[10px] text-zinc-400">
                            +{formatCurrencyBRL(product.sale_price - product.cost_price)}/un
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={isOut ? "danger" : isLow ? "warning" : "success"}
                          >
                            {product.stock_quantity} {product.unit}
                          </Badge>
                          <span className="block text-[10px] text-zinc-500 mt-0.5">
                            Mín: {product.min_stock} {product.unit}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant={product.active ? "success" : "default"}>
                            {product.active ? "Ativo" : "Inativo"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(product)}
                              title="Editar produto"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => toggleProductStatus(product.id)}
                              title={product.active ? "Desativar" : "Reativar"}
                            >
                              <Power
                                className={`h-3.5 w-3.5 ${
                                  product.active ? "text-amber-400" : "text-zinc-500"
                                }`}
                              />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </main>

      {/* Modal de Cadastro / Edição de Produto */}
      <Modal
        isOpen={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        title={editingProduct ? `Editar Produto: ${editingProduct.name}` : "Cadastrar Novo Produto"}
        description="Preencha os dados comerciais, código de barras e parâmetros de estoque."
        className="max-w-2xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label className="font-semibold text-zinc-300 block mb-1">
                Nome do Produto *
              </label>
              <Input
                required
                placeholder="Ex: Cerveja Heineken Long Neck 330ml"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="sm:col-span-4">
              <label className="font-semibold text-zinc-300 block mb-1">Marca</label>
              <Input
                placeholder="Ex: Heineken"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Código Interno *
              </label>
              <Input
                required
                placeholder="Ex: BEB-0001"
                value={internalCode}
                onChange={(e) => setInternalCode(e.target.value)}
              />
            </div>

            <div>
              <label className="font-semibold text-zinc-300 block mb-1 flex items-center gap-1">
                <Barcode className="h-3.5 w-3.5 text-amber-400" /> Código de Barras (EAN)
              </label>
              <Input
                placeholder="Bipe com o leitor USB..."
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
              />
            </div>

            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Unidade de Medida *
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as ProductUnit)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-white"
              >
                {UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-zinc-300 block mb-1">Categoria *</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-white"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Fornecedor Padrão
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs text-white"
              >
                <option value="">Sem fornecedor vinculado</option>
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Preços e Margem Calculada Automaticamente */}
          <div className="p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Preço de Custo (R$) *
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
              />
            </div>

            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Preço de Venda (R$) *
              </label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
              />
            </div>

            <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-center">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400 block">
                Margem Bruta Estimada
              </span>
              <span className="text-base font-extrabold text-emerald-400">
                {liveMargin.marginPercent.toFixed(1)}%
              </span>
              <span className="block text-[10px] text-amber-400 font-medium">
                Lucro: {formatCurrencyBRL(liveMargin.unitProfit)} / un
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                {editingProduct ? "Saldo em Estoque Atual" : "Saldo Inicial em Estoque"} *
              </label>
              <Input
                type="number"
                step="1"
                required
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
              />
            </div>

            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Estoque Mínimo (Alerta) *
              </label>
              <Input
                type="number"
                step="1"
                min="0"
                required
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
              />
            </div>

            <div>
              <label className="font-semibold text-zinc-300 block mb-1">
                Validade do Lote (Opcional)
              </label>
              <Input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </div>
          </div>

          {editingProduct && Number(stockQuantity) !== editingProduct.stock_quantity && (
            <div>
              <label className="font-semibold text-amber-400 block mb-1">
                Motivo do Ajuste de Estoque ({editingProduct.stock_quantity} → {stockQuantity}) *
              </label>
              <Input
                required
                placeholder="Informe a justificativa para registro no histórico de movimentações..."
                value={stockAdjustmentReason}
                onChange={(e) => setStockAdjustmentReason(e.target.value)}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsProductModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit">
              {editingProduct ? "Salvar Alterações" : "Cadastrar Produto"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Rápido de Nova Categoria */}
      <Modal
        isOpen={isCatModalOpen}
        onClose={() => setIsCatModalOpen(false)}
        title="Criar Nova Categoria de Produtos"
        description="Adicione categorias personalizadas para organizar o catálogo da sua adega."
      >
        <form onSubmit={handleCreateCategory} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">
              Nome da Categoria *
            </label>
            <div className="relative">
              <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
              <Input
                required
                placeholder="Ex: Chopp & Barris, Combos, Importados..."
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsCatModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit">Salvar Categoria</Button>
          </div>
        </form>
      </Modal>

      {/* Modal de Cadastro em Massa (Planilha CSV + Grid Rápido USB) */}
      <ProductBatchModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        onSuccess={(msg) => {
          setFeedback({ type: "success", text: msg });
        }}
      />
    </>
  );
}
