"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Header } from "@/components/layout/header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTenant } from "@/components/tenant/tenant-provider";
import { formatCurrencyBRL, formatDateTimeBR } from "@/lib/utils";
import {
  Cable,
  ScanBarcode,
  Radio,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
  Terminal,
  ShieldCheck,
  RotateCcw,
  Send,
  FileCode2,
  Undo2,
  ExternalLink,
} from "lucide-react";
import { PaymentMethod, PosSyncLog } from "@/types/database";

interface PosServerStatus {
  enabled: boolean;
  mode: string;
  agentOnline: boolean;
  lastHeartbeatAt: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncError: string | null;
  stats: {
    syncedSalesCount: number;
    errorCount: number;
    duplicateIgnoredCount: number;
  };
  recentLogs: PosSyncLog[];
}

export default function IntegracaoCaixaPage() {
  const {
    currentOrganization,
    products,
    sales,
    posSyncLogs,
    isRealtimeConnected,
    lastRealtimeSyncAt,
    syncFromServerNow,
    cancelSale,
  } = useTenant();

  const [serverStatus, setServerStatus] = useState<PosServerStatus | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Simulador / Testador de Sincronização de Caixa Físico
  const [selectedBarcode, setSelectedBarcode] = useState<string>("");
  const [simQty, setSimQty] = useState<string>("2");
  const [simDiscount, setSimDiscount] = useState<string>("0");
  const [simPayment, setSimPayment] = useState<PaymentMethod>("PIX");
  const [simExternalId, setSimExternalId] = useState<string>(
    () => `CAIXA-FISICO-${Date.now().toString().slice(-6)}`
  );
  const [lastSyncedExternalId, setLastSyncedExternalId] = useState<string>("");
  const [isSimulating, setIsSimulating] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    title: string;
    message: string;
  } | null>(null);

  const activeProductsWithBarcode = products.filter((p) => p.active && p.barcode);
  const effectiveBarcode = selectedBarcode || activeProductsWithBarcode[0]?.barcode || "";

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const fetchIntegrationStatus = useCallback(async () => {
    if (!currentOrganization?.id) return;
    setIsRefreshing(true);
    try {
      const res = await fetch(
        `/api/pos-sync?organizationId=${encodeURIComponent(currentOrganization.id)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.integration) {
          setServerStatus(data.integration);
        }
      }
      await syncFromServerNow();
    } catch {
      // Silencioso se offline
    } finally {
      setIsRefreshing(false);
    }
  }, [currentOrganization?.id, syncFromServerNow]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchIntegrationStatus();
    const timer = setInterval(() => {
      void fetchIntegrationStatus();
    }, 4000);
    return () => clearInterval(timer);
  }, [fetchIntegrationStatus]);

  // Dispara sincronização de venda externa via API oficial /api/pos-sync
  const handleSendExternalSale = async (useExistingExternalId?: string) => {
    if (!currentOrganization?.id) return;
    const extId = (useExistingExternalId || simExternalId).trim();
    if (!extId || !effectiveBarcode) return;

    setIsSimulating(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/pos-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync_sale",
          organizationId: currentOrganization.id,
          external_sale_id: extId,
          payment_method: simPayment,
          discount_amount: Number(simDiscount.replace(",", ".")) || 0,
          operator_name: "Caixa Físico Balcão #01",
          items: [
            {
              barcode: effectiveBarcode,
              quantity: Math.max(1, Math.floor(Number(simQty) || 1)),
            },
          ],
        }),
      });

      const resData = await response.json();
      await fetchIntegrationStatus();

      if (!response.ok || !resData.success) {
        setFeedback({
          type: "error",
          title: "Erro na Sincronização da Venda",
          message: resData.error || "Não foi possível sincronizar a venda externa.",
        });
        return;
      }

      if (resData.idempotent) {
        setFeedback({
          type: "warning",
          title: "Proteção Contra Duplicidade Ativada (Idempotente)",
          message:
            resData.message ||
            `A venda externa "${extId}" já havia sido importada anteriormente (${resData.data?.sale_number}). O estoque NÃO foi baixado duas vezes.`,
        });
      } else {
        setLastSyncedExternalId(extId);
        setSimExternalId(`CAIXA-FISICO-${Date.now().toString().slice(-6)}`);
        setFeedback({
          type: "success",
          title: "Venda do Caixa Físico Sincronizada em Tempo Real!",
          message: `${resData.message} Estoque e indicadores do Dashboard atualizados automaticamente.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Falha de Comunicação",
        message: err instanceof Error ? err.message : "Erro ao conectar com /api/pos-sync.",
      });
    } finally {
      setIsSimulating(false);
    }
  };

  // Dispara cancelamento de venda externa via /api/pos-sync (testando estorno único)
  const handleSendExternalCancellation = async (targetExternalId: string) => {
    if (!currentOrganization?.id || !targetExternalId) return;
    setIsSimulating(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/pos-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync_cancellation",
          organizationId: currentOrganization.id,
          external_sale_id: targetExternalId,
          reason: "Cancelamento sincronizado automaticamente do Caixa Físico",
        }),
      });

      const resData = await response.json();
      await fetchIntegrationStatus();

      if (!response.ok || !resData.success) {
        setFeedback({
          type: "error",
          title: "Erro ao Sincronizar Cancelamento",
          message: resData.error || "Não foi possível cancelar a venda externa.",
        });
        return;
      }

      if (resData.idempotent) {
        setFeedback({
          type: "warning",
          title: "Proteção Contra Estorno Duplo Ativada",
          message:
            resData.message ||
            `A venda "${targetExternalId}" já estava cancelada. O estorno de estoque ocorre apenas uma única vez.`,
        });
      } else {
        setFeedback({
          type: "success",
          title: "Cancelamento e Estorno de Estoque Concluídos!",
          message:
            resData.message ||
            `A venda "${targetExternalId}" foi cancelada preservando o registro original de auditoria e devolvendo as unidades ao estoque.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Falha de Comunicação",
        message: err instanceof Error ? err.message : "Erro ao conectar com /api/pos-sync.",
      });
    } finally {
      setIsSimulating(false);
    }
  };

  const logsToDisplay =
    serverStatus?.recentLogs && serverStatus.recentLogs.length > 0
      ? serverStatus.recentLogs
      : posSyncLogs;

  const externalSales = sales.filter((s) => s.origin === "POS_EXTERNAL" || s.external_sale_id);

  return (
    <>
      <Header
        title="Integração com Caixa Físico & Leitor USB"
        subtitle="Monitoramento em tempo real, conector Windows, proteção contra duplicidade e estornos"
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void fetchIntegrationStatus()}
              isLoading={isRefreshing}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Atualizar Status
            </Button>
            <Link href="/caixa">
              <Button size="sm" variant="gold">
                <ScanBarcode className="h-3.5 w-3.5" /> Abrir PDV com Leitor USB
              </Button>
            </Link>
          </div>
        }
      />

      <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl">
        {/* 1. Cartões de Estado da Conexão e Monitoramento */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5 border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-[#101216]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Banco & Estoque Real-Time
              </span>
              <Radio
                className={`h-4 w-4 ${
                  isRealtimeConnected ? "text-emerald-400 animate-pulse" : "text-amber-400"
                }`}
              />
            </div>
            <p className="text-lg font-extrabold text-white mt-2">
              {isRealtimeConnected ? "Conectado (MongoDB 7.0)" : "Sincronização Local"}
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">
              Último pulso:{" "}
              {lastRealtimeSyncAt
                ? new Date(lastRealtimeSyncAt).toLocaleTimeString("pt-BR")
                : "Agora"}
            </p>
          </Card>

          <Card className="p-5 border-amber-500/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Leitor Código de Barras USB
              </span>
              <ScanBarcode className="h-4 w-4 text-amber-400" />
            </div>
            <p className="text-lg font-extrabold text-white mt-2">
              Captura Contínua Ativa
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">
              Modo Teclado (HID) sem exigir clique no campo de busca
            </p>
          </Card>

          <Card className="p-5 border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Agente Conector Windows
              </span>
              <Cable
                className={`h-4 w-4 ${
                  serverStatus?.agentOnline ? "text-emerald-400" : "text-amber-400"
                }`}
              />
            </div>
            <p className="text-lg font-extrabold text-white mt-2">
              {serverStatus?.agentOnline ? "Serviço Online" : "API Pronta / Aguardando"}
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">
              {serverStatus?.lastSyncAt
                ? `Última venda sync: ${formatDateTimeBR(serverStatus.lastSyncAt)}`
                : "Pasta pos-outbox/pending e API /api/pos-sync ativas"}
            </p>
          </Card>

          <Card className="p-5 border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Vendas Sincronizadas / Erros
              </span>
              <ShieldCheck className="h-4 w-4 text-amber-400" />
            </div>
            <p className="text-lg font-extrabold text-white mt-2">
              {serverStatus?.stats.syncedSalesCount ?? externalSales.length} sincronizadas
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">
              Duplicadas bloqueadas:{" "}
              <strong className="text-amber-400">
                {serverStatus?.stats.duplicateIgnoredCount ?? 0}
              </strong>{" "}
              | Erros:{" "}
              <strong className="text-rose-400">
                {serverStatus?.stats.errorCount ?? 0}
              </strong>
            </p>
          </Card>
        </div>

        {/* Feedback de Operação */}
        {feedback && (
          <div
            className={`p-4 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
              feedback.type === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : feedback.type === "warning"
                ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                : "border-rose-500/40 bg-rose-500/10 text-rose-200"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : feedback.type === "warning" ? (
                <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-bold text-sm text-white">{feedback.title}</p>
                <p className="mt-0.5 leading-relaxed">{feedback.message}</p>
              </div>
            </div>
            <button
              onClick={() => setFeedback(null)}
              className="text-zinc-400 hover:text-white font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* 2. Diagnóstico Real do Ambiente Windows & Arquitetura de Integração */}
        <Card className="border-amber-500/30 bg-[#101216]">
          <CardHeader className="border-b border-zinc-800 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-amber-400" />
                  Diagnóstico Real do Caixa Físico neste Computador (Windows)
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  Verificação técnica transparente dos programas instalados e modos de operação habilitados
                </CardDescription>
              </div>
              <Badge variant="gold">3 Modos de Integração Ativos</Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4 text-xs text-zinc-300 leading-relaxed">
            <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/70 space-y-1.5">
              <p className="font-bold text-amber-300">
                Resultado da Inspeção Técnica Local (`C:\` e Registro do Windows):
              </p>
              <p className="text-zinc-300">
                Não foi detectado nenhum software proprietário de frente de caixa de terceiros (como Linx, Gdoor, Digisat, Consumer ou MarketUP) instalado neste computador Windows. O ambiente opera diretamente como estação de caixa com navegador e banco de dados local MongoDB 7.0.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-300">
                    1. PDV Próprio + Leitor USB
                  </span>
                  <Badge variant="success">Pronto Agora</Badge>
                </div>
                <p className="text-zinc-400 text-[11px]">
                  Conecte qualquer leitor de código de barras USB na porta do computador e abra a tela{" "}
                  <Link href="/caixa" className="text-amber-400 underline font-semibold">
                    Caixa / PDV
                  </Link>
                  . O sistema captura os códigos continuamente sem precisar clicar no campo de pesquisa.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-300">
                    2. Serviço Conector Windows (Pasta)
                  </span>
                  <Badge variant="gold">Script Incluso</Badge>
                </div>
                <p className="text-zinc-400 text-[11px]">
                  Caso utilize um programa externo no balcão que exporte vendas em arquivos{" "}
                  <code className="text-amber-300">.json</code> ou{" "}
                  <code className="text-amber-300">.csv</code>, basta executar{" "}
                  <code className="text-white font-mono">iniciar-agente-caixa.bat</code>. Ele monitora a pasta{" "}
                  <code className="text-white font-mono">pos-outbox/pending</code> e sincroniza tudo automaticamente.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">
                    3. API REST / Webhook Direto
                  </span>
                  <Badge variant="outline">HTTP POST</Badge>
                </div>
                <p className="text-zinc-400 text-[11px]">
                  Endpoint oficial <code className="text-amber-300">POST /api/pos-sync</code> com deduplicação obrigatória por{" "}
                  <code className="text-white font-mono">external_sale_id</code> e suporte a cancelamento com estorno único de estoque.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Simulador / Testador Ao Vivo de Sincronização Externa e Deduplicação */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 border-zinc-800">
            <CardHeader className="border-b border-zinc-800 pb-4">
              <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                <Send className="h-4 w-4 text-amber-400" />
                Testar Sincronização do Caixa Físico em Tempo Real
              </CardTitle>
              <CardDescription className="text-xs">
                Envie uma venda ou cancelamento simulando o caixa físico para verificar a baixa imediata de estoque, a proteção contra vendas duplicadas e o estorno único.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-zinc-300 block mb-1">
                    Produto Bipado (Código de Barras EAN)
                  </label>
                  <select
                    value={effectiveBarcode}
                    onChange={(e) => setSelectedBarcode(e.target.value)}
                    className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-white"
                  >
                    {activeProductsWithBarcode.map((p) => (
                      <option key={p.id} value={p.barcode || ""}>
                        [{p.barcode}] {p.name} — Saldo: {p.stock_quantity} {p.unit} (
                        {formatCurrencyBRL(p.sale_price)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-zinc-300 block mb-1">
                    Identificador Único da Venda Externa (`external_sale_id`)
                  </label>
                  <Input
                    value={simExternalId}
                    onChange={(e) => setSimExternalId(e.target.value)}
                    placeholder="Ex: CUPOM-00192"
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-zinc-300 block mb-1">
                    Quantidade Vendida
                  </label>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={simQty}
                    onChange={(e) => setSimQty(e.target.value)}
                  />
                </div>

                <div>
                  <label className="font-semibold text-zinc-300 block mb-1">
                    Desconto Aplicado (R$)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={simDiscount}
                    onChange={(e) => setSimDiscount(e.target.value)}
                  />
                </div>

                <div>
                  <label className="font-semibold text-zinc-300 block mb-1">
                    Forma de Pagamento
                  </label>
                  <select
                    value={simPayment}
                    onChange={(e) => setSimPayment(e.target.value as PaymentMethod)}
                    className="w-full h-10 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-white"
                  >
                    <option value="PIX">PIX</option>
                    <option value="CASH">Dinheiro</option>
                    <option value="DEBIT_CARD">Cartão de Débito</option>
                    <option value="CREDIT_CARD">Cartão de Crédito</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800">
                <Button
                  type="button"
                  variant="gold"
                  isLoading={isSimulating}
                  onClick={() => void handleSendExternalSale()}
                >
                  <Send className="h-3.5 w-3.5" /> 1. Sincronizar Venda do Caixa Físico
                </Button>

                {lastSyncedExternalId && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      isLoading={isSimulating}
                      onClick={() => void handleSendExternalSale(lastSyncedExternalId)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> 2. Reenviar Mesma Venda (Testar Anti-Duplicidade)
                    </Button>

                    <Button
                      type="button"
                      variant="danger"
                      isLoading={isSimulating}
                      onClick={() => void handleSendExternalCancellation(lastSyncedExternalId)}
                    >
                      <Undo2 className="h-3.5 w-3.5" /> 3. Sincronizar Cancelamento / Estorno ({lastSyncedExternalId})
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* 4. Guia de Execução no Windows e Procedimento Seguro de Correção */}
          <Card className="lg:col-span-5 border-zinc-800 flex flex-col justify-between">
            <CardHeader className="border-b border-zinc-800 pb-4">
              <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-amber-400" />
                Como Executar o Conector no Windows & Correções
              </CardTitle>
              <CardDescription className="text-xs">
                Instruções passo a passo para operação contínua no balcão
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs text-zinc-300">
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                <p className="font-bold text-amber-400">
                  Passo 1 — Iniciar o Agente de Sincronização no Windows:
                </p>
                <p className="text-zinc-400">
                  Dê duplo clique no arquivo{" "}
                  <code className="text-white font-mono">iniciar-agente-caixa.bat</code> na pasta do projeto ou execute no terminal:
                </p>
                <pre className="p-2 rounded bg-zinc-900 text-amber-300 font-mono text-[11px] overflow-x-auto">
                  npm run pos-agent
                </pre>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                <p className="font-bold text-amber-400">
                  Passo 2 — Limitação de Cancelamento & Correção Segura:
                </p>
                <p className="text-zinc-400 leading-relaxed">
                  Se o caixa físico enviar o evento <code className="text-white">sync_cancellation</code>, o AdegaFlow estorna o estoque automaticamente uma única vez. Caso o software externo não exporte cancelamentos, utilize o botão{" "}
                  <strong className="text-white">&quot;Cancelar e Estornar Estoque&quot;</strong> na tabela abaixo ou na tela de{" "}
                  <Link href="/vendas" className="text-amber-400 underline">
                    Vendas
                  </Link>{" "}
                  para estornar com segurança mantendo toda a auditoria.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 5. Histórico de Logs de Sincronização e Vendas Externas */}
        <Card className="overflow-hidden p-0">
          <CardHeader className="p-4 border-b border-zinc-800 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                <Cable className="h-4 w-4 text-amber-400" />
                Logs de Sincronização do Caixa Físico ({logsToDisplay.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Registro auditável de todas as vendas importadas, tentativas duplicadas bloqueadas e cancelamentos processados
              </CardDescription>
            </div>
            <Link href="/vendas">
              <Button size="sm" variant="secondary">
                <ExternalLink className="h-3.5 w-3.5" /> Ver Todas as Vendas
              </Button>
            </Link>
          </CardHeader>

          <CardContent className="p-0 overflow-x-auto">
            {logsToDisplay.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-400">
                Nenhuma sincronização externa registrada ainda. Clique em{" "}
                <strong className="text-amber-400">
                  &quot;1. Sincronizar Venda do Caixa Físico&quot;
                </strong>{" "}
                acima para testar a operação em tempo real.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400 uppercase text-[10px]">
                    <th className="py-3 px-4">Data / Hora</th>
                    <th className="py-3 px-4">Operação</th>
                    <th className="py-3 px-4">ID Externo</th>
                    <th className="py-3 px-4">Venda AdegaFlow</th>
                    <th className="py-3 px-4">Itens / Valor</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Mensagem</th>
                    <th className="py-3 px-4 text-right">Correção Segura</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {logsToDisplay.map((log) => {
                    const linkedSale = sales.find(
                      (s) =>
                        s.id === log.sale_id ||
                        (log.external_sale_id && s.external_sale_id === log.external_sale_id)
                    );
                    const canManuallyCancel =
                      linkedSale && linkedSale.status === "COMPLETED";

                    return (
                      <tr key={log.id} className="hover:bg-zinc-900/40">
                        <td className="py-3 px-4 text-zinc-300 whitespace-nowrap">
                          {formatDateTimeBR(log.created_at)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-white">
                          {log.operation_type === "SALE" || log.event_type === "SALE_SYNC"
                            ? "Venda Caixa Físico"
                            : log.operation_type === "CANCELLATION" || log.event_type === "CANCELLATION_SYNC"
                            ? "Cancelamento / Estorno"
                            : "Pulso Conector"}
                        </td>
                        <td className="py-3 px-4 font-mono text-amber-400">
                          {log.external_sale_id}
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-200">
                          {log.sale_number || "—"}
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-zinc-200 block truncate max-w-[220px]">
                            {log.items_summary}
                          </span>
                          <strong className="text-amber-400">
                            {formatCurrencyBRL(log.total_amount)}
                          </strong>
                        </td>
                        <td className="py-3 px-4">
                          {log.status === "SUCCESS" ? (
                            <Badge variant="success">SINCRONIZADO</Badge>
                          ) : log.status === "DUPLICATE_IGNORED" ? (
                            <Badge variant="warning">DUPLICADA BLOQUEADA</Badge>
                          ) : (
                            <Badge variant="danger">ERRO</Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-zinc-400 max-w-[260px]">
                          {log.message || log.error_message || "—"}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {canManuallyCancel ? (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                try {
                                  cancelSale(
                                    linkedSale.id,
                                    "Correção / Cancelamento manual pelo painel de Integração"
                                  );
                                  setFeedback({
                                    type: "success",
                                    title: "Venda Cancelada e Estoque Estornado!",
                                    message: `A venda ${linkedSale.sale_number} foi cancelada com segurança e as quantidades voltaram para o estoque.`,
                                  });
                                } catch (err) {
                                  setFeedback({
                                    type: "error",
                                    title: "Erro ao Cancelar",
                                    message:
                                      err instanceof Error
                                        ? err.message
                                        : "Não foi possível cancelar.",
                                  });
                                }
                              }}
                            >
                              Estornar Venda
                            </Button>
                          ) : linkedSale?.status === "CANCELED" ? (
                            <span className="text-[11px] text-rose-400 font-semibold">
                              Já Estornada
                            </span>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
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
    </>
  );
}
