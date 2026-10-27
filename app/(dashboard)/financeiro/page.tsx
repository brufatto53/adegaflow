"use client";

import React, { useState, useMemo } from "react";
import { useTenant } from "@/components/tenant/tenant-provider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import {
  formatCurrencyBRL,
  formatDateTimeBR,
  getLocalDateString,
  fromCents,
  toCents,
} from "@/lib/utils";
import { CashRegisterSession } from "@/types/database";
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  DollarSign,
  QrCode,
  CreditCard,
  Lock,
  Unlock,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  AlertTriangle,
  History,
  Eye,
  Calendar,
  Info,
} from "lucide-react";

export default function FinanceiroPage() {
  const {
    sales,
    expenses,
    cashSessions,
    openCashSession,
    openNewCashSession,
    recordCashMovement,
    closeCurrentCashSession,
  } = useTenant();

  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return getLocalDateString(d);
  });
  const [dateTo, setDateTo] = useState(() => getLocalDateString(new Date()));

  // Modais de Controle de Caixa
  const [isOpenCashModalOpen, setIsOpenCashModalOpen] = useState(false);
  const [openingBalanceInput, setOpeningBalanceInput] = useState("100.00");

  const [isCashMoveModalOpen, setIsCashMoveModalOpen] = useState(false);
  const [cashMoveType, setCashMoveType] = useState<"SANGRIA" | "SUPRIMENTO">("SANGRIA");
  const [cashMoveAmount, setCashMoveAmount] = useState("");
  const [cashMoveDescription, setCashMoveDescription] = useState("");

  const [isCloseCashModalOpen, setIsCloseCashModalOpen] = useState(false);
  const [countedCashInput, setCountedCashInput] = useState("");
  const [closingNotes, setClosingNotes] = useState("");

  const [selectedSession, setSelectedSession] = useState<CashRegisterSession | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const financialMetrics = useMemo(() => {
    const periodSales = sales.filter((s) => {
      const d = getLocalDateString(new Date(s.created_at));
      return d >= dateFrom && d <= dateTo;
    });

    const completedSales = periodSales.filter((s) => s.status === "COMPLETED");
    const canceledSales = periodSales.filter((s) => s.status === "CANCELED");

    let grossRevenueCents = 0;
    let totalCostCents = 0;
    let cashReceivedCents = 0;
    let pixReceivedCents = 0;
    let debitReceivedCents = 0;
    let creditReceivedCents = 0;

    for (const s of completedSales) {
      grossRevenueCents += toCents(s.total_amount);
      totalCostCents += toCents(s.total_cost);
      for (const p of s.payments) {
        if (p.method === "CASH") cashReceivedCents += toCents(p.amount);
        else if (p.method === "PIX") pixReceivedCents += toCents(p.amount);
        else if (p.method === "DEBIT_CARD") debitReceivedCents += toCents(p.amount);
        else if (p.method === "CREDIT_CARD") creditReceivedCents += toCents(p.amount);
      }
    }

    const periodExpenses = expenses.filter((e) => {
      const d = e.due_date;
      return d >= dateFrom && d <= dateTo;
    });

    const paidExpensesCents = periodExpenses
      .filter((e) => e.status === "paid")
      .reduce((acc, e) => acc + toCents(e.amount), 0);

    const pendingExpensesCents = periodExpenses
      .filter((e) => e.status !== "paid")
      .reduce((acc, e) => acc + toCents(e.amount), 0);

    const totalExpensesCents = paidExpensesCents + pendingExpensesCents;
    const grossProfitCents = grossRevenueCents - totalCostCents;
    const netResultCents = grossProfitCents - totalExpensesCents;

    return {
      grossRevenue: fromCents(grossRevenueCents),
      cmv: fromCents(totalCostCents),
      grossProfit: fromCents(grossProfitCents),
      paidExpenses: fromCents(paidExpensesCents),
      pendingExpenses: fromCents(pendingExpensesCents),
      totalExpenses: fromCents(totalExpensesCents),
      netResult: fromCents(netResultCents),
      cashTotal: fromCents(cashReceivedCents),
      pixTotal: fromCents(pixReceivedCents),
      debitTotal: fromCents(debitReceivedCents),
      creditTotal: fromCents(creditReceivedCents),
      completedCount: completedSales.length,
      canceledCount: canceledSales.length,
      canceledAmount: canceledSales.reduce((acc, s) => acc + s.total_amount, 0),
    };
  }, [sales, expenses, dateFrom, dateTo]);

  const handleOpenCash = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const val = Number(openingBalanceInput.replace(",", "."));
      const session = openNewCashSession(val);
      setIsOpenCashModalOpen(false);
      setFeedback({
        type: "success",
        message: `Caixa aberto por ${session.opened_by_name} com fundo inicial de ${formatCurrencyBRL(
          session.opening_balance
        )}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao abrir caixa.",
      });
    }
  };

  const handleCashMovement = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const val = Number(cashMoveAmount.replace(",", "."));
      recordCashMovement({
        type: cashMoveType,
        amount: val,
        description: cashMoveDescription,
      });
      setIsCashMoveModalOpen(false);
      setCashMoveAmount("");
      setCashMoveDescription("");
      setFeedback({
        type: "success",
        message: `${
          cashMoveType === "SANGRIA" ? "Sangria (retirada)" : "Reforço (suprimento)"
        } de ${formatCurrencyBRL(val)} registrado com sucesso no caixa atual.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao registrar movimentação.",
      });
    }
  };

  const handleCloseCash = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const counted = Number(countedCashInput.replace(",", "."));
      const closed = closeCurrentCashSession({
        counted_cash_balance: counted,
        closing_notes: closingNotes,
      });
      setIsCloseCashModalOpen(false);
      setCountedCashInput("");
      setClosingNotes("");
      setFeedback({
        type: "success",
        message: `Caixa fechado com sucesso! Saldo esperado: ${formatCurrencyBRL(
          closed.expected_cash_balance
        )} | Contado: ${formatCurrencyBRL(closed.counted_cash_balance || 0)} | Diferença: ${formatCurrencyBRL(
          closed.difference_amount || 0
        )}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao fechar caixa.",
      });
    }
  };

  const countedPreviewDiff = useMemo(() => {
    if (!openCashSession || countedCashInput.trim() === "") return null;
    const val = Number(countedCashInput.replace(",", "."));
    if (!Number.isFinite(val)) return null;
    return fromCents(toCents(val) - toCents(openCashSession.expected_cash_balance));
  }, [openCashSession, countedCashInput]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Filtro de Período */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
            <Wallet className="h-6 w-6 text-amber-400" />
            Controle Financeiro & Fluxo de Caixa
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Acompanhe receitas separadas por meio de pagamento, lucro bruto real, despesas e controle de gaveta.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-zinc-900/90 border border-zinc-800 rounded-xl p-2">
          <Calendar className="h-4 w-4 text-amber-400 ml-1" />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-200"
          />
          <span className="text-xs text-zinc-500">até</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-200"
          />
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

      {/* Demonstrativo Financeiro (Distinção clara entre Faturamento, Lucro Bruto, Despesas e Resultado) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-amber-500/20">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                1. Faturamento Líquido
              </span>
              <DollarSign className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-400">
              {formatCurrencyBRL(financialMetrics.grossRevenue)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {financialMetrics.completedCount} venda(s) concluída(s) (CMV:{" "}
              {formatCurrencyBRL(financialMetrics.cmv)})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                2. Lucro Bruto Estimado
              </span>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-400">
              {formatCurrencyBRL(financialMetrics.grossProfit)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Faturamento descontado o custo dos produtos vendidos
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                3. Total de Despesas
              </span>
              <TrendingDown className="h-4 w-4 text-red-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-red-400">
              {formatCurrencyBRL(financialMetrics.totalExpenses)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Pagas: {formatCurrencyBRL(financialMetrics.paidExpenses)} | Pendentes:{" "}
              {formatCurrencyBRL(financialMetrics.pendingExpenses)}
            </p>
          </CardContent>
        </Card>

        <Card
          className={
            financialMetrics.netResult >= 0 ? "border-emerald-500/30" : "border-red-500/30"
          }
        >
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                4. Resultado Financeiro
              </span>
              <Wallet className="h-4 w-4 text-amber-400" />
            </div>
            <div
              className={`mt-2 text-2xl font-bold ${
                financialMetrics.netResult >= 0 ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {formatCurrencyBRL(financialMetrics.netResult)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Lucro Bruto Estimado menos Despesas do período
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Receitas Separadas por Forma de Pagamento */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <QrCode className="h-4 w-4 text-amber-400" />
            Receitas por Meio de Recebimento (Período Filtrado)
          </CardTitle>
          <CardDescription>
            Pagamentos em PIX e Cartão vão para a conta bancária/adquirente; apenas vendas em Dinheiro entram na gaveta física do caixa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
              <div className="flex items-center justify-between text-xs text-emerald-300">
                <span>Dinheiro (Espécie)</span>
                <Wallet className="h-4 w-4" />
              </div>
              <div className="mt-2 text-xl font-bold text-emerald-400">
                {formatCurrencyBRL(financialMetrics.cashTotal)}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">Disponível na gaveta do caixa</p>
            </div>

            <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-4">
              <div className="flex items-center justify-between text-xs text-cyan-300">
                <span>PIX</span>
                <QrCode className="h-4 w-4" />
              </div>
              <div className="mt-2 text-xl font-bold text-cyan-400">
                {formatCurrencyBRL(financialMetrics.pixTotal)}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">Compensado em conta bancária</p>
            </div>

            <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-4">
              <div className="flex items-center justify-between text-xs text-blue-300">
                <span>Cartão de Débito</span>
                <CreditCard className="h-4 w-4" />
              </div>
              <div className="mt-2 text-xl font-bold text-blue-400">
                {formatCurrencyBRL(financialMetrics.debitTotal)}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">Recebimento via maquininha</p>
            </div>

            <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 p-4">
              <div className="flex items-center justify-between text-xs text-purple-300">
                <span>Cartão de Crédito</span>
                <CreditCard className="h-4 w-4" />
              </div>
              <div className="mt-2 text-xl font-bold text-purple-400">
                {formatCurrencyBRL(financialMetrics.creditTotal)}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">Recebimento via maquininha</p>
            </div>

            <div className="rounded-xl border border-red-500/25 bg-red-500/5 p-4">
              <div className="flex items-center justify-between text-xs text-red-300">
                <span>Cancelamentos / Estornos</span>
                <TrendingDown className="h-4 w-4" />
              </div>
              <div className="mt-2 text-xl font-bold text-red-400">
                {formatCurrencyBRL(financialMetrics.canceledAmount)}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                {financialMetrics.canceledCount} venda(s) estornada(s)
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2.5 text-xs text-zinc-400">
            <Info className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              <strong>Nota contábil:</strong> O Lucro Bruto Estimado considera o preço de custo cadastrado no momento de cada venda. O Resultado Financeiro deduz as despesas operacionais registradas no período.
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Controle de Fluxo de Caixa (Gaveta Atual) */}
      <Card className="border-amber-500/30">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                {openCashSession ? (
                  <Unlock className="h-5 w-5 text-emerald-400" />
                ) : (
                  <Lock className="h-5 w-5 text-zinc-400" />
                )}
                Controle de Gaveta / Sessão de Caixa Atual
              </CardTitle>
              <CardDescription>
                {openCashSession
                  ? `Caixa aberto por ${openCashSession.opened_by_name} em ${formatDateTimeBR(
                      openCashSession.opened_at
                    )}`
                  : "Nenhum caixa aberto no momento. Abra o caixa para controlar o troco, sangrias e suprimentos."}
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!openCashSession ? (
                <Button variant="primary" onClick={() => setIsOpenCashModalOpen(true)}>
                  <Unlock className="h-4 w-4" />
                  Abrir Caixa Agora
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCashMoveType("SUPRIMENTO");
                      setIsCashMoveModalOpen(true);
                    }}
                  >
                    <ArrowUpCircle className="h-4 w-4 text-emerald-400" />
                    Reforço (Suprimento)
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCashMoveType("SANGRIA");
                      setIsCashMoveModalOpen(true);
                    }}
                  >
                    <ArrowDownCircle className="h-4 w-4 text-amber-400" />
                    Sangria de Caixa
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => {
                      setCountedCashInput(openCashSession.expected_cash_balance.toFixed(2));
                      setIsCloseCashModalOpen(true);
                    }}
                  >
                    <Lock className="h-4 w-4" />
                    Fechar Caixa
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>

        {openCashSession && (
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">Fundo Inicial</span>
                <p className="text-base font-bold text-zinc-100 mt-1">
                  {formatCurrencyBRL(openCashSession.opening_balance)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">+ Vendas em Dinheiro</span>
                <p className="text-base font-bold text-emerald-400 mt-1">
                  {formatCurrencyBRL(openCashSession.cash_sales_total)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">+ Reforços (Suprimentos)</span>
                <p className="text-base font-bold text-cyan-400 mt-1">
                  {formatCurrencyBRL(openCashSession.suprimentos_total)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">- Sangrias / Despesas</span>
                <p className="text-base font-bold text-amber-400 mt-1">
                  {formatCurrencyBRL(openCashSession.sangrias_total)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">- Estornos Espécie</span>
                <p className="text-base font-bold text-red-400 mt-1">
                  {formatCurrencyBRL(openCashSession.cash_refunds_total)}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                <span className="text-[11px] font-semibold text-amber-300">
                  = Saldo Esperado na Gaveta
                </span>
                <p className="text-lg font-bold text-amber-400 mt-1">
                  {formatCurrencyBRL(openCashSession.expected_cash_balance)}
                </p>
              </div>
            </div>

            {/* Movimentações da Sessão Atual */}
            <div className="rounded-xl border border-zinc-800 overflow-hidden">
              <div className="bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-300 border-b border-zinc-800">
                Movimentações em Espécie desta Sessão ({openCashSession.movements.length})
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-zinc-800/60">
                {openCashSession.movements.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-zinc-200">{m.description}</span>
                      <div className="text-[11px] text-zinc-500">
                        {formatDateTimeBR(m.created_at)} • Operador: {m.user_name}
                      </div>
                    </div>
                    <span
                      className={`font-bold ${
                        m.type === "SANGRIA" ||
                        m.type === "REFUND_CASH" ||
                        m.type === "EXPENSE_CASH"
                          ? "text-red-400"
                          : "text-emerald-400"
                      }`}
                    >
                      {m.type === "SANGRIA" ||
                      m.type === "REFUND_CASH" ||
                      m.type === "EXPENSE_CASH"
                        ? "-"
                        : "+"}
                      {formatCurrencyBRL(m.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Histórico de Fechamentos de Caixa */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-4 w-4 text-amber-400" />
            Histórico de Sessões e Fechamentos de Caixa ({cashSessions.length})
          </CardTitle>
          <CardDescription>
            Auditoria completa de aberturas, fechamentos, valores esperados, contados e diferenças de caixa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {cashSessions.length === 0 ? (
            <EmptyState
              icon={History}
              title="Nenhuma sessão de caixa registrada"
              description="Abra o seu primeiro caixa para registrar o fundo de troco e acompanhar o fechamento diário."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-3">Abertura / Operador</th>
                    <th className="py-3 px-3">Fechamento</th>
                    <th className="py-3 px-3">Fundo Inicial</th>
                    <th className="py-3 px-3">Vendas Espécie</th>
                    <th className="py-3 px-3">Esperado Gaveta</th>
                    <th className="py-3 px-3">Saldo Contado</th>
                    <th className="py-3 px-3">Diferença</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-sm">
                  {cashSessions.map((sess) => (
                    <tr key={sess.id} className="hover:bg-zinc-900/40">
                      <td className="py-3 px-3 text-xs">
                        <div className="font-semibold text-zinc-200">{sess.opened_by_name}</div>
                        <div className="text-zinc-500">{formatDateTimeBR(sess.opened_at)}</div>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {sess.status === "CLOSED" ? (
                          <>
                            <div className="font-medium text-zinc-300">
                              {sess.closed_by_name}
                            </div>
                            <div className="text-zinc-500">
                              {sess.closed_at ? formatDateTimeBR(sess.closed_at) : "-"}
                            </div>
                          </>
                        ) : (
                          <span className="text-emerald-400 font-medium">Em andamento</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-zinc-300">
                        {formatCurrencyBRL(sess.opening_balance)}
                      </td>
                      <td className="py-3 px-3 text-xs text-emerald-400 font-medium">
                        {formatCurrencyBRL(sess.cash_sales_total)}
                      </td>
                      <td className="py-3 px-3 text-xs font-bold text-amber-400">
                        {formatCurrencyBRL(sess.expected_cash_balance)}
                      </td>
                      <td className="py-3 px-3 text-xs font-bold text-zinc-100">
                        {sess.counted_cash_balance !== null &&
                        sess.counted_cash_balance !== undefined
                          ? formatCurrencyBRL(sess.counted_cash_balance)
                          : "—"}
                      </td>
                      <td className="py-3 px-3 text-xs font-bold">
                        {sess.difference_amount !== null &&
                        sess.difference_amount !== undefined ? (
                          <span
                            className={
                              sess.difference_amount === 0
                                ? "text-emerald-400"
                                : sess.difference_amount > 0
                                ? "text-cyan-400"
                                : "text-red-400"
                            }
                          >
                            {sess.difference_amount > 0 ? "+" : ""}
                            {formatCurrencyBRL(sess.difference_amount)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {sess.status === "OPEN" ? (
                          <Badge variant="success">Caixa Aberto</Badge>
                        ) : (
                          <Badge variant="default">Fechado</Badge>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedSession(sess)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Extrato
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal: Abrir Caixa */}
      <Modal
        isOpen={isOpenCashModalOpen}
        onClose={() => setIsOpenCashModalOpen(false)}
        title="Abertura de Caixa"
        description="Informe o valor inicial em dinheiro disponível na gaveta para troco."
      >
        <form onSubmit={handleOpenCash} className="space-y-4">
          <Input
            label="Valor Inicial em Dinheiro (R$) *"
            type="number"
            step="0.01"
            min="0"
            value={openingBalanceInput}
            onChange={(e) => setOpeningBalanceInput(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsOpenCashModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              <Unlock className="h-4 w-4" />
              Confirmar Abertura
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Sangria ou Suprimento */}
      <Modal
        isOpen={isCashMoveModalOpen}
        onClose={() => setIsCashMoveModalOpen(false)}
        title={
          cashMoveType === "SANGRIA"
            ? "Registrar Sangria de Caixa (Retirada)"
            : "Registrar Reforço de Caixa (Suprimento)"
        }
        description={
          cashMoveType === "SANGRIA"
            ? "Retire dinheiro em espécie da gaveta com justificativa auditável."
            : "Adicione troco ou reforço em espécie na gaveta do caixa."
        }
      >
        <form onSubmit={handleCashMovement} className="space-y-4">
          <Input
            label="Valor em Espécie (R$) *"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0.00"
            value={cashMoveAmount}
            onChange={(e) => setCashMoveAmount(e.target.value)}
            required
          />
          <Input
            label="Justificativa / Observação *"
            placeholder={
              cashMoveType === "SANGRIA"
                ? "Ex: Retirada para cofre / Pagamento de gelo"
                : "Ex: Adição de moedas e notas de R$ 2 e R$ 5 para troco"
            }
            value={cashMoveDescription}
            onChange={(e) => setCashMoveDescription(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCashMoveModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Confirmar {cashMoveType === "SANGRIA" ? "Sangria" : "Reforço"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Fechamento de Caixa */}
      <Modal
        isOpen={isCloseCashModalOpen}
        onClose={() => setIsCloseCashModalOpen(false)}
        title="Fechamento e Conferência de Caixa"
        description="Conte o dinheiro físico na gaveta e compare com o saldo esperado pelo sistema."
      >
        {openCashSession && (
          <form onSubmit={handleCloseCash} className="space-y-4">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Fundo de Abertura:</span>
                <span>{formatCurrencyBRL(openCashSession.opening_balance)}</span>
              </div>
              <div className="flex justify-between text-emerald-400">
                <span>+ Vendas Recebidas em Dinheiro:</span>
                <span>{formatCurrencyBRL(openCashSession.cash_sales_total)}</span>
              </div>
              <div className="flex justify-between text-cyan-400">
                <span>+ Reforços (Suprimentos):</span>
                <span>{formatCurrencyBRL(openCashSession.suprimentos_total)}</span>
              </div>
              <div className="flex justify-between text-amber-400">
                <span>- Sangrias / Despesas Pagas no Caixa:</span>
                <span>-{formatCurrencyBRL(openCashSession.sangrias_total)}</span>
              </div>
              <div className="flex justify-between text-red-400">
                <span>- Estornos em Espécie:</span>
                <span>-{formatCurrencyBRL(openCashSession.cash_refunds_total)}</span>
              </div>
              <div className="pt-2 border-t border-zinc-800 flex justify-between text-sm font-bold text-amber-400">
                <span>Saldo Esperado em Dinheiro na Gaveta:</span>
                <span>{formatCurrencyBRL(openCashSession.expected_cash_balance)}</span>
              </div>
            </div>

            <Input
              label="Saldo Contado Físico na Gaveta (R$) *"
              type="number"
              step="0.01"
              min="0"
              value={countedCashInput}
              onChange={(e) => setCountedCashInput(e.target.value)}
              required
            />

            {countedPreviewDiff !== null && (
              <div
                className={`rounded-xl border p-3 text-xs font-medium ${
                  countedPreviewDiff === 0
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : countedPreviewDiff > 0
                    ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                    : "border-red-500/30 bg-red-500/10 text-red-300"
                }`}
              >
                Diferença apurada:{" "}
                <strong>
                  {countedPreviewDiff > 0 ? "+" : ""}
                  {formatCurrencyBRL(countedPreviewDiff)}
                </strong>{" "}
                ({countedPreviewDiff === 0
                  ? "Caixa batendo exatamente!"
                  : countedPreviewDiff > 0
                  ? "Sobra de caixa"
                  : "Quebra / Falta de caixa"})
              </div>
            )}

            <Input
              label="Observações do Fechamento (Opcional)"
              placeholder="Ex: Turno da noite conferido sem divergências"
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCloseCashModalOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="danger">
                <Lock className="h-4 w-4" />
                Encerrar e Salvar Fechamento
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Extrato Detalhado de uma Sessão de Caixa */}
      <Modal
        isOpen={Boolean(selectedSession)}
        onClose={() => setSelectedSession(null)}
        title="Extrato Completo da Sessão de Caixa"
        description={
          selectedSession
            ? `Sessão aberta por ${selectedSession.opened_by_name} em ${formatDateTimeBR(
                selectedSession.opened_at
              )}`
            : ""
        }
        maxWidth="max-w-2xl"
      >
        {selectedSession && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-zinc-400">Vendas PIX (Sessão)</span>
                <p className="font-bold text-cyan-400 mt-1">
                  {formatCurrencyBRL(selectedSession.pix_sales_total)}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-zinc-400">Vendas Débito</span>
                <p className="font-bold text-blue-400 mt-1">
                  {formatCurrencyBRL(selectedSession.debit_sales_total)}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-zinc-400">Vendas Crédito</span>
                <p className="font-bold text-purple-400 mt-1">
                  {formatCurrencyBRL(selectedSession.credit_sales_total)}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-zinc-400">Esperado Gaveta</span>
                <p className="font-bold text-amber-400 mt-1">
                  {formatCurrencyBRL(selectedSession.expected_cash_balance)}
                </p>
              </div>
            </div>

            {selectedSession.closing_notes && (
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-xs text-zinc-300">
                <strong>Observações do fechamento:</strong> {selectedSession.closing_notes}
              </div>
            )}

            <div className="rounded-xl border border-zinc-800 overflow-hidden">
              <div className="bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-300 border-b border-zinc-800">
                Histórico de Movimentações da Gaveta ({selectedSession.movements.length})
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-zinc-800/60">
                {selectedSession.movements.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-zinc-200">{m.description}</span>
                      <div className="text-[11px] text-zinc-500">
                        {formatDateTimeBR(m.created_at)} • {m.user_name}
                      </div>
                    </div>
                    <span
                      className={`font-bold ${
                        m.type === "SANGRIA" ||
                        m.type === "REFUND_CASH" ||
                        m.type === "EXPENSE_CASH"
                          ? "text-red-400"
                          : "text-emerald-400"
                      }`}
                    >
                      {formatCurrencyBRL(m.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setSelectedSession(null)}>
                Fechar
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
