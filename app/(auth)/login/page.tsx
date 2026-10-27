"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Wine, Lock, Mail, ArrowRight, AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useTenant } from "@/components/tenant/tenant-provider";

export default function LoginPage() {
  const router = useRouter();
  const { login, requestPasswordReset } = useTenant();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetStatus, setResetStatus] = useState<{ success: boolean; message: string } | null>(null);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);

    try {
      login(email, password);
      setIsLoading(false);
      router.push("/dashboard");
    } catch (err: unknown) {
      setIsLoading(false);
      setErrorMsg(err instanceof Error ? err.message : "Erro ao realizar login.");
    }
  };

  const handleResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = requestPasswordReset(resetEmail);
      setResetStatus(res);
    } catch (err: unknown) {
      setResetStatus({
        success: false,
        message: err instanceof Error ? err.message : "Erro ao solicitar recuperação.",
      });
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
          <p className="text-xs text-zinc-400">
            Acesse o PDV e o painel administrativo da sua adega
          </p>
        </div>

        <div className="p-8 rounded-2xl border border-zinc-800 bg-[#101216] shadow-2xl space-y-6">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                E-mail de Acesso
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <Input
                  type="email"
                  required
                  placeholder="admin@adega.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-zinc-300">Senha</label>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email);
                    setResetStatus(null);
                    setIsResetModalOpen(true);
                  }}
                  className="text-xs text-amber-400 hover:underline"
                >
                  Esqueceu a senha?
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <Input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>

            <Button type="submit" isLoading={isLoading} className="w-full h-11 text-sm font-bold">
              Entrar no Sistema <ArrowRight className="h-4 w-4 ml-1.5" />
            </Button>
          </form>

          <div className="pt-4 border-t border-zinc-800/80 text-center text-xs text-zinc-500">
            Não tem uma conta cadastrada?{" "}
            <Link href="/register" className="font-semibold text-amber-400 hover:underline">
              Iniciar teste grátis de 7 dias
            </Link>
          </div>
        </div>
      </div>

      <Modal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        title="Recuperação de Senha"
        description="Informe seu e-mail cadastrado para receber o link de redefinição de acesso."
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          {resetStatus && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                resetStatus.success
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-300"
              }`}
            >
              {resetStatus.success ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              )}
              <span>{resetStatus.message}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">
              E-mail da sua conta
            </label>
            <Input
              type="email"
              required
              placeholder="seu-email@adega.com.br"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setIsResetModalOpen(false)}>
              Fechar
            </Button>
            <Button type="submit">Enviar Instruções</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
