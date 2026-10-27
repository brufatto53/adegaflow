import Link from "next/link";
import {
  Wine,
  ShoppingCart,
  Boxes,
  DollarSign,
  Cable,
  ArrowRight,
  CheckCircle2,
  Barcode,
  ShieldCheck,
  BarChart3,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <div className="min-h-screen bg-[#07080a] text-zinc-100 flex flex-col justify-between selection:bg-amber-500 selection:text-black">
      {/* Top Navbar */}
      <header className="border-b border-zinc-800/80 bg-[#0c0e12]/80 backdrop-blur-md sticky top-0 z-50 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-black shadow-lg shadow-amber-500/20 font-bold">
              <Wine className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <span className="font-extrabold text-lg tracking-wider text-white flex items-center gap-1">
                ADEGA<span className="text-amber-400">FLOW</span>
              </span>
              <span className="text-[10px] uppercase tracking-widest text-zinc-500 block -mt-1 font-semibold">
                PDV & Estoque em Tempo Real
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link href="/login">
              <Button variant="ghost" size="sm" className="text-zinc-300 hover:text-amber-400">
                Entrar
              </Button>
            </Link>
            <Link href="/integracao-caixa">
              <Button variant="outline-gold" size="sm" className="hidden sm:inline-flex">
                Integração Caixa Físico
              </Button>
            </Link>
            <Link href="/caixa">
              <Button size="sm" className="font-bold">
                Abrir Caixa / PDV <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="max-w-6xl mx-auto px-6 py-16 sm:py-24 text-center space-y-8 flex-1 flex flex-col justify-center items-center">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-semibold">
          <Barcode className="h-3.5 w-3.5 text-amber-400" />
          <span>Sistema Dedicado de Gestão, PDV com Leitor USB e Estoque em Tempo Real</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-extrabold text-white tracking-tight max-w-4xl leading-tight">
          PDV ultrarrápido, estoque em tempo real e <span className="gold-gradient-text">lucro real</span> para a sua adega.
        </h1>

        <p className="text-base sm:text-lg text-zinc-400 max-w-2xl mx-auto leading-relaxed">
          Frente de caixa estilo supermercado com captura contínua de leitor de código de barras USB, sincronização automática com o caixa físico, baixa imediata de estoque, alertas de reposição sugerida, controle de sangrias, despesas e lucro líquido.
        </p>

        {/* CTA Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4 w-full max-w-lg mx-auto">
          <Link href="/dashboard" className="w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto text-base h-12 px-8 shadow-xl shadow-amber-500/20">
              Acessar Painel AdegaFlow <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </Link>
          <Link href="/caixa" className="w-full sm:w-auto">
            <Button variant="outline-gold" size="lg" className="w-full sm:w-auto text-base h-12 px-6">
              <ShoppingCart className="h-4 w-4 mr-1.5" /> Ir Direto para o PDV
            </Button>
          </Link>
        </div>

        {/* Badges de Garantia */}
        <div className="pt-6 flex flex-wrap items-center justify-center gap-6 text-xs text-zinc-400">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-amber-400" />
            <span>Leitor de Código de Barras USB Contínuo (Sem precisar clicar no campo)</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-amber-400" />
            <span>Estoque Sincronizado em Tempo Real no MongoDB 7.0</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-amber-400" />
            <span>Conector Windows para Caixa Físico & Deduplicação de Vendas</span>
          </div>
        </div>

        {/* Grid de Funcionalidades */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-12 text-left w-full">
          <div className="p-6 rounded-2xl border border-zinc-800 bg-[#101216] space-y-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Barcode className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white">Leitor USB Contínuo no PDV</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Passe o produto pelo leitor USB a qualquer momento sem clicar no campo de busca. Leituras repetidas somam a quantidade e códigos não cadastrados exibem alerta claro.
            </p>
          </div>

          <div className="p-6 rounded-2xl border border-zinc-800 bg-[#101216] space-y-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Cable className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white">Integração com Caixa Físico</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Sincroniza vendas e cancelamentos com proteção contra duplicidade (`external_sale_id`) e estorno único garantido em caso de cancelamento.
            </p>
          </div>

          <div className="p-6 rounded-2xl border border-zinc-800 bg-[#101216] space-y-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Boxes className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white">Alertas de Reposição Inteligentes</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Exibe nome do produto, saldo atual, estoque mínimo e quantidade sugerida para reposição automaticamente, destacando itens sem estoque.
            </p>
          </div>

          <div className="p-6 rounded-2xl border border-zinc-800 bg-[#101216] space-y-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <DollarSign className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white">Caixa Físico vs Lucro Real</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Separação exata entre dinheiro físico na gaveta (abertura, sangrias, reforços e conferência de fechamento), recebimentos PIX/Cartão, CMV, despesas e lucro líquido.
            </p>
          </div>

          <div className="p-6 rounded-2xl border border-zinc-800 bg-[#101216] space-y-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <BarChart3 className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white">Relatórios & Exportação CSV</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              11 relatórios gerenciais completos com filtros por período: produtos mais vendidos, margem bruta, reposição urgente, fechamentos de caixa e descontos concedidos.
            </p>
          </div>

          <div className="p-6 rounded-2xl border border-zinc-800 bg-[#101216] space-y-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white">Perfis, Permissões e Auditoria</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Proprietário, Gerente e Operador de Caixa com limites configuráveis de desconto, bloqueio de cancelamento sem permissão e trilha de auditoria de preços.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-800/80 py-6 px-6 text-center text-xs text-zinc-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© 2026 AdegaFlow — Gestão Operacional e PDV Integrado para Adegas.</p>
          <p className="text-amber-500/70 font-medium">Padrão Premium Preto & Dourado</p>
        </div>
      </footer>
    </div>
  );
}
