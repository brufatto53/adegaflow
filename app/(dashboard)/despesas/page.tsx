"use client";

import React, { useState, useMemo } from "react";
import { useTenant } from "@/components/tenant/tenant-provider";
import { EXPENSE_CATEGORIES } from "@/services/tenant-store";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import {
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  getLocalDateString,
} from "@/lib/utils";
import { Expense, ExpensePaymentMethod, ExpenseStatus } from "@/types/database";
import {
  TrendingDown,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Calendar,
  DollarSign,
  Filter,
} from "lucide-react";

const EXPENSE_PAYMENT_LABELS: Record<ExpensePaymentMethod, string> = {
  CASH: "Dinheiro (Espécie)",
  PIX: "PIX",
  TRANSFER: "Transferência / TED",
  BOLETO: "Boleto Bancário",
  DEBIT_CARD: "Cartão de Débito",
  CREDIT_CARD: "Cartão de Crédito",
};

export default function DespesasPage() {
  const { expenses, suppliers, openCashSession, addExpense, payExpense } = useTenant();

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ExpenseStatus>("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(() => getLocalDateString(new Date()));
  const [initialStatus, setInitialStatus] = useState<"pending" | "paid">("pending");
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>("PIX");
  const [supplierId, setSupplierId] = useState("");
  const [notes, setNotes] = useState("");
  const [payFromOpenCash, setPayFromOpenCash] = useState(false);

  const [expenseToPay, setExpenseToPay] = useState<Expense | null>(null);
  const [payModalMethod, setPayModalMethod] = useState<ExpensePaymentMethod>("PIX");
  const [payModalFromCash, setPayModalFromCash] = useState(false);

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const todayStr = getLocalDateString(new Date());

  const normalizedExpenses = useMemo(() => {
    return expenses.map((e) => {
      if (e.status === "pending" && e.due_date < todayStr) {
        return { ...e, status: "overdue" as ExpenseStatus };
      }
      return e;
    });
  }, [expenses, todayStr]);

  const filteredExpenses = useMemo(() => {
    return normalizedExpenses.filter((e) => {
      if (statusFilter !== "ALL" && e.status !== statusFilter) return false;
      if (categoryFilter !== "ALL" && e.category !== categoryFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchDesc = e.description.toLowerCase().includes(q);
        const matchCat = e.category.toLowerCase().includes(q);
        const matchSup = (e.supplier_name || "").toLowerCase().includes(q);
        if (!matchDesc && !matchCat && !matchSup) return false;
      }
      return true;
    });
  }, [normalizedExpenses, statusFilter, categoryFilter, searchTerm]);

  const metrics = useMemo(() => {
    const paid = normalizedExpenses
      .filter((e) => e.status === "paid")
      .reduce((acc, e) => acc + e.amount, 0);
    const pending = normalizedExpenses
      .filter((e) => e.status === "pending")
      .reduce((acc, e) => acc + e.amount, 0);
    const overdue = normalizedExpenses
      .filter((e) => e.status === "overdue")
      .reduce((acc, e) => acc + e.amount, 0);

    return {
      paid,
      pending,
      overdue,
      total: paid + pending + overdue,
    };
  }, [normalizedExpenses]);

  const handleCreateExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const val = Number(amount.replace(",", "."));
      const created = addExpense({
        description,
        category,
        amount: val,
        due_date: dueDate,
        status: initialStatus,
        payment_method: initialStatus === "paid" ? paymentMethod : null,
        supplier_id: supplierId || null,
        notes,
        pay_from_open_cash: initialStatus === "paid" && paymentMethod === "CASH" && payFromOpenCash,
      });
      setIsNewModalOpen(false);
      setDescription("");
      setAmount("");
      setNotes("");
      setPayFromOpenCash(false);
      setFeedback({
        type: "success",
        message: `Despesa "${created.description}" (${formatCurrencyBRL(
          created.amount
        )}) registrada com sucesso!`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao cadastrar despesa.",
      });
    }
  };

  const handleConfirmPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseToPay) return;
    setFeedback(null);
    try {
      const updated = payExpense(expenseToPay.id, {
        payment_method: payModalMethod,
        pay_from_open_cash: payModalMethod === "CASH" && payModalFromCash,
      });
      setExpenseToPay(null);
      setFeedback({
        type: "success",
        message: `Despesa "${updated.description}" baixada como PAGA via ${
          EXPENSE_PAYMENT_LABELS[payModalMethod]
        }.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao dar baixa na despesa.",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
            <TrendingDown className="h-6 w-6 text-amber-400" />
            Despesas & Contas a Pagar
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Controle aluguel, energia, refrigeração, fornecedores, taxas de maquininha e custos operacionais.
          </p>
        </div>

        <Button variant="primary" onClick={() => setIsNewModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Nova Despesa
        </Button>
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

      {/* Indicadores de Despesas */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Total Geral de Despesas
              </span>
              <DollarSign className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-zinc-100">
              {formatCurrencyBRL(metrics.total)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">{normalizedExpenses.length} lançamentos</p>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/20">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Despesas Pagas
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-400">
              {formatCurrencyBRL(metrics.paid)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">Quitadas no período</p>
          </CardContent>
        </Card>

        <Card className="border-amber-500/20">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                A Vencer (Pendentes)
              </span>
              <Clock className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-400">
              {formatCurrencyBRL(metrics.pending)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">Programadas dentro do prazo</p>
          </CardContent>
        </Card>

        <Card className="border-red-500/30">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Despesas Vencidas
              </span>
              <AlertTriangle className="h-4 w-4 text-red-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-red-400">
              {formatCurrencyBRL(metrics.overdue)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">Atenção prioritária</p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-6 relative">
              <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-3" />
              <Input
                placeholder="Buscar por descrição, categoria ou fornecedor..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">Todas as categorias</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">Todos os status</option>
                <option value="pending">Pendentes</option>
                <option value="paid">Pagas</option>
                <option value="overdue">Vencidas</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lista de Despesas */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Filter className="h-4 w-4 text-amber-400" />
            Relação de Despesas ({filteredExpenses.length})
          </CardTitle>
          <CardDescription>
            Histórico detalhado de contas operacionais e pagamentos a fornecedores.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredExpenses.length === 0 ? (
            <EmptyState
              icon={TrendingDown}
              title="Nenhuma despesa encontrada"
              description="Cadastre as despesas da adega (energia, aluguel, reposição, gelo, etc.) para apurar seu resultado financeiro real."
              action={
                <Button variant="primary" onClick={() => setIsNewModalOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Cadastrar Primeira Despesa
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-3">Descrição / Observações</th>
                    <th className="py-3 px-3">Categoria</th>
                    <th className="py-3 px-3">Vencimento</th>
                    <th className="py-3 px-3">Pagamento</th>
                    <th className="py-3 px-3">Valor</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-sm">
                  {filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-zinc-900/40">
                      <td className="py-3.5 px-3">
                        <div className="font-medium text-zinc-100">{exp.description}</div>
                        <div className="text-xs text-zinc-500">
                          {exp.supplier_name ? `Fornecedor: ${exp.supplier_name} • ` : ""}
                          {exp.notes || `Lançado por ${exp.created_by_name}`}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <Badge variant="default">{exp.category}</Badge>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-zinc-300">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                          <span>{formatDateBR(exp.due_date)}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-zinc-400">
                        {exp.status === "paid" ? (
                          <div>
                            <div className="text-zinc-200 font-medium">
                              {exp.payment_method
                                ? EXPENSE_PAYMENT_LABELS[exp.payment_method]
                                : "Pago"}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {exp.paid_at ? formatDateTimeBR(exp.paid_at) : ""}
                            </div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-red-400">
                        {formatCurrencyBRL(exp.amount)}
                      </td>
                      <td className="py-3.5 px-3">
                        {exp.status === "paid" && <Badge variant="success">Paga</Badge>}
                        {exp.status === "pending" && <Badge variant="warning">Pendente</Badge>}
                        {exp.status === "overdue" && <Badge variant="danger">Vencida</Badge>}
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        {exp.status !== "paid" ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setExpenseToPay(exp);
                              setPayModalMethod("PIX");
                              setPayModalFromCash(false);
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Dar Baixa (Pagar)
                          </Button>
                        ) : (
                          <span className="text-xs text-emerald-400 font-medium">Quitada</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal: Cadastrar Nova Despesa */}
      <Modal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        title="Registrar Nova Despesa"
        description="Cadastre contas operacionais, boletos de fornecedores, energia ou taxas."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <Input
            label="Descrição da Despesa *"
            placeholder="Ex: Conta de Energia Elétrica (Freezers e Câmaras Frias)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Categoria *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Valor (R$) *"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Data de Vencimento *"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              required
            />

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Fornecedor Vinculado (Opcional)
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Sem fornecedor específico</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Situação do Pagamento *
              </label>
              <select
                value={initialStatus}
                onChange={(e) => setInitialStatus(e.target.value as "pending" | "paid")}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="pending">Pendente (A Pagar)</option>
                <option value="paid">Já Paga</option>
              </select>
            </div>

            {initialStatus === "paid" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Forma de Pagamento Utilizada *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as ExpensePaymentMethod)}
                  className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                >
                  {Object.entries(EXPENSE_PAYMENT_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {initialStatus === "paid" && paymentMethod === "CASH" && openCashSession && (
            <label className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={payFromOpenCash}
                onChange={(e) => setPayFromOpenCash(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-700 accent-amber-500"
              />
              <span>
                Retirar este valor em dinheiro diretamente da gaveta do{" "}
                <strong>Caixa Aberto</strong> (Saldo disponível:{" "}
                {formatCurrencyBRL(openCashSession.expected_cash_balance)})
              </span>
            </label>
          )}

          <Input
            label="Observações (Opcional)"
            placeholder="Ex: Referente à fatura mensal / NF 4812"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIsNewModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Salvar Despesa
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Dar Baixa em Despesa Pendente */}
      <Modal
        isOpen={Boolean(expenseToPay)}
        onClose={() => setExpenseToPay(null)}
        title="Confirmar Pagamento de Despesa"
        description={
          expenseToPay
            ? `${expenseToPay.description} — Valor: ${formatCurrencyBRL(expenseToPay.amount)}`
            : ""
        }
      >
        <form onSubmit={handleConfirmPay} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Forma de Pagamento *
            </label>
            <select
              value={payModalMethod}
              onChange={(e) => setPayModalMethod(e.target.value as ExpensePaymentMethod)}
              className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
            >
              {Object.entries(EXPENSE_PAYMENT_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {payModalMethod === "CASH" && openCashSession && (
            <label className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={payModalFromCash}
                onChange={(e) => setPayModalFromCash(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-700 accent-amber-500"
              />
              <span>
                Deduzir valor em espécie do <strong>Caixa Aberto</strong> (Disponível:{" "}
                {formatCurrencyBRL(openCashSession.expected_cash_balance)})
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setExpenseToPay(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              <CheckCircle2 className="h-4 w-4" />
              Confirmar Baixa
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
