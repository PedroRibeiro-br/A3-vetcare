import { User } from 'firebase/auth';
import {
  AdminRole,
  AdminSessionInfo,
  AdminSetupStatus,
  AdminUsername,
  Animal,
  Appointment,
  ClinicNotification,
  ManagedAccountRecord,
  StatusConsulta,
  StockItem,
  Tutor,
  UserAccount,
} from '../types';

export interface AccessCheckResult {
  allowed: boolean;
  offlineFallback?: boolean;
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
  clinicAdminAccount?: {
    username: 'vetcareadm';
    nome: string;
    cargo: string;
    role: AdminRole;
    status: 'active';
  };
  accounts: ManagedAccountRecord[];
  resetEpoch: number;
  lastResetAt: string;
}

export interface AdminWorkspacePayload {
  profile: UserAccount;
  animals: Animal[];
  tutors: Tutor[];
  stock: StockItem[];
  appointments: Appointment[];
  notifications: ClinicNotification[];
  updatedAt?: string;
}

export interface ClinicSyncResponse {
  animals: Animal[];
  appointments: Appointment[];
  deletedAnimalIds: string[];
  deletedAppointmentIds: string[];
  updatedAt?: string;
}

async function parseJsonSafe<T>(
  res: Response
): Promise<{ isJson: boolean; data: T & { error?: string; code?: string } }> {
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return { isJson: false, data: {} as T & { error?: string; code?: string } };
  }
  try {
    const parsed = (await res.json()) as T & { error?: string; code?: string };
    return { isJson: true, data: parsed };
  } catch {
    return { isJson: false, data: {} as T & { error?: string; code?: string } };
  }
}

export async function fetchAdminStatus(
  login: AdminUsername = 'admin'
): Promise<AdminSetupStatus> {
  const res = await fetch(`/api/admin/status?login=${encodeURIComponent(login)}`);
  const { isJson, data } = await parseJsonSafe<AdminSetupStatus>(res);
  if (!isJson) {
    throw new Error('O login administrativo requer o servidor VetCare ativo.');
  }
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível verificar o status do administrador.');
  }
  return data;
}

export async function bootstrapAdminAccount(
  login: AdminUsername,
  password: string,
  confirmPassword: string
): Promise<AdminSessionInfo> {
  const res = await fetch('/api/admin/bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password, confirmPassword }),
  });
  const { isJson, data } = await parseJsonSafe<{
    token: string;
    admin: Omit<AdminSessionInfo, 'token'>;
  }>(res);
  if (!isJson) {
    throw new Error('O login administrativo requer o servidor VetCare ativo.');
  }
  if (!res.ok || !data.token || !data.admin) {
    throw new Error(data.error || 'Não foi possível ativar a conta administrativa.');
  }
  return { token: data.token, ...data.admin };
}

export async function loginAdminAccount(
  login: AdminUsername,
  password: string
): Promise<AdminSessionInfo> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: login.trim().toLowerCase(), password }),
  });
  const { isJson, data } = await parseJsonSafe<{
    token: string;
    admin: Omit<AdminSessionInfo, 'token'>;
  }>(res);
  if (!isJson) {
    throw new Error('O login administrativo requer o servidor VetCare ativo.');
  }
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

export async function fetchAdminWorkspace(token: string): Promise<AdminWorkspacePayload> {
  const res = await fetch('/api/admin/workspace', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const { data } = await parseJsonSafe<AdminWorkspacePayload>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível carregar os dados da clínica.');
  }
  return data;
}

export async function saveAdminWorkspace(
  token: string,
  payload: Omit<AdminWorkspacePayload, 'updatedAt'>,
  clientUpdatedAt?: string
): Promise<{ updatedAt?: string; animals?: Animal[]; appointments?: Appointment[] }> {
  const res = await fetch('/api/admin/workspace', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ...payload, clientUpdatedAt }),
  });
  const { data } = await parseJsonSafe<{
    ok: boolean;
    updatedAt?: string;
    animals?: Animal[];
    appointments?: Appointment[];
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível salvar os dados no servidor.');
  }
  return data;
}

export async function resetAdminWorkspace(token: string): Promise<AdminWorkspacePayload> {
  const res = await fetch('/api/admin/workspace/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const { data } = await parseJsonSafe<AdminWorkspacePayload>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível restaurar os dados iniciais.');
  }
  return data;
}

export async function fetchManagedAccounts(token: string): Promise<AdminAccountsResponse> {
  const res = await fetch('/api/admin/accounts', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const { data } = await parseJsonSafe<AdminAccountsResponse>(res);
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
  const { data } = await parseJsonSafe<{ account: ManagedAccountRecord }>(res);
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
  const { data } = await parseJsonSafe<{ deletedUid: string }>(res);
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
  const { data } = await parseJsonSafe<{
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
  try {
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
        dataNascimento: profile.dataNascimento ?? '',
        endereco: profile.endereco ?? '',
        bairro: profile.bairro ?? '',
        numero: profile.numero ?? '',
        complemento: profile.complemento ?? '',
        cargo: profile.cargo ?? 'Membro da Equipe VetCare',
      }),
    });
    const { isJson, data } = await parseJsonSafe<AccessCheckResult>(res);
    if (!isJson) {
      return { allowed: true, offlineFallback: true };
    }
    if (!res.ok) {
      return {
        allowed: false,
        code: data.code as AccessCheckResult['code'],
        error: data.error || 'Não foi possível registrar o acesso da conta.',
      };
    }
    return { allowed: true, account: data.account };
  } catch {
    return { allowed: true, offlineFallback: true };
  }
}

export async function checkUserAccessInServerDirectory(
  firebaseUser: User,
  syncProfile?: {
    nome?: string;
    cpf?: string;
    telefone?: string;
    dataNascimento?: string;
    endereco?: string;
    bairro?: string;
    numero?: string;
    complemento?: string;
    cargo?: string;
    createdAtIso?: string;
    updatedAtIso?: string;
  }
): Promise<AccessCheckResult> {
  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch('/api/accounts/check-access', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ syncProfile }),
    });
    const { isJson, data } = await parseJsonSafe<AccessCheckResult>(res);
    if (!isJson) {
      return { allowed: true, offlineFallback: true };
    }
    if (!res.ok) {
      return {
        allowed: false,
        code: data.code as AccessCheckResult['code'],
        error: data.error || 'Acesso não autorizado.',
      };
    }
    return { allowed: true, account: data.account };
  } catch {
    return { allowed: true, offlineFallback: true };
  }
}

/* -------------------------------------------------------------------------- */
/*          CONVENTIONAL USER <-> ADMIN SHARED CLINIC SYNC ENDPOINTS          */
/* -------------------------------------------------------------------------- */

export async function syncClinicRecords(
  firebaseUser: User,
  payload: {
    animals: Animal[];
    appointments: Appointment[];
    ownerNome: string;
    ownerProfile?: Partial<Omit<UserAccount, 'id'>>;
  }
): Promise<ClinicSyncResponse | null> {
  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch('/api/clinic/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const { isJson, data } = await parseJsonSafe<ClinicSyncResponse>(res);
    if (!isJson || !res.ok) return null;
    return data;
  } catch {
    return null;
  }
}

export async function upsertSharedAnimal(
  firebaseUser: User,
  animal: Animal,
  ownerNome?: string,
  ownerProfile?: Partial<Omit<UserAccount, 'id'>>
): Promise<Animal | null> {
  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch('/api/clinic/animals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        ...animal,
        ownerNome: ownerNome || animal.ownerNome,
        ownerProfile,
      }),
    });
    const { isJson, data } = await parseJsonSafe<{ animal: Animal }>(res);
    if (!isJson || !res.ok) return null;
    return data.animal ?? null;
  } catch {
    return null;
  }
}

export async function deleteSharedAnimal(firebaseUser: User, id: string): Promise<void> {
  try {
    const idToken = await firebaseUser.getIdToken();
    await fetch(`/api/clinic/animals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
  } catch {
    // Ignore transient network errors; next sync reconciles
  }
}

export async function upsertSharedAppointment(
  firebaseUser: User,
  appointment: Appointment,
  ownerNome?: string
): Promise<Appointment | null> {
  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch('/api/clinic/appointments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ ...appointment, ownerNome: ownerNome || appointment.ownerNome }),
    });
    const { isJson, data } = await parseJsonSafe<{ appointment: Appointment }>(res);
    if (!isJson || !res.ok) return null;
    return data.appointment ?? null;
  } catch {
    return null;
  }
}

export async function updateSharedAppointment(
  firebaseUser: User,
  appointment: Appointment,
  ownerNome?: string
): Promise<Appointment | null> {
  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch(`/api/clinic/appointments/${encodeURIComponent(appointment.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ ...appointment, ownerNome: ownerNome || appointment.ownerNome }),
    });
    const { isJson, data } = await parseJsonSafe<{ appointment: Appointment }>(res);
    if (!isJson || !res.ok) return null;
    return data.appointment ?? null;
  } catch {
    return null;
  }
}

export async function updateSharedAppointmentStatus(
  firebaseUser: User,
  id: string,
  status: StatusConsulta
): Promise<void> {
  try {
    const idToken = await firebaseUser.getIdToken();
    await fetch(`/api/clinic/appointments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ status }),
    });
  } catch {
    // Ignore transient errors
  }
}

export async function deleteSharedAppointment(firebaseUser: User, id: string): Promise<void> {
  try {
    const idToken = await firebaseUser.getIdToken();
    await fetch(`/api/clinic/appointments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
  } catch {
    // Ignore transient errors
  }
}
