"use client";

import React, { useState, useMemo } from "react";
import { useTenant } from "@/components/tenant/tenant-provider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrencyBRL, formatDateTimeBR } from "@/lib/utils";
import { Supplier, ProductCategory } from "@/types/database";
import {
  Truck,
  Tags,
  Plus,
  Edit3,
  Trash2,
  Phone,
  Mail,
  Building2,
  PackagePlus,
  History,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

export default function FornecedoresPage() {
  const {
    suppliers,
    categories,
    products,
    stockMovements,
    addSupplier,
    updateSupplier,
    deleteSupplier,
    addCategory,
    updateCategory,
    deleteCategory,
  } = useTenant();

  const [activeTab, setActiveTab] = useState<"suppliers" | "categories">("suppliers");

  // Estado Fornecedores
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState("");
  const [supContact, setSupContact] = useState("");
  const [supDocument, setSupDocument] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supCommercialInfo, setSupCommercialInfo] = useState("");
  const [supNotes, setSupNotes] = useState("");

  const [selectedSupplierHistory, setSelectedSupplierHistory] = useState<Supplier | null>(null);

  // Estado Categorias
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ProductCategory | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catColor, setCatColor] = useState("#f59e0b");

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  // Histórico de entradas por fornecedor
  const supplierEntriesMap = useMemo(() => {
    const map = new Map<string, { count: number; totalCost: number }>();
    for (const m of stockMovements) {
      if (m.type === "ENTRY" && m.supplier_id) {
        const cur = map.get(m.supplier_id) || { count: 0, totalCost: 0 };
        cur.count += 1;
        cur.totalCost += m.total_cost || 0;
        map.set(m.supplier_id, cur);
      }
    }
    return map;
  }, [stockMovements]);

  const selectedSupplierMovements = useMemo(() => {
    if (!selectedSupplierHistory) return [];
    return stockMovements.filter(
      (m) => m.type === "ENTRY" && m.supplier_id === selectedSupplierHistory.id
    );
  }, [stockMovements, selectedSupplierHistory]);

  const handleOpenSupplierModal = (sup?: Supplier) => {
    if (sup) {
      setEditingSupplier(sup);
      setSupName(sup.name);
      setSupContact(sup.contact_name || "");
      setSupDocument(sup.document || "");
      setSupPhone(sup.phone);
      setSupEmail(sup.email || "");
      setSupCommercialInfo(sup.commercial_info || "");
      setSupNotes(sup.notes || "");
    } else {
      setEditingSupplier(null);
      setSupName("");
      setSupContact("");
      setSupDocument("");
      setSupPhone("");
      setSupEmail("");
      setSupCommercialInfo("");
      setSupNotes("");
    }
    setIsSupplierModalOpen(true);
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingSupplier) {
        updateSupplier(editingSupplier.id, {
          name: supName,
          contact_name: supContact || null,
          document: supDocument || null,
          phone: supPhone,
          email: supEmail || null,
          commercial_info: supCommercialInfo || null,
          notes: supNotes || null,
        });
        setFeedback({ type: "success", message: "Dados do fornecedor atualizados!" });
      } else {
        addSupplier({
          name: supName,
          contact_name: supContact,
          document: supDocument,
          phone: supPhone,
          email: supEmail,
          commercial_info: supCommercialInfo,
          notes: supNotes,
        });
        setFeedback({ type: "success", message: "Novo fornecedor cadastrado com sucesso!" });
      }
      setIsSupplierModalOpen(false);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar fornecedor.",
      });
    }
  };

  const handleOpenCategoryModal = (cat?: ProductCategory) => {
    if (cat) {
      setEditingCategory(cat);
      setCatName(cat.name);
      setCatDesc(cat.description || "");
      setCatColor(cat.color || "#f59e0b");
    } else {
      setEditingCategory(null);
      setCatName("");
      setCatDesc("");
      setCatColor("#f59e0b");
    }
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingCategory) {
        updateCategory(editingCategory.id, {
          name: catName,
          description: catDesc || null,
          color: catColor,
        });
        setFeedback({ type: "success", message: "Categoria atualizada com sucesso!" });
      } else {
        addCategory({
          name: catName,
          description: catDesc,
          color: catColor,
        });
        setFeedback({ type: "success", message: "Nova categoria criada com sucesso!" });
      }
      setIsCategoryModalOpen(false);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar categoria.",
      });
    }
  };

  const handleDeleteCategory = (catId: string) => {
    setFeedback(null);
    try {
      deleteCategory(catId);
      setFeedback({ type: "success", message: "Categoria removida com sucesso." });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Não foi possível excluir a categoria.",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
            <Truck className="h-6 w-6 text-amber-400" />
            Fornecedores & Categorias de Bebidas
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Gerencie distribuidoras, contatos comerciais, histórico de compras e categorias de produtos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={activeTab === "suppliers" ? "primary" : "outline"}
            onClick={() => setActiveTab("suppliers")}
          >
            <Truck className="h-4 w-4" />
            Fornecedores ({suppliers.length})
          </Button>
          <Button
            variant={activeTab === "categories" ? "primary" : "outline"}
            onClick={() => setActiveTab("categories")}
          >
            <Tags className="h-4 w-4" />
            Categorias ({categories.length})
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-red-500/30 bg-red-500/10 text-red-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-xs underline">
            Fechar
          </button>
        </div>
      )}

      {activeTab === "suppliers" ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Distribuidoras e Fornecedores</CardTitle>
                <CardDescription>
                  Relacione suas entradas de mercadorias aos fornecedores e consulte os custos de aquisição.
                </CardDescription>
              </div>
              <Button variant="primary" onClick={() => handleOpenSupplierModal()}>
                <Plus className="h-4 w-4" />
                Novo Fornecedor
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {suppliers.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="Nenhum fornecedor cadastrado"
                description="Cadastre seus fornecedores de cervejas, destilados, gelo, carvão e conveniência para vincular às notas e entradas de estoque."
                action={
                  <Button variant="primary" onClick={() => handleOpenSupplierModal()}>
                    <Plus className="h-4 w-4" />
                    Cadastrar Primeiro Fornecedor
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {suppliers.map((sup) => {
                  const stats = supplierEntriesMap.get(sup.id) || { count: 0, totalCost: 0 };
                  const linkedProds = products.filter((p) => p.supplier_id === sup.id).length;

                  return (
                    <div
                      key={sup.id}
                      className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 flex flex-col justify-between space-y-4 hover:border-amber-500/30 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-zinc-100 text-base flex items-center gap-2">
                              <Building2 className="h-4 w-4 text-amber-400 shrink-0" />
                              {sup.name}
                            </h3>
                            {sup.document && (
                              <p className="text-xs font-mono text-zinc-500 mt-0.5">
                                CNPJ/CPF: {sup.document}
                              </p>
                            )}
                          </div>
                          <Badge variant="gold">{linkedProds} prod.</Badge>
                        </div>

                        <div className="space-y-1 pt-2 text-xs text-zinc-300">
                          {sup.contact_name && (
                            <p>
                              <strong className="text-zinc-400">Vendedor/Representante:</strong>{" "}
                              {sup.contact_name}
                            </p>
                          )}
                          {sup.phone && (
                            <p className="flex items-center gap-1.5">
                              <Phone className="h-3.5 w-3.5 text-amber-400" />
                              <span>{sup.phone}</span>
                            </p>
                          )}
                          {sup.email && (
                            <p className="flex items-center gap-1.5">
                              <Mail className="h-3.5 w-3.5 text-zinc-400" />
                              <span>{sup.email}</span>
                            </p>
                          )}
                          {sup.commercial_info && (
                            <p className="mt-2 rounded-lg bg-zinc-950/80 border border-zinc-800/80 p-2 text-[11px] text-zinc-400">
                              <strong>Condições comerciais:</strong> {sup.commercial_info}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-zinc-800/80 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">Entradas registradas:</span>
                          <span className="font-semibold text-emerald-400">
                            {stats.count} ({formatCurrencyBRL(stats.totalCost)})
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            onClick={() => setSelectedSupplierHistory(sup)}
                          >
                            <History className="h-3.5 w-3.5" />
                            Histórico Entradas
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenSupplierModal(sup)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteSupplier(sup.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-400" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Categorias de Bebidas e Mercadorias</CardTitle>
                <CardDescription>
                  Organize cervejas, destilados, vinhos, refrigerantes, energéticos, água, gelo, snacks e categorias personalizadas.
                </CardDescription>
              </div>
              <Button variant="primary" onClick={() => handleOpenCategoryModal()}>
                <Plus className="h-4 w-4" />
                Nova Categoria
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => {
                const count = products.filter((p) => p.category_id === cat.id).length;
                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className="h-4 w-4 rounded-full shrink-0 mt-1 border border-white/20"
                        style={{ backgroundColor: cat.color || "#f59e0b" }}
                      />
                      <div>
                        <h4 className="font-semibold text-zinc-100 text-sm">{cat.name}</h4>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {cat.description || "Categoria personalizada"}
                        </p>
                        <Badge variant="default" className="mt-2">
                          {count} produto(s)
                        </Badge>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenCategoryModal(cat)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteCategory(cat.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-400" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Modal: Criar/Editar Fornecedor */}
      <Modal
        isOpen={isSupplierModalOpen}
        onClose={() => setIsSupplierModalOpen(false)}
        title={editingSupplier ? "Editar Fornecedor" : "Novo Fornecedor"}
        description="Informe os dados comerciais, contato do vendedor e condições de entrega."
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <Input
            label="Nome / Razão Social da Distribuidora *"
            placeholder="Ex: Ambev Distribuidora / Bebidas São Paulo"
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Nome do Vendedor / Representante"
              placeholder="Ex: Carlos Mendes"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
            />
            <Input
              label="CNPJ ou CPF"
              placeholder="00.000.000/0001-00"
              value={supDocument}
              onChange={(e) => setSupDocument(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Telefone / WhatsApp *"
              placeholder="(11) 99999-9999"
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              required
            />
            <Input
              label="E-mail Comercial"
              type="email"
              placeholder="pedidos@distribuidora.com.br"
              value={supEmail}
              onChange={(e) => setSupEmail(e.target.value)}
            />
          </div>

          <Input
            label="Condições Comerciais / Dias de Entrega"
            placeholder="Ex: Pedidos terça-feira, entrega quinta-feira. Boleto 14 dias."
            value={supCommercialInfo}
            onChange={(e) => setSupCommercialInfo(e.target.value)}
          />

          <Input
            label="Observações Adicionais"
            placeholder="Ex: Pedido mínimo de 15 fardos"
            value={supNotes}
            onChange={(e) => setSupNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsSupplierModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Salvar Fornecedor
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Histórico de Entradas do Fornecedor */}
      <Modal
        isOpen={Boolean(selectedSupplierHistory)}
        onClose={() => setSelectedSupplierHistory(null)}
        title={
          selectedSupplierHistory
            ? `Histórico de Entradas — ${selectedSupplierHistory.name}`
            : "Histórico"
        }
        description="Todas as entradas de mercadorias relacionadas a este fornecedor e respectivos custos de aquisição."
        maxWidth="max-w-2xl"
      >
        {selectedSupplierHistory && (
          <div className="space-y-4">
            {selectedSupplierMovements.length === 0 ? (
              <EmptyState
                icon={PackagePlus}
                title="Nenhuma entrada vinculada ainda"
                description="Ao registrar uma Entrada de Mercadoria na tela de Estoque, selecione este fornecedor para compor o histórico de compras."
              />
            ) : (
              <div className="rounded-xl border border-zinc-800 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-400 uppercase">
                      <th className="py-2.5 px-3">Data</th>
                      <th className="py-2.5 px-3">Produto</th>
                      <th className="py-2.5 px-3">Qtd.</th>
                      <th className="py-2.5 px-3">Custo Unit.</th>
                      <th className="py-2.5 px-3">Custo Total</th>
                      <th className="py-2.5 px-3">Responsável</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {selectedSupplierMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 px-3 text-zinc-400">
                          {formatDateTimeBR(m.created_at)}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-zinc-100">
                          {m.product_name}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-emerald-400">
                          +{m.quantity}
                        </td>
                        <td className="py-2.5 px-3 text-zinc-300">
                          {formatCurrencyBRL(m.unit_cost || 0)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-amber-400">
                          {formatCurrencyBRL(m.total_cost || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-zinc-400">{m.user_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setSelectedSupplierHistory(null)}>
                Fechar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Criar/Editar Categoria */}
      <Modal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        title={editingCategory ? "Editar Categoria" : "Nova Categoria de Produtos"}
        description="Personalize a organização do catálogo da sua adega."
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <Input
            label="Nome da Categoria *"
            placeholder="Ex: Cervejas Artesanais / Combos & Kits"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            required
          />
          <Input
            label="Descrição"
            placeholder="Ex: IPAs, Weiss, Stouts e garrafas especiais"
            value={catDesc}
            onChange={(e) => setCatDesc(e.target.value)}
          />
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Cor de Identificação
            </label>
            <input
              type="color"
              value={catColor}
              onChange={(e) => setCatColor(e.target.value)}
              className="h-10 w-24 rounded-lg border border-zinc-800 bg-zinc-900 p-1 cursor-pointer"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCategoryModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Salvar Categoria
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
