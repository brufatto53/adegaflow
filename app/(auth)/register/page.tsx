"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Wine, Lock, Mail, Store, ArrowRight, ShieldCheck, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTenant } from "@/components/tenant/tenant-provider";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useTenant();

  const [adegaName, setAdegaName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);

    try {
      register(adegaName, email, password);
      setIsLoading(false);
      router.push("/dashboard");
    } catch (err: unknown) {
      setIsLoading(false);
      setErrorMsg(err instanceof Error ? err.message : "Erro ao cadastrar estabelecimento.");
    }
  };

  return (
    <div className="min-h-screen bg-[#07080a] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-black shadow-xl shadow-amber-500/20 font-bold mx-auto">
            <Wine className="h-6 w-6 stroke-[2.5]" />
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-wide">
            ADEGA<span className="text-amber-400">FLOW</span>
          </h1>
          <div className="inline-flex items-center gap-1.5 text-xs text-amber-300 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/20">
            <ShieldCheck className="h-3 w-3" /> Cadastro de Estabelecimento
          </div>
        </div>

        <div className="p-8 rounded-2xl border border-zinc-800 bg-[#101216] shadow-2xl space-y-6">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                Nome da Adega / Depósito / Mercadinho
              </label>
              <div className="relative">
                <Store className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <Input
                  required
                  placeholder="Ex: Adega Império das Bebidas"
                  value={adegaName}
                  onChange={(e) => setAdegaName(e.target.value)}
                  className="pl-9 bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                E-mail do Proprietário
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <Input
                  type="email"
                  required
                  placeholder="seu-email@adega.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                Crie uma Senha Forte
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <Input
                  type="password"
                  required
                  placeholder="No mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>

            <Button type="submit" isLoading={isLoading} className="w-full h-11 text-sm font-bold">
              Criar Conta e Acessar <ArrowRight className="h-4 w-4 ml-1.5" />
            </Button>
          </form>

          <div className="pt-4 border-t border-zinc-800/80 text-center text-xs text-zinc-500">
            Já tem uma conta cadastrada?{" "}
            <Link href="/login" className="font-semibold text-amber-400 hover:underline">
              Fazer login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
