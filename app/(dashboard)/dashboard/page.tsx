"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Header } from "@/components/layout/header";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useTenant } from "@/components/tenant/tenant-provider";
import {
  formatCurrencyBRL,
  formatDateTimeBR,
  getLocalDateString,
  roundCurrency,
  translatePaymentMethod,
  calculateSuggestedReplenishment,
} from "@/lib/utils";
import {
  DollarSign,
  ShoppingCart,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  PackageX,
  Award,
  Receipt,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  Boxes,
  Eye,
  Plus,
  Wallet,
} from "lucide-react";
import { Sale } from "@/types/database";

type PeriodFilter = "today" | "7days" | "month" | "last_month" | "all" | "custom";
type ChartGranularity = "daily" | "weekly" | "monthly";

export default function DashboardPage() {
  const {
    currentOrganization,
    products,
    sales,
    expenses,
    openCashSession,
  } = useTenant();

  const todayStr = getLocalDateString(new Date());
  const currentMonthPrefix = todayStr.slice(0, 7); // YYYY-MM

  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("month");
  const [customStart, setCustomStart] = useState(
    `${currentMonthPrefix}-01`
  );
  const [customEnd, setCustomEnd] = useState(todayStr);
  const [chartGranularity, setChartGranularity] = useState<ChartGranularity>("daily");

  // Modal de detalhes de venda ou indicador
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [indicatorModal, setIndicatorModal] = useState<
    "low_stock" | "out_of_stock" | "financial_breakdown" | null
  >(null);

  // Calcula intervalo de datas do filtro selecionado e do período anterior equivalente (para comparativo)
  const dateRanges = useMemo(() => {
    const now = new Date();
    const today = getLocalDateString(now);

    if (periodFilter === "today") {
      const yesterdayDate = new Date(now);
      yesterdayDate.setDate(yesterdayDate.getDate() - 1);
      const yesterday = getLocalDateString(yesterdayDate);
      return {
        start: today,
        end: today,
        prevStart: yesterday,
        prevEnd: yesterday,
        label: "Hoje vs Ontem",
      };
    }

    if (periodFilter === "7days") {
      const d7 = new Date(now);
      d7.setDate(d7.getDate() - 6);
      const prevEndD = new Date(d7);
      prevEndD.setDate(prevEndD.getDate() - 1);
      const prevStartD = new Date(prevEndD);
      prevStartD.setDate(prevStartD.getDate() - 6);
      return {
        start: getLocalDateString(d7),
        end: today,
        prevStart: getLocalDateString(prevStartD),
        prevEnd: getLocalDateString(prevEndD),
        label: "Últimos 7 dias vs 7 dias anteriores",
      };
    }

    if (periodFilter === "month") {
      const startOfMonth = `${today.slice(0, 7)}-01`;
      const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
      return {
        start: startOfMonth,
        end: today,
        prevStart: getLocalDateString(prevMonthDate),
        prevEnd: getLocalDateString(prevMonthEnd),
        label: "Este Mês vs Mês Passado",
      };
    }

    if (periodFilter === "last_month") {
      const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
      const twoMonthsAgoStart = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      const twoMonthsAgoEnd = new Date(now.getFullYear(), now.getMonth() - 1, 0);
      return {
        start: getLocalDateString(lastMonthStart),
        end: getLocalDateString(lastMonthEnd),
        prevStart: getLocalDateString(twoMonthsAgoStart),
        prevEnd: getLocalDateString(twoMonthsAgoEnd),
        label: "Mês Passado vs Mês Anterior",
      };
    }

    if (periodFilter === "custom") {
      return {
        start: customStart || "2000-01-01",
        end: customEnd || today,
        prevStart: "2000-01-01",
        prevEnd: "2000-01-01",
        label: `Período ${customStart} até ${customEnd}`,
      };
    }

    return {
      start: "2000-01-01",
      end: "2099-12-31",
      prevStart: "1990-01-01",
      prevEnd: "1999-12-31",
      label: "Todo o Histórico",
    };
  }, [periodFilter, customStart, customEnd]);

  // Indicadores fixos de Hoje e do Mês Atual + Indicadores do Período Selecionado
  const metrics = useMemo(() => {
    const completedSales = sales.filter((s) => s.status === "COMPLETED");

    // 1. Faturamento de Hoje e do Mês Atual (sempre visíveis conforme solicitado)
    let revenueToday = 0;
    let salesCountToday = 0;
    let revenueThisMonth = 0;
    let salesCountThisMonth = 0;

    // 2. Período Filtrado e Período Anterior (comparativo)
    let periodRevenue = 0;
    let periodCostOfGoods = 0;
    let periodSalesCount = 0;
    let prevPeriodRevenue = 0;

    const productSalesMap = new Map<
      string,
      {
        product_id: string;
        name: string;
        code: string;
        category: string;
        qty: number;
        revenue: number;
        profit: number;
      }
    >();

    for (const sale of completedSales) {
      const saleDateStr = getLocalDateString(new Date(sale.created_at));

      if (saleDateStr === todayStr) {
        revenueToday = roundCurrency(revenueToday + sale.total_amount);
        salesCountToday += 1;
      }

      if (saleDateStr.startsWith(currentMonthPrefix)) {
        revenueThisMonth = roundCurrency(revenueThisMonth + sale.total_amount);
        salesCountThisMonth += 1;
      }

      if (saleDateStr >= dateRanges.start && saleDateStr <= dateRanges.end) {
        periodRevenue = roundCurrency(periodRevenue + sale.total_amount);
        periodCostOfGoods = roundCurrency(periodCostOfGoods + sale.total_cost);
        periodSalesCount += 1;

        for (const item of sale.items) {
          const existing = productSalesMap.get(item.product_id) || {
            product_id: item.product_id,
            name: item.product_name,
            code: item.internal_code,
            category: item.category_name,
            qty: 0,
            revenue: 0,
            profit: 0,
          };
          existing.qty += item.quantity;
          existing.revenue = roundCurrency(existing.revenue + item.subtotal);
          existing.profit = roundCurrency(
            existing.profit + (item.subtotal - item.unit_cost * item.quantity)
          );
          productSalesMap.set(item.product_id, existing);
        }
      }

      if (saleDateStr >= dateRanges.prevStart && saleDateStr <= dateRanges.prevEnd) {
        prevPeriodRevenue = roundCurrency(prevPeriodRevenue + sale.total_amount);
      }
    }

    const averageTicket =
      periodSalesCount > 0 ? roundCurrency(periodRevenue / periodSalesCount) : 0;

    const grossProfit = roundCurrency(periodRevenue - periodCostOfGoods);

    // Despesas do período (considerando data de vencimento ou pagamento dentro do filtro)
    let periodExpensesTotal = 0;
    let periodExpensesPaid = 0;
    let periodExpensesPending = 0;

    for (const exp of expenses) {
      if (exp.status === "canceled") continue;
      const expDate = exp.paid_at
        ? getLocalDateString(new Date(exp.paid_at))
        : exp.due_date;

      if (expDate >= dateRanges.start && expDate <= dateRanges.end) {
        periodExpensesTotal = roundCurrency(periodExpensesTotal + exp.amount);
        if (exp.status === "paid") {
          periodExpensesPaid = roundCurrency(periodExpensesPaid + exp.amount);
        } else {
          periodExpensesPending = roundCurrency(periodExpensesPending + exp.amount);
        }
      }
    }

    const financialResult = roundCurrency(grossProfit - periodExpensesTotal);

    const growthPercent =
      prevPeriodRevenue > 0
        ? Math.round(((periodRevenue - prevPeriodRevenue) / prevPeriodRevenue) * 1000) / 10
        : periodRevenue > 0
        ? 100
        : 0;

    const topProducts = Array.from(productSalesMap.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 6);

    const activeProducts = products.filter((p) => p.active);
    const outOfStockProducts = activeProducts.filter((p) => p.stock_quantity <= 0);
    const lowStockProducts = activeProducts.filter(
      (p) => p.stock_quantity > 0 && p.stock_quantity <= p.min_stock
    );

    return {
      revenueToday,
      salesCountToday,
      revenueThisMonth,
      salesCountThisMonth,
      periodRevenue,
      periodCostOfGoods,
      periodSalesCount,
      averageTicket,
      grossProfit,
      periodExpensesTotal,
      periodExpensesPaid,
      periodExpensesPending,
      financialResult,
      prevPeriodRevenue,
      growthPercent,
      topProducts,
      outOfStockProducts,
      lowStockProducts,
    };
  }, [sales, expenses, products, todayStr, currentMonthPrefix, dateRanges]);

  // Dados reais do Gráfico (Diário, Semanal ou Mensal)
  const chartData = useMemo(() => {
    const completedSales = sales.filter((s) => s.status === "COMPLETED");
    const now = new Date();

    if (chartGranularity === "daily") {
      // Últimos 7 dias
      const buckets: Array<{ label: string; key: string; revenue: number; profit: number }> = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        const key = getLocalDateString(d);
        const [, mm, dd] = key.split("-");
        buckets.push({ label: `${dd}/${mm}`, key, revenue: 0, profit: 0 });
      }
      for (const s of completedSales) {
        const k = getLocalDateString(new Date(s.created_at));
        const b = buckets.find((x) => x.key === k);
        if (b) {
          b.revenue = roundCurrency(b.revenue + s.total_amount);
          b.profit = roundCurrency(b.profit + s.estimated_gross_profit);
        }
      }
      return buckets;
    }

    if (chartGranularity === "weekly") {
      // Últimas 4 semanas
      const buckets: Array<{
        label: string;
        start: string;
        end: string;
        revenue: number;
        profit: number;
      }> = [];
      for (let w = 3; w >= 0; w--) {
        const endD = new Date(now);
        endD.setDate(endD.getDate() - w * 7);
        const startD = new Date(endD);
        startD.setDate(startD.getDate() - 6);
        const sKey = getLocalDateString(startD);
        const eKey = getLocalDateString(endD);
        buckets.push({
          label: `${sKey.slice(8, 10)}/${sKey.slice(5, 7)} a ${eKey.slice(8, 10)}/${eKey.slice(
            5,
            7
          )}`,
          start: sKey,
          end: eKey,
          revenue: 0,
          profit: 0,
        });
      }
      for (const s of completedSales) {
        const k = getLocalDateString(new Date(s.created_at));
        const b = buckets.find((x) => k >= x.start && k <= x.end);
        if (b) {
          b.revenue = roundCurrency(b.revenue + s.total_amount);
          b.profit = roundCurrency(b.profit + s.estimated_gross_profit);
        }
      }
      return buckets;
    }

    // Mensal: Últimos 6 meses
    const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    const buckets: Array<{ label: string; prefix: string; revenue: number; profit: number }> = [];
    for (let m = 5; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      buckets.push({
        label: `${monthNames[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`,
        prefix,
        revenue: 0,
        profit: 0,
      });
    }
    for (const s of completedSales) {
      const k = getLocalDateString(new Date(s.created_at)).slice(0, 7);
      const b = buckets.find((x) => x.prefix === k);
      if (b) {
        b.revenue = roundCurrency(b.revenue + s.total_amount);
        b.profit = roundCurrency(b.profit + s.estimated_gross_profit);
      }
    }
    return buckets;
  }, [sales, chartGranularity]);

  const maxChartRevenue = Math.max(100, ...chartData.map((d) => d.revenue));

  return (
    <>
      <Header
        title="Painel Administrativo & Indicadores"
        subtitle={`Visão em tempo real — ${currentOrganization?.name || "AdegaFlow"}`}
      />

      <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl">
        {/* Barra Superior de Filtros de Período e Ações Rápidas */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-2xl border border-zinc-800/80 bg-[#101216]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5 mr-1">
              <Calendar className="h-3.5 w-3.5 text-amber-400" /> Período de Análise:
            </span>
            {(
              [
                { id: "today", label: "Hoje" },
                { id: "7days", label: "7 Dias" },
                { id: "month", label: "Este Mês" },
                { id: "last_month", label: "Mês Passado" },
                { id: "all", label: "Tudo" },
                { id: "custom", label: "Personalizado" },
              ] as Array<{ id: PeriodFilter; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriodFilter(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  periodFilter === p.id
                    ? "bg-amber-500 text-black shadow-md shadow-amber-500/20"
                    : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {periodFilter === "custom" && (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-8 text-xs w-36"
              />
              <span className="text-xs text-zinc-500">até</span>
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-8 text-xs w-36"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <Link href="/produtos">
              <Button variant="secondary" size="sm">
                <Plus className="h-3.5 w-3.5" /> Novo Produto
              </Button>
            </Link>
            <Link href="/caixa">
              <Button variant="gold" size="sm">
                <ShoppingCart className="h-3.5 w-3.5" /> Ir para o PDV
              </Button>
            </Link>
          </div>
        </div>

        {/* Alertas Automáticos de Estoque Baixo e Sem Estoque */}
        {(metrics.outOfStockProducts.length > 0 || metrics.lowStockProducts.length > 0) && (
          <div className="p-4 sm:p-5 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-500/10 via-rose-500/10 to-[#101216] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3">
                <div
                  className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    metrics.outOfStockProducts.length > 0
                      ? "bg-rose-500/20 border-rose-500/40 text-rose-400"
                      : "bg-amber-500/20 border-amber-500/30 text-amber-400"
                  }`}
                >
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    Alerta Automático de Reposição de Estoque
                    {metrics.outOfStockProducts.length > 0 && (
                      <Badge variant="danger">
                        {metrics.outOfStockProducts.length} SEM ESTOQUE
                      </Badge>
                    )}
                  </h3>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    Você possui{" "}
                    <strong className="text-rose-400">
                      {metrics.outOfStockProducts.length} produto(s) sem estoque
                    </strong>{" "}
                    e{" "}
                    <strong className="text-amber-300">
                      {metrics.lowStockProducts.length} produto(s) no limite mínimo
                    </strong>
                    . Confira abaixo a quantidade sugerida para reposição imediata:
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline-gold"
                  size="sm"
                  onClick={() => setIndicatorModal("low_stock")}
                >
                  Ver Todos ({metrics.outOfStockProducts.length + metrics.lowStockProducts.length})
                </Button>
                <Link href="/estoque">
                  <Button size="sm">Repor Estoque Agora</Button>
                </Link>
              </div>
            </div>

            {/* Grade Automática com Nome, Quantidade Atual, Estoque Mínimo e Sugestão de Reposição */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {[...metrics.outOfStockProducts, ...metrics.lowStockProducts]
                .slice(0, 6)
                .map((p) => {
                  const isZero = p.stock_quantity <= 0;
                  const suggested = calculateSuggestedReplenishment(
                    p.stock_quantity,
                    p.min_stock
                  );
                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border text-xs flex flex-col justify-between gap-2 ${
                        isZero
                          ? "border-rose-500/50 bg-rose-950/30 shadow-sm shadow-rose-500/10"
                          : "border-amber-500/30 bg-zinc-900/80"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-white block truncate">
                            {p.name}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            {p.barcode || p.internal_code}
                          </span>
                        </div>
                        <Badge variant={isZero ? "danger" : "warning"}>
                          {isZero ? "SEM ESTOQUE" : "ESTOQUE BAIXO"}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800/80 text-[11px]">
                        <div>
                          <span className="text-zinc-400 block text-[10px]">Qtd. Atual</span>
                          <strong className={isZero ? "text-rose-400" : "text-amber-300"}>
                            {p.stock_quantity} {p.unit}
                          </strong>
                        </div>
                        <div>
                          <span className="text-zinc-400 block text-[10px]">Est. Mínimo</span>
                          <strong className="text-zinc-200">
                            {p.min_stock} {p.unit}
                          </strong>
                        </div>
                        <div className="text-right">
                          <span className="text-zinc-400 block text-[10px]">
                            Sugestão Reposição
                          </span>
                          <strong className="text-emerald-400">
                            +{suggested} {p.unit}
                          </strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Linha 1 de Indicadores Principais (Faturamento Hoje, Mês, Vendas, Ticket Médio) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5 border-zinc-800/90 hover:border-amber-500/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Faturamento Hoje
              </span>
              <div className="h-9 w-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <DollarSign className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-extrabold text-white">
                {formatCurrencyBRL(metrics.revenueToday)}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                {metrics.salesCountToday} venda(s) confirmada(s) hoje
              </p>
            </div>
          </Card>

          <Card className="p-5 border-zinc-800/90 hover:border-amber-500/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Faturamento do Mês
              </span>
              <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-extrabold text-white">
                {formatCurrencyBRL(metrics.revenueThisMonth)}
              </p>
              <div className="flex items-center gap-1.5 mt-1 text-xs">
                {metrics.growthPercent >= 0 ? (
                  <span className="text-emerald-400 flex items-center font-semibold">
                    <ArrowUpRight className="h-3.5 w-3.5" /> +{metrics.growthPercent}%
                  </span>
                ) : (
                  <span className="text-rose-400 flex items-center font-semibold">
                    <ArrowDownRight className="h-3.5 w-3.5" /> {metrics.growthPercent}%
                  </span>
                )}
                <span className="text-zinc-500 truncate">({dateRanges.label})</span>
              </div>
            </div>
          </Card>

          <Card className="p-5 border-zinc-800/90 hover:border-amber-500/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Vendas & Ticket Médio
              </span>
              <div className="h-9 w-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                <Receipt className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-extrabold text-white">
                {metrics.periodSalesCount}{" "}
                <span className="text-sm font-normal text-zinc-400">vendas</span>
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                Ticket Médio:{" "}
                <strong className="text-amber-400">
                  {formatCurrencyBRL(metrics.averageTicket)}
                </strong>
              </p>
            </div>
          </Card>

          <Card
            onClick={() => setIndicatorModal("financial_breakdown")}
            className="p-5 border-amber-500/30 bg-gradient-to-br from-[#16140e] to-[#101216] cursor-pointer hover:border-amber-400 transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Lucro Bruto Estimado
              </span>
              <div className="h-9 w-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-extrabold text-amber-400">
                {formatCurrencyBRL(metrics.grossProfit)}
              </p>
              <p className="text-xs text-zinc-400 mt-1 flex items-center justify-between">
                <span>CMV: {formatCurrencyBRL(metrics.periodCostOfGoods)}</span>
                <span className="text-amber-300 underline text-[11px]">Ver detalhes</span>
              </p>
            </div>
          </Card>
        </div>

        {/* Linha 2 de Indicadores (Despesas, Resultado Financeiro, Estoque Baixo, Sem Estoque) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5 border-zinc-800/90">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Total de Despesas
              </span>
              <div className="h-8 w-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
                <TrendingDown className="h-4 w-4" />
              </div>
            </div>
            <p className="text-xl font-bold text-white mt-2">
              {formatCurrencyBRL(metrics.periodExpensesTotal)}
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">
              Pagas: {formatCurrencyBRL(metrics.periodExpensesPaid)} | Pendentes:{" "}
              {formatCurrencyBRL(metrics.periodExpensesPending)}
            </p>
          </Card>

          <Card
            onClick={() => setIndicatorModal("financial_breakdown")}
            className="p-5 border-zinc-800/90 cursor-pointer hover:border-zinc-700"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Resultado do Período
              </span>
              <Badge variant={metrics.financialResult >= 0 ? "success" : "danger"}>
                {metrics.financialResult >= 0 ? "Positivo" : "Negativo"}
              </Badge>
            </div>
            <p
              className={`text-xl font-bold mt-2 ${
                metrics.financialResult >= 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {formatCurrencyBRL(metrics.financialResult)}
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">
              Lucro Bruto menos Despesas do período
            </p>
          </Card>

          <Card
            onClick={() => setIndicatorModal("low_stock")}
            className="p-5 border-zinc-800/90 cursor-pointer hover:border-amber-500/40"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Estoque Baixo
              </span>
              <div className="h-8 w-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Boxes className="h-4 w-4" />
              </div>
            </div>
            <p className="text-xl font-bold text-amber-400 mt-2">
              {metrics.lowStockProducts.length}{" "}
              <span className="text-xs font-normal text-zinc-400">produtos</span>
            </p>
            <p className="text-[11px] text-zinc-400 mt-1 underline">
              Abaixo ou igual ao estoque mínimo
            </p>
          </Card>

          <Card
            onClick={() => setIndicatorModal("out_of_stock")}
            className="p-5 border-zinc-800/90 cursor-pointer hover:border-rose-500/40"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Sem Estoque (Zerados)
              </span>
              <div className="h-8 w-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
                <PackageX className="h-4 w-4" />
              </div>
            </div>
            <p className="text-xl font-bold text-rose-400 mt-2">
              {metrics.outOfStockProducts.length}{" "}
              <span className="text-xs font-normal text-zinc-400">produtos</span>
            </p>
            <p className="text-[11px] text-zinc-400 mt-1 underline">
              Bloqueados para venda por padrão
            </p>
          </Card>
        </div>

        {/* Gráfico de Faturamento (Diário, Semanal, Mensal) & Produtos Mais Vendidos */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 flex flex-col justify-between">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
              <div>
                <CardTitle className="text-base font-bold text-white">
                  Evolução de Faturamento & Lucro Bruto
                </CardTitle>
                <CardDescription className="text-xs">
                  Dados reais calculados a partir das vendas confirmadas no banco de dados
                </CardDescription>
              </div>
              <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800 self-start">
                {(
                  [
                    { id: "daily", label: "Diário (7d)" },
                    { id: "weekly", label: "Semanal (4s)" },
                    { id: "monthly", label: "Mensal (6m)" },
                  ] as Array<{ id: ChartGranularity; label: string }>
                ).map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setChartGranularity(g.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      chartGranularity === g.id
                        ? "bg-amber-500 text-black font-semibold"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="pt-6">
              <div className="h-60 flex items-end gap-3 sm:gap-5 pt-6 pb-2 px-2">
                {chartData.map((bar, idx) => {
                  const heightPercent = Math.max(
                    4,
                    Math.round((bar.revenue / maxChartRevenue) * 100)
                  );
                  const profitPercent = Math.max(
                    bar.profit > 0 ? 3 : 0,
                    Math.round((bar.profit / maxChartRevenue) * 100)
                  );
                  return (
                    <div
                      key={idx}
                      className="flex-1 flex flex-col items-center gap-2 h-full justify-end group"
                    >
                      <div className="text-[10px] font-bold text-amber-400 opacity-85 group-hover:opacity-100 transition-opacity text-center">
                        {bar.revenue > 0 ? formatCurrencyBRL(bar.revenue) : "R$ 0"}
                      </div>
                      <div className="w-full max-w-[48px] bg-zinc-900/90 rounded-t-lg h-40 flex items-end p-1 border border-zinc-800/80 relative overflow-hidden">
                        <div
                          style={{ height: `${heightPercent}%` }}
                          className="w-full rounded-t bg-gradient-to-t from-amber-600 via-amber-500 to-amber-300 transition-all duration-300 relative"
                          title={`Faturamento: ${formatCurrencyBRL(
                            bar.revenue
                          )} | Lucro Bruto: ${formatCurrencyBRL(bar.profit)}`}
                        >
                          {profitPercent > 0 && (
                            <div
                              style={{
                                height: `${Math.min(
                                  100,
                                  Math.round((bar.profit / (bar.revenue || 1)) * 100)
                                )}%`,
                              }}
                              className="w-full bottom-0 absolute bg-emerald-500/40 border-t border-emerald-300/50"
                            />
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-zinc-400 text-center">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-4 mt-2 border-t border-zinc-800/80 text-xs text-zinc-400">
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-amber-400 inline-block" /> Faturamento
                    Bruto
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-emerald-500/60 inline-block" /> Margem /
                    Lucro Bruto
                  </span>
                </div>
                <span>
                  Caixa atual:{" "}
                  <strong className="text-white">
                    {openCashSession
                      ? formatCurrencyBRL(openCashSession.expected_cash_balance)
                      : "Fechado"}
                  </strong>
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Ranking de Produtos Mais Vendidos */}
          <Card className="flex flex-col justify-between">
            <CardHeader className="border-b border-zinc-800/80 pb-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                  <Award className="h-4 w-4 text-amber-400" /> Produtos Mais Vendidos
                </CardTitle>
                <Badge variant="gold">Top Giro</Badge>
              </div>
              <CardDescription className="text-xs">
                Ranking de saída no período selecionado
              </CardDescription>
            </CardHeader>

            <CardContent className="pt-4 flex-1">
              {metrics.topProducts.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  Nenhuma venda registrada neste período ainda. Realize vendas no PDV para visualizar o ranking de produtos.
                </div>
              ) : (
                <div className="space-y-3">
                  {metrics.topProducts.map((item, i) => (
                    <div
                      key={item.product_id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-900/60 border border-zinc-800/80"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="h-6 w-6 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-bold flex items-center justify-center shrink-0">
                          {i + 1}º
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                          <p className="text-[10px] text-zinc-400">
                            {item.category} • {item.qty} un vendidas
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        <p className="text-xs font-bold text-amber-400">
                          {formatCurrencyBRL(item.revenue)}
                        </p>
                        <p className="text-[10px] text-emerald-400">
                          Lucro: {formatCurrencyBRL(item.profit)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Vendas Recentes */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-zinc-800/80 pb-4">
            <div>
              <CardTitle className="text-base font-bold text-white">
                Últimas Operações de Venda (PDV)
              </CardTitle>
              <CardDescription className="text-xs">
                Histórico em tempo real das vendas registradas no balcão
              </CardDescription>
            </div>
            <Link href="/vendas">
              <Button variant="secondary" size="sm">
                Ver Histórico Completo
              </Button>
            </Link>
          </CardHeader>

          <CardContent className="pt-4">
            {sales.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-xs text-zinc-400">
                  Nenhuma venda registrada até o momento.
                </p>
                <Link href="/caixa">
                  <Button size="sm">Iniciar Primeira Venda no PDV</Button>
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400 uppercase text-[10px] tracking-wider">
                      <th className="py-2.5 px-3">Nº Venda</th>
                      <th className="py-2.5 px-3">Data / Hora</th>
                      <th className="py-2.5 px-3">Itens</th>
                      <th className="py-2.5 px-3">Pagamento</th>
                      <th className="py-2.5 px-3">Operador</th>
                      <th className="py-2.5 px-3">Valor Final</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {sales.slice(0, 8).map((sale) => (
                      <tr key={sale.id} className="hover:bg-zinc-900/50">
                        <td className="py-2.5 px-3 font-mono font-semibold text-amber-400">
                          {sale.sale_number}
                        </td>
                        <td className="py-2.5 px-3 text-zinc-300">
                          {formatDateTimeBR(sale.created_at)}
                        </td>
                        <td className="py-2.5 px-3 text-zinc-300">
                          {sale.total_items_count} item(ns)
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge variant="outline">
                            {translatePaymentMethod(sale.payment_method)}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-zinc-400">{sale.operator_name}</td>
                        <td className="py-2.5 px-3 font-bold text-white">
                          {formatCurrencyBRL(sale.total_amount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge variant={sale.status === "COMPLETED" ? "success" : "danger"}>
                            {sale.status === "COMPLETED" ? "Concluída" : "Cancelada"}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedSale(sale)}
                          >
                            <Eye className="h-3.5 w-3.5" /> Detalhes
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
      </main>

      {/* Modal de Detalhes de Venda */}
      <Modal
        isOpen={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
        title={`Detalhes da Venda ${selectedSale?.sale_number || ""}`}
        description={`Registrada em ${formatDateTimeBR(selectedSale?.created_at)} por ${
          selectedSale?.operator_name
        }`}
      >
        {selectedSale && (
          <div className="space-y-4 text-xs">
            <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-xl p-3 bg-zinc-900/50">
              {selectedSale.items.map((it, i) => (
                <div key={i} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-white">{it.product_name}</p>
                    <p className="text-zinc-400">
                      {it.quantity} {it.unit} x {formatCurrencyBRL(it.unit_price)}
                    </p>
                  </div>
                  <span className="font-bold text-white">{formatCurrencyBRL(it.subtotal)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 p-3 rounded-xl bg-zinc-900/80 border border-zinc-800">
              <div className="flex justify-between text-zinc-400">
                <span>Subtotal Bruto:</span>
                <span>{formatCurrencyBRL(selectedSale.subtotal)}</span>
              </div>
              {selectedSale.discount_amount > 0 && (
                <div className="flex justify-between text-amber-400">
                  <span>Desconto Concedido:</span>
                  <span>- {formatCurrencyBRL(selectedSale.discount_amount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-white pt-1 border-t border-zinc-800">
                <span>Total Pago:</span>
                <span className="text-amber-400">
                  {formatCurrencyBRL(selectedSale.total_amount)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-400 text-[11px] pt-1">
                <span>Lucro Bruto Estimado desta venda:</span>
                <span>{formatCurrencyBRL(selectedSale.estimated_gross_profit)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setSelectedSale(null)}>
                Fechar
              </Button>
              <Link href="/vendas">
                <Button>Ir para Vendas & Comprovantes</Button>
              </Link>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de Detalhamento de Indicadores (Estoque Baixo / Sem Estoque / Composição Financeira) */}
      <Modal
        isOpen={Boolean(indicatorModal)}
        onClose={() => setIndicatorModal(null)}
        title={
          indicatorModal === "low_stock"
            ? "Produtos com Estoque Baixo"
            : indicatorModal === "out_of_stock"
            ? "Produtos Sem Estoque (Esgotados)"
            : "Composição do Resultado Financeiro"
        }
        description="Dados auditáveis em tempo real da sua adega"
      >
        {indicatorModal === "financial_breakdown" && (
          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/70 space-y-2">
              <div className="flex justify-between">
                <span className="text-zinc-400">1. Faturamento Líquido de Vendas:</span>
                <strong className="text-white">{formatCurrencyBRL(metrics.periodRevenue)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  2. (-) Custo das Mercadorias Vendidas (CMV):
                </span>
                <strong className="text-rose-400">
                  - {formatCurrencyBRL(metrics.periodCostOfGoods)}
                </strong>
              </div>
              <div className="flex justify-between pt-2 border-t border-zinc-800 text-amber-400 font-bold">
                <span>(=) Lucro Bruto Estimado:</span>
                <span>{formatCurrencyBRL(metrics.grossProfit)}</span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-zinc-400">3. (-) Despesas Operacionais do Período:</span>
                <strong className="text-rose-400">
                  - {formatCurrencyBRL(metrics.periodExpensesTotal)}
                </strong>
              </div>
              <div className="flex justify-between pt-2 border-t border-zinc-800 text-sm font-extrabold">
                <span className="text-white">(=) Resultado Financeiro Líquido:</span>
                <span
                  className={
                    metrics.financialResult >= 0 ? "text-emerald-400" : "text-rose-400"
                  }
                >
                  {formatCurrencyBRL(metrics.financialResult)}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Nota: O Lucro Bruto utiliza o preço de custo registrado em cada produto no momento da venda. O Resultado Financeiro deduz todas as despesas operacionais (aluguel, energia, fornecedores, etc.) registradas no período.
            </p>
          </div>
        )}

        {(indicatorModal === "low_stock" || indicatorModal === "out_of_stock") && (
          <div className="space-y-3 text-xs">
            {(indicatorModal === "low_stock"
              ? [...metrics.outOfStockProducts, ...metrics.lowStockProducts]
              : metrics.outOfStockProducts
            ).length === 0 ? (
              <p className="text-zinc-400 py-6 text-center">
                Nenhum produto encontrado nesta condição! Seu estoque está regular.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-zinc-800 border border-zinc-800 rounded-xl p-3 bg-zinc-900/50">
                {(indicatorModal === "low_stock"
                  ? [...metrics.outOfStockProducts, ...metrics.lowStockProducts]
                  : metrics.outOfStockProducts
                ).map((p) => {
                  const suggested = calculateSuggestedReplenishment(
                    p.stock_quantity,
                    p.min_stock
                  );
                  return (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-white">{p.name}</p>
                        <p className="text-zinc-400">
                          Atual: <strong className="text-white">{p.stock_quantity} {p.unit}</strong> • Mínimo:{" "}
                          <strong className="text-white">{p.min_stock} {p.unit}</strong> • Sugestão de Reposição:{" "}
                          <strong className="text-emerald-400">+{suggested} {p.unit}</strong>
                        </p>
                      </div>
                      <Badge variant={p.stock_quantity <= 0 ? "danger" : "warning"}>
                        {p.stock_quantity <= 0
                          ? "SEM ESTOQUE"
                          : `Saldo: ${p.stock_quantity} ${p.unit}`}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setIndicatorModal(null)}>
                Fechar
              </Button>
              <Link href="/estoque">
                <Button>Ir para Reposição de Estoque</Button>
              </Link>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
