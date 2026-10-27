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
  getPaymentMethodLabel,
} from "@/lib/utils";
import { Sale, PaymentMethod } from "@/types/database";
import {
  Receipt,
  Search,
  Printer,
  Ban,
  Eye,
  Calendar,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wallet,
  CreditCard,
  QrCode,
  Split,
  UserCheck,
  Filter,
} from "lucide-react";

export default function VendasPage() {
  const { sales, currentOrganization, currentUser, cancelSale } = useTenant();

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "COMPLETED" | "CANCELED">("ALL");
  const [methodFilter, setMethodFilter] = useState<"ALL" | PaymentMethod>("ALL");
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return getLocalDateString(d);
  });
  const [dateTo, setDateTo] = useState(() => getLocalDateString(new Date()));

  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [saleToCancel, setSaleToCancel] = useState<Sale | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const canCancelSales =
    currentUser?.role === "owner" || Boolean(currentUser?.permissions.can_cancel_sales);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const saleDate = getLocalDateString(new Date(s.created_at));
      if (dateFrom && saleDate < dateFrom) return false;
      if (dateTo && saleDate > dateTo) return false;
      if (statusFilter !== "ALL" && s.status !== statusFilter) return false;
      if (methodFilter !== "ALL" && s.payment_method !== methodFilter) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchNumber = s.sale_number.toLowerCase().includes(q);
        const matchOperator = s.operator_name.toLowerCase().includes(q);
        const matchCustomer = (s.customer_name || "").toLowerCase().includes(q);
        const matchProduct = s.items.some(
          (i) =>
            i.product_name.toLowerCase().includes(q) ||
            i.internal_code.toLowerCase().includes(q) ||
            (i.barcode && i.barcode.toLowerCase().includes(q))
        );
        if (!matchNumber && !matchOperator && !matchCustomer && !matchProduct) return false;
      }

      return true;
    });
  }, [sales, dateFrom, dateTo, statusFilter, methodFilter, searchTerm]);

  const metrics = useMemo(() => {
    const completed = filteredSales.filter((s) => s.status === "COMPLETED");
    const canceled = filteredSales.filter((s) => s.status === "CANCELED");
    const revenue = completed.reduce((acc, s) => acc + s.total_amount, 0);
    const discounts = completed.reduce((acc, s) => acc + s.discount_amount, 0);
    const canceledAmount = canceled.reduce((acc, s) => acc + s.total_amount, 0);

    return {
      completedCount: completed.length,
      canceledCount: canceled.length,
      revenue,
      discounts,
      canceledAmount,
    };
  }, [filteredSales]);

  const handleOpenCancelModal = (sale: Sale) => {
    setActionError(null);
    setSaleToCancel(sale);
    setCancelReason("");
    setIsCancelModalOpen(true);
  };

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saleToCancel) return;
    setActionError(null);

    try {
      const updated = cancelSale(saleToCancel.id, cancelReason);
      setIsCancelModalOpen(false);
      setSaleToCancel(null);
      if (selectedSale?.id === updated.id) {
        setSelectedSale(updated);
      }
      setActionSuccess(
        `Venda ${updated.sale_number} cancelada com sucesso! Estoque dos produtos e saldo de caixa foram estornados automaticamente.`
      );
      setTimeout(() => setActionSuccess(null), 6000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Erro ao cancelar venda.");
    }
  };

  const handlePrintReceipt = (sale: Sale) => {
    setSelectedSale(sale);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
            <Receipt className="h-6 w-6 text-amber-400" />
            Histórico de Vendas & Estornos
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Consulte todas as vendas concluídas ou canceladas, imprima comprovantes e realize estornos com retorno automático ao estoque.
          </p>
        </div>
      </div>

      {actionSuccess && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess(null)} className="text-xs underline">
            Fechar
          </button>
        </div>
      )}

      {/* Indicadores do Período Filtrado */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-amber-500/20 bg-gradient-to-br from-zinc-900 to-zinc-950">
          <CardContent className="p-5">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Faturamento Válido (Filtro)
            </span>
            <div className="mt-2 text-2xl font-bold text-amber-400">
              {formatCurrencyBRL(metrics.revenue)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {metrics.completedCount} venda(s) concluída(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Ticket Médio do Período
            </span>
            <div className="mt-2 text-2xl font-bold text-zinc-100">
              {formatCurrencyBRL(
                metrics.completedCount > 0 ? metrics.revenue / metrics.completedCount : 0
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-500">Média por operação concluída</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Descontos Concedidos
            </span>
            <div className="mt-2 text-2xl font-bold text-amber-300">
              {formatCurrencyBRL(metrics.discounts)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">Em vendas concluídas no filtro</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Vendas Canceladas / Estornos
            </span>
            <div className="mt-2 text-2xl font-bold text-red-400">
              {formatCurrencyBRL(metrics.canceledAmount)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {metrics.canceledCount} venda(s) estornada(s) no histórico
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-4 relative">
              <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-3" />
              <Input
                placeholder="Buscar por Nº da venda, produto, código ou operador..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">Todos os status</option>
                <option value="COMPLETED">Concluídas</option>
                <option value="CANCELED">Canceladas (Estornadas)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
              >
                <option value="ALL">Todas as formas</option>
                <option value="CASH">Dinheiro</option>
                <option value="PIX">PIX</option>
                <option value="DEBIT_CARD">Cartão de Débito</option>
                <option value="CREDIT_CARD">Cartão de Crédito</option>
                <option value="SPLIT">Pagamento Dividido</option>
              </select>
            </div>

            <div className="md:col-span-2 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-zinc-500 shrink-0" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 flex items-center gap-1.5">
              <span className="text-xs text-zinc-500">até</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabela de Vendas */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Filter className="h-4 w-4 text-amber-400" />
                Registros de Operações ({filteredSales.length})
              </CardTitle>
              <CardDescription>
                Vendas canceladas permanecem registradas para auditoria com seus respectivos estornos.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filteredSales.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="Nenhuma venda encontrada"
              description="Não há vendas registradas que correspondam aos filtros selecionados."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-3">Nº Venda</th>
                    <th className="py-3 px-3">Data / Horário</th>
                    <th className="py-3 px-3">Produtos / Itens</th>
                    <th className="py-3 px-3">Subtotal / Desc.</th>
                    <th className="py-3 px-3">Valor Final</th>
                    <th className="py-3 px-3">Pagamento</th>
                    <th className="py-3 px-3">Operador</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-sm">
                  {filteredSales.map((sale) => (
                    <tr
                      key={sale.id}
                      className={`transition-colors hover:bg-zinc-900/40 ${
                        sale.status === "CANCELED" ? "opacity-75 bg-red-950/10" : ""
                      }`}
                    >
                      <td className="py-3.5 px-3 font-mono text-xs font-bold text-amber-400">
                        {sale.sale_number}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-zinc-300 whitespace-nowrap">
                        {formatDateTimeBR(sale.created_at)}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="text-xs font-medium text-zinc-200 max-w-xs truncate">
                          {sale.items.map((i) => `${i.quantity}x ${i.product_name}`).join(", ")}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {sale.total_items_count} unid. no carrinho
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs">
                        <div className="text-zinc-300">{formatCurrencyBRL(sale.subtotal)}</div>
                        {sale.discount_amount > 0 && (
                          <div className="text-[11px] text-amber-400">
                            Desc: -{formatCurrencyBRL(sale.discount_amount)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-zinc-100 whitespace-nowrap">
                        {formatCurrencyBRL(sale.total_amount)}
                      </td>
                      <td className="py-3.5 px-3">
                        <Badge variant="default">
                          {getPaymentMethodLabel(sale.payment_method)}
                        </Badge>
                        {sale.cash_received > 0 && (
                          <div className="text-[10px] text-zinc-500 mt-1">
                            Rec: {formatCurrencyBRL(sale.cash_received)} | Troco:{" "}
                            {formatCurrencyBRL(sale.change_amount)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-zinc-300">
                        <div className="flex items-center gap-1.5">
                          <UserCheck className="h-3.5 w-3.5 text-zinc-500" />
                          <span>{sale.operator_name}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        {sale.status === "COMPLETED" ? (
                          <Badge variant="success">Concluída</Badge>
                        ) : (
                          <div>
                            <Badge variant="danger">Cancelada / Estornada</Badge>
                            {sale.cancellation_reason && (
                              <div
                                className="text-[10px] text-red-300 mt-1 max-w-[150px] truncate"
                                title={sale.cancellation_reason}
                              >
                                Motivo: {sale.cancellation_reason}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedSale(sale)}
                            title="Ver Detalhes da Venda"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Detalhes
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handlePrintReceipt(sale)}
                            title="Imprimir Comprovante"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          {sale.status === "COMPLETED" && canCancelSales && (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleOpenCancelModal(sale)}
                              title="Cancelar Venda e Estornar Estoque"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal de Detalhes e Comprovante Imprimível */}
      <Modal
        isOpen={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
        title={selectedSale ? `Detalhes da Venda ${selectedSale.sale_number}` : "Detalhes"}
        description="Resumo completo da operação, meios de pagamento e cupom não-fiscal."
        maxWidth="max-w-2xl"
      >
        {selectedSale && (
          <div className="space-y-5">
            {selectedSale.status === "CANCELED" && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300 flex items-start gap-2.5">
                <XCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-red-200">
                    VENDA CANCELADA COM ESTORNO DE ESTOQUE REALIZADO
                  </p>
                  <p className="mt-1">
                    Cancelada por <strong>{selectedSale.canceled_by_name}</strong> em{" "}
                    {selectedSale.canceled_at
                      ? formatDateTimeBR(selectedSale.canceled_at)
                      : "-"}
                  </p>
                  <p className="mt-0.5">
                    Motivo registrado: <strong>{selectedSale.cancellation_reason}</strong>
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">Número</span>
                <p className="font-mono text-sm font-bold text-amber-400 mt-0.5">
                  {selectedSale.sale_number}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">Data e Hora</span>
                <p className="text-xs font-semibold text-zinc-200 mt-0.5">
                  {formatDateTimeBR(selectedSale.created_at)}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">Operador</span>
                <p className="text-xs font-semibold text-zinc-200 mt-0.5">
                  {selectedSale.operator_name}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
                <span className="text-[11px] text-zinc-400">Lucro Bruto Est.</span>
                <p className="text-xs font-bold text-emerald-400 mt-0.5">
                  {formatCurrencyBRL(selectedSale.estimated_gross_profit)}
                </p>
              </div>
            </div>

            {/* Itens da Venda */}
            <div className="rounded-xl border border-zinc-800 overflow-hidden">
              <div className="bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-300 border-b border-zinc-800">
                Produtos Vendidos ({selectedSale.total_items_count} itens)
              </div>
              <div className="divide-y divide-zinc-800/60">
                {selectedSale.items.map((item, i) => (
                  <div
                    key={`${item.product_id}-${i}`}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-zinc-100">{item.product_name}</span>
                      <span className="ml-2 text-zinc-500 font-mono">
                        ({item.internal_code})
                      </span>
                      <div className="text-[11px] text-zinc-400">
                        {item.quantity} {item.unit} x {formatCurrencyBRL(item.unit_price)}
                      </div>
                    </div>
                    <div className="font-semibold text-zinc-100">
                      {formatCurrencyBRL(item.subtotal)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pagamentos e Totais */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-2 text-xs">
                <div className="font-semibold text-zinc-300 mb-2 flex items-center gap-1.5">
                  {selectedSale.payment_method === "CASH" && (
                    <Wallet className="h-4 w-4 text-emerald-400" />
                  )}
                  {selectedSale.payment_method === "PIX" && (
                    <QrCode className="h-4 w-4 text-cyan-400" />
                  )}
                  {(selectedSale.payment_method === "DEBIT_CARD" ||
                    selectedSale.payment_method === "CREDIT_CARD") && (
                    <CreditCard className="h-4 w-4 text-amber-400" />
                  )}
                  {selectedSale.payment_method === "SPLIT" && (
                    <Split className="h-4 w-4 text-purple-400" />
                  )}
                  <span>Meios de Recebimento</span>
                </div>
                {selectedSale.payments.map((p, idx) => (
                  <div key={idx} className="flex items-center justify-between text-zinc-300">
                    <span>{getPaymentMethodLabel(p.method)}:</span>
                    <span className="font-semibold">{formatCurrencyBRL(p.amount)}</span>
                  </div>
                ))}
                {selectedSale.cash_received > 0 && (
                  <div className="pt-2 border-t border-zinc-800 space-y-1">
                    <div className="flex justify-between text-zinc-400">
                      <span>Valor Recebido (Espécie):</span>
                      <span>{formatCurrencyBRL(selectedSale.cash_received)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-emerald-400">
                      <span>Troco Devolvido:</span>
                      <span>{formatCurrencyBRL(selectedSale.change_amount)}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-2 text-xs">
                <div className="flex justify-between text-zinc-400">
                  <span>Valor Bruto (Subtotal):</span>
                  <span>{formatCurrencyBRL(selectedSale.subtotal)}</span>
                </div>
                <div className="flex justify-between text-amber-400">
                  <span>Descontos Aplicados:</span>
                  <span>-{formatCurrencyBRL(selectedSale.discount_amount)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Custo das Mercadorias (CMV):</span>
                  <span>{formatCurrencyBRL(selectedSale.total_cost)}</span>
                </div>
                <div className="pt-2 border-t border-zinc-800 flex justify-between text-base font-bold text-amber-400">
                  <span>Total Final:</span>
                  <span>{formatCurrencyBRL(selectedSale.total_amount)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
              <div>
                {selectedSale.status === "COMPLETED" && canCancelSales && (
                  <Button
                    variant="danger"
                    onClick={() => {
                      const target = selectedSale;
                      setSelectedSale(null);
                      handleOpenCancelModal(target);
                    }}
                  >
                    <Ban className="h-4 w-4" />
                    Cancelar e Estornar Venda
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  Imprimir Cupom
                </Button>
                <Button variant="secondary" onClick={() => setSelectedSale(null)}>
                  Fechar
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de Cancelamento de Venda */}
      <Modal
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        title="Cancelar Venda e Estornar Estoque"
        description={
          saleToCancel
            ? `Confirme o estorno da venda ${saleToCancel.sale_number} no valor de ${formatCurrencyBRL(
                saleToCancel.total_amount
              )}.`
            : ""
        }
      >
        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">O que acontecerá ao confirmar:</p>
              <ul className="list-disc list-inside mt-1 space-y-0.5 text-amber-300/90">
                <li>
                  Todas as unidades vendidas retornarão imediatamente ao estoque com registro de estorno auditável.
                </li>
                <li>
                  O valor em espécie será deduzido do saldo esperado na gaveta do caixa aberto.
                </li>
                <li>
                  A venda permanecerá no histórico com status <strong>Cancelada</strong>.
                </li>
              </ul>
            </div>
          </div>

          {actionError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              {actionError}
            </div>
          )}

          <Input
            label="Motivo obrigatório do cancelamento *"
            placeholder="Ex: Cliente desistiu da compra / Erro de lançamento na forma de pagamento"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            required
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCancelModalOpen(false)}
            >
              Voltar
            </Button>
            <Button type="submit" variant="danger">
              <Ban className="h-4 w-4" />
              Confirmar Cancelamento e Estorno
            </Button>
          </div>
        </form>
      </Modal>

      {/* Área Oculta / Visível apenas na Impressão Térmica */}
      {selectedSale && (
        <div id="printable-receipt" className="hidden print:block font-mono text-xs">
          <div className="text-center border-b border-black pb-2 mb-2">
            <h2 className="font-bold text-sm uppercase">
              {currentOrganization?.name || "ADEGAFLOW"}
            </h2>
            {currentOrganization?.document && <p>CNPJ/CPF: {currentOrganization.document}</p>}
            {currentOrganization?.phone && <p>Tel: {currentOrganization.phone}</p>}
            <p className="mt-1 font-bold">COMPROVANTE DE VENDA - {selectedSale.sale_number}</p>
            <p>{formatDateTimeBR(selectedSale.created_at)}</p>
            {selectedSale.status === "CANCELED" && (
              <p className="font-bold mt-1">*** VENDA CANCELADA / ESTORNADA ***</p>
            )}
          </div>

          <div className="border-b border-black pb-2 mb-2 space-y-1">
            {selectedSale.items.map((it, idx) => (
              <div key={idx} className="flex justify-between">
                <span>
                  {it.quantity}x {it.product_name}
                </span>
                <span>{formatCurrencyBRL(it.subtotal)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1 border-b border-black pb-2 mb-2">
            <div className="flex justify-between">
              <span>SUBTOTAL:</span>
              <span>{formatCurrencyBRL(selectedSale.subtotal)}</span>
            </div>
            {selectedSale.discount_amount > 0 && (
              <div className="flex justify-between">
                <span>DESCONTO:</span>
                <span>-{formatCurrencyBRL(selectedSale.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-sm">
              <span>TOTAL FINAL:</span>
              <span>{formatCurrencyBRL(selectedSale.total_amount)}</span>
            </div>
            {selectedSale.payments.map((p, idx) => (
              <div key={idx} className="flex justify-between">
                <span>{getPaymentMethodLabel(p.method)}:</span>
                <span>{formatCurrencyBRL(p.amount)}</span>
              </div>
            ))}
            {selectedSale.cash_received > 0 && (
              <>
                <div className="flex justify-between">
                  <span>VALOR RECEBIDO:</span>
                  <span>{formatCurrencyBRL(selectedSale.cash_received)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>TROCO:</span>
                  <span>{formatCurrencyBRL(selectedSale.change_amount)}</span>
                </div>
              </>
            )}
          </div>

          <div className="text-center pt-1">
            <p>Operador: {selectedSale.operator_name}</p>
            <p className="mt-1">
              {currentOrganization?.receipt_footer ||
                "Obrigado pela preferência! Beba com moderação."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
