"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { QRCodeSvg } from "@/components/ui/qr-code";
import { useTenant } from "@/components/tenant/tenant-provider";
import {
  Smartphone,
  RefreshCw,
  Copy,
  Check,
  Share2,
  ShieldCheck,
  Clock,
  Trash2,
  Globe,
  AlertTriangle,
  Info,
} from "lucide-react";
import { formatDateTimeBR } from "@/lib/utils";

interface DeviceConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ConnectedDevice {
  id: string;
  device_name: string;
  ip_address: string;
  user_agent: string;
  created_at: string;
  last_seen_at: string;
  status: "ACTIVE" | "REVOKED";
}

export function DeviceConnectModal({ isOpen, onClose }: DeviceConnectModalProps) {
  const { currentOrganization, currentUser } = useTenant();

  const [activeTab, setActiveTab] = useState<"qrcode" | "devices" | "settings">("qrcode");

  // Pairing state
  const [pairingUrl, setPairingUrl] = useState<string>("");
  const [expiresAt, setExpiresAt] = useState<string>("");
  const [secondsRemaining, setSecondsRemaining] = useState<number>(300);
  const [isLoadingToken, setIsLoadingToken] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Public URL configuration
  const [customPublicUrl, setCustomPublicUrl] = useState<string>(() => currentOrganization?.public_app_url || "");
  const [isSavingUrl, setIsSavingUrl] = useState(false);

  // Connected Devices state
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Gera novo token de emparelhamento
  const generateNewPairing = useCallback(async (overridePublicUrl?: string) => {
    if (!currentOrganization) return;
    setIsLoadingToken(true);
    setFeedbackMsg(null);

    try {
      const res = await fetch("/api/mobile/pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: currentOrganization.id,
          userId: currentUser?.id,
          publicUrl: overridePublicUrl || customPublicUrl || currentOrganization.public_app_url || "",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Erro ao gerar código de conexão.");
      }

      setPairingUrl(data.pairingUrl);
      setExpiresAt(data.expiresAt);
      setSecondsRemaining(data.remainingSeconds || 300);
    } catch (err: unknown) {
      setFeedbackMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Falha ao gerar QR Code de conexão.",
      });
    } finally {
      setIsLoadingToken(false);
    }
  }, [currentOrganization, currentUser, customPublicUrl]);

  // Carrega lista de dispositivos conectados
  const fetchDevices = useCallback(async () => {
    if (!currentOrganization) return;
    setIsLoadingDevices(true);
    try {
      const res = await fetch(`/api/mobile/devices?organizationId=${currentOrganization.id}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setDevices(data.devices || []);
      }
    } catch {
      // Ignora erro de listagem
    } finally {
      setIsLoadingDevices(false);
    }
  }, [currentOrganization]);

  // Revoga acesso de um dispositivo
  const handleRevokeDevice = async (sessionId: string) => {
    if (!currentOrganization) return;
    setRevokingId(sessionId);
    try {
      const res = await fetch("/api/mobile/devices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: currentOrganization.id,
          sessionId,
          userId: currentUser?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Erro ao revogar dispositivo.");
      }
      setFeedbackMsg({ type: "success", text: "Dispositivo revogado com sucesso! O acesso foi cortado imediatamente." });
      void fetchDevices();
    } catch (err: unknown) {
      setFeedbackMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao revogar dispositivo.",
      });
    } finally {
      setRevokingId(null);
    }
  };

  // Inicializa quando abre o modal
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      void generateNewPairing();
      void fetchDevices();
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen, generateNewPairing, fetchDevices]);

  // Contagem regressiva de expiração do token de uso único (5 minutos)
  useEffect(() => {
    if (!isOpen || !expiresAt) return;

    const interval = setInterval(() => {
      const remainingMs = new Date(expiresAt).getTime() - Date.now();
      const secs = Math.max(0, Math.floor(remainingMs / 1000));
      setSecondsRemaining(secs);

      if (secs <= 0) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isOpen, expiresAt]);

  const isExpired = secondsRemaining <= 0;

  const formattedCountdown = useMemo(() => {
    const mins = Math.floor(secondsRemaining / 60);
    const secs = secondsRemaining % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }, [secondsRemaining]);

  const handleCopyUrl = () => {
    if (!pairingUrl) return;
    navigator.clipboard.writeText(pairingUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleSavePublicUrl = async () => {
    if (!currentOrganization) return;
    setIsSavingUrl(true);
    setFeedbackMsg(null);
    try {
      const cleanUrl = customPublicUrl.trim();
      if (cleanUrl && !cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
        throw new Error("A URL pública deve iniciar com http:// ou https://");
      }

      await fetch("/api/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_organization",
          organizationId: currentOrganization.id,
          payload: {
            public_app_url: cleanUrl || null,
          },
        }),
      });

      setFeedbackMsg({ type: "success", text: "Endereço público salvo! Gerando novo QR Code..." });
      void generateNewPairing(cleanUrl);
      setActiveTab("qrcode");
    } catch (err: unknown) {
      setFeedbackMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao salvar URL pública.",
      });
    } finally {
      setIsSavingUrl(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Conectar Celular — Acesso Remoto Seguro"
      description="Acesse o financeiro e o estoque do AdegaFlow pelo seu smartphone de qualquer lugar do mundo via 4G/5G."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Abas */}
        <div className="flex border-b border-zinc-800 pb-2 gap-2 text-xs">
          <button
            onClick={() => setActiveTab("qrcode")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-all ${
              activeTab === "qrcode"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Smartphone className="h-4 w-4 text-amber-400" />
            Escanear QR Code
          </button>
          <button
            onClick={() => {
              setActiveTab("devices");
              void fetchDevices();
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-all ${
              activeTab === "devices"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Dispositivos Vinculados ({devices.filter((d) => d.status === "ACTIVE").length})
          </button>
          <button
            onClick={() => setActiveTab("settings")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-all ${
              activeTab === "settings"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Globe className="h-4 w-4 text-sky-400" />
            Endereço Público (Internet)
          </button>
        </div>

        {/* Feedback Alert */}
        {feedbackMsg && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
              feedbackMsg.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            <span>{feedbackMsg.text}</span>
            <button
              onClick={() => setFeedbackMsg(null)}
              className="text-xs font-bold opacity-70 hover:opacity-100 ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* ABA 1: QR CODE SEGURO DE USO ÚNICO */}
        {activeTab === "qrcode" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center gap-6 p-4 rounded-2xl bg-zinc-950 border border-zinc-800">
              {/* QR Code com overlay de expiração */}
              <div className="relative shrink-0 flex items-center justify-center p-3 bg-white rounded-2xl shadow-xl">
                {pairingUrl ? (
                  <div className={isExpired ? "opacity-20 blur-sm pointer-events-none" : ""}>
                    <QRCodeSvg value={pairingUrl} size={180} />
                  </div>
                ) : (
                  <div className="w-[180px] h-[180px] flex items-center justify-center text-zinc-500 text-xs">
                    Gerando QR Code...
                  </div>
                )}

                {isExpired && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-black/85 rounded-2xl">
                    <AlertTriangle className="h-6 w-6 text-amber-400 mb-1" />
                    <span className="text-white font-bold text-xs">Código Expirado</span>
                    <span className="text-[10px] text-zinc-400 mb-2">Para sua segurança, os códigos duram 5 min.</span>
                    <Button
                      size="sm"
                      variant="gold"
                      onClick={() => void generateNewPairing()}
                      className="text-xs h-7 px-2.5 font-bold"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" /> Gerar Novo
                    </Button>
                  </div>
                )}
              </div>

              {/* Instruções e Status */}
              <div className="space-y-3 flex-1 text-xs">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                    <span className="font-bold text-white text-sm">
                      Acesso Remoto do Proprietário
                    </span>
                  </div>
                  <p className="text-zinc-400 leading-relaxed text-[11px]">
                    Abra a câmera do seu celular e aponte para o código ao lado. O sistema vinculará seu aparelho de forma criptografada para consulta de estoque e finanças em tempo real.
                  </p>
                </div>

                {/* Temporizador de segurança */}
                <div className="p-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-amber-400" />
                    <div>
                      <span className="text-zinc-400 text-[10px] block">Validade do Token Único:</span>
                      <span className="font-mono font-bold text-amber-300 text-xs">
                        {isExpired ? "Expirado" : `Expira em ${formattedCountdown}`}
                      </span>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="outline-gold"
                    onClick={() => void generateNewPairing()}
                    disabled={isLoadingToken}
                    className="text-xs h-7"
                    title="Gerar outro token seguro de 5 minutos"
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${isLoadingToken ? "animate-spin" : ""}`} />
                    Renovar
                  </Button>
                </div>

                {/* Link Direto */}
                <div className="space-y-1">
                  <span className="text-[10px] text-zinc-400 font-semibold block">
                    Link Seguro de Conexão:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={pairingUrl}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-zinc-300 select-all focus:outline-none"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleCopyUrl}
                      className="shrink-0 h-8 px-2"
                      title="Copiar Link"
                    >
                      {copiedUrl ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline-gold"
                      onClick={() => {
                        const whatsapp = `https://api.whatsapp.com/send?text=${encodeURIComponent(
                          `Acesse o AdegaFlow no Celular: ${pairingUrl}`
                        )}`;
                        window.open(whatsapp, "_blank");
                      }}
                      className="shrink-0 h-8 px-2.5"
                      title="Enviar pelo WhatsApp"
                    >
                      <Share2 className="h-3.5 w-3.5 text-emerald-400" />
                    </Button>
                  </div>
                  {copiedUrl && (
                    <span className="text-[10px] text-emerald-400 font-medium">Link copiado!</span>
                  )}
                </div>
              </div>
            </div>

            {/* Avisos de Segurança Rigorosa */}
            <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-zinc-300 text-[11px] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-emerald-400">
                <ShieldCheck className="h-4 w-4" /> Segurança de Nível Bancário Ativa
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-zinc-400 text-[10px]">
                <li>Nenhuma senha ou chave de banco de dados é gravada no QR Code.</li>
                <li>O código é de <strong>uso único</strong>: após ser escaneado e vinculado ao seu celular, ele é inutilizado para sempre.</li>
                <li>Você pode revogar o acesso do aparelho a qualquer momento na aba &quot;Dispositivos Vinculados&quot;.</li>
              </ul>
            </div>
          </div>
        )}

        {/* ABA 2: DISPOSITIVOS CONECTADOS */}
        {activeTab === "devices" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">
                Aparelhos celulares autorizados a consultar o AdegaFlow remotamente:
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void fetchDevices()}
                disabled={isLoadingDevices}
                className="text-xs h-7"
              >
                <RefreshCw className={`h-3 w-3 mr-1 ${isLoadingDevices ? "animate-spin" : ""}`} /> Atualizar
              </Button>
            </div>

            {isLoadingDevices ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                Carregando dispositivos vinculados...
              </div>
            ) : devices.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-zinc-800 rounded-xl text-zinc-500 text-xs">
                Nenhum celular conectado no momento. Escaneie o QR Code na primeira aba para vincular o seu smartphone.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {devices.map((dev) => {
                  const isActive = dev.status === "ACTIVE";
                  return (
                    <div
                      key={dev.id}
                      className={`p-3 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                        isActive
                          ? "border-zinc-800 bg-zinc-900/60"
                          : "border-zinc-900 bg-zinc-950/40 opacity-50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive
                              ? "bg-amber-500/20 text-amber-400"
                              : "bg-zinc-800 text-zinc-500"
                          }`}
                        >
                          <Smartphone className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white truncate">
                              {dev.device_name || "Smartphone"}
                            </span>
                            <Badge
                              variant={isActive ? "success" : "default"}
                              className="text-[9px] uppercase px-1.5 py-0"
                            >
                              {isActive ? "Ativo" : "Revogado"}
                            </Badge>
                          </div>
                          <p className="text-[10px] text-zinc-400 truncate font-mono">
                            IP: {dev.ip_address} • Conectado em {formatDateTimeBR(dev.created_at)}
                          </p>
                        </div>
                      </div>

                      {isActive && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleRevokeDevice(dev.id)}
                          disabled={revokingId === dev.id}
                          className="h-7 px-2.5 text-xs shrink-0 ml-2"
                          title="Cortar acesso deste celular imediatamente"
                        >
                          <Trash2 className="h-3 w-3 mr-1" />
                          {revokingId === dev.id ? "Revogando..." : "Revogar"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ABA 3: CONFIGURAÇÃO DE DOMÍNIO PÚBLICO (INTERNET) */}
        {activeTab === "settings" && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-200 space-y-1">
              <span className="font-bold flex items-center gap-1.5 text-sky-300">
                <Globe className="h-4 w-4" /> Acesso de Qualquer Lugar do Mundo (4G / 5G)
              </span>
              <p className="text-[11px] text-sky-200/90 leading-relaxed">
                Para que o QR Code e o celular funcionem fora da sua loja física (sem depender de estar no mesmo Wi-Fi), o AdegaFlow precisa de um endereço público seguro HTTPS na internet.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/60 space-y-3">
              <label className="block text-zinc-300 font-semibold text-xs">
                Endereço Público HTTPS do AdegaFlow:
              </label>
              <Input
                value={customPublicUrl}
                onChange={(e) => setCustomPublicUrl(e.target.value)}
                placeholder="Ex: https://adega.meudominio.com.br ou https://*.trycloudflare.com"
                className="h-9 text-xs font-mono bg-zinc-950 border-zinc-700 text-amber-300 focus:border-amber-400"
              />
              <p className="text-[10px] text-zinc-400">
                Quando configurado, o QR Code utilizará esta URL permanentemente.
              </p>

              <div className="flex justify-end pt-1">
                <Button
                  size="sm"
                  variant="gold"
                  onClick={handleSavePublicUrl}
                  disabled={isSavingUrl}
                  className="font-bold text-xs"
                >
                  {isSavingUrl ? "Salvando..." : "Salvar Endereço Público"}
                </Button>
              </div>
            </div>

            {/* Como obter URL pública gratuita */}
            <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 space-y-2 text-[11px]">
              <span className="font-bold text-amber-400 flex items-center gap-1">
                <Info className="h-3.5 w-3.5" /> Como obter uma URL pública gratuita:
              </span>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  <strong>Cloudflare Tunnel (Recomendado):</strong> 100% gratuito, gera HTTPS instantâneo sem precisar abrir portas no roteador.
                </li>
                <li>
                  <strong>Hospedagem em Nuvem (Vercel / Railway):</strong> Você pode publicar o AdegaFlow na nuvem conectado ao MongoDB Atlas para ter disponibilidade 24/7.
                </li>
              </ol>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-zinc-800">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
