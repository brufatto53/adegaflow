"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Wine,
  Smartphone,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  RefreshCw,
  Building2,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface PairingInfo {
  organizationId: string;
  organizationName: string;
  userName: string;
  expiresAt: string;
}

function detectDeviceModel(): string {
  if (typeof navigator === "undefined") return "Smartphone do Proprietário";
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone do Proprietário";
  if (/iPad/i.test(ua)) return "iPad do Proprietário";
  if (/Samsung/i.test(ua) || /SM-/i.test(ua)) return "Samsung Galaxy do Proprietário";
  if (/Xiaomi/i.test(ua) || /Redmi/i.test(ua)) return "Xiaomi do Proprietário";
  if (/Motorola/i.test(ua) || /Moto/i.test(ua)) return "Motorola do Proprietário";
  if (/Android/i.test(ua)) return "Android do Proprietário";
  return "Smartphone do Proprietário";
}

function MobileConnectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";

  const [tokenInput, setTokenInput] = useState(tokenParam);
  const [activeToken, setActiveToken] = useState(tokenParam);
  const [deviceName, setDeviceName] = useState(() => detectDeviceModel());
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pairingInfo, setPairingInfo] = useState<PairingInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  // Valida o token ao carregar ou quando activeToken muda
  useEffect(() => {
    if (!activeToken || activeToken.length < 16) {
      return;
    }

    let isMounted = true;
    const timer = setTimeout(() => {
      setIsLoading(true);
      setErrorMsg(null);

      fetch(`/api/mobile/pairing?token=${encodeURIComponent(activeToken)}`)
        .then(async (res) => {
          const data = await res.json();
          if (!isMounted) return;
          if (!res.ok || !data.success) {
            throw new Error(data.error || "Código QR inválido ou expirado.");
          }
          setPairingInfo(data);
        })
        .catch((err: unknown) => {
          if (!isMounted) return;
          setPairingInfo(null);
          setErrorMsg(err instanceof Error ? err.message : "Erro ao validar código.");
        })
        .finally(() => {
          if (isMounted) setIsLoading(false);
        });
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [activeToken]);

  const handleConfirmPairing = async () => {
    if (!activeToken) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/mobile/pairing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: activeToken,
          deviceName: deviceName.trim() || detectDeviceModel(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Não foi possível vincular o celular.");
      }

      // Salva sessão segura no localStorage do celular
      const sessionData = {
        sessionToken: data.sessionToken,
        device: data.device,
        user: data.user,
        organization: data.organization,
        connectedAt: new Date().toISOString(),
      };

      localStorage.setItem("adegaflow_mobile_session", JSON.stringify(sessionData));
      setIsSuccess(true);

      setTimeout(() => {
        router.push("/mobile");
      }, 900);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Falha ao conectar.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07090c] text-zinc-100 flex flex-col justify-between p-4 sm:p-6 max-w-md mx-auto selection:bg-amber-500/30">
      {/* Header com Logo */}
      <div className="pt-6 pb-4 text-center">
        <div className="inline-flex items-center justify-center h-16 w-16 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 shadow-xl shadow-amber-500/20 text-black mb-3">
          <Wine className="h-8 w-8 stroke-[2.5]" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white flex items-center justify-center gap-1.5">
          ADEGA<span className="text-amber-400">FLOW</span>
        </h1>
        <p className="text-xs uppercase tracking-widest text-zinc-400 mt-0.5 font-semibold">
          Acesso Remoto do Proprietário
        </p>
      </div>

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col justify-center">
        {/* Caso de Sucesso */}
        {isSuccess ? (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center animate-in fade-in zoom-in duration-300">
            <div className="h-14 w-14 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="text-lg font-bold text-white mb-1">Celular Conectado com Sucesso!</h2>
            <p className="text-xs text-zinc-300 mb-4">
              Sessão criptografada de 30 dias gerada. Abrindo painel móvel...
            </p>
            <div className="flex items-center justify-center gap-2 text-xs text-amber-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Redirecionando para o estoque e financeiro...</span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Validação em andamento */}
            {isLoading && (
              <div className="rounded-2xl border border-amber-500/20 bg-zinc-900/80 p-8 text-center backdrop-blur-sm">
                <Loader2 className="h-8 w-8 animate-spin text-amber-400 mx-auto mb-3" />
                <h3 className="text-sm font-semibold text-white">Validando Código de Segurança...</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Verificando autenticidade e validade com a adega...
                </p>
              </div>
            )}

            {/* Mensagem de Erro */}
            {errorMsg && !isLoading && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-left">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-rose-300">Não foi possível conectar</h3>
                    <p className="text-xs text-rose-200/90 mt-1 leading-relaxed">{errorMsg}</p>
                    <p className="text-[11px] text-zinc-400 mt-2">
                      Dica: No computador do caixa, clique em <strong>&quot;Conectar Celular&quot;</strong> e
                      escaneie o novo QR Code gerado na tela.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Token Válido Pronto para Conectar */}
            {pairingInfo && !isLoading && (
              <div className="rounded-2xl border border-zinc-800 bg-[#101216]/95 p-5 shadow-2xl backdrop-blur-sm space-y-4">
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">{pairingInfo.organizationName}</h3>
                      <p className="text-[11px] text-zinc-400">
                        Autorizado por: <span className="text-amber-300">{pairingInfo.userName}</span>
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                    <ShieldCheck className="h-3 w-3" /> Token Válido
                  </span>
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5 flex items-center gap-1.5">
                      <Smartphone className="h-3.5 w-3.5 text-amber-400" />
                      Nome deste aparelho (para identificar no caixa)
                    </label>
                    <input
                      type="text"
                      value={deviceName}
                      onChange={(e) => setDeviceName(e.target.value)}
                      placeholder="Ex: iPhone 15 Pro do Proprietário"
                      maxLength={60}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700/80 text-white text-sm focus:outline-none focus:border-amber-400 transition-colors"
                    />
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs text-zinc-400 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-zinc-300 font-medium">
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                      Segurança de Acesso
                    </div>
                    <ul className="text-[11px] text-zinc-400 space-y-1 list-disc list-inside">
                      <li>Acesso direto em tempo real ao faturamento e estoque da adega.</li>
                      <li>Válido por 30 dias em rede 4G, 5G ou Wi-Fi.</li>
                      <li>Pode ser revogado a qualquer momento pelo computador do caixa.</li>
                    </ul>
                  </div>

                  <Button
                    onClick={handleConfirmPairing}
                    disabled={isSubmitting}
                    className="w-full py-3 h-auto text-sm font-bold bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-300 hover:to-amber-500 text-black shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Conectando...
                      </>
                    ) : (
                      <>
                        Conectar Celular Agora <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {/* Caso sem token na URL ou precisando digitar/renovar */}
            {!pairingInfo && !isLoading && (
              <div className="rounded-2xl border border-zinc-800 bg-[#101216]/95 p-5 shadow-2xl backdrop-blur-sm space-y-3">
                <div className="flex items-center gap-2 text-zinc-300 text-sm font-medium">
                  <Smartphone className="h-4 w-4 text-amber-400" />
                  Insira o código do QR Code
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Se você não escaneou diretamente a câmera, digite ou cole o código exibido na tela do computador:
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Cole o token de emparelhamento"
                    className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-xs focus:outline-none focus:border-amber-400"
                  />
                  <Button
                    onClick={() => setActiveToken(tokenInput.trim())}
                    disabled={!tokenInput.trim()}
                    size="sm"
                    className="bg-amber-500 text-black font-semibold hover:bg-amber-400"
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1" /> Validar
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer com Selo de Criptografia */}
      <div className="pt-4 pb-2 text-center text-[11px] text-zinc-500 flex items-center justify-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
        <span>AdegaFlow Security • Criptografia Ponta a Ponta</span>
      </div>
    </div>
  );
}

export default function MobileConnectPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#07090c] flex items-center justify-center text-amber-400">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      }
    >
      <MobileConnectContent />
    </Suspense>
  );
}
