"use client";

import { useState } from "react";
import { useTenant } from "@/components/tenant/tenant-provider";
import { Store, ChevronDown, Plus, Check } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function TenantSwitcher() {
  const { currentOrganization, allOrganizations, switchOrganization, createOrganization } =
    useTenant();
  const [isOpen, setIsOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");

  const handleCreateOrg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;

    createOrganization(newOrgName.trim());
    setNewOrgName("");
    setIsModalOpen(false);
    setIsOpen(false);
  };

  return (
    <div className="relative px-4 py-2 border-b border-zinc-800/80">
      <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1 px-1">
        Estabelecimento Ativo
      </div>

      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-2 rounded-lg bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/40 text-left transition-all group"
      >
        <div className="flex items-center gap-2.5 truncate">
          <div className="h-7 w-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
            <Store className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold text-white truncate">
            {currentOrganization?.name || "Carregando..."}
          </span>
        </div>
        <ChevronDown className="h-4 w-4 text-zinc-400 group-hover:text-amber-400 shrink-0 transition-colors" />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute left-4 right-4 top-16 z-50 rounded-xl border border-zinc-800 bg-[#121418] shadow-2xl p-1.5 space-y-1">
            <div className="text-[10px] uppercase font-bold text-zinc-500 px-2 py-1">
              Unidades da Adega / Depósito
            </div>

            {allOrganizations.map((org) => {
              const isSelected = org.id === currentOrganization?.id;
              return (
                <button
                  key={org.id}
                  onClick={() => {
                    switchOrganization(org.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                    isSelected
                      ? "bg-amber-500/10 text-amber-300 border border-amber-500/30"
                      : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
                  }`}
                >
                  <span className="truncate">{org.name}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                </button>
              );
            })}

            <div className="pt-1 border-t border-zinc-800/80">
              <button
                onClick={() => {
                  setIsOpen(false);
                  setIsModalOpen(true);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-amber-400 hover:bg-amber-500/10 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" /> Nova Unidade / Filial
              </button>
            </div>
          </div>
        </>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Cadastrar Nova Unidade / Filial"
        description="Crie uma nova unidade para controlar estoque, vendas e caixa separadamente."
      >
        <form onSubmit={handleCreateOrg} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">
              Nome da Unidade / Depósito
            </label>
            <Input
              required
              placeholder="Ex: Adega Império das Bebidas - Filial 2"
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
            />
          </div>

          <p className="text-xs text-zinc-400">
            A nova unidade iniciará com estoque zerado e categorias padrão de bebidas configuradas.
          </p>

          <div className="pt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">Criar Unidade</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
