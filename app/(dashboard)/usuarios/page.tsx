"use client";

import React, { useState } from "react";
import { useTenant } from "@/components/tenant/tenant-provider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { formatDateTimeBR, getUserRoleLabel } from "@/lib/utils";
import {
  AppUser,
  UserRole,
  UserPermissions,
  getDefaultPermissionsForRole,
} from "@/types/database";
import {
  Users,
  ShieldCheck,
  UserPlus,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  History,
  UserCheck,
  Lock,
} from "lucide-react";

export default function UsuariosPage() {
  const {
    users,
    currentUser,
    auditLogs,
    addUser,
    updateUserPermissions,
    switchActiveOperator,
  } = useTenant();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("cashier");
  const [permissions, setPermissions] = useState<UserPermissions>(() =>
    getDefaultPermissionsForRole("cashier")
  );
  const [activeStatus, setActiveStatus] = useState(true);

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const canManageUsers =
    currentUser?.role === "owner" || Boolean(currentUser?.permissions.can_manage_users);

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    setPermissions(getDefaultPermissionsForRole(newRole));
  };

  const handleOpenNewModal = () => {
    setEditingUser(null);
    setName("");
    setEmail("");
    setPhone("");
    setPassword("");
    setRole("cashier");
    setPermissions(getDefaultPermissionsForRole("cashier"));
    setActiveStatus(true);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (u: AppUser) => {
    setEditingUser(u);
    setName(u.name);
    setEmail(u.email);
    setPhone(u.phone || "");
    setPassword("");
    setRole(u.role);
    setPermissions({ ...u.permissions });
    setActiveStatus(u.active);
    setIsModalOpen(true);
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingUser) {
        updateUserPermissions(editingUser.id, {
          name,
          role,
          active: activeStatus,
          permissions,
        });
        setFeedback({
          type: "success",
          message: `Permissões e perfil de "${name}" atualizados e registrados na auditoria!`,
        });
      } else {
        addUser({
          name,
          email,
          phone,
          password: password || "123456",
          role,
          permissions,
        });
        setFeedback({
          type: "success",
          message: `Usuário "${name}" (${getUserRoleLabel(role)}) cadastrado com sucesso!`,
        });
      }
      setIsModalOpen(false);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar usuário.",
      });
    }
  };

  const handleSwitchOperator = (userId: string) => {
    setFeedback(null);
    try {
      const switched = switchActiveOperator(userId);
      setFeedback({
        type: "success",
        message: `Operador ativo alterado para: ${switched.name} (${getUserRoleLabel(
          switched.role
        )}).`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao trocar operador.",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
            <Users className="h-6 w-6 text-amber-400" />
            Usuários, Permissões & Auditoria
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Configure perfis de Proprietário, Gerente e Operador de Caixa com controle granular de permissões e trilha de auditoria.
          </p>
        </div>

        {canManageUsers && (
          <Button variant="primary" onClick={handleOpenNewModal}>
            <UserPlus className="h-4 w-4" />
            Novo Usuário / Operador
          </Button>
        )}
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

      {/* Lista de Usuários e Permissões */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {users.map((u) => {
          const isCurrent = currentUser?.id === u.id;
          return (
            <Card
              key={u.id}
              className={
                isCurrent ? "border-amber-500/50 bg-gradient-to-b from-zinc-900 to-zinc-950" : ""
              }
            >
              <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-zinc-100 text-base flex items-center gap-2">
                        {u.name}
                        {isCurrent && <Badge variant="gold">Operador Ativo</Badge>}
                      </h3>
                      <p className="text-xs text-zinc-400 mt-0.5">{u.email}</p>
                    </div>
                    <Badge
                      variant={
                        u.role === "owner"
                          ? "gold"
                          : u.role === "manager"
                          ? "info"
                          : "default"
                      }
                    >
                      {getUserRoleLabel(u.role)}
                    </Badge>
                  </div>

                  {/* Resumo das Permissões */}
                  <div className="mt-4 space-y-1.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 text-xs">
                    <div className="font-semibold text-zinc-300 mb-2 flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                      <span>Permissões Configuradas</span>
                    </div>

                    <div className="flex justify-between text-zinc-400">
                      <span>Conceder descontos no PDV:</span>
                      <span
                        className={
                          u.permissions.can_give_discount
                            ? "text-emerald-400 font-medium"
                            : "text-red-400"
                        }
                      >
                        {u.permissions.can_give_discount
                          ? `Sim (máx. ${u.permissions.max_discount_percent}%)`
                          : "Bloqueado"}
                      </span>
                    </div>

                    <div className="flex justify-between text-zinc-400">
                      <span>Cancelar vendas / Estornar:</span>
                      <span
                        className={
                          u.permissions.can_cancel_sales
                            ? "text-emerald-400 font-medium"
                            : "text-red-400"
                        }
                      >
                        {u.permissions.can_cancel_sales ? "Autorizado" : "Bloqueado"}
                      </span>
                    </div>

                    <div className="flex justify-between text-zinc-400">
                      <span>Alterar preços de produtos:</span>
                      <span
                        className={
                          u.permissions.can_change_prices
                            ? "text-emerald-400 font-medium"
                            : "text-red-400"
                        }
                      >
                        {u.permissions.can_change_prices ? "Autorizado" : "Bloqueado"}
                      </span>
                    </div>

                    <div className="flex justify-between text-zinc-400">
                      <span>Ajustes manuais de estoque:</span>
                      <span
                        className={
                          u.permissions.can_adjust_stock
                            ? "text-emerald-400 font-medium"
                            : "text-red-400"
                        }
                      >
                        {u.permissions.can_adjust_stock ? "Autorizado" : "Bloqueado"}
                      </span>
                    </div>

                    <div className="flex justify-between text-zinc-400">
                      <span>Consultar financeiro e lucros:</span>
                      <span
                        className={
                          u.permissions.can_view_financial
                            ? "text-emerald-400 font-medium"
                            : "text-red-400"
                        }
                      >
                        {u.permissions.can_view_financial ? "Autorizado" : "Bloqueado"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                  {!isCurrent ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => handleSwitchOperator(u.id)}
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Assumir Operador no Caixa
                    </Button>
                  ) : (
                    <span className="text-xs text-amber-400 font-medium flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Em uso nesta sessão
                    </span>
                  )}

                  {canManageUsers && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleOpenEditModal(u)}
                      title="Configurar Permissões"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Permissões
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Trilha de Auditoria de Operações Críticas */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-4 w-4 text-amber-400" />
            Trilha de Auditoria de Segurança ({auditLogs.length})
          </CardTitle>
          <CardDescription>
            Registro automático e imutável de alterações de preços, cancelamentos de vendas, descontos, movimentações de estoque e caixa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">
              Nenhuma ação crítica registrada ainda na trilha de auditoria.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="py-2.5 px-3">Data / Hora</th>
                    <th className="py-2.5 px-3">Ação Auditada</th>
                    <th className="py-2.5 px-3">Descrição Detalhada</th>
                    <th className="py-2.5 px-3">Usuário Responsável</th>
                    <th className="py-2.5 px-3">Perfil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {auditLogs.slice(0, 60).map((log) => (
                    <tr key={log.id} className="hover:bg-zinc-900/40">
                      <td className="py-2.5 px-3 text-zinc-400 whitespace-nowrap">
                        {formatDateTimeBR(log.created_at)}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge
                          variant={
                            log.action === "SALE_CANCELED"
                              ? "danger"
                              : log.action === "PRICE_CHANGE"
                              ? "warning"
                              : "default"
                          }
                        >
                          {log.action}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-zinc-200">{log.description}</td>
                      <td className="py-2.5 px-3 font-medium text-zinc-300">{log.user_name}</td>
                      <td className="py-2.5 px-3 text-zinc-400">
                        {getUserRoleLabel(log.user_role)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal: Criar / Editar Usuário e Permissões */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          editingUser
            ? `Permissões de ${editingUser.name}`
            : "Cadastrar Novo Usuário / Operador"
        }
        description="Defina o perfil de acesso e configure exatamente quais operações este usuário pode realizar."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Nome Completo *"
              placeholder="Ex: Lucas Operador de Caixa"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label="E-mail de Acesso *"
              type="email"
              placeholder="caixa@minhaadega.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={Boolean(editingUser)}
              required
            />
          </div>

          {!editingUser && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Telefone / WhatsApp"
                placeholder="(11) 99999-9999"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Input
                label="Senha Inicial *"
                type="password"
                placeholder="Mínimo 6 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Perfil Principal de Acesso *
            </label>
            <select
              value={role}
              onChange={(e) => handleRoleChange(e.target.value as UserRole)}
              className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
            >
              <option value="owner">Proprietário / Administrador (Acesso Completo)</option>
              <option value="manager">Gerente (Módulos Autorizados)</option>
              <option value="cashier">Operador de Caixa (Foco em PDV e Balcão)</option>
            </select>
          </div>

          {/* Checkboxes de Permissões Granulares */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              Permissões Operacionais Granulares
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.can_give_discount}
                  onChange={(e) =>
                    setPermissions({ ...permissions, can_give_discount: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
                <span>Permitir conceder descontos no PDV</span>
              </label>

              <div>
                <Input
                  label="Desconto Máximo Permitido (%)"
                  type="number"
                  min="0"
                  max="100"
                  value={String(permissions.max_discount_percent)}
                  onChange={(e) =>
                    setPermissions({
                      ...permissions,
                      max_discount_percent: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>

              <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.can_cancel_sales}
                  onChange={(e) =>
                    setPermissions({ ...permissions, can_cancel_sales: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
                <span>Permitir cancelar vendas e estornar</span>
              </label>

              <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.can_change_prices}
                  onChange={(e) =>
                    setPermissions({ ...permissions, can_change_prices: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
                <span>Permitir alterar preços de custo/venda</span>
              </label>

              <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.can_adjust_stock}
                  onChange={(e) =>
                    setPermissions({ ...permissions, can_adjust_stock: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
                <span>Permitir movimentar/ajustar estoque</span>
              </label>

              <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.can_view_financial}
                  onChange={(e) =>
                    setPermissions({ ...permissions, can_view_financial: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
                <span>Consultar informações financeiras e lucro</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Salvar Usuário e Permissões
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
