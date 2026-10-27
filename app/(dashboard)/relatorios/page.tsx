"use client";

import React, { useState, useMemo } from "react";
import { useTenant } from "@/components/tenant/tenant-provider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  getLocalDateString,
  getPaymentMethodLabel,
  getStockMovementTypeLabel,
} from "@/lib/utils";
import {
  BarChart3,
  Download,
  Printer,
  Calendar,
  DollarSign,
  CreditCard,
  Award,
  AlertTriangle,
  History,
  PackagePlus,
  TrendingDown,
  TrendingUp,
  Wallet,
  Lock,
  Ban,
} from "lucide-react";

type ReportType =
  | "revenue_period"
  | "sales_by_payment"
  | "top_products"
  | "low_stock"
  | "stock_movements"
  | "merchandise_entries"
  | "expenses_by_category"
  | "gross_profit"
  | "financial_result"
  | "cash_closings"
  | "cancellations_discounts";

const REPORT_TABS: Array<{ id: ReportType; label: string; icon: React.ElementType }> = [
  { id: "revenue_period", label: "1. Faturamento por Período", icon: DollarSign },
  { id: "sales_by_payment", label: "2. Vendas por Pagamento", icon: CreditCard },
  { id: "top_products", label: "3. Produtos Mais Vendidos", icon: Award },
  { id: "low_stock", label: "4. Baixo Estoque / Sem Estoque", icon: AlertTriangle },
  { id: "stock_movements", label: "5. Histórico de Movimentações", icon: History },
  { id: "merchandise_entries", label: "6. Entradas de Mercadorias", icon: PackagePlus },
  { id: "expenses_by_category", label: "7. Despesas por Categoria", icon: TrendingDown },
  { id: "gross_profit", label: "8. Lucro Bruto Estimado", icon: TrendingUp },
  { id: "financial_result", label: "9. Resultado Financeiro", icon: Wallet },
  { id: "cash_closings", label: "10. Fechamentos de Caixa", icon: Lock },
  { id: "cancellations_discounts", label: "11. Cancelamentos e Descontos", icon: Ban },
];

export default function RelatoriosPage() {
  const { sales, products, stockMovements, expenses, cashSessions } = useTenant();

  const [activeReport, setActiveReport] = useState<ReportType>("revenue_period");
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return getLocalDateString(d);
  });
  const [dateTo, setDateTo] = useState(() => getLocalDateString(new Date()));

  const periodSales = useMemo(() => {
    return sales.filter((s) => {
      const d = getLocalDateString(new Date(s.created_at));
      return d >= dateFrom && d <= dateTo;
    });
  }, [sales, dateFrom, dateTo]);

  const completedSales = useMemo(
    () => periodSales.filter((s) => s.status === "COMPLETED"),
    [periodSales]
  );

  const periodMovements = useMemo(() => {
    return stockMovements.filter((m) => {
      const d = getLocalDateString(new Date(m.created_at));
      return d >= dateFrom && d <= dateTo;
    });
  }, [stockMovements, dateFrom, dateTo]);

  const periodExpenses = useMemo(() => {
    return expenses.filter((e) => e.due_date >= dateFrom && e.due_date <= dateTo);
  }, [expenses, dateFrom, dateTo]);

  // 1. Faturamento por dia no período
  const revenueByDay = useMemo(() => {
    const map = new Map<
      string,
      { date: string; count: number; subtotal: number; discounts: number; total: number; profit: number }
    >();
    for (const s of completedSales) {
      const d = getLocalDateString(new Date(s.created_at));
      const row = map.get(d) || { date: d, count: 0, subtotal: 0, discounts: 0, total: 0, profit: 0 };
      row.count += 1;
      row.subtotal += s.subtotal;
      row.discounts += s.discount_amount;
      row.total += s.total_amount;
      row.profit += s.estimated_gross_profit;
      map.set(d, row);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [completedSales]);

  // 2. Vendas por forma de pagamento
  const salesByPayment = useMemo(() => {
    const map = new Map<string, { method: string; count: number; amount: number }>();
    for (const s of completedSales) {
      for (const p of s.payments) {
        const label = getPaymentMethodLabel(p.method);
        const cur = map.get(p.method) || { method: label, count: 0, amount: 0 };
        cur.count += 1;
        cur.amount += p.amount;
        map.set(p.method, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [completedSales]);

  // 3. Produtos mais vendidos
  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      {
        product_id: string;
        name: string;
        code: string;
        category: string;
        qty: number;
        revenue: number;
        cost: number;
        profit: number;
      }
    >();
    for (const s of completedSales) {
      for (const item of s.items) {
        const cur = map.get(item.product_id) || {
          product_id: item.product_id,
          name: item.product_name,
          code: item.internal_code,
          category: item.category_name,
          qty: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
        };
        const costTotal = item.unit_cost * item.quantity;
        cur.qty += item.quantity;
        cur.revenue += item.subtotal;
        cur.cost += costTotal;
        cur.profit += item.subtotal - costTotal;
        map.set(item.product_id, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.qty - a.qty);
  }, [completedSales]);

  // 4. Produtos com baixo estoque
  const lowStockProducts = useMemo(() => {
    return products
      .filter((p) => p.active && p.stock_quantity <= p.min_stock)
      .sort((a, b) => a.stock_quantity - b.stock_quantity);
  }, [products]);

  // 6. Entradas de mercadorias
  const merchandiseEntries = useMemo(() => {
    return periodMovements.filter((m) => m.type === "ENTRY");
  }, [periodMovements]);

  // 7. Despesas por categoria
  const expensesByCategory = useMemo(() => {
    const map = new Map<
      string,
      { category: string; count: number; paid: number; pending: number; total: number }
    >();
    for (const e of periodExpenses) {
      const cur = map.get(e.category) || {
        category: e.category,
        count: 0,
        paid: 0,
        pending: 0,
        total: 0,
      };
      cur.count += 1;
      if (e.status === "paid") cur.paid += e.amount;
      else cur.pending += e.amount;
      cur.total += e.amount;
      map.set(e.category, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [periodExpenses]);

  // 9. Resultado Financeiro Consolidado
  const financialSummary = useMemo(() => {
    const grossSales = completedSales.reduce((acc, s) => acc + s.subtotal, 0);
    const discounts = completedSales.reduce((acc, s) => acc + s.discount_amount, 0);
    const netRevenue = completedSales.reduce((acc, s) => acc + s.total_amount, 0);
    const cmv = completedSales.reduce((acc, s) => acc + s.total_cost, 0);
    const grossProfit = netRevenue - cmv;
    const totalExpenses = periodExpenses.reduce((acc, e) => acc + e.amount, 0);
    const netResult = grossProfit - totalExpenses;

    return {
      grossSales,
      discounts,
      netRevenue,
      cmv,
      grossProfit,
      totalExpenses,
      netResult,
    };
  }, [completedSales, periodExpenses]);

  // 11. Cancelamentos e Descontos
  const cancellationsAndDiscounts = useMemo(() => {
    const canceled = periodSales.filter((s) => s.status === "CANCELED");
    const discounted = completedSales.filter((s) => s.discount_amount > 0);
    return { canceled, discounted };
  }, [periodSales, completedSales]);

  const handleExportCSV = () => {
    let csvContent = "data:text/csv;charset=utf-8,";
    if (activeReport === "revenue_period") {
      csvContent += "Data,Vendas,Subtotal,Descontos,Total Liquido,Lucro Bruto\n";
      revenueByDay.forEach((r) => {
        csvContent += `${r.date},${r.count},${r.subtotal.toFixed(2)},${r.discounts.toFixed(
          2
        )},${r.total.toFixed(2)},${r.profit.toFixed(2)}\n`;
      });
    } else if (activeReport === "top_products") {
      csvContent += "Codigo,Produto,Categoria,Qtd Vendida,Faturamento,Custo,Lucro Bruto\n";
      topProducts.forEach((p) => {
        csvContent += `${p.code},"${p.name}","${p.category}",${p.qty},${p.revenue.toFixed(
          2
        )},${p.cost.toFixed(2)},${p.profit.toFixed(2)}\n`;
      });
    } else {
      csvContent += "Relatorio,Periodo Inicio,Periodo Fim,Faturamento Liquido,Lucro Bruto,Despesas,Resultado\n";
      csvContent += `${activeReport},${dateFrom},${dateTo},${financialSummary.netRevenue.toFixed(
        2
      )},${financialSummary.grossProfit.toFixed(2)},${financialSummary.totalExpenses.toFixed(
        2
      )},${financialSummary.netResult.toFixed(2)}\n`;
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `relatorio_${activeReport}_${dateFrom}_${dateTo}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
            <BarChart3 className="h-6 w-6 text-amber-400" />
            Central de Relatórios Gerenciais
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Análise completa dos 11 indicadores operacionais, estoque, compras e resultados financeiros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1.5">
            <Calendar className="h-4 w-4 text-amber-400 ml-1.5" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 rounded-lg border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200"
            />
            <span className="text-xs text-zinc-500">até</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 rounded-lg border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200"
            />
          </div>

          <Button variant="outline" size="sm" onClick={handleExportCSV}>
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Imprimir
          </Button>
        </div>
      </div>

      {/* Seletor dos 11 Relatórios */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {REPORT_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeReport === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveReport(tab.id)}
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-all cursor-pointer ${
                isActive
                  ? "border-amber-500 bg-amber-500/15 text-amber-300 shadow-sm"
                  : "border-zinc-800/80 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-amber-400" : "text-zinc-500"}`} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Conteúdo Dinâmico do Relatório Selecionado */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {REPORT_TABS.find((t) => t.id === activeReport)?.label}
          </CardTitle>
          <CardDescription>
            Período selecionado: {formatDateBR(dateFrom)} até {formatDateBR(dateTo)}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {/* 1. FATURAMENTO POR PERÍODO */}
          {activeReport === "revenue_period" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Data</th>
                    <th className="py-3 px-3">Qtd. Vendas</th>
                    <th className="py-3 px-3">Venda Bruta</th>
                    <th className="py-3 px-3">Descontos</th>
                    <th className="py-3 px-3">Faturamento Líquido</th>
                    <th className="py-3 px-3">Lucro Bruto Est.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {revenueByDay.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-zinc-500">
                        Nenhuma venda concluída neste período.
                      </td>
                    </tr>
                  ) : (
                    revenueByDay.map((r) => (
                      <tr key={r.date}>
                        <td className="py-3 px-3 font-medium text-zinc-200">
                          {formatDateBR(r.date)}
                        </td>
                        <td className="py-3 px-3 text-zinc-300">{r.count}</td>
                        <td className="py-3 px-3 text-zinc-300">{formatCurrencyBRL(r.subtotal)}</td>
                        <td className="py-3 px-3 text-amber-400">
                          -{formatCurrencyBRL(r.discounts)}
                        </td>
                        <td className="py-3 px-3 font-bold text-amber-400">
                          {formatCurrencyBRL(r.total)}
                        </td>
                        <td className="py-3 px-3 font-bold text-emerald-400">
                          {formatCurrencyBRL(r.profit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 2. VENDAS POR FORMA DE PAGAMENTO */}
          {activeReport === "sales_by_payment" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Forma de Pagamento</th>
                    <th className="py-3 px-3">Qtd. Transações</th>
                    <th className="py-3 px-3">Total Recebido</th>
                    <th className="py-3 px-3">Participação (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {salesByPayment.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-zinc-500">
                        Nenhum recebimento registrado no período.
                      </td>
                    </tr>
                  ) : (
                    salesByPayment.map((p) => {
                      const pct =
                        financialSummary.netRevenue > 0
                          ? ((p.amount / financialSummary.netRevenue) * 100).toFixed(1)
                          : "0.0";
                      return (
                        <tr key={p.method}>
                          <td className="py-3 px-3 font-semibold text-zinc-100">{p.method}</td>
                          <td className="py-3 px-3 text-zinc-300">{p.count}</td>
                          <td className="py-3 px-3 font-bold text-amber-400">
                            {formatCurrencyBRL(p.amount)}
                          </td>
                          <td className="py-3 px-3 text-zinc-300">{pct}%</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 3. PRODUTOS MAIS VENDIDOS */}
          {activeReport === "top_products" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Código</th>
                    <th className="py-3 px-3">Produto</th>
                    <th className="py-3 px-3">Categoria</th>
                    <th className="py-3 px-3">Qtd. Vendida</th>
                    <th className="py-3 px-3">Receita Gerada</th>
                    <th className="py-3 px-3">CMV Total</th>
                    <th className="py-3 px-3">Lucro Bruto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {topProducts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-zinc-500">
                        Nenhum item vendido neste período.
                      </td>
                    </tr>
                  ) : (
                    topProducts.map((p) => (
                      <tr key={p.product_id}>
                        <td className="py-3 px-3 font-mono text-amber-400">{p.code}</td>
                        <td className="py-3 px-3 font-semibold text-zinc-100">{p.name}</td>
                        <td className="py-3 px-3 text-zinc-400">{p.category}</td>
                        <td className="py-3 px-3 font-bold text-zinc-100">{p.qty}</td>
                        <td className="py-3 px-3 font-bold text-amber-400">
                          {formatCurrencyBRL(p.revenue)}
                        </td>
                        <td className="py-3 px-3 text-zinc-400">{formatCurrencyBRL(p.cost)}</td>
                        <td className="py-3 px-3 font-bold text-emerald-400">
                          {formatCurrencyBRL(p.profit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 4. PRODUTOS COM BAIXO ESTOQUE */}
          {activeReport === "low_stock" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Código</th>
                    <th className="py-3 px-3">Produto</th>
                    <th className="py-3 px-3">Fornecedor</th>
                    <th className="py-3 px-3">Saldo Atual</th>
                    <th className="py-3 px-3">Estoque Mínimo</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {lowStockProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-emerald-400">
                        Excelente! Todos os produtos ativos estão acima do estoque mínimo.
                      </td>
                    </tr>
                  ) : (
                    lowStockProducts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-3 font-mono text-amber-400">{p.internal_code}</td>
                        <td className="py-3 px-3 font-semibold text-zinc-100">{p.name}</td>
                        <td className="py-3 px-3 text-zinc-400">
                          {p.supplier_name || "Não informado"}
                        </td>
                        <td className="py-3 px-3 font-bold text-red-400">
                          {p.stock_quantity} {p.unit}
                        </td>
                        <td className="py-3 px-3 text-zinc-300">
                          {p.min_stock} {p.unit}
                        </td>
                        <td className="py-3 px-3">
                          {p.stock_quantity <= 0 ? (
                            <Badge variant="danger">Sem Estoque</Badge>
                          ) : (
                            <Badge variant="warning">Repor Urgente</Badge>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 5. HISTÓRICO DE MOVIMENTAÇÕES */}
          {activeReport === "stock_movements" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Data / Hora</th>
                    <th className="py-3 px-3">Produto</th>
                    <th className="py-3 px-3">Tipo</th>
                    <th className="py-3 px-3">Qtd.</th>
                    <th className="py-3 px-3">Saldo (Ant → Novo)</th>
                    <th className="py-3 px-3">Motivo</th>
                    <th className="py-3 px-3">Operador</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {periodMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 px-3 text-zinc-400">{formatDateTimeBR(m.created_at)}</td>
                      <td className="py-3 px-3 font-semibold text-zinc-100">{m.product_name}</td>
                      <td className="py-3 px-3">
                        <Badge variant="default">{getStockMovementTypeLabel(m.type)}</Badge>
                      </td>
                      <td className="py-3 px-3 font-bold text-zinc-200">{m.quantity}</td>
                      <td className="py-3 px-3 font-mono text-zinc-300">
                        {m.previous_stock} → {m.new_stock}
                      </td>
                      <td className="py-3 px-3 text-zinc-400">{m.reason}</td>
                      <td className="py-3 px-3 text-zinc-300">{m.user_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 6. ENTRADAS DE MERCADORIAS */}
          {activeReport === "merchandise_entries" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Data</th>
                    <th className="py-3 px-3">Produto</th>
                    <th className="py-3 px-3">Fornecedor</th>
                    <th className="py-3 px-3">Qtd. Entrada</th>
                    <th className="py-3 px-3">Custo Unit.</th>
                    <th className="py-3 px-3">Custo Total</th>
                    <th className="py-3 px-3">Responsável</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {merchandiseEntries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-zinc-500">
                        Nenhuma entrada de mercadoria registrada no período.
                      </td>
                    </tr>
                  ) : (
                    merchandiseEntries.map((m) => (
                      <tr key={m.id}>
                        <td className="py-3 px-3 text-zinc-400">
                          {formatDateTimeBR(m.created_at)}
                        </td>
                        <td className="py-3 px-3 font-semibold text-zinc-100">
                          {m.product_name}
                        </td>
                        <td className="py-3 px-3 text-zinc-300">
                          {m.supplier_name || "Entrada Direta"}
                        </td>
                        <td className="py-3 px-3 font-bold text-emerald-400">+{m.quantity}</td>
                        <td className="py-3 px-3 text-zinc-300">
                          {formatCurrencyBRL(m.unit_cost || 0)}
                        </td>
                        <td className="py-3 px-3 font-bold text-amber-400">
                          {formatCurrencyBRL(m.total_cost || 0)}
                        </td>
                        <td className="py-3 px-3 text-zinc-400">{m.user_name}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 7. DESPESAS POR CATEGORIA */}
          {activeReport === "expenses_by_category" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Categoria de Despesa</th>
                    <th className="py-3 px-3">Qtd. Contas</th>
                    <th className="py-3 px-3">Valor Pago</th>
                    <th className="py-3 px-3">Valor Pendente</th>
                    <th className="py-3 px-3">Total da Categoria</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {expensesByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-zinc-500">
                        Nenhuma despesa registrada no período.
                      </td>
                    </tr>
                  ) : (
                    expensesByCategory.map((c) => (
                      <tr key={c.category}>
                        <td className="py-3 px-3 font-semibold text-zinc-100">{c.category}</td>
                        <td className="py-3 px-3 text-zinc-300">{c.count}</td>
                        <td className="py-3 px-3 text-emerald-400">{formatCurrencyBRL(c.paid)}</td>
                        <td className="py-3 px-3 text-amber-400">
                          {formatCurrencyBRL(c.pending)}
                        </td>
                        <td className="py-3 px-3 font-bold text-red-400">
                          {formatCurrencyBRL(c.total)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 8. LUCRO BRUTO ESTIMADO */}
          {activeReport === "gross_profit" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <span className="text-xs text-zinc-400">Faturamento Líquido de Vendas</span>
                  <p className="text-xl font-bold text-amber-400 mt-1">
                    {formatCurrencyBRL(financialSummary.netRevenue)}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <span className="text-xs text-zinc-400">
                    Custo das Mercadorias Vendidas (CMV)
                  </span>
                  <p className="text-xl font-bold text-zinc-200 mt-1">
                    {formatCurrencyBRL(financialSummary.cmv)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <span className="text-xs text-emerald-300">Lucro Bruto Estimado</span>
                  <p className="text-xl font-bold text-emerald-400 mt-1">
                    {formatCurrencyBRL(financialSummary.grossProfit)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 9. RESULTADO FINANCEIRO */}
          {activeReport === "financial_result" && (
            <div className="max-w-xl space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 text-sm">
              <div className="flex justify-between text-zinc-300">
                <span>(+) Receita Bruta de Vendas:</span>
                <span>{formatCurrencyBRL(financialSummary.grossSales)}</span>
              </div>
              <div className="flex justify-between text-amber-400">
                <span>(-) Descontos Concedidos no PDV:</span>
                <span>-{formatCurrencyBRL(financialSummary.discounts)}</span>
              </div>
              <div className="flex justify-between font-semibold text-zinc-100 border-t border-zinc-800 pt-2">
                <span>(=) Receita Operacional Líquida:</span>
                <span>{formatCurrencyBRL(financialSummary.netRevenue)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>(-) Custo das Mercadorias Vendidas (CMV):</span>
                <span>-{formatCurrencyBRL(financialSummary.cmv)}</span>
              </div>
              <div className="flex justify-between font-semibold text-emerald-400 border-t border-zinc-800 pt-2">
                <span>(=) Lucro Bruto Estimado:</span>
                <span>{formatCurrencyBRL(financialSummary.grossProfit)}</span>
              </div>
              <div className="flex justify-between text-red-400">
                <span>(-) Despesas Operacionais do Período:</span>
                <span>-{formatCurrencyBRL(financialSummary.totalExpenses)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold border-t border-zinc-700 pt-3">
                <span className="text-zinc-100">(=) Resultado Financeiro Líquido:</span>
                <span
                  className={
                    financialSummary.netResult >= 0 ? "text-emerald-400" : "text-red-400"
                  }
                >
                  {formatCurrencyBRL(financialSummary.netResult)}
                </span>
              </div>
            </div>
          )}

          {/* 10. FECHAMENTOS DE CAIXA */}
          {activeReport === "cash_closings" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-3 px-3">Abertura</th>
                    <th className="py-3 px-3">Fechamento</th>
                    <th className="py-3 px-3">Operador</th>
                    <th className="py-3 px-3">Esperado (Espécie)</th>
                    <th className="py-3 px-3">Contado (Físico)</th>
                    <th className="py-3 px-3">Diferença</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {cashSessions.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-3 text-zinc-300">{formatDateTimeBR(c.opened_at)}</td>
                      <td className="py-3 px-3 text-zinc-400">
                        {c.closed_at ? formatDateTimeBR(c.closed_at) : "Aberto"}
                      </td>
                      <td className="py-3 px-3 font-medium text-zinc-200">{c.opened_by_name}</td>
                      <td className="py-3 px-3 font-bold text-amber-400">
                        {formatCurrencyBRL(c.expected_cash_balance)}
                      </td>
                      <td className="py-3 px-3 font-bold text-zinc-100">
                        {c.counted_cash_balance !== null && c.counted_cash_balance !== undefined
                          ? formatCurrencyBRL(c.counted_cash_balance)
                          : "—"}
                      </td>
                      <td className="py-3 px-3 font-bold">
                        {c.difference_amount !== null && c.difference_amount !== undefined
                          ? formatCurrencyBRL(c.difference_amount)
                          : "—"}
                      </td>
                      <td className="py-3 px-3">
                        <Badge variant={c.status === "OPEN" ? "success" : "default"}>
                          {c.status === "OPEN" ? "Aberto" : "Fechado"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 11. CANCELAMENTOS E DESCONTOS CONCEDIDOS */}
          {activeReport === "cancellations_discounts" && (
            <div className="space-y-6">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-red-400 mb-2">
                  Vendas Canceladas e Estornadas ({cancellationsAndDiscounts.canceled.length})
                </h4>
                <div className="overflow-x-auto rounded-xl border border-zinc-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-400">
                        <th className="py-2.5 px-3">Nº Venda</th>
                        <th className="py-2.5 px-3">Data Cancelamento</th>
                        <th className="py-2.5 px-3">Valor Estornado</th>
                        <th className="py-2.5 px-3">Responsável</th>
                        <th className="py-2.5 px-3">Motivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {cancellationsAndDiscounts.canceled.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-zinc-500">
                            Nenhuma venda cancelada no período.
                          </td>
                        </tr>
                      ) : (
                        cancellationsAndDiscounts.canceled.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 px-3 font-mono text-amber-400">
                              {s.sale_number}
                            </td>
                            <td className="py-2.5 px-3 text-zinc-400">
                              {s.canceled_at ? formatDateTimeBR(s.canceled_at) : "-"}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-red-400">
                              {formatCurrencyBRL(s.total_amount)}
                            </td>
                            <td className="py-2.5 px-3 text-zinc-300">{s.canceled_by_name}</td>
                            <td className="py-2.5 px-3 text-zinc-400">{s.cancellation_reason}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-2">
                  Vendas com Descontos Concedidos ({cancellationsAndDiscounts.discounted.length})
                </h4>
                <div className="overflow-x-auto rounded-xl border border-zinc-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-400">
                        <th className="py-2.5 px-3">Nº Venda</th>
                        <th className="py-2.5 px-3">Data</th>
                        <th className="py-2.5 px-3">Subtotal</th>
                        <th className="py-2.5 px-3">Desconto</th>
                        <th className="py-2.5 px-3">Total Final</th>
                        <th className="py-2.5 px-3">Operador</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {cancellationsAndDiscounts.discounted.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-zinc-500">
                            Nenhum desconto aplicado no período.
                          </td>
                        </tr>
                      ) : (
                        cancellationsAndDiscounts.discounted.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 px-3 font-mono text-amber-400">
                              {s.sale_number}
                            </td>
                            <td className="py-2.5 px-3 text-zinc-400">
                              {formatDateTimeBR(s.created_at)}
                            </td>
                            <td className="py-2.5 px-3 text-zinc-300">
                              {formatCurrencyBRL(s.subtotal)}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-amber-400">
                              -{formatCurrencyBRL(s.discount_amount)}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-zinc-100">
                              {formatCurrencyBRL(s.total_amount)}
                            </td>
                            <td className="py-2.5 px-3 text-zinc-300">{s.operator_name}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
