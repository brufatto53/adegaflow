"use client";

import React, { useState, useEffect } from "react";
import { useTenant } from "@/components/tenant/tenant-provider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Settings,
  Building2,
  ShieldAlert,
  Save,
  CheckCircle2,
  AlertTriangle,
  Receipt,
} from "lucide-react";

export default function ConfiguracoesPage() {
  const { currentOrganization, updateOrganization, isSlugAvailable } = useTenant();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [document, setDocument] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateUf, setStateUf] = useState("");
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [defaultMinStock, setDefaultMinStock] = useState("5");
  const [receiptFooter, setReceiptFooter] = useState("");

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  useEffect(() => {
    if (currentOrganization) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName(currentOrganization.name || "");
      setSlug(currentOrganization.slug || "");
      setDocument(currentOrganization.document || "");
      setPhone(currentOrganization.phone || "");
      setEmail(currentOrganization.email || "");
      setAddress(currentOrganization.address || "");
      setCity(currentOrganization.city || "");
      setStateUf(currentOrganization.state || "");
      setAllowNegativeStock(Boolean(currentOrganization.allow_negative_stock));
      setDefaultMinStock(String(currentOrganization.default_min_stock ?? 5));
      setReceiptFooter(
        currentOrganization.receipt_footer ||
          "Obrigado pela preferência! Beba com moderação."
      );
    }
  }, [currentOrganization]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    try {
      const cleanSlug = slug
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]/g, "");

      if (!isSlugAvailable(cleanSlug)) {
        throw new Error(
          `O identificador "${cleanSlug}" é reservado ou já está em uso por outro estabelecimento.`
        );
      }

      updateOrganization({
        name,
        slug: cleanSlug,
        document,
        phone,
        email,
        address,
        city,
        state: stateUf.toUpperCase(),
        allow_negative_stock: allowNegativeStock,
        default_min_stock: Math.max(0, Math.floor(Number(defaultMinStock) || 0)),
        receipt_footer: receiptFooter,
      });

      setFeedback({
        type: "success",
        message: "Configurações do estabelecimento e regras operacionais salvas com sucesso!",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar configurações.",
      });
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
          <Settings className="h-6 w-6 text-amber-400" />
          Configurações do Estabelecimento & Regras Operacionais
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Personalize os dados cadastrais da sua adega, regras de estoque no PDV e informações do comprovante impresso.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-red-500/30 bg-red-500/10 text-red-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-xs underline">
            Fechar
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Dados do Estabelecimento */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="h-4 w-4 text-amber-400" />
              Dados Cadastrais da Adega / Depósito
            </CardTitle>
            <CardDescription>
              Estas informações são exibidas no cabeçalho dos relatórios e nos comprovantes de venda.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Nome Fantasia do Estabelecimento *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Input
                label="Slug / Identificador Único *"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="CNPJ ou CPF"
                placeholder="00.000.000/0001-00"
                value={document}
                onChange={(e) => setDocument(e.target.value)}
              />
              <Input
                label="Telefone / WhatsApp"
                placeholder="(11) 99999-9999"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Input
                label="E-mail Administrativo"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <Input
                  label="Endereço Completo"
                  placeholder="Av. Paulista, 1000 - Centro"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
              <Input
                label="Cidade"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <Input
                label="Estado (UF)"
                maxLength={2}
                value={stateUf}
                onChange={(e) => setStateUf(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Regras Administrativas de Estoque e PDV */}
        <Card className="border-amber-500/25">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              Regras de Controle de Estoque e PDV
            </CardTitle>
            <CardDescription>
              Por padrão, produtos sem estoque têm a venda bloqueada no caixa para evitar divergências.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-zinc-100">
                    Permitir venda com Estoque Negativo no PDV
                  </span>
                  <Badge variant={allowNegativeStock ? "warning" : "success"}>
                    {allowNegativeStock ? "Ativado (Exceção)" : "Bloqueado (Recomendado)"}
                  </Badge>
                </div>
                <p className="text-xs text-zinc-400 max-w-xl">
                  Quando desativado (padrão), o caixa bloqueia a venda de itens com saldo zero ou insuficiente. Ative apenas se desejar vender mercadorias antes de dar entrada na nota.
                </p>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={allowNegativeStock}
                  onChange={(e) => setAllowNegativeStock(e.target.checked)}
                  className="h-5 w-5 accent-amber-500 rounded"
                />
                <span className="text-xs font-medium text-zinc-200">
                  Permitir estoque negativo
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Estoque Mínimo Padrão para Novos Produtos"
                type="number"
                min="0"
                value={defaultMinStock}
                onChange={(e) => setDefaultMinStock(e.target.value)}
                hint="Utilizado como sugestão inicial ao cadastrar novas bebidas."
              />
            </div>
          </CardContent>
        </Card>

        {/* Personalização do Cupom */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Receipt className="h-4 w-4 text-amber-400" />
              Comprovante de Venda (Cupom Não-Fiscal)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Input
              label="Mensagem de Rodapé do Comprovante"
              placeholder="Obrigado pela preferência! Beba com moderação."
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
            />
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="lg">
            <Save className="h-4 w-4" />
            Salvar Todas as Configurações
          </Button>
        </div>
      </form>
    </div>
  );
}
