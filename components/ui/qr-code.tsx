"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QRCodeProps {
  value: string;
  size?: number;
  className?: string;
}

export function QRCodeSvg({ value, size = 200, className = "" }: QRCodeProps) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    if (!value) return;

    QRCode.toDataURL(value, {
      width: size * 2, // 2x para alta definição no celular
      margin: 1,
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
      errorCorrectionLevel: "M",
    })
      .then((url) => setDataUrl(url))
      .catch((err) => console.error("Erro ao gerar QR Code:", err));
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center bg-zinc-900 border border-zinc-800 rounded-xl text-zinc-500 text-xs animate-pulse"
      >
        Gerando QR Code...
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={dataUrl}
      alt="QR Code para acesso no celular"
      width={size}
      height={size}
      className={`rounded-xl border border-amber-500/40 p-2 bg-white shadow-lg shadow-black/50 ${className}`}
    />
  );
}
