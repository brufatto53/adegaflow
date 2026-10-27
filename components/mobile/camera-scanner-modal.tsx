"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { RefreshCw, AlertCircle, Check } from "lucide-react";

interface CameraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

export function CameraScannerModal({ isOpen, onClose, onDetected }: CameraScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [detectedCode, setDetectedCode] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  // Som de bip suave usando Web Audio API nativo
  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime); // Nota Lá (A5)
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // AudioContext opcional
    }
  };

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsScanning(false);
  }, []);

  const handleDetected = useCallback((code: string) => {
    setDetectedCode(code);
    playBeep();
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(100);
      } catch {}
    }
    setTimeout(() => {
      onDetected(code);
      stopCamera();
      onClose();
    }, 400);
  }, [onDetected, stopCamera, onClose]);

  // Inicia câmera ao abrir modal e encerra ao fechar
  useEffect(() => {
    if (!isOpen) return;

    let active = true;

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      })
      .then(async (stream) => {
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          if (active) setIsScanning(true);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "Erro desconhecido";
        if (msg.includes("NotAllowedError") || msg.includes("Permission denied")) {
          setErrorMsg("Permissão de câmera negada. Habilite a câmera nas configurações do navegador do celular.");
        } else {
          setErrorMsg(`Não foi possível iniciar a câmera: ${msg}`);
        }
      });

    return () => {
      active = false;
      stopCamera();
    };
  }, [isOpen, retryCount, stopCamera]);

  // Loop de detecção
  useEffect(() => {
    if (!isScanning || !videoRef.current) return;

    let timer: NodeJS.Timeout | null = null;
    const hasNativeDetector = typeof window !== "undefined" && "BarcodeDetector" in window;

    if (hasNativeDetector) {
      try {
        const detector = new (window as unknown as {
          BarcodeDetector: new (opts: { formats: string[] }) => {
            detect: (video: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
          };
        }).BarcodeDetector({
          formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"],
        });

        timer = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const results = await detector.detect(videoRef.current);
            if (results && results.length > 0 && results[0]?.rawValue) {
              const code = results[0].rawValue.trim();
              if (code) {
                if (timer) clearInterval(timer);
                handleDetected(code);
              }
            }
          } catch {
            // Continua escaneando
          }
        }, 200);
      } catch {
        // Fallback
      }
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isScanning, handleDetected]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title="Bipar Produto com a Câmera"
      description="Aponte a câmera do celular para o código de barras da garrafa ou lata."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        {errorMsg ? (
          <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs space-y-3">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>Atenção</span>
            </div>
            <p>{errorMsg}</p>
            <Button
              variant="outline-gold"
              size="sm"
              onClick={() => {
                setErrorMsg(null);
                setRetryCount((c) => c + 1);
              }}
              className="w-full text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Tentar Novamente
            </Button>
          </div>
        ) : (
          <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-black border border-zinc-800">
            {/* Viewfinder da Câmera */}
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* Mira e Linha Laser de Leitura Dourada */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-6">
              <div className="relative w-full max-w-[260px] h-32 border-2 border-amber-400/80 rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.3)] flex items-center justify-center">
                {/* Cantoneiras douradas */}
                <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-amber-400" />
                <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-amber-400" />
                <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-amber-400" />
                <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-amber-400" />

                {/* Linha Laser Animada */}
                <div className="absolute w-full h-0.5 bg-gradient-to-r from-transparent via-amber-400 to-transparent animate-pulse shadow-[0_0_8px_#f59e0b]" />

                {detectedCode ? (
                  <div className="bg-emerald-500 text-black px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 shadow-lg">
                    <Check className="h-3.5 w-3.5" /> {detectedCode}
                  </div>
                ) : (
                  <span className="text-[10px] uppercase font-mono text-amber-300/80 bg-black/60 px-2 py-0.5 rounded backdrop-blur-sm">
                    Posicione o código aqui
                  </span>
                )}
              </div>
            </div>

            {/* Badge de status */}
            <div className="absolute bottom-2 left-2 right-2 flex justify-between items-center px-2 py-1 bg-black/60 backdrop-blur-md rounded-lg text-[10px] text-zinc-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                Câmera Traseira Ativa
              </span>
              <span className="font-mono text-amber-300">Auto-foco ativo</span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <span className="text-[11px] text-zinc-400">
            Dica: Ilumine o código de barras se estiver em local escuro.
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Fechar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
