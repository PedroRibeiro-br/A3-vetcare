import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  deleteManagedAccount,
  fetchManagedAccounts,
  resetAllNonAdminAccounts,
  updateManagedAccountStatus,
} from '../../services/adminApiService';
import { AdminSessionInfo, ManagedAccountRecord } from '../../types';

interface AdminContasViewProps {
  adminSession: AdminSessionInfo;
  onAdminSessionExpired: () => void;
}

function formatDateTimePt(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminContasView: React.FC<AdminContasViewProps> = ({
  adminSession,
  onAdminSessionExpired,
}) => {
  const [accounts, setAccounts] = useState<ManagedAccountRecord[]>([]);
  const [resetEpoch, setResetEpoch] = useState(1);
  const [lastResetAt, setLastResetAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [mutatingUid, setMutatingUid] = useState<string | null>(null);
  const [isResettingAll, setIsResettingAll] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<ManagedAccountRecord | null>(null);
  const [confirmResetModal, setConfirmResetModal] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchManagedAccounts(adminSession.token);
      setAccounts(data.accounts);
      setResetEpoch(data.resetEpoch);
      setLastResetAt(data.lastResetAt);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao carregar contas.';
      if (msg.toLowerCase().includes('expirada') || msg.toLowerCase().includes('obrigatória')) {
        onAdminSessionExpired();
        return;
      }
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [adminSession.token, onAdminSessionExpired]);

  useEffect(() => {
    void loadAccounts();
    const intervalId = window.setInterval(() => {
      void loadAccounts();
    }, 10000);
    return () => window.clearInterval(intervalId);
  }, [loadAccounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      const matchesStatus = statusFilter === 'all' || acc.status === statusFilter;
      const matchesQuery =
        !q ||
        acc.nome.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.cpf.toLowerCase().includes(q) ||
        acc.telefone.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [accounts, search, statusFilter]);

  const activeUsersCount = accounts.filter((a) => a.status === 'active').length;
  const blockedUsersCount = accounts.filter((a) => a.status === 'blocked').length;

  const handleToggleStatus = async (account: ManagedAccountRecord) => {
    const nextStatus = account.status === 'active' ? 'blocked' : 'active';
    setMutatingUid(account.uid);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const updated = await updateManagedAccountStatus(adminSession.token, account.uid, nextStatus);
      setAccounts((prev) => prev.map((item) => (item.uid === updated.uid ? updated : item)));
      setStatusMsg(
        nextStatus === 'blocked'
          ? `Conta "${account.nome}" bloqueada. O usuário não poderá entrar no painel.`
          : `Conta "${account.nome}" reativada com sucesso.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar status da conta.');
    } finally {
      setMutatingUid(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setMutatingUid(deleteTarget.uid);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await deleteManagedAccount(adminSession.token, deleteTarget.uid);
      setAccounts((prev) => prev.filter((item) => item.uid !== deleteTarget.uid));
      setStatusMsg(`Conta "${deleteTarget.nome}" (${deleteTarget.email}) removida com sucesso.`);
      setDeleteTarget(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover conta.');
    } finally {
      setMutatingUid(null);
    }
  };

  const handleConfirmResetAll = async () => {
    setIsResettingAll(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const result = await resetAllNonAdminAccounts(adminSession.token);
      setAccounts([]);
      setResetEpoch(result.resetEpoch);
      setLastResetAt(result.lastResetAt);
      setConfirmResetModal(false);
      setStatusMsg(
        `Todos os usuários cadastrados (${result.clearedCount}) foram zerados. Apenas a conta administrativa "admin" permanece ativa.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao zerar usuários.');
    } finally {
      setIsResettingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#286142] mb-1">
            <ShieldCheck className="w-4 h-4" />
            Área Exclusiva Super Usuário
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Administração de Contas
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gerencie usuários cadastrados, bloqueie acessos ou zere as contas comuns mantendo
            apenas o administrador.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => void loadAccounts()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => setConfirmResetModal(true)}
            disabled={isResettingAll}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className="w-4 h-4" />
            Zerar Usuários Cadastrados
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl border border-[#347B55]/35 bg-[#F6FAF7]">
          <div className="text-xs font-semibold text-[#286142]">Super Usuário Ativo</div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-1 flex items-center gap-2">
            <span>{adminSession.username}</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EBF5EF] border border-[#58A477] text-[#235A3A] text-xs font-semibold">
              <Lock className="w-3 h-3" />
              Admin
            </span>
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Única conta com acesso a este painel administrativo
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs font-medium text-slate-500">Usuários Comuns Cadastrados</div>
          <div className="font-display text-3xl font-bold text-slate-900 mt-1 tabular-nums">
            {accounts.length}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {activeUsersCount} ativos · {blockedUsersCount} bloqueados
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs font-medium text-slate-500">Última Redefinição da Base</div>
          <div className="font-mono text-sm font-bold text-slate-900 mt-2 tabular-nums">
            {formatDateTimePt(lastResetAt)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            Ciclo de cadastros #{resetEpoch}
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-3 rounded-xl bg-[#EBF5EF] border border-[#58A477] text-sm font-medium text-[#235A3A] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm font-medium text-red-700"
        >
          {errorMsg}
        </div>
      )}

      {/* Pinned Protected Admin Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-[#347B55]/40 bg-[#F6FAF7] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#347B55] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-bold text-slate-900">{adminSession.nome}</span>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                  login: admin
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Super Usuário exclusivo · Acesso completo ao sistema e gestão de contas.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EBF5EF] border border-[#58A477] text-xs font-semibold text-[#235A3A] self-start sm:self-center shrink-0">
            <Lock className="w-3.5 h-3.5" />
            Protegida
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#2E734B]/15 text-[#2E734B] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-bold text-slate-900">
                  Admin da Clínica
                </span>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-700">
                  login: vetcareadm
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Acessa todos os módulos da clínica (animais, tutores, estoque, consultas, relatórios), sem acesso a esta tela de Contas.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 self-start sm:self-center shrink-0">
            Clínica
          </span>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full">
          {(
            [
              { id: 'all', label: `Todos (${accounts.length})` },
              { id: 'active', label: `Ativos (${activeUsersCount})` },
              { id: 'blocked', label: `Bloqueados (${blockedUsersCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-[#2E734B] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, e-mail ou CPF..."
            aria-label="Buscar contas cadastradas"
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#2E734B]"
          />
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-20 rounded-lg bg-slate-200/70 animate-pulse" />
            ))}
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2">
            <Users className="w-9 h-9 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">
              {accounts.length === 0
                ? 'Nenhum usuário comum cadastrado no momento.'
                : 'Nenhuma conta encontrada para este filtro.'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {accounts.length === 0
                ? 'Apenas a conta administrativa "admin" está ativa. Novos usuários criados pela tela de Cadastro aparecerão automaticamente aqui, sem privilégios de administrador.'
                : 'Ajuste os termos da busca ou o filtro de status acima.'}
            </p>
          </div>
        ) : (
          filteredAccounts.map((acc) => {
            const isMutating = mutatingUid === acc.uid;
            return (
              <div key={acc.uid} className="p-4 space-y-3 bg-white/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 text-sm truncate">{acc.nome}</div>
                    <div className="text-xs text-slate-600 truncate">{acc.email}</div>
                    <div className="text-[11px] text-slate-400 truncate">{acc.cargo}</div>
                  </div>
                  {acc.status === 'active' ? (
                    acc.emailVerified === false ? (
                      <span className="inline-flex px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 text-xs font-semibold shrink-0">
                        Aguardando e-mail
                      </span>
                    ) : (
                      <span className="inline-flex px-2.5 py-0.5 rounded-md bg-[#EBF5EF] text-[#286142] text-xs font-semibold shrink-0">
                        Ativo
                      </span>
                    )
                  ) : (
                    <span className="inline-flex px-2.5 py-0.5 rounded-md bg-red-50 text-red-700 text-xs font-semibold shrink-0">
                      Bloqueado
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-1.5 font-mono text-xs text-slate-600 tabular-nums">
                  <div>CPF: {acc.cpf}</div>
                  <div>Tel: {acc.telefone}</div>
                  <div>Cadastro: {formatDateTimePt(acc.createdAt)}</div>
                  <div>Último: {formatDateTimePt(acc.lastLoginAt)}</div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200/70">
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleToggleStatus(acc)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                      acc.status === 'active'
                        ? 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50'
                        : 'border-[#58A477] bg-white text-[#286142] hover:bg-[#EBF5EF]'
                    }`}
                  >
                    {acc.status === 'active' ? (
                      <>
                        <Ban className="w-3.5 h-3.5" />
                        Bloquear
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        Reativar
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setDeleteTarget(acc)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-red-200 bg-white text-red-700 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Users Table (>= md) */}
      <div className="hidden md:block overflow-x-auto">
        <div className="min-w-[740px]">
          <div className="grid grid-cols-12 px-5 py-2.5 text-sm font-bold text-slate-900">
            <div className="col-span-4">Usuário / E-mail</div>
            <div className="col-span-3">CPF / Telefone</div>
            <div className="col-span-2">Cadastro</div>
            <div className="col-span-1 text-center">Status</div>
            <div className="col-span-2 text-right">Ações</div>
          </div>

          <div className="rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="h-12 rounded-lg bg-slate-200/70 animate-pulse" />
                ))}
              </div>
            ) : filteredAccounts.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-2">
                <Users className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  {accounts.length === 0
                    ? 'Nenhum usuário comum cadastrado no momento.'
                    : 'Nenhuma conta encontrada para este filtro.'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {accounts.length === 0
                    ? 'Apenas a conta administrativa "admin" está ativa. Novos usuários criados pela tela de Cadastro aparecerão automaticamente aqui, sem privilégios de administrador.'
                    : 'Ajuste os termos da busca ou o filtro de status acima.'}
                </p>
              </div>
            ) : (
              filteredAccounts.map((acc) => {
                const isMutating = mutatingUid === acc.uid;
                return (
                  <div
                    key={acc.uid}
                    className="grid grid-cols-12 items-center px-5 py-3.5 text-sm text-slate-800 hover:bg-white/75 transition-colors"
                  >
                    <div className="col-span-4 min-w-0 pr-3">
                      <div className="font-semibold text-slate-900 truncate">{acc.nome}</div>
                      <div className="text-xs text-slate-600 truncate">{acc.email}</div>
                      <div className="text-[11px] text-slate-400 truncate">{acc.cargo}</div>
                    </div>

                    <div className="col-span-3 font-mono text-xs text-slate-700 tabular-nums space-y-0.5">
                      <div>{acc.cpf}</div>
                      <div className="text-slate-500">{acc.telefone}</div>
                    </div>

                    <div className="col-span-2 font-mono text-xs text-slate-600 tabular-nums">
                      <div>{formatDateTimePt(acc.createdAt)}</div>
                      <div className="text-[11px] text-slate-400">
                        Último: {formatDateTimePt(acc.lastLoginAt)}
                      </div>
                    </div>

                    <div className="col-span-1 flex justify-center">
                      {acc.status === 'active' ? (
                        acc.emailVerified === false ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[11px] font-semibold text-center">
                            Pendente
                          </span>
                        ) : (
                          <span className="inline-flex px-2.5 py-0.5 rounded-md bg-[#EBF5EF] text-[#286142] text-xs font-semibold">
                            Ativo
                          </span>
                        )
                      ) : (
                        <span className="inline-flex px-2.5 py-0.5 rounded-md bg-red-50 text-red-700 text-xs font-semibold">
                          Bloqueado
                        </span>
                      )}
                    </div>

                    <div className="col-span-2 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => void handleToggleStatus(acc)}
                        title={
                          acc.status === 'active'
                            ? `Bloquear ${acc.nome}`
                            : `Reativar ${acc.nome}`
                        }
                        aria-label={
                          acc.status === 'active'
                            ? `Bloquear ${acc.nome}`
                            : `Reativar ${acc.nome}`
                        }
                        className={`p-2 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                          acc.status === 'active'
                            ? 'text-slate-700 hover:text-amber-700 hover:bg-white'
                            : 'text-slate-700 hover:text-[#2E734B] hover:bg-white'
                        }`}
                      >
                        {acc.status === 'active' ? (
                          <Ban className="w-4 h-4" />
                        ) : (
                          <UserCheck className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => setDeleteTarget(acc)}
                        aria-label={`Excluir ${acc.nome}`}
                        className="p-2 rounded-lg text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Delete Single Account Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <h2 id="delete-account-title" className="font-display text-lg font-bold text-slate-900">
              Excluir conta de usuário?
            </h2>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja remover <strong>{deleteTarget.nome}</strong> (
              {deleteTarget.email})? O acesso ao painel será revogado imediatamente.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                disabled={mutatingUid !== null}
                onClick={() => setDeleteTarget(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={mutatingUid !== null}
                onClick={() => void handleConfirmDelete()}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {mutatingUid ? 'Removendo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset All Non-Admin Users Confirmation Modal */}
      {confirmResetModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-all-users-title"
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <h2 id="reset-all-users-title" className="font-display text-lg font-bold text-slate-900">
              Zerar todos os usuários cadastrados?
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Esta ação remove todos os <strong>{accounts.length}</strong> usuários comuns
              cadastrados e mantém apenas a conta de administrador (<strong>admin</strong>). Todos
              os demais usuários precisarão se cadastrar novamente para entrar no sistema.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                disabled={isResettingAll}
                onClick={() => setConfirmResetModal(false)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isResettingAll}
                onClick={() => void handleConfirmResetAll()}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {isResettingAll ? 'Zerando...' : 'Confirmar e Zerar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
