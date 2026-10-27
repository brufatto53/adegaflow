import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#0a0c0f",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export const metadata: Metadata = {
  title: "AdegaFlow — Sistema PDV, Estoque e Financeiro para Adegas e Depósitos",
  description:
    "Plataforma SaaS completa em Preto & Dourado para gestão de adegas, depósitos de bebidas e mercadinhos: PDV rápido com código de barras, controle de estoque auditável, fluxo de caixa e assinaturas Asaas.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "EstoqueFlow",
  },
  icons: {
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className="dark">
      <body className="antialiased bg-[#090a0d] text-zinc-100 selection:bg-amber-500 selection:text-black">
        {children}
      </body>
    </html>
  );
}
