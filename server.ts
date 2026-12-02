import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';

interface FirebaseConfigFile {
  projectId: string;
}

interface AdminCredentialRecord {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface RegisteredAccountRecord {
  uid: string;
  email: string;
  nome: string;
  cpf: string;
  telefone: string;
  dataNascimento?: string;
  endereco?: string;
  bairro?: string;
  numero?: string;
  complemento?: string;
  cargo: string;
  role: 'user';
  status: 'active' | 'blocked';
  emailVerified?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
  resetEpoch: number;
}

interface AccountsStoreFile {
  version: number;
  resetEpoch: number;
  lastResetAt: string;
  explicitResetAt: string | null;
  deletedUids: string[];
  adminCredential: AdminCredentialRecord | null;
  clinicAdminCredential: AdminCredentialRecord | null;
  accounts: RegisteredAccountRecord[];
}

interface AdminProfileData {
  id: string;
  login: string;
  nome: string;
  cpf: string;
  telefone: string;
  dataNascimento: string;
  endereco: string;
  bairro: string;
  complemento: string;
  numero: string;
  cargo: string;
}

interface AdminWorkspaceData {
  profile: AdminProfileData;
  clinicAdminProfile?: AdminProfileData;
  animals: Record<string, unknown>[];
  tutors: Record<string, unknown>[];
  stock: Record<string, unknown>[];
  appointments: Record<string, unknown>[];
  notifications: Record<string, unknown>[];
  deletedAnimalIds?: Record<string, string>;
  deletedAppointmentIds?: Record<string, string>;
  updatedAt: string;
}

type AdminUsername = 'admin' | 'vetcareadm';
type AdminRole = 'superadmin' | 'clinic_admin';

interface AdminSessionRecord {
  tokenId: string;
  username: AdminUsername;
  role: AdminRole;
  createdAt: number;
  expiresAt: number;
}

interface AuthenticatedAdminRequest extends Request {
  adminSession?: AdminSessionRecord;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.vetcare-data');
const STORE_PATH = path.join(DATA_DIR, 'accounts-store.json');
const ADMIN_WORKSPACE_PATH = path.join(DATA_DIR, 'admin-workspace.json');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const SEED_ANIMAL_IDS = new Set(['ani-1', 'ani-2']);
const SEED_APPOINTMENT_IDS = new Set(['con-1']);
const VALID_SPECIES = new Set(['Cachorro', 'Gato', 'Ave', 'Roedor', 'Réptil', 'Outro']);
const VALID_PORTES = new Set(['Pequeno', 'Médio', 'Grande']);
const VALID_APPOINTMENT_STATUSES = new Set([
  'Agendada',
  'Confirmada',
  'Em atendimento',
  'Concluída',
  'Cancelada',
]);

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as FirebaseConfigFile;

// Initialize Firebase Admin ONLY for ID token verification (requires zero IAM permissions).
const adminApp =
  getApps().length > 0 ? getApp() : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const adminSessions = new Map<string, AdminSessionRecord>();
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function defaultSuperAdminProfile(): AdminProfileData {
  return {
    id: 'admin',
    login: 'admin',
    nome: 'Administrador VetCare',
    cpf: '412.890.531-38',
    telefone: '(77) 99124-8800',
    dataNascimento: '1991-06-15',
    endereco: 'Av. Olívia Flores',
    bairro: 'Candeias',
    complemento: 'Sala 204',
    numero: '1280',
    cargo: 'Super Usuário',
  };
}

function defaultClinicAdminProfile(): AdminProfileData {
  return {
    id: 'vetcareadm',
    login: 'vetcareadm',
    nome: 'Administrador Clínica VetCare',
    cpf: '412.890.531-38',
    telefone: '(77) 99124-8800',
    dataNascimento: '1991-06-15',
    endereco: 'Av. Olívia Flores',
    bairro: 'Candeias',
    complemento: 'Sala 204',
    numero: '1280',
    cargo: 'Administrador da Clínica',
  };
}

function createInitialAdminWorkspace(): AdminWorkspaceData {
  return {
    profile: defaultSuperAdminProfile(),
    clinicAdminProfile: defaultClinicAdminProfile(),
    tutors: [
      {
        id: 'tut-1',
        nome: 'João Silva',
        cpf: '583.192.746-64',
        telefone: '(77) 90000-0101',
        dataNascimento: '1988-04-12',
        endereco: 'Rua das Acácias',
        bairro: 'Recreio',
        numero: '245',
        complemento: 'Casa',
      },
      {
        id: 'tut-2',
        nome: 'Maria Souza',
        cpf: '294.761.835-19',
        telefone: '(77) 90000-0102',
        dataNascimento: '1993-09-23',
        endereco: 'Av. Bartolomeu de Gusmão',
        bairro: 'Jurema',
        numero: '812',
        complemento: 'Apto 302',
      },
    ],
    animals: [
      {
        id: 'ani-1',
        nome: 'Buddy',
        especie: 'Cachorro',
        raca: 'Golden',
        tutorId: 'tut-1',
        tutorNome: 'João Silva',
        dataNascimento: '2022-03-14',
        pesoKg: '28.5',
        porte: 'Grande',
      },
      {
        id: 'ani-2',
        nome: 'Luna',
        especie: 'Gato',
        raca: 'SRD',
        tutorId: 'tut-2',
        tutorNome: 'Maria Souza',
        dataNascimento: '2023-07-09',
        pesoKg: '4.1',
        porte: 'Pequeno',
      },
    ],
    stock: [
      {
        id: 'est-1',
        produto: 'Vacina Antirrábica',
        categoria: 'Imunização',
        quantidade: 20,
        unidade: 'Dose',
        estoqueMinimo: 10,
      },
      {
        id: 'est-2',
        produto: 'Ração Premium',
        categoria: 'Nutrição',
        quantidade: 50,
        unidade: 'Kg',
        estoqueMinimo: 15,
      },
    ],
    appointments: [
      {
        id: 'con-1',
        horario: '09:00',
        data: new Date().toISOString().slice(0, 10),
        animalId: 'ani-1',
        animalNome: 'Buddy',
        tutorNome: 'João Silva',
        tipo: 'Consulta',
        veterinario: 'Dra. Camila Nogueira',
        status: 'Confirmada',
        observacoes: 'Avaliação geral de rotina.',
      },
    ],
    notifications: [
      {
        id: 'not-1',
        titulo: 'Painel Administrativo Ativo',
        descricao: 'As alterações feitas nesta conta ficam salvas automaticamente.',
        horario: 'Agora',
        lida: false,
        targetTab: 'inicio',
      },
    ],
    deletedAnimalIds: {},
    deletedAppointmentIds: {},
    updatedAt: new Date().toISOString(),
  };
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function ensureStoreExists(): AccountsStoreFile {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initialStore: AccountsStoreFile = {
      version: 3,
      resetEpoch: 1,
      lastResetAt: new Date().toISOString(),
      explicitResetAt: null,
      deletedUids: [],
      adminCredential: null,
      clinicAdminCredential: null,
      accounts: [],
    };
    writeJsonAtomic(STORE_PATH, initialStore);
    return initialStore;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AccountsStoreFile>;
    return {
      version: 3,
      resetEpoch: typeof parsed.resetEpoch === 'number' ? parsed.resetEpoch : 1,
      lastResetAt:
        typeof parsed.lastResetAt === 'string' ? parsed.lastResetAt : new Date().toISOString(),
      explicitResetAt:
        typeof parsed.explicitResetAt === 'string' ? parsed.explicitResetAt : null,
      deletedUids: Array.isArray(parsed.deletedUids)
        ? parsed.deletedUids.filter((u): u is string => typeof u === 'string')
        : [],
      adminCredential: parsed.adminCredential ?? null,
      clinicAdminCredential: parsed.clinicAdminCredential ?? null,
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
    };
  } catch {
    const fallbackStore: AccountsStoreFile = {
      version: 3,
      resetEpoch: 1,
      lastResetAt: new Date().toISOString(),
      explicitResetAt: null,
      deletedUids: [],
      adminCredential: null,
      clinicAdminCredential: null,
      accounts: [],
    };
    writeJsonAtomic(STORE_PATH, fallbackStore);
    return fallbackStore;
  }
}

function sanitizeDeletedMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k, v]) => isValidUidParam(k) && typeof v === 'string')
    .slice(-500) as [string, string][];
  return Object.fromEntries(entries);
}

function ensureAdminWorkspaceExists(): AdminWorkspaceData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(ADMIN_WORKSPACE_PATH)) {
    const initial = createInitialAdminWorkspace();
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(ADMIN_WORKSPACE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminWorkspaceData>;
    const fallback = createInitialAdminWorkspace();
    return {
      profile:
        parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : fallback.profile,
      clinicAdminProfile:
        parsed.clinicAdminProfile && typeof parsed.clinicAdminProfile === 'object'
          ? parsed.clinicAdminProfile
          : fallback.clinicAdminProfile,
      animals: Array.isArray(parsed.animals) ? parsed.animals : fallback.animals,
      tutors: Array.isArray(parsed.tutors) ? parsed.tutors : fallback.tutors,
      stock: Array.isArray(parsed.stock) ? parsed.stock : fallback.stock,
      appointments: Array.isArray(parsed.appointments)
        ? parsed.appointments
        : fallback.appointments,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : fallback.notifications,
      deletedAnimalIds: sanitizeDeletedMap(parsed.deletedAnimalIds),
      deletedAppointmentIds: sanitizeDeletedMap(parsed.deletedAppointmentIds),
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    const fallback = createInitialAdminWorkspace();
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, fallback);
    return fallback;
  }
}

function writeStore(store: AccountsStoreFile): void {
  writeJsonAtomic(STORE_PATH, store);
}

function getEnvPasscode(username: AdminUsername): string {
  if (username === 'vetcareadm') {
    return process.env.CLINIC_ADMIN_PASSCODE?.trim() ?? '';
  }
  return process.env.ADMIN_PASSCODE?.trim() ?? '';
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyScryptHash(password: string, saltHex: string, expectedHashHex: string): boolean {
  const derivedHex = hashPasswordScrypt(password, saltHex);
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(expectedHashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyConstantTimeString(input: string, expected: string): boolean {
  const digestA = crypto.createHash('sha256').update(input, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function signTokenId(tokenId: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(tokenId).digest('hex');
  return `${tokenId}.${sig}`;
}

function verifySignedToken(rawToken: string): string | null {
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [tokenId, providedSig] = parts;
  if (!tokenId || !providedSig || !/^[a-f0-9]{64}$/.test(tokenId) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return null;
  }
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(tokenId).digest('hex');
  const bufProvided = Buffer.from(providedSig, 'hex');
  const bufExpected = Buffer.from(expectedSig, 'hex');
  if (bufProvided.length !== bufExpected.length) return null;
  if (!crypto.timingSafeEqual(bufProvided, bufExpected)) return null;
  return tokenId;
}

function getAdminMeta(username: AdminUsername): {
  username: AdminUsername;
  nome: string;
  cargo: string;
  role: AdminRole;
} {
  if (username === 'vetcareadm') {
    return {
      username: 'vetcareadm',
      nome: 'Administrador Clínica VetCare',
      cargo: 'Administrador da Clínica',
      role: 'clinic_admin',
    };
  }
  return {
    username: 'admin',
    nome: 'Administrador VetCare',
    cargo: 'Super Usuário',
    role: 'superadmin',
  };
}

function createAdminSession(username: AdminUsername): { token: string; session: AdminSessionRecord } {
  const now = Date.now();
  for (const [id, sess] of adminSessions.entries()) {
    if (sess.expiresAt <= now) {
      adminSessions.delete(id);
    }
  }
  const tokenId = crypto.randomBytes(32).toString('hex');
  const meta = getAdminMeta(username);
  const session: AdminSessionRecord = {
    tokenId,
    username: meta.username,
    role: meta.role,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  adminSessions.set(tokenId, session);
  return { token: signTokenId(tokenId), session };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice(7).trim();
  return token || null;
}

function checkRateLimit(req: Request, keyPrefix: string, maxAttempts = 20, windowMs = 5 * 60 * 1000): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const key = `${keyPrefix}:${ip}`;
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

function authenticateAdminRequest(req: Request, res: Response): AdminSessionRecord | null {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Autenticação administrativa obrigatória.' });
    return null;
  }
  const tokenId = verifySignedToken(rawToken);
  if (!tokenId) {
    res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
    return null;
  }
  const session = adminSessions.get(tokenId);
  if (!session || session.expiresAt <= Date.now()) {
    if (session && session.expiresAt <= Date.now()) {
      adminSessions.delete(tokenId);
    }
    res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
    return null;
  }
  return session;
}

function requireSuperAdmin(req: AuthenticatedAdminRequest, res: Response, next: NextFunction): void {
  const session = authenticateAdminRequest(req, res);
  if (!session) return;
  if (session.role !== 'superadmin') {
    res.status(403).json({
      error: 'Acesso restrito exclusivamente ao Super Usuário (admin).',
    });
    return;
  }
  req.adminSession = session;
  next();
}

function requireClinicAdmin(req: AuthenticatedAdminRequest, res: Response, next: NextFunction): void {
  const session = authenticateAdminRequest(req, res);
  if (!session) return;
  if (session.role !== 'superadmin' && session.role !== 'clinic_admin') {
    res.status(403).json({ error: 'Acesso restrito aos administradores da clínica.' });
    return;
  }
  req.adminSession = session;
  next();
}

async function verifyFirebaseCallerToken(
  req: Request,
  res: Response,
  options: { requireEmailVerified: boolean }
): Promise<DecodedIdToken | null> {
  const idToken = extractBearerToken(req);
  if (!idToken) {
    res.status(401).json({ error: 'Token de autenticação Firebase ausente.' });
    return null;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Token Firebase inválido.' });
      return null;
    }
    if (options.requireEmailVerified && decoded.email_verified !== true) {
      res.status(403).json({ error: 'Confirme seu e-mail antes de acessar o painel.' });
      return null;
    }
    return decoded;
  } catch {
    res.status(401).json({ error: 'Sessão Firebase inválida ou expirada. Faça login novamente.' });
    return null;
  }
}

async function verifyFirebaseCaller(req: Request, res: Response): Promise<DecodedIdToken | null> {
  return verifyFirebaseCallerToken(req, res, { requireEmailVerified: true });
}

function safeBoundedString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function isValidUidParam(uid: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

function parseAdminLoginParam(raw: unknown): AdminUsername | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (clean === 'admin') return 'admin';
  if (clean === 'vetcareadm') return 'vetcareadm';
  return null;
}

const GENERIC_CLINIC_NAMES = new Set([
  'sem tutor vinculado',
  'usuário vetcare',
  'usuario vetcare',
  'tutor',
  'dra. camila nogueira',
  'membro da equipe vetcare',
]);

function isGenericClinicName(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const normalized = value.trim().replace(/\s+/g, ' ').toLowerCase();
  return !normalized || GENERIC_CLINIC_NAMES.has(normalized);
}

function pickNonGenericName(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    const clean = safeBoundedString(candidate, 120);
    if (clean && !isGenericClinicName(clean)) {
      return clean;
    }
  }
  return '';
}

function resolveUserOwnerName(
  account: RegisteredAccountRecord | null,
  decoded: DecodedIdToken,
  bodyOwnerNome: unknown
): string {
  const fromProfile = pickNonGenericName(account?.nome, decoded.name, bodyOwnerNome);
  if (fromProfile) return fromProfile;
  const emailPrefix = safeBoundedString((decoded.email ?? account?.email ?? '').split('@')[0], 80);
  return emailPrefix || 'Cliente VetCare';
}

function getClientTutorId(uid: string): string {
  return `tut-user-${uid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function ensureClientTutorInWorkspace(
  workspace: AdminWorkspaceData,
  uid: string,
  account: RegisteredAccountRecord | null,
  ownerNome: string,
  ownerProfileRaw?: unknown
): { tutorId: string; tutorNome: string; changed: boolean } {
  const tutorId = getClientTutorId(uid);
  const profileObj =
    ownerProfileRaw && typeof ownerProfileRaw === 'object' && !Array.isArray(ownerProfileRaw)
      ? (ownerProfileRaw as Record<string, unknown>)
      : {};
  const resolvedNome = pickNonGenericName(profileObj.nome, account?.nome, ownerNome) || ownerNome;

  const existingIdx = workspace.tutors.findIndex((t) => t.id === tutorId);
  const existing = existingIdx !== -1 ? workspace.tutors[existingIdx] : null;

  const resolvedCpf =
    safeBoundedString(profileObj.cpf, 20) ||
    account?.cpf ||
    safeBoundedString(existing?.cpf, 20) ||
    'Não informado';
  const resolvedTelefone =
    safeBoundedString(profileObj.telefone, 30) ||
    account?.telefone ||
    safeBoundedString(existing?.telefone, 30);
  const resolvedNascimento =
    safeBoundedString(profileObj.dataNascimento, 20) ||
    account?.dataNascimento ||
    safeBoundedString(existing?.dataNascimento, 20);
  const resolvedEndereco =
    safeBoundedString(profileObj.endereco, 160) ||
    account?.endereco ||
    safeBoundedString(existing?.endereco, 160);
  const resolvedBairro =
    safeBoundedString(profileObj.bairro, 100) ||
    account?.bairro ||
    safeBoundedString(existing?.bairro, 100);
  const resolvedNumero =
    safeBoundedString(profileObj.numero, 20) ||
    account?.numero ||
    safeBoundedString(existing?.numero, 20);
  const resolvedComplemento =
    safeBoundedString(profileObj.complemento, 120) ||
    account?.complemento ||
    safeBoundedString(existing?.complemento, 120);

  const nextTutor: Record<string, unknown> = {
    ...(existing ?? {}),
    id: tutorId,
    nome: resolvedNome,
    cpf: resolvedCpf,
    telefone: resolvedTelefone,
    dataNascimento: resolvedNascimento,
    endereco: resolvedEndereco,
    bairro: resolvedBairro,
    numero: resolvedNumero,
    complemento: resolvedComplemento,
  };

  if (!existing) {
    workspace.tutors.unshift(nextTutor);
    return { tutorId, tutorNome: resolvedNome, changed: true };
  }

  const changed = JSON.stringify(existing) !== JSON.stringify(nextTutor);
  if (changed) {
    workspace.tutors[existingIdx] = nextTutor;
  }
  return { tutorId, tutorNome: resolvedNome, changed };
}

function sanitizeAnimalPayload(
  raw: Record<string, unknown>,
  ownerFallback?: { uid: string; nome: string; email: string }
): Record<string, unknown> | null {
  const id = safeBoundedString(raw.id, 128);
  const nome = safeBoundedString(raw.nome, 100);
  if (!id || !isValidUidParam(id) || !nome) return null;

  const especieRaw = safeBoundedString(raw.especie, 30);
  const especie = VALID_SPECIES.has(especieRaw) ? especieRaw : 'Outro';
  const porteRaw = safeBoundedString(raw.porte, 20);
  const porte = VALID_PORTES.has(porteRaw) ? porteRaw : 'Médio';
  const fotoCandidate = typeof raw.fotoUrl === 'string' ? raw.fotoUrl.trim().slice(0, 1200) : '';
  const fotoRaw =
    fotoCandidate &&
    (/^(https?:\/\/|\/)/i.test(fotoCandidate) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(fotoCandidate))
      ? fotoCandidate
      : '';

  const ownerUid = ownerFallback?.uid || safeBoundedString(raw.ownerUid, 128) || undefined;
  const ownerNome = ownerFallback?.nome || pickNonGenericName(raw.ownerNome) || undefined;
  const ownerEmail = ownerFallback?.email || safeBoundedString(raw.ownerEmail, 160) || undefined;

  const resolvedTutorNome = ownerUid
    ? pickNonGenericName(raw.tutorNome, ownerNome) || safeBoundedString(raw.tutorNome, 120) || 'Sem tutor vinculado'
    : safeBoundedString(raw.tutorNome, 120) || 'Sem tutor vinculado';

  const sanitized: Record<string, unknown> = {
    id,
    nome,
    especie,
    raca: safeBoundedString(raw.raca, 80) || 'SRD',
    tutorId: safeBoundedString(raw.tutorId, 128),
    tutorNome: resolvedTutorNome,
    dataNascimento: safeBoundedString(raw.dataNascimento, 20),
    pesoKg: safeBoundedString(raw.pesoKg, 20),
    porte,
  };
  if (fotoRaw) sanitized.fotoUrl = fotoRaw;
  if (ownerUid) sanitized.ownerUid = ownerUid;
  if (ownerNome) sanitized.ownerNome = ownerNome;
  if (ownerEmail) sanitized.ownerEmail = ownerEmail;
  if (typeof raw.updatedAt === 'string' && raw.updatedAt) {
    sanitized.updatedAt = raw.updatedAt.slice(0, 40);
  }
  if (typeof raw.serverAddedAt === 'string' && raw.serverAddedAt) {
    sanitized.serverAddedAt = raw.serverAddedAt.slice(0, 40);
  }
  if (raw.modifiedByAdmin === true) {
    sanitized.modifiedByAdmin = true;
  }
  return sanitized;
}

function sanitizeAppointmentPayload(
  raw: Record<string, unknown>,
  ownerFallback?: { uid: string; nome: string; email: string }
): Record<string, unknown> | null {
  const id = safeBoundedString(raw.id, 128);
  const animalNome = safeBoundedString(raw.animalNome, 100);
  if (!id || !isValidUidParam(id) || !animalNome) return null;

  const statusRaw = safeBoundedString(raw.status, 30);
  const status = VALID_APPOINTMENT_STATUSES.has(statusRaw) ? statusRaw : 'Agendada';

  const ownerUid = ownerFallback?.uid || safeBoundedString(raw.ownerUid, 128) || undefined;
  const ownerNome = ownerFallback?.nome || pickNonGenericName(raw.ownerNome) || undefined;
  const ownerEmail = ownerFallback?.email || safeBoundedString(raw.ownerEmail, 160) || undefined;

  const resolvedTutorNome = ownerUid
    ? pickNonGenericName(raw.tutorNome, ownerNome) || safeBoundedString(raw.tutorNome, 120) || 'Sem tutor vinculado'
    : safeBoundedString(raw.tutorNome, 120) || 'Sem tutor vinculado';

  const sanitized: Record<string, unknown> = {
    id,
    horario: safeBoundedString(raw.horario, 10) || '09:00',
    data: safeBoundedString(raw.data, 20) || new Date().toISOString().slice(0, 10),
    animalId: safeBoundedString(raw.animalId, 128) || 'sem-id',
    animalNome,
    tutorNome: resolvedTutorNome,
    tipo: safeBoundedString(raw.tipo, 80) || 'Consulta',
    veterinario: safeBoundedString(raw.veterinario, 120) || 'Equipe VetCare',
    status,
    observacoes: safeBoundedString(raw.observacoes, 500),
  };
  if (ownerUid) sanitized.ownerUid = ownerUid;
  if (ownerNome) sanitized.ownerNome = ownerNome;
  if (ownerEmail) sanitized.ownerEmail = ownerEmail;
  if (typeof raw.updatedAt === 'string' && raw.updatedAt) {
    sanitized.updatedAt = raw.updatedAt.slice(0, 40);
  }
  if (typeof raw.serverAddedAt === 'string' && raw.serverAddedAt) {
    sanitized.serverAddedAt = raw.serverAddedAt.slice(0, 40);
  }
  if (raw.modifiedByAdmin === true) {
    sanitized.modifiedByAdmin = true;
  }
  return sanitized;
}

function recordCoreDigest(rec: Record<string, unknown>): string {
  const clone = { ...rec };
  delete clone.updatedAt;
  delete clone.serverAddedAt;
  delete clone.modifiedByAdmin;
  return JSON.stringify(clone);
}

function getIsoMs(val: unknown): number {
  if (typeof val !== 'string' || !val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

ensureStoreExists();
ensureAdminWorkspaceExists();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  /* ------------------------------------------------------------------------ */
  /*                    MULTI-ROLE ADMIN AUTH (admin / vetcareadm)            */
  /* ------------------------------------------------------------------------ */

  app.get('/api/admin/status', (req, res) => {
    const store = ensureStoreExists();
    const targetLogin = parseAdminLoginParam(req.query.login) ?? 'admin';
    const envPass = getEnvPasscode(targetLogin);
    const cred = targetLogin === 'vetcareadm' ? store.clinicAdminCredential : store.adminCredential;
    const superAdminConfigured = Boolean(getEnvPasscode('admin') || store.adminCredential);
    const clinicAdminConfigured = Boolean(
      getEnvPasscode('vetcareadm') || store.clinicAdminCredential
    );
    res.json({
      configured: Boolean(envPass || cred),
      usesEnvPasscode: Boolean(envPass),
      adminLogin: targetLogin,
      superAdminConfigured,
      clinicAdminConfigured,
      totalUsers: store.accounts.length,
      lastResetAt: store.lastResetAt,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    if (!checkRateLimit(req, 'admin_bootstrap', 15)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const targetLogin = parseAdminLoginParam(body?.login);
    const password = typeof body?.password === 'string' ? body.password : '';
    const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!targetLogin) {
      res.status(400).json({ error: 'Login administrativo inválido. Use "admin" ou "vetcareadm".' });
      return;
    }

    const store = ensureStoreExists();
    const existingCred =
      targetLogin === 'vetcareadm' ? store.clinicAdminCredential : store.adminCredential;
    if (getEnvPasscode(targetLogin) || existingCred) {
      res.status(409).json({
        error: `A senha da conta "${targetLogin}" já foi configurada. Utilize o login administrativo.`,
      });
      return;
    }

    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'A senha do administrador deve ter entre 4 e 128 caracteres.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'A confirmação da senha não confere.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(password, salt);
    const credRecord: AdminCredentialRecord = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };

    if (targetLogin === 'vetcareadm') {
      store.clinicAdminCredential = credRecord;
    } else {
      store.adminCredential = credRecord;
    }
    writeStore(store);

    const { token } = createAdminSession(targetLogin);
    res.status(201).json({
      token,
      admin: getAdminMeta(targetLogin),
    });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!checkRateLimit(req, 'admin_login', 20)) {
      res.status(429).json({ error: 'Muitas tentativas de login administrativo. Aguarde alguns minutos.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const targetLogin = parseAdminLoginParam(body?.login);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!targetLogin) {
      res.status(401).json({ error: 'Credenciais administrativas inválidas.' });
      return;
    }
    if (!password) {
      res.status(400).json({ error: 'Informe a senha do administrador.' });
      return;
    }

    const store = ensureStoreExists();
    const envPass = getEnvPasscode(targetLogin);
    const storedCred =
      targetLogin === 'vetcareadm' ? store.clinicAdminCredential : store.adminCredential;

    if (envPass) {
      if (!verifyConstantTimeString(password, envPass)) {
        res.status(401).json({ error: 'Login ou senha de administrador incorretos.' });
        return;
      }
    } else if (storedCred) {
      if (!verifyScryptHash(password, storedCred.salt, storedCred.hash)) {
        res.status(401).json({ error: 'Login ou senha de administrador incorretos.' });
        return;
      }
    } else {
      res.status(409).json({
        code: 'ADMIN_SETUP_REQUIRED',
        error: `Defina a senha inicial da conta "${targetLogin}" antes de entrar.`,
      });
      return;
    }

    const { token } = createAdminSession(targetLogin);
    res.json({
      token,
      admin: getAdminMeta(targetLogin),
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    const rawToken = extractBearerToken(req);
    if (rawToken) {
      const tokenId = verifySignedToken(rawToken);
      if (tokenId) {
        adminSessions.delete(tokenId);
      }
    }
    res.json({ ok: true });
  });

  /* ------------------------------------------------------------------------ */
  /*               SHARED CLINIC WORKSPACE (admin + vetcareadm)               */
  /* ------------------------------------------------------------------------ */

  app.get('/api/admin/workspace', requireClinicAdmin, (req: AuthenticatedAdminRequest, res) => {
    const workspace = ensureAdminWorkspaceExists();
    const isClinicAdmin = req.adminSession?.username === 'vetcareadm';
    res.json({
      profile: isClinicAdmin
        ? workspace.clinicAdminProfile ?? defaultClinicAdminProfile()
        : workspace.profile,
      animals: workspace.animals,
      tutors: workspace.tutors,
      stock: workspace.stock,
      appointments: workspace.appointments,
      notifications: workspace.notifications,
      updatedAt: workspace.updatedAt,
    });
  });

  app.put(
    '/api/admin/workspace',
    express.json({ limit: '2mb' }),
    requireClinicAdmin,
    (req: AuthenticatedAdminRequest, res) => {
      const body = req.body as Partial<AdminWorkspaceData> & { clientUpdatedAt?: string };
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Dados de workspace inválidos.' });
        return;
      }

      const current = ensureAdminWorkspaceExists();
      const nowIso = new Date().toISOString();
      const clientUpdatedMs = getIsoMs(body.clientUpdatedAt);
      const isClinicAdmin = req.adminSession?.username === 'vetcareadm';

      const deletedAnimals = { ...(current.deletedAnimalIds ?? {}) };
      const deletedAppointments = { ...(current.deletedAppointmentIds ?? {}) };

      // Process Animals
      let nextAnimals = current.animals;
      if (Array.isArray(body.animals)) {
        const currentById = new Map<string, Record<string, unknown>>();
        for (const a of current.animals) {
          if (typeof a.id === 'string') currentById.set(a.id, a);
        }

        const incomingAnimals: Record<string, unknown>[] = [];
        const seenAnimalIds = new Set<string>();

        for (const rawItem of body.animals.slice(0, 500)) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const rawObj = rawItem as Record<string, unknown>;
          const id = safeBoundedString(rawObj.id, 128);
          if (!id || seenAnimalIds.has(id)) continue;
          seenAnimalIds.add(id);

          const prev = currentById.get(id);
          const sanitized = sanitizeAnimalPayload(rawObj) ?? rawObj;
          if (!prev) {
            incomingAnimals.push({
              ...sanitized,
              updatedAt: nowIso,
              serverAddedAt: sanitized.serverAddedAt ?? nowIso,
              modifiedByAdmin: true,
            });
          } else if (recordCoreDigest(prev) !== recordCoreDigest(sanitized)) {
            incomingAnimals.push({
              ...sanitized,
              updatedAt: nowIso,
              serverAddedAt: prev.serverAddedAt ?? sanitized.serverAddedAt,
              modifiedByAdmin: true,
            });
          } else {
            incomingAnimals.push(prev);
          }
          delete deletedAnimals[id];
        }

        // Handle animals present in current store but omitted from body.animals
        for (const [id, prev] of currentById.entries()) {
          if (seenAnimalIds.has(id)) continue;
          const addedAfterClientSnapshot =
            typeof prev.ownerUid === 'string' &&
            prev.ownerUid.length > 0 &&
            clientUpdatedMs > 0 &&
            getIsoMs(prev.serverAddedAt ?? prev.updatedAt) > clientUpdatedMs;

          if (addedAfterClientSnapshot) {
            // Preserve concurrently added record from a conventional user
            incomingAnimals.unshift(prev);
          } else if (typeof prev.ownerUid === 'string' && prev.ownerUid.length > 0) {
            // Explicitly removed by admin
            deletedAnimals[id] = nowIso;
          }
        }
        nextAnimals = incomingAnimals;
      }

      // Process Appointments
      let nextAppointments = current.appointments;
      if (Array.isArray(body.appointments)) {
        const currentById = new Map<string, Record<string, unknown>>();
        for (const c of current.appointments) {
          if (typeof c.id === 'string') currentById.set(c.id, c);
        }

        const incomingAppts: Record<string, unknown>[] = [];
        const seenApptIds = new Set<string>();

        for (const rawItem of body.appointments.slice(0, 500)) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const rawObj = rawItem as Record<string, unknown>;
          const id = safeBoundedString(rawObj.id, 128);
          if (!id || seenApptIds.has(id)) continue;
          seenApptIds.add(id);

          const prev = currentById.get(id);
          const sanitized = sanitizeAppointmentPayload(rawObj) ?? rawObj;
          if (!prev) {
            incomingAppts.push({
              ...sanitized,
              updatedAt: nowIso,
              serverAddedAt: sanitized.serverAddedAt ?? nowIso,
              modifiedByAdmin: true,
            });
          } else if (recordCoreDigest(prev) !== recordCoreDigest(sanitized)) {
            incomingAppts.push({
              ...sanitized,
              updatedAt: nowIso,
              serverAddedAt: prev.serverAddedAt ?? sanitized.serverAddedAt,
              modifiedByAdmin: true,
            });
          } else {
            incomingAppts.push(prev);
          }
          delete deletedAppointments[id];
        }

        for (const [id, prev] of currentById.entries()) {
          if (seenApptIds.has(id)) continue;
          const addedAfterClientSnapshot =
            typeof prev.ownerUid === 'string' &&
            prev.ownerUid.length > 0 &&
            clientUpdatedMs > 0 &&
            getIsoMs(prev.serverAddedAt ?? prev.updatedAt) > clientUpdatedMs;

          if (addedAfterClientSnapshot) {
            incomingAppts.unshift(prev);
          } else if (typeof prev.ownerUid === 'string' && prev.ownerUid.length > 0) {
            deletedAppointments[id] = nowIso;
          }
        }
        nextAppointments = incomingAppts;
      }

      const nextProfile =
        body.profile && typeof body.profile === 'object' ? body.profile : undefined;

      const nextWorkspace: AdminWorkspaceData = {
        profile: !isClinicAdmin && nextProfile ? nextProfile : current.profile,
        clinicAdminProfile:
          isClinicAdmin && nextProfile
            ? { ...nextProfile, id: 'vetcareadm', login: 'vetcareadm' }
            : current.clinicAdminProfile ?? defaultClinicAdminProfile(),
        animals: nextAnimals,
        tutors: Array.isArray(body.tutors) ? body.tutors.slice(0, 500) : current.tutors,
        stock: Array.isArray(body.stock) ? body.stock.slice(0, 500) : current.stock,
        appointments: nextAppointments,
        notifications: Array.isArray(body.notifications)
          ? body.notifications.slice(0, 200)
          : current.notifications,
        deletedAnimalIds: sanitizeDeletedMap(deletedAnimals),
        deletedAppointmentIds: sanitizeDeletedMap(deletedAppointments),
        updatedAt: nowIso,
      };
      writeJsonAtomic(ADMIN_WORKSPACE_PATH, nextWorkspace);
      res.json({
        ok: true,
        updatedAt: nextWorkspace.updatedAt,
        animals: nextWorkspace.animals,
        appointments: nextWorkspace.appointments,
      });
    }
  );

  app.post(
    '/api/admin/workspace/reset',
    requireClinicAdmin,
    (req: AuthenticatedAdminRequest, res) => {
      const current = ensureAdminWorkspaceExists();
      const nowIso = new Date().toISOString();
      const reset = createInitialAdminWorkspace();
      const deletedAnimalIds = { ...(current.deletedAnimalIds ?? {}) };
      const deletedAppointmentIds = { ...(current.deletedAppointmentIds ?? {}) };

      for (const a of current.animals) {
        if (typeof a.id === 'string' && typeof a.ownerUid === 'string' && a.ownerUid) {
          deletedAnimalIds[a.id] = nowIso;
        }
      }
      for (const c of current.appointments) {
        if (typeof c.id === 'string' && typeof c.ownerUid === 'string' && c.ownerUid) {
          deletedAppointmentIds[c.id] = nowIso;
        }
      }

      reset.deletedAnimalIds = sanitizeDeletedMap(deletedAnimalIds);
      reset.deletedAppointmentIds = sanitizeDeletedMap(deletedAppointmentIds);
      writeJsonAtomic(ADMIN_WORKSPACE_PATH, reset);

      const isClinicAdmin = req.adminSession?.username === 'vetcareadm';
      res.json({
        profile: isClinicAdmin
          ? reset.clinicAdminProfile ?? defaultClinicAdminProfile()
          : reset.profile,
        animals: reset.animals,
        tutors: reset.tutors,
        stock: reset.stock,
        appointments: reset.appointments,
        notifications: reset.notifications,
        updatedAt: reset.updatedAt,
      });
    }
  );

  /* ------------------------------------------------------------------------ */
  /*               SUPER-USER ACCOUNT MANAGEMENT ROUTES (admin ONLY)          */
  /* ------------------------------------------------------------------------ */

  app.get('/api/admin/accounts', requireSuperAdmin, (_req, res) => {
    const store = ensureStoreExists();
    const sorted = [...store.accounts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({
      adminAccount: {
        username: 'admin',
        nome: 'Administrador VetCare',
        cargo: 'Super Usuário',
        role: 'superadmin',
        status: 'active',
      },
      clinicAdminAccount: {
        username: 'vetcareadm',
        nome: 'Administrador Clínica VetCare',
        cargo: 'Administrador da Clínica (sem gestão de contas)',
        role: 'clinic_admin',
        status: 'active',
      },
      accounts: sorted,
      resetEpoch: store.resetEpoch,
      lastResetAt: store.lastResetAt,
    });
  });

  app.patch('/api/admin/accounts/:uid/status', requireSuperAdmin, (req, res) => {
    const uid = String(req.params.uid ?? '');
    if (!isValidUidParam(uid)) {
      res.status(400).json({ error: 'Identificador de conta inválido.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const status = body?.status;
    if (status !== 'active' && status !== 'blocked') {
      res.status(400).json({ error: 'Status inválido. Use "active" ou "blocked".' });
      return;
    }

    const store = ensureStoreExists();
    const target = store.accounts.find((acc) => acc.uid === uid);
    if (!target) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    target.status = status;
    target.updatedAt = new Date().toISOString();
    writeStore(store);
    res.json({ account: target });
  });

  app.delete('/api/admin/accounts/:uid', requireSuperAdmin, (req, res) => {
    const uid = String(req.params.uid ?? '');
    if (!isValidUidParam(uid)) {
      res.status(400).json({ error: 'Identificador de conta inválido.' });
      return;
    }

    const store = ensureStoreExists();
    const prevCount = store.accounts.length;
    store.accounts = store.accounts.filter((acc) => acc.uid !== uid);
    if (store.accounts.length === prevCount) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    if (!store.deletedUids.includes(uid)) {
      store.deletedUids.push(uid);
    }
    writeStore(store);
    res.json({ deletedUid: uid, remainingUsers: store.accounts.length });
  });

  app.post('/api/admin/reset-users', requireSuperAdmin, (_req, res) => {
    const store = ensureStoreExists();
    const clearedCount = store.accounts.length;
    const nowIso = new Date().toISOString();
    store.accounts = [];
    store.deletedUids = [];
    store.resetEpoch += 1;
    store.lastResetAt = nowIso;
    store.explicitResetAt = nowIso;
    writeStore(store);

    res.json({
      clearedCount,
      resetEpoch: store.resetEpoch,
      lastResetAt: store.lastResetAt,
    });
  });

  /* ------------------------------------------------------------------------ */
  /*               VERIFIED FIREBASE USER REGISTRATION & ACCESS               */
  /* ------------------------------------------------------------------------ */

  app.post('/api/accounts/register', async (req, res) => {
    // Allow immediate registration persistence on Firebase signup (cryptographically verified ID token)
    // while dashboard access & check-access strictly require decoded.email_verified === true.
    const decoded = await verifyFirebaseCallerToken(req, res, { requireEmailVerified: false });
    if (!decoded) return;

    const uid = decoded.uid;
    const email = (decoded.email ?? '').trim().toLowerCase();
    if (!email || email === 'admin' || email === 'vetcareadm') {
      res.status(400).json({ error: 'E-mail inválido para cadastro de usuário comum.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const nome = safeBoundedString(body?.nome ?? decoded.name, 120);
    const cpf = safeBoundedString(body?.cpf, 20);
    const telefone = safeBoundedString(body?.telefone, 30);
    const dataNascimento = safeBoundedString(body?.dataNascimento, 20);
    const endereco = safeBoundedString(body?.endereco, 160);
    const bairro = safeBoundedString(body?.bairro, 100);
    const numero = safeBoundedString(body?.numero, 20);
    const complemento = safeBoundedString(body?.complemento, 120);
    const cargo = safeBoundedString(body?.cargo, 100) || 'Membro da Equipe VetCare';

    if (!nome || !cpf || !telefone) {
      res.status(400).json({ error: 'Dados obrigatórios do cadastro incompletos.' });
      return;
    }

    const store = ensureStoreExists();
    store.deletedUids = store.deletedUids.filter((id) => id !== uid);

    const existing = store.accounts.find((acc) => acc.uid === uid);
    if (existing && existing.status === 'blocked') {
      res.status(403).json({
        allowed: false,
        code: 'ACCOUNT_BLOCKED',
        error: 'Esta conta está bloqueada pelo administrador.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const emailVerified = decoded.email_verified === true;
    let savedAccount: RegisteredAccountRecord;
    if (existing) {
      existing.email = email;
      existing.nome = nome;
      existing.cpf = cpf;
      existing.telefone = telefone;
      if (dataNascimento) existing.dataNascimento = dataNascimento;
      if (endereco) existing.endereco = endereco;
      if (bairro) existing.bairro = bairro;
      if (numero) existing.numero = numero;
      if (complemento) existing.complemento = complemento;
      existing.cargo = cargo;
      existing.role = 'user';
      existing.emailVerified = emailVerified || Boolean(existing.emailVerified);
      existing.updatedAt = nowIso;
      existing.lastLoginAt = nowIso;
      existing.resetEpoch = store.resetEpoch;
      savedAccount = existing;
      writeStore(store);
    } else {
      const newRecord: RegisteredAccountRecord = {
        uid,
        email,
        nome,
        cpf,
        telefone,
        dataNascimento,
        endereco,
        bairro,
        numero,
        complemento,
        cargo,
        role: 'user',
        status: 'active',
        emailVerified,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastLoginAt: nowIso,
        resetEpoch: store.resetEpoch,
      };
      store.accounts.push(newRecord);
      savedAccount = newRecord;
      writeStore(store);
    }

    const workspace = ensureAdminWorkspaceExists();
    const tutorId = getClientTutorId(uid);
    if (
      workspace.tutors.some((t) => t.id === tutorId) ||
      workspace.animals.some((a) => a.ownerUid === uid)
    ) {
      const tutorRes = ensureClientTutorInWorkspace(workspace, uid, savedAccount, savedAccount.nome);
      if (tutorRes.changed) {
        workspace.updatedAt = nowIso;
        writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
      }
    }

    res.status(existing ? 200 : 201).json({ allowed: true, account: savedAccount });
  });

  app.post('/api/accounts/check-access', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const syncProfile =
      body.syncProfile && typeof body.syncProfile === 'object'
        ? (body.syncProfile as Record<string, unknown>)
        : null;

    const store = ensureStoreExists();
    const account = store.accounts.find((acc) => acc.uid === decoded.uid);

    if (account) {
      if (account.status === 'blocked') {
        res.status(403).json({
          allowed: false,
          code: 'ACCOUNT_BLOCKED',
          error: 'Esta conta foi bloqueada pelo administrador.',
        });
        return;
      }

      account.lastLoginAt = new Date().toISOString();
      account.emailVerified = true;
      if (decoded.email) {
        account.email = decoded.email.trim().toLowerCase();
      }
      if (syncProfile) {
        const sNome = safeBoundedString(syncProfile.nome, 120);
        const sCpf = safeBoundedString(syncProfile.cpf, 20);
        const sTel = safeBoundedString(syncProfile.telefone, 30);
        const sNasc = safeBoundedString(syncProfile.dataNascimento, 20);
        const sEnd = safeBoundedString(syncProfile.endereco, 160);
        const sBairro = safeBoundedString(syncProfile.bairro, 100);
        const sNum = safeBoundedString(syncProfile.numero, 20);
        const sComp = safeBoundedString(syncProfile.complemento, 120);
        const sCargo = safeBoundedString(syncProfile.cargo, 100);
        if (sNome) account.nome = sNome;
        if (sCpf) account.cpf = sCpf;
        if (sTel) account.telefone = sTel;
        if (sNasc) account.dataNascimento = sNasc;
        if (sEnd) account.endereco = sEnd;
        if (sBairro) account.bairro = sBairro;
        if (sNum) account.numero = sNum;
        if (sComp) account.complemento = sComp;
        if (sCargo) account.cargo = sCargo;
        account.updatedAt = account.lastLoginAt;
      }
      writeStore(store);
      res.json({ allowed: true, account });
      return;
    }

    if (store.deletedUids.includes(decoded.uid)) {
      res.status(403).json({
        allowed: false,
        code: 'ACCOUNT_RESET_OR_NOT_REGISTERED',
        error:
          'Sua conta foi removida pelo administrador. Realize um novo cadastro para acessar o painel.',
      });
      return;
    }

    if (store.explicitResetAt) {
      const resetMs = Date.parse(store.explicitResetAt);
      const profileDateRaw =
        (typeof syncProfile?.updatedAtIso === 'string' && syncProfile.updatedAtIso) ||
        (typeof syncProfile?.createdAtIso === 'string' && syncProfile.createdAtIso) ||
        '';
      const profileMs = Date.parse(profileDateRaw);
      if (!Number.isFinite(profileMs) || profileMs <= resetMs) {
        res.status(403).json({
          allowed: false,
          code: 'ACCOUNT_RESET_OR_NOT_REGISTERED',
          error:
            'Os cadastros anteriores foram zerados pelo administrador. Realize um novo cadastro para acessar o painel.',
        });
        return;
      }
    }

    const sNome = safeBoundedString(syncProfile?.nome ?? decoded.name, 120);
    const sCpf = safeBoundedString(syncProfile?.cpf, 20);
    const sTel = safeBoundedString(syncProfile?.telefone, 30);
    const sNasc = safeBoundedString(syncProfile?.dataNascimento, 20);
    const sEnd = safeBoundedString(syncProfile?.endereco, 160);
    const sBairro = safeBoundedString(syncProfile?.bairro, 100);
    const sNum = safeBoundedString(syncProfile?.numero, 20);
    const sComp = safeBoundedString(syncProfile?.complemento, 120);
    const sCargo = safeBoundedString(syncProfile?.cargo, 100) || 'Membro da Equipe VetCare';
    const email = (decoded.email ?? '').trim().toLowerCase();

    if (sNome && sCpf && sTel && email) {
      const nowIso = new Date().toISOString();
      const restoredRecord: RegisteredAccountRecord = {
        uid: decoded.uid,
        email,
        nome: sNome,
        cpf: sCpf,
        telefone: sTel,
        dataNascimento: sNasc,
        endereco: sEnd,
        bairro: sBairro,
        numero: sNum,
        complemento: sComp,
        cargo: sCargo,
        role: 'user',
        status: 'active',
        emailVerified: true,
        createdAt:
          typeof syncProfile?.createdAtIso === 'string' && syncProfile.createdAtIso
            ? syncProfile.createdAtIso
            : nowIso,
        updatedAt: nowIso,
        lastLoginAt: nowIso,
        resetEpoch: store.resetEpoch,
      };
      store.accounts.push(restoredRecord);
      writeStore(store);
      res.json({ allowed: true, account: restoredRecord });
      return;
    }

    res.status(403).json({
      allowed: false,
      code: 'ACCOUNT_RESET_OR_NOT_REGISTERED',
      error: 'Complete seu cadastro para acessar o painel.',
    });
  });

  /* ------------------------------------------------------------------------ */
  /*        CONVENTIONAL USER <-> ADMIN SHARED CLINIC RECORDS (ANIMALS/APPTS) */
  /* ------------------------------------------------------------------------ */

  function ensureActiveRegularUser(uid: string, res: Response): RegisteredAccountRecord | null {
    const store = ensureStoreExists();
    if (store.deletedUids.includes(uid)) {
      res.status(403).json({ error: 'Conta removida pelo administrador.' });
      return null;
    }
    const existing = store.accounts.find((a) => a.uid === uid);
    if (!existing && store.explicitResetAt) {
      res.status(403).json({ error: 'Realize um novo cadastro para acessar o painel.' });
      return null;
    }
    if (existing && existing.status === 'blocked') {
      res.status(403).json({ error: 'Esta conta está bloqueada pelo administrador.' });
      return null;
    }
    return existing ?? null;
  }

  app.post('/api/clinic/sync', express.json({ limit: '1mb' }), async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;

    const account = ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const ownerNome = resolveUserOwnerName(account, decoded, body.ownerNome);
    const ownerEmail = (decoded.email ?? account?.email ?? '').trim().toLowerCase();
    const ownerMeta = { uid: decoded.uid, nome: ownerNome, email: ownerEmail };

    const workspace = ensureAdminWorkspaceExists();
    const deletedAnimals = workspace.deletedAnimalIds ?? {};
    const deletedAppointments = workspace.deletedAppointmentIds ?? {};
    const nowIso = new Date().toISOString();
    let changed = false;

    const clientTutor = ensureClientTutorInWorkspace(
      workspace,
      decoded.uid,
      account,
      ownerNome,
      body.ownerProfile
    );
    if (clientTutor.changed) {
      changed = true;
    }

    const clientDeletedAniIds: string[] = [];
    const clientDeletedApptIds: string[] = [];

    if (Array.isArray(body.animals)) {
      const existingById = new Map<string, number>();
      workspace.animals.forEach((a, idx) => {
        if (typeof a.id === 'string') existingById.set(a.id, idx);
      });

      for (const rawItem of body.animals.slice(0, 200)) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const sanitized = sanitizeAnimalPayload(rawItem as Record<string, unknown>, ownerMeta);
        if (!sanitized) continue;
        const id = String(sanitized.id);
        if (SEED_ANIMAL_IDS.has(id)) continue;

        if (deletedAnimals[id]) {
          clientDeletedAniIds.push(id);
          continue;
        }

        const shouldUseClientTutor =
          !sanitized.tutorId ||
          sanitized.tutorId === clientTutor.tutorId ||
          isGenericClinicName(sanitized.tutorNome);
        const normalizedAnimal: Record<string, unknown> = {
          ...sanitized,
          tutorId: shouldUseClientTutor ? clientTutor.tutorId : sanitized.tutorId,
          tutorNome: shouldUseClientTutor ? clientTutor.tutorNome : sanitized.tutorNome,
        };

        const existingIdx = existingById.get(id);
        if (existingIdx === undefined) {
          workspace.animals.unshift({
            ...normalizedAnimal,
            tutorId: clientTutor.tutorId,
            tutorNome: clientTutor.tutorNome,
            ownerUid: decoded.uid,
            ownerNome,
            ownerEmail,
            updatedAt: normalizedAnimal.updatedAt || nowIso,
            serverAddedAt: nowIso,
          });
          existingById.clear();
          workspace.animals.forEach((a, idx) => {
            if (typeof a.id === 'string') existingById.set(a.id, idx);
          });
          changed = true;
        } else {
          const existingRec = workspace.animals[existingIdx];
          if (existingRec.ownerUid === decoded.uid && existingRec.modifiedByAdmin !== true) {
            const clientMs = getIsoMs(normalizedAnimal.updatedAt);
            const serverMs = getIsoMs(existingRec.updatedAt);
            const existingHasGeneric =
              !existingRec.tutorId ||
              isGenericClinicName(existingRec.tutorNome) ||
              isGenericClinicName(existingRec.ownerNome);
            if (clientMs > serverMs || existingHasGeneric) {
              workspace.animals[existingIdx] = {
                ...normalizedAnimal,
                ownerUid: decoded.uid,
                ownerNome,
                ownerEmail,
                updatedAt: clientMs > serverMs ? normalizedAnimal.updatedAt : existingRec.updatedAt || nowIso,
                serverAddedAt: existingRec.serverAddedAt ?? nowIso,
              };
              changed = true;
            }
          }
        }
      }
    }

    // Keep user-owned animals on server synced with the client's real tutor identity
    for (let i = 0; i < workspace.animals.length; i += 1) {
      const a = workspace.animals[i];
      if (a.ownerUid !== decoded.uid || a.modifiedByAdmin === true) continue;
      const needsTutorSync =
        !a.tutorId ||
        isGenericClinicName(a.tutorNome) ||
        isGenericClinicName(a.ownerNome) ||
        (a.tutorId === clientTutor.tutorId && a.tutorNome !== clientTutor.tutorNome);
      if (needsTutorSync) {
        workspace.animals[i] = {
          ...a,
          tutorId: !a.tutorId || isGenericClinicName(a.tutorNome) ? clientTutor.tutorId : a.tutorId,
          tutorNome:
            !a.tutorId || a.tutorId === clientTutor.tutorId || isGenericClinicName(a.tutorNome)
              ? clientTutor.tutorNome
              : a.tutorNome,
          ownerNome,
          ownerEmail,
        };
        changed = true;
      }
    }

    if (Array.isArray(body.appointments)) {
      const existingById = new Map<string, number>();
      workspace.appointments.forEach((c, idx) => {
        if (typeof c.id === 'string') existingById.set(c.id, idx);
      });

      for (const rawItem of body.appointments.slice(0, 200)) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const sanitized = sanitizeAppointmentPayload(rawItem as Record<string, unknown>, ownerMeta);
        if (!sanitized) continue;
        const id = String(sanitized.id);
        if (SEED_APPOINTMENT_IDS.has(id)) continue;

        if (deletedAppointments[id]) {
          clientDeletedApptIds.push(id);
          continue;
        }

        if (SEED_ANIMAL_IDS.has(String(sanitized.animalId))) continue;
        const linkedAnimal = workspace.animals.find((a) => a.id === sanitized.animalId);
        if (linkedAnimal && linkedAnimal.ownerUid !== decoded.uid) continue;
        const apptTutorNome =
          pickNonGenericName(sanitized.tutorNome, linkedAnimal?.tutorNome, clientTutor.tutorNome) ||
          clientTutor.tutorNome;

        const existingIdx = existingById.get(id);
        if (existingIdx === undefined) {
          workspace.appointments.unshift({
            ...sanitized,
            tutorNome: apptTutorNome,
            ownerUid: decoded.uid,
            ownerNome,
            ownerEmail,
            updatedAt: sanitized.updatedAt || nowIso,
            serverAddedAt: nowIso,
          });
          existingById.clear();
          workspace.appointments.forEach((c, idx) => {
            if (typeof c.id === 'string') existingById.set(c.id, idx);
          });
          changed = true;
        } else {
          const existingRec = workspace.appointments[existingIdx];
          if (existingRec.ownerUid === decoded.uid && existingRec.modifiedByAdmin !== true) {
            const clientMs = getIsoMs(sanitized.updatedAt);
            const serverMs = getIsoMs(existingRec.updatedAt);
            const existingHasGeneric =
              isGenericClinicName(existingRec.tutorNome) || isGenericClinicName(existingRec.ownerNome);
            if (clientMs > serverMs || existingHasGeneric) {
              workspace.appointments[existingIdx] = {
                ...sanitized,
                tutorNome: apptTutorNome,
                ownerUid: decoded.uid,
                ownerNome,
                ownerEmail,
                updatedAt: clientMs > serverMs ? sanitized.updatedAt : existingRec.updatedAt || nowIso,
                serverAddedAt: existingRec.serverAddedAt ?? nowIso,
              };
              changed = true;
            }
          }
        }
      }
    }

    // Upgrade any existing user-owned appointments on server that still have generic names
    for (let i = 0; i < workspace.appointments.length; i += 1) {
      const c = workspace.appointments[i];
      if (c.ownerUid !== decoded.uid || c.modifiedByAdmin === true) continue;
      if (isGenericClinicName(c.tutorNome) || isGenericClinicName(c.ownerNome)) {
        const linkedAnimal = workspace.animals.find((a) => a.id === c.animalId);
        workspace.appointments[i] = {
          ...c,
          tutorNome:
            pickNonGenericName(c.tutorNome, linkedAnimal?.tutorNome, clientTutor.tutorNome) ||
            clientTutor.tutorNome,
          ownerNome,
          ownerEmail,
        };
        changed = true;
      }
    }

    if (changed) {
      workspace.updatedAt = nowIso;
      writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    }

    const myAnimals = workspace.animals.filter((a) => a.ownerUid === decoded.uid);
    const myAppointments = workspace.appointments.filter((c) => c.ownerUid === decoded.uid);

    res.json({
      animals: myAnimals,
      appointments: myAppointments,
      deletedAnimalIds: Array.from(new Set([...clientDeletedAniIds, ...Object.keys(deletedAnimals)])),
      deletedAppointmentIds: Array.from(
        new Set([...clientDeletedApptIds, ...Object.keys(deletedAppointments)])
      ),
      updatedAt: workspace.updatedAt,
    });
  });

  app.post('/api/clinic/animals', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;
    const account = ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const ownerNome = resolveUserOwnerName(account, decoded, body.ownerNome);
    const ownerEmail = (decoded.email ?? account?.email ?? '').trim().toLowerCase();
    const sanitized = sanitizeAnimalPayload(body, {
      uid: decoded.uid,
      nome: ownerNome,
      email: ownerEmail,
    });

    if (!sanitized) {
      res.status(400).json({ error: 'Dados do animal inválidos.' });
      return;
    }

    const id = String(sanitized.id);
    if (SEED_ANIMAL_IDS.has(id)) {
      res.status(403).json({ error: 'Sem permissão para alterar este registro.' });
      return;
    }
    const workspace = ensureAdminWorkspaceExists();
    const idx = workspace.animals.findIndex((a) => a.id === id);
    if (idx !== -1 && workspace.animals[idx].ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Sem permissão para alterar este registro.' });
      return;
    }

    const clientTutor = ensureClientTutorInWorkspace(
      workspace,
      decoded.uid,
      account,
      ownerNome,
      body.ownerProfile
    );
    const keepAdminTutor =
      idx !== -1 &&
      workspace.animals[idx].modifiedByAdmin === true &&
      typeof workspace.animals[idx].tutorId === 'string' &&
      workspace.animals[idx].tutorId !== '' &&
      workspace.animals[idx].tutorId !== clientTutor.tutorId &&
      !isGenericClinicName(workspace.animals[idx].tutorNome);

    const nowIso = new Date().toISOString();
    const savedRecord: Record<string, unknown> = {
      ...sanitized,
      tutorId: keepAdminTutor ? workspace.animals[idx].tutorId : clientTutor.tutorId,
      tutorNome: keepAdminTutor ? workspace.animals[idx].tutorNome : clientTutor.tutorNome,
      ownerUid: decoded.uid,
      ownerNome,
      ownerEmail,
      updatedAt: nowIso,
      serverAddedAt: idx !== -1 ? workspace.animals[idx].serverAddedAt ?? nowIso : nowIso,
      modifiedByAdmin: false,
    };

    if (idx !== -1) {
      workspace.animals[idx] = savedRecord;
    } else {
      workspace.animals.unshift(savedRecord);
    }
    if (workspace.deletedAnimalIds && workspace.deletedAnimalIds[id]) {
      delete workspace.deletedAnimalIds[id];
    }
    workspace.updatedAt = nowIso;
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    res.json({ animal: savedRecord });
  });

  app.put('/api/clinic/animals/:id', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;
    const account = ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const id = String(req.params.id ?? '');
    if (!isValidUidParam(id)) {
      res.status(400).json({ error: 'Identificador do animal inválido.' });
      return;
    }
    if (SEED_ANIMAL_IDS.has(id)) {
      res.status(403).json({ error: 'Sem permissão para alterar este animal.' });
      return;
    }

    const rawBody = (req.body ?? {}) as Record<string, unknown>;
    const body: Record<string, unknown> = { ...rawBody, id };
    const ownerNome = resolveUserOwnerName(account, decoded, body.ownerNome);
    const ownerEmail = (decoded.email ?? account?.email ?? '').trim().toLowerCase();
    const sanitized = sanitizeAnimalPayload(body, {
      uid: decoded.uid,
      nome: ownerNome,
      email: ownerEmail,
    });

    if (!sanitized) {
      res.status(400).json({ error: 'Dados do animal inválidos.' });
      return;
    }

    const workspace = ensureAdminWorkspaceExists();
    const idx = workspace.animals.findIndex((a) => a.id === id);
    if (idx !== -1 && workspace.animals[idx].ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Sem permissão para alterar este animal.' });
      return;
    }
    if (idx === -1 && workspace.deletedAnimalIds?.[id]) {
      res.status(404).json({ error: 'Este animal foi removido pelo administrador.' });
      return;
    }

    const clientTutor = ensureClientTutorInWorkspace(
      workspace,
      decoded.uid,
      account,
      ownerNome,
      body.ownerProfile
    );
    const keepAdminTutor =
      idx !== -1 &&
      workspace.animals[idx].modifiedByAdmin === true &&
      typeof workspace.animals[idx].tutorId === 'string' &&
      workspace.animals[idx].tutorId !== '' &&
      workspace.animals[idx].tutorId !== clientTutor.tutorId &&
      !isGenericClinicName(workspace.animals[idx].tutorNome);

    const nowIso = new Date().toISOString();
    const savedRecord: Record<string, unknown> = {
      ...sanitized,
      tutorId: keepAdminTutor ? workspace.animals[idx].tutorId : clientTutor.tutorId,
      tutorNome: keepAdminTutor ? workspace.animals[idx].tutorNome : clientTutor.tutorNome,
      ownerUid: decoded.uid,
      ownerNome,
      ownerEmail,
      updatedAt: nowIso,
      serverAddedAt: idx !== -1 ? workspace.animals[idx].serverAddedAt ?? nowIso : nowIso,
      modifiedByAdmin: false,
    };

    if (idx !== -1) {
      workspace.animals[idx] = savedRecord;
    } else {
      workspace.animals.unshift(savedRecord);
    }
    workspace.updatedAt = nowIso;
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    res.json({ animal: savedRecord });
  });

  app.delete('/api/clinic/animals/:id', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;
    ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const id = String(req.params.id ?? '');
    if (!isValidUidParam(id)) {
      res.status(400).json({ error: 'Identificador do animal inválido.' });
      return;
    }

    const workspace = ensureAdminWorkspaceExists();
    const existing = workspace.animals.find((a) => a.id === id);
    if (existing && existing.ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Sem permissão para remover este animal.' });
      return;
    }

    if (existing) {
      workspace.animals = workspace.animals.filter((a) => a.id !== id);
      workspace.updatedAt = new Date().toISOString();
      writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    }
    res.json({ deletedId: id });
  });

  app.post('/api/clinic/appointments', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;
    const account = ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const ownerNome = resolveUserOwnerName(account, decoded, body.ownerNome);
    const ownerEmail = (decoded.email ?? account?.email ?? '').trim().toLowerCase();
    const sanitized = sanitizeAppointmentPayload(body, {
      uid: decoded.uid,
      nome: ownerNome,
      email: ownerEmail,
    });

    if (!sanitized) {
      res.status(400).json({ error: 'Dados da consulta inválidos.' });
      return;
    }

    const id = String(sanitized.id);
    if (SEED_APPOINTMENT_IDS.has(id)) {
      res.status(403).json({ error: 'Sem permissão para alterar esta consulta.' });
      return;
    }
    const workspace = ensureAdminWorkspaceExists();
    const idx = workspace.appointments.findIndex((c) => c.id === id);
    if (idx !== -1 && workspace.appointments[idx].ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Sem permissão para alterar esta consulta.' });
      return;
    }

    const linkedAnimalId = String(sanitized.animalId ?? '');
    if (SEED_ANIMAL_IDS.has(linkedAnimalId)) {
      res.status(403).json({ error: 'Você só pode agendar consultas para animais cadastrados por você.' });
      return;
    }
    const linkedAnimal = workspace.animals.find((a) => a.id === linkedAnimalId);
    if (linkedAnimal && linkedAnimal.ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Você só pode agendar consultas para animais cadastrados por você.' });
      return;
    }
    const resolvedTutorNome =
      pickNonGenericName(sanitized.tutorNome, linkedAnimal?.tutorNome, ownerNome) || ownerNome;

    const nowIso = new Date().toISOString();
    const savedRecord: Record<string, unknown> = {
      ...sanitized,
      tutorNome: resolvedTutorNome,
      ownerUid: decoded.uid,
      ownerNome,
      ownerEmail,
      updatedAt: nowIso,
      serverAddedAt: idx !== -1 ? workspace.appointments[idx].serverAddedAt ?? nowIso : nowIso,
      modifiedByAdmin: false,
    };

    if (idx !== -1) {
      workspace.appointments[idx] = savedRecord;
    } else {
      workspace.appointments.unshift(savedRecord);
    }
    if (workspace.deletedAppointmentIds && workspace.deletedAppointmentIds[id]) {
      delete workspace.deletedAppointmentIds[id];
    }
    workspace.updatedAt = nowIso;
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    res.json({ appointment: savedRecord });
  });

  app.put('/api/clinic/appointments/:id', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;
    const account = ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const id = String(req.params.id ?? '');
    if (!isValidUidParam(id)) {
      res.status(400).json({ error: 'Identificador da consulta inválido.' });
      return;
    }
    if (SEED_APPOINTMENT_IDS.has(id)) {
      res.status(403).json({ error: 'Sem permissão para alterar esta consulta.' });
      return;
    }

    const rawBody = (req.body ?? {}) as Record<string, unknown>;
    const body: Record<string, unknown> = { ...rawBody, id };
    const ownerNome = resolveUserOwnerName(account, decoded, body.ownerNome);
    const ownerEmail = (decoded.email ?? account?.email ?? '').trim().toLowerCase();
    const sanitized = sanitizeAppointmentPayload(body, {
      uid: decoded.uid,
      nome: ownerNome,
      email: ownerEmail,
    });

    if (!sanitized) {
      res.status(400).json({ error: 'Dados da consulta inválidos.' });
      return;
    }

    const workspace = ensureAdminWorkspaceExists();
    const idx = workspace.appointments.findIndex((c) => c.id === id);
    if (idx !== -1 && workspace.appointments[idx].ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Sem permissão para alterar esta consulta.' });
      return;
    }
    if (idx === -1 && workspace.deletedAppointmentIds?.[id]) {
      res.status(404).json({ error: 'Esta consulta foi removida pelo administrador.' });
      return;
    }
    if (idx !== -1) {
      const currentStatus = String(workspace.appointments[idx].status ?? '');
      if (currentStatus === 'Concluída' || currentStatus === 'Cancelada') {
        res.status(409).json({ error: 'Consultas concluídas ou canceladas não podem ser alteradas.' });
        return;
      }
    }

    const linkedAnimalId = String(sanitized.animalId ?? '');
    if (SEED_ANIMAL_IDS.has(linkedAnimalId)) {
      res.status(403).json({ error: 'Você só pode vincular consultas a animais cadastrados por você.' });
      return;
    }
    const linkedAnimal = workspace.animals.find((a) => a.id === linkedAnimalId);
    if (linkedAnimal && linkedAnimal.ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Você só pode vincular consultas a animais cadastrados por você.' });
      return;
    }
    const resolvedTutorNome =
      pickNonGenericName(sanitized.tutorNome, linkedAnimal?.tutorNome, ownerNome) || ownerNome;

    const nowIso = new Date().toISOString();
    const savedRecord: Record<string, unknown> = {
      ...sanitized,
      tutorNome: resolvedTutorNome,
      ownerUid: decoded.uid,
      ownerNome,
      ownerEmail,
      updatedAt: nowIso,
      serverAddedAt: idx !== -1 ? workspace.appointments[idx].serverAddedAt ?? nowIso : nowIso,
      modifiedByAdmin: false,
    };

    if (idx !== -1) {
      workspace.appointments[idx] = savedRecord;
    } else {
      workspace.appointments.unshift(savedRecord);
    }
    workspace.updatedAt = nowIso;
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    res.json({ appointment: savedRecord });
  });

  app.patch('/api/clinic/appointments/:id', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;
    ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const id = String(req.params.id ?? '');
    if (!isValidUidParam(id)) {
      res.status(400).json({ error: 'Identificador da consulta inválido.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const statusRaw = safeBoundedString(body.status, 30);
    if (!VALID_APPOINTMENT_STATUSES.has(statusRaw)) {
      res.status(400).json({ error: 'Status de consulta inválido.' });
      return;
    }

    const workspace = ensureAdminWorkspaceExists();
    const idx = workspace.appointments.findIndex((c) => c.id === id);
    if (idx === -1) {
      res.json({ ok: true });
      return;
    }
    if (workspace.appointments[idx].ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Sem permissão para atualizar esta consulta.' });
      return;
    }

    const currentStatus = String(workspace.appointments[idx].status ?? '');
    if (currentStatus === 'Concluída' || currentStatus === 'Cancelada') {
      res.status(409).json({ error: 'Consultas concluídas ou canceladas não podem ser alteradas.' });
      return;
    }

    const nowIso = new Date().toISOString();
    workspace.appointments[idx] = {
      ...workspace.appointments[idx],
      status: statusRaw,
      updatedAt: nowIso,
      modifiedByAdmin: false,
    };
    workspace.updatedAt = nowIso;
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    res.json({ appointment: workspace.appointments[idx] });
  });

  app.delete('/api/clinic/appointments/:id', async (req, res) => {
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;
    ensureActiveRegularUser(decoded.uid, res);
    if (res.headersSent) return;

    const id = String(req.params.id ?? '');
    if (!isValidUidParam(id)) {
      res.status(400).json({ error: 'Identificador da consulta inválido.' });
      return;
    }

    const workspace = ensureAdminWorkspaceExists();
    const existing = workspace.appointments.find((c) => c.id === id);
    if (existing && existing.ownerUid !== decoded.uid) {
      res.status(403).json({ error: 'Sem permissão para remover esta consulta.' });
      return;
    }

    if (existing) {
      workspace.appointments = workspace.appointments.filter((c) => c.id !== id);
      workspace.updatedAt = new Date().toISOString();
      writeJsonAtomic(ADMIN_WORKSPACE_PATH, workspace);
    }
    res.json({ deletedId: id });
  });

  /* ------------------------------------------------------------------------ */
  /*                        VITE DEV / PRODUCTION STATIC                      */
  /* ------------------------------------------------------------------------ */

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VetCare server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
