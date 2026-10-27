"use client";

import { useState, useEffect } from "react";
import {
  Monitor,
  Network,
  Copy,
  Check,
  Server,
  HardDrive,
  Keyboard,
  Printer,
  X,
  Laptop,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface NetworkInfo {
  ips: string[];
  port: number;
  mode: string;
  hostname: string;
  configPath: string;
  dataPath: string;
}

interface DesktopNetworkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DesktopNetworkModal({ isOpen, onClose }: DesktopNetworkModalProps) {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (typeof window !== "undefined" && (window as unknown as { adegaFlowDesktop?: { getNetworkInfo?: () => Promise<NetworkInfo> } }).adegaFlowDesktop?.getNetworkInfo) {
      (window as unknown as { adegaFlowDesktop: { getNetworkInfo: () => Promise<NetworkInfo> } }).adegaFlowDesktop
        .getNetworkInfo()
        .then((info) => setNetworkInfo(info))
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const port = networkInfo?.port || 3344;
  const ips = networkInfo?.ips?.length ? networkInfo.ips : ["127.0.0.1"];
  const isStandalone = networkInfo?.mode !== "terminal";

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleTestPrint = () => {
    if (typeof window !== "undefined" && (window as unknown as { adegaFlowDesktop?: { printReceipt?: () => void } }).adegaFlowDesktop?.printReceipt) {
      (window as unknown as { adegaFlowDesktop: { printReceipt: () => void } }).adegaFlowDesktop.printReceipt();
    } else {
      window.print();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-[#0e1117] border border-amber-500/30 rounded-2xl p-6 shadow-2xl text-zinc-100 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Monitor className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">AdegaFlow Desktop — Windows</h2>
                <Badge variant="gold" className="text-[10px] uppercase font-bold tracking-wider">
                  {isStandalone ? "Servidor Local" : "Estação Cliente"}
                </Badge>
              </div>
              <p className="text-xs text-zinc-400">
                Operação em rede local, múltiplos computadores e integração de hardware
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Instruções de Uso em Mais de um Computador */}
          <div className="p-4 rounded-xl border border-zinc-800/80 bg-zinc-900/60 space-y-3">
            <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
              <Network className="h-4 w-4" />
              <span>Conectar Outro Computador da Adega (Escritório / Segundo Caixa)</span>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Para acessar este mesmo sistema no notebook do escritório ou em outro computador na
              loja sem criar bancos separados que fiquem desatualizados:
            </p>
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-zinc-400">
                Endereço de rede deste computador (acesse no navegador da outra máquina):
              </p>
              {ips.map((ip, idx) => {
                const fullUrl = `http://${ip}:${port}`;
                return (
                  <div
                    key={ip}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-black/60 border border-zinc-800 text-xs font-mono"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span className="text-zinc-200 select-all">{fullUrl}</span>
                      {ip === "127.0.0.1" && (
                        <span className="text-[10px] text-zinc-500 font-sans">(Apenas local)</span>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-zinc-700 hover:border-amber-400 gap-1 text-zinc-300"
                      onClick={() => handleCopy(fullUrl, idx)}
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" /> Copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copiar
                        </>
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
            <div className="p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/10 text-[11px] text-amber-300/90 leading-relaxed">
              💡 <strong>Dica de ouro:</strong> Ambos os computadores devem estar conectados na
              mesma rede Wi-Fi ou cabo da loja. As vendas e o estoque são atualizados
              instantaneamente em ambos os terminais!
            </div>
          </div>

          {/* Dados e Persistência */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-900/40 space-y-1.5">
              <div className="flex items-center gap-1.5 text-zinc-300 font-semibold">
                <HardDrive className="h-4 w-4 text-amber-400" />
                <span>Persistência do Banco</span>
              </div>
              <p className="text-zinc-400 text-[11px]">
                MongoDB 7.0 embutido com armazenamento seguro em disco. Não perde dados ao fechar,
                reiniciar ou atualizar.
              </p>
              {networkInfo?.dataPath && (
                <p className="text-[10px] font-mono text-zinc-500 truncate" title={networkInfo.dataPath}>
                  {networkInfo.dataPath}
                </p>
              )}
            </div>

            <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-900/40 space-y-1.5">
              <div className="flex items-center gap-1.5 text-zinc-300 font-semibold">
                <Server className="h-4 w-4 text-emerald-400" />
                <span>Servidor Interno</span>
              </div>
              <p className="text-zinc-400 text-[11px]">
                Porta local: <span className="text-white font-mono">{port}</span>
              </p>
              <p className="text-zinc-400 text-[11px]">
                Host de escuta: <span className="text-white font-mono">0.0.0.0 (Rede Local)</span>
              </p>
              <p className="text-zinc-400 text-[11px]">
                Máquina: <span className="text-white font-mono">{networkInfo?.hostname || "Local"}</span>
              </p>
            </div>
          </div>

          {/* Atalhos de Teclado no Windows */}
          <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-900/40 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-zinc-300 font-semibold">
              <Keyboard className="h-4 w-4 text-amber-400" />
              <span>Atalhos Rápidos de Balcão (Windows)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="p-1.5 rounded bg-black/40 border border-zinc-800">
                <span className="font-mono text-amber-400 font-bold">F1</span> — Abrir PDV
              </div>
              <div className="p-1.5 rounded bg-black/40 border border-zinc-800">
                <span className="font-mono text-amber-400 font-bold">F11</span> — Tela Cheia
              </div>
              <div className="p-1.5 rounded bg-black/40 border border-zinc-800">
                <span className="font-mono text-amber-400 font-bold">Ctrl+1</span> — Painel Geral
              </div>
              <div className="p-1.5 rounded bg-black/40 border border-zinc-800">
                <span className="font-mono text-amber-400 font-bold">Ctrl+2</span> — Caixa Físico
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-zinc-800 flex items-center justify-between gap-3">
          <Button
            size="sm"
            variant="outline"
            className="border-zinc-700 text-zinc-300 hover:border-amber-400 gap-1.5 text-xs"
            onClick={handleTestPrint}
          >
            <Printer className="h-3.5 w-3.5" /> Testar Impressão Térmica
          </Button>

          <Button size="sm" variant="gold" onClick={onClose} className="font-bold text-xs">
            Entendido
          </Button>
        </div>
      </div>
    </div>
  );
}
