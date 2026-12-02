import { User } from 'firebase/auth';
import {
  AdminSessionInfo,
  AdminSetupStatus,
  ManagedAccountRecord,
  UserAccount,
} from '../types';

export interface AccessCheckResult {
  allowed: boolean;
  code?: 'ACCOUNT_RESET_OR_NOT_REGISTERED' | 'ACCOUNT_BLOCKED';
  error?: string;
  account?: ManagedAccountRecord;
}

export interface AdminAccountsResponse {
  adminAccount: {
    username: 'admin';
    nome: string;
    cargo: string;
    role: 'superadmin';
    status: 'active';
  };
  accounts: ManagedAccountRecord[];
  resetEpoch: number;
  lastResetAt: string;
}

async function parseJsonSafe<T>(res: Response): Promise<T & { error?: string; code?: string }> {
  try {
    return (await res.json()) as T & { error?: string; code?: string };
  } catch {
    return {} as T & { error?: string; code?: string };
  }
}

export async function fetchAdminStatus(): Promise<AdminSetupStatus> {
  const res = await fetch('/api/admin/status');
  const data = await parseJsonSafe<AdminSetupStatus>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível verificar o status do administrador.');
  }
  return data;
}

export async function bootstrapAdminAccount(
  password: string,
  confirmPassword: string
): Promise<AdminSessionInfo> {
  const res = await fetch('/api/admin/bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'admin', password, confirmPassword }),
  });
  const data = await parseJsonSafe<{
    token: string;
    admin: Omit<AdminSessionInfo, 'token'>;
  }>(res);
  if (!res.ok || !data.token || !data.admin) {
    throw new Error(data.error || 'Não foi possível ativar a conta de administrador.');
  }
  return { token: data.token, ...data.admin };
}

export async function loginAdminAccount(
  login: string,
  password: string
): Promise<AdminSessionInfo> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: login.trim(), password }),
  });
  const data = await parseJsonSafe<{
    token: string;
    admin: Omit<AdminSessionInfo, 'token'>;
  }>(res);
  if (!res.ok || !data.token || !data.admin) {
    const err = new Error(data.error || 'Credenciais inválidas de administrador.') as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return { token: data.token, ...data.admin };
}

export async function logoutAdminAccount(token: string): Promise<void> {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Ignore network error on logout
  }
}

export async function fetchManagedAccounts(token: string): Promise<AdminAccountsResponse> {
  const res = await fetch('/api/admin/accounts', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonSafe<AdminAccountsResponse>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível carregar as contas cadastradas.');
  }
  return data;
}

export async function updateManagedAccountStatus(
  token: string,
  uid: string,
  status: 'active' | 'blocked'
): Promise<ManagedAccountRecord> {
  const res = await fetch(`/api/admin/accounts/${encodeURIComponent(uid)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  const data = await parseJsonSafe<{ account: ManagedAccountRecord }>(res);
  if (!res.ok || !data.account) {
    throw new Error(data.error || 'Não foi possível alterar o status da conta.');
  }
  return data.account;
}

export async function deleteManagedAccount(token: string, uid: string): Promise<void> {
  const res = await fetch(`/api/admin/accounts/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonSafe<{ deletedUid: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível excluir a conta selecionada.');
  }
}

export async function resetAllNonAdminAccounts(
  token: string
): Promise<{ clearedCount: number; resetEpoch: number; lastResetAt: string }> {
  const res = await fetch('/api/admin/reset-users', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonSafe<{
    clearedCount: number;
    resetEpoch: number;
    lastResetAt: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível zerar os usuários cadastrados.');
  }
  return data;
}

export async function registerUserInServerDirectory(
  firebaseUser: User,
  profile: Partial<Omit<UserAccount, 'id'>>
): Promise<AccessCheckResult> {
  const idToken = await firebaseUser.getIdToken();
  const res = await fetch('/api/accounts/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      nome: profile.nome ?? firebaseUser.displayName ?? '',
      cpf: profile.cpf ?? '',
      telefone: profile.telefone ?? '',
      cargo: profile.cargo ?? 'Membro da Equipe VetCare',
    }),
  });
  const data = await parseJsonSafe<AccessCheckResult>(res);
  if (!res.ok) {
    return {
      allowed: false,
      code: data.code as AccessCheckResult['code'],
      error: data.error || 'Não foi possível registrar o acesso da conta.',
    };
  }
  return { allowed: true, account: data.account };
}

export async function checkUserAccessInServerDirectory(
  firebaseUser: User
): Promise<AccessCheckResult> {
  const idToken = await firebaseUser.getIdToken();
  const res = await fetch('/api/accounts/check-access', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await parseJsonSafe<AccessCheckResult>(res);
  if (!res.ok) {
    return {
      allowed: false,
      code: data.code as AccessCheckResult['code'],
      error: data.error || 'Acesso não autorizado.',
    };
  }
  return { allowed: true, account: data.account };
}
