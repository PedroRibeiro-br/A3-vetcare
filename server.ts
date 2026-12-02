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
  cargo: string;
  role: 'user';
  status: 'active' | 'blocked';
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
  accounts: RegisteredAccountRecord[];
}

interface AdminWorkspaceData {
  profile: {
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
  };
  animals: Record<string, unknown>[];
  tutors: Record<string, unknown>[];
  stock: Record<string, unknown>[];
  appointments: Record<string, unknown>[];
  notifications: Record<string, unknown>[];
  updatedAt: string;
}

interface AdminSessionRecord {
  tokenId: string;
  username: 'admin';
  role: 'superadmin';
  createdAt: number;
  expiresAt: number;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.vetcare-data');
const STORE_PATH = path.join(DATA_DIR, 'accounts-store.json');
const ADMIN_WORKSPACE_PATH = path.join(DATA_DIR, 'admin-workspace.json');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as FirebaseConfigFile;

// Initialize Firebase Admin ONLY for ID token verification (requires zero IAM permissions).
const adminApp =
  getApps().length > 0 ? getApp() : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const adminSessions = new Map<string, AdminSessionRecord>();
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function createInitialAdminWorkspace(): AdminWorkspaceData {
  return {
    profile: {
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
    },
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
      version: 2,
      resetEpoch: 1,
      lastResetAt: new Date().toISOString(),
      explicitResetAt: null,
      deletedUids: [],
      adminCredential: null,
      accounts: [],
    };
    writeJsonAtomic(STORE_PATH, initialStore);
    return initialStore;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AccountsStoreFile>;
    return {
      version: 2,
      resetEpoch: typeof parsed.resetEpoch === 'number' ? parsed.resetEpoch : 1,
      lastResetAt:
        typeof parsed.lastResetAt === 'string' ? parsed.lastResetAt : new Date().toISOString(),
      explicitResetAt:
        typeof parsed.explicitResetAt === 'string' ? parsed.explicitResetAt : null,
      deletedUids: Array.isArray(parsed.deletedUids)
        ? parsed.deletedUids.filter((u): u is string => typeof u === 'string')
        : [],
      adminCredential: parsed.adminCredential ?? null,
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
    };
  } catch {
    const fallbackStore: AccountsStoreFile = {
      version: 2,
      resetEpoch: 1,
      lastResetAt: new Date().toISOString(),
      explicitResetAt: null,
      deletedUids: [],
      adminCredential: null,
      accounts: [],
    };
    writeJsonAtomic(STORE_PATH, fallbackStore);
    return fallbackStore;
  }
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
      animals: Array.isArray(parsed.animals) ? parsed.animals : fallback.animals,
      tutors: Array.isArray(parsed.tutors) ? parsed.tutors : fallback.tutors,
      stock: Array.isArray(parsed.stock) ? parsed.stock : fallback.stock,
      appointments: Array.isArray(parsed.appointments)
        ? parsed.appointments
        : fallback.appointments,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : fallback.notifications,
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

function getEnvPasscode(): string {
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

function createAdminSession(): { token: string; session: AdminSessionRecord } {
  const now = Date.now();
  for (const [id, sess] of adminSessions.entries()) {
    if (sess.expiresAt <= now) {
      adminSessions.delete(id);
    }
  }
  const tokenId = crypto.randomBytes(32).toString('hex');
  const session: AdminSessionRecord = {
    tokenId,
    username: 'admin',
    role: 'superadmin',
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

function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Autenticação de super usuário obrigatória.' });
    return;
  }
  const tokenId = verifySignedToken(rawToken);
  if (!tokenId) {
    res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
    return;
  }
  const session = adminSessions.get(tokenId);
  if (!session || session.expiresAt <= Date.now() || session.role !== 'superadmin') {
    if (session && session.expiresAt <= Date.now()) {
      adminSessions.delete(tokenId);
    }
    res.status(403).json({ error: 'Acesso restrito exclusivamente ao administrador.' });
    return;
  }
  next();
}

async function verifyFirebaseCaller(req: Request, res: Response): Promise<DecodedIdToken | null> {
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
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: 'Confirme seu e-mail antes de acessar o painel.' });
      return null;
    }
    return decoded;
  } catch {
    res.status(401).json({ error: 'Sessão Firebase inválida ou expirada. Faça login novamente.' });
    return null;
  }
}

function safeBoundedString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function isValidUidParam(uid: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

ensureStoreExists();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  /* ------------------------------------------------------------------------ */
  /*                         SUPER-USER ADMIN AUTH                            */
  /* ------------------------------------------------------------------------ */

  app.get('/api/admin/status', (_req, res) => {
    const store = ensureStoreExists();
    const envPass = getEnvPasscode();
    res.json({
      configured: Boolean(envPass || store.adminCredential),
      usesEnvPasscode: Boolean(envPass),
      adminLogin: 'admin',
      totalUsers: store.accounts.length,
      lastResetAt: store.lastResetAt,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    if (!checkRateLimit(req, 'admin_bootstrap', 15)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
      return;
    }

    const store = ensureStoreExists();
    if (getEnvPasscode() || store.adminCredential) {
      res.status(409).json({
        error: 'A senha do administrador já foi configurada. Utilize o login administrativo.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const login = typeof body?.login === 'string' ? body.login.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';

    if (login !== 'admin') {
      res.status(400).json({ error: 'O login do super usuário deve ser exatamente "admin".' });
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
    store.adminCredential = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    writeStore(store);

    const { token } = createAdminSession();
    res.status(201).json({
      token,
      admin: {
        username: 'admin',
        nome: 'Administrador VetCare',
        cargo: 'Super Usuário',
        role: 'superadmin',
      },
    });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!checkRateLimit(req, 'admin_login', 20)) {
      res.status(429).json({ error: 'Muitas tentativas de login administrativo. Aguarde alguns minutos.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const login = typeof body?.login === 'string' ? body.login.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (login !== 'admin') {
      res.status(401).json({ error: 'Credenciais administrativas inválidas.' });
      return;
    }
    if (!password) {
      res.status(400).json({ error: 'Informe a senha do administrador.' });
      return;
    }

    const store = ensureStoreExists();
    const envPass = getEnvPasscode();

    if (envPass) {
      if (!verifyConstantTimeString(password, envPass)) {
        res.status(401).json({ error: 'Login ou senha de administrador incorretos.' });
        return;
      }
    } else if (store.adminCredential) {
      if (!verifyScryptHash(password, store.adminCredential.salt, store.adminCredential.hash)) {
        res.status(401).json({ error: 'Login ou senha de administrador incorretos.' });
        return;
      }
    } else {
      res.status(409).json({
        code: 'ADMIN_SETUP_REQUIRED',
        error: 'Defina a senha inicial da conta admin antes de entrar.',
      });
      return;
    }

    const { token } = createAdminSession();
    res.json({
      token,
      admin: {
        username: 'admin',
        nome: 'Administrador VetCare',
        cargo: 'Super Usuário',
        role: 'superadmin',
      },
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
  /*                     SUPER-USER ADMIN CLINIC WORKSPACE                    */
  /* ------------------------------------------------------------------------ */

  app.get('/api/admin/workspace', requireSuperAdmin, (_req, res) => {
    const workspace = ensureAdminWorkspaceExists();
    res.json(workspace);
  });

  app.put(
    '/api/admin/workspace',
    express.json({ limit: '2mb' }),
    requireSuperAdmin,
    (req, res) => {
      const body = req.body as Partial<AdminWorkspaceData>;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Dados de workspace inválidos.' });
        return;
      }
      const current = ensureAdminWorkspaceExists();
      const nextWorkspace: AdminWorkspaceData = {
        profile:
          body.profile && typeof body.profile === 'object' ? body.profile : current.profile,
        animals: Array.isArray(body.animals) ? body.animals.slice(0, 500) : current.animals,
        tutors: Array.isArray(body.tutors) ? body.tutors.slice(0, 500) : current.tutors,
        stock: Array.isArray(body.stock) ? body.stock.slice(0, 500) : current.stock,
        appointments: Array.isArray(body.appointments)
          ? body.appointments.slice(0, 500)
          : current.appointments,
        notifications: Array.isArray(body.notifications)
          ? body.notifications.slice(0, 200)
          : current.notifications,
        updatedAt: new Date().toISOString(),
      };
      writeJsonAtomic(ADMIN_WORKSPACE_PATH, nextWorkspace);
      res.json({ ok: true, updatedAt: nextWorkspace.updatedAt });
    }
  );

  app.post('/api/admin/workspace/reset', requireSuperAdmin, (_req, res) => {
    const reset = createInitialAdminWorkspace();
    writeJsonAtomic(ADMIN_WORKSPACE_PATH, reset);
    res.json(reset);
  });

  /* ------------------------------------------------------------------------ */
  /*                    SUPER-USER ACCOUNT MANAGEMENT ROUTES                  */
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
    const decoded = await verifyFirebaseCaller(req, res);
    if (!decoded) return;

    const uid = decoded.uid;
    const email = (decoded.email ?? '').trim().toLowerCase();
    if (!email || email === 'admin') {
      res.status(400).json({ error: 'E-mail inválido para cadastro de usuário comum.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const nome = safeBoundedString(body?.nome ?? decoded.name, 120);
    const cpf = safeBoundedString(body?.cpf, 20);
    const telefone = safeBoundedString(body?.telefone, 30);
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
    if (existing) {
      existing.email = email;
      existing.nome = nome;
      existing.cpf = cpf;
      existing.telefone = telefone;
      existing.cargo = cargo;
      existing.role = 'user';
      existing.updatedAt = nowIso;
      existing.lastLoginAt = nowIso;
      existing.resetEpoch = store.resetEpoch;
      writeStore(store);
      res.json({ allowed: true, account: existing });
      return;
    }

    const newRecord: RegisteredAccountRecord = {
      uid,
      email,
      nome,
      cpf,
      telefone,
      cargo,
      role: 'user',
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
      resetEpoch: store.resetEpoch,
    };
    store.accounts.push(newRecord);
    writeStore(store);
    res.status(201).json({ allowed: true, account: newRecord });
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
      if (decoded.email) {
        account.email = decoded.email.trim().toLowerCase();
      }
      if (syncProfile) {
        const sNome = safeBoundedString(syncProfile.nome, 120);
        const sCpf = safeBoundedString(syncProfile.cpf, 20);
        const sTel = safeBoundedString(syncProfile.telefone, 30);
        const sCargo = safeBoundedString(syncProfile.cargo, 100);
        if (sNome) account.nome = sNome;
        if (sCpf) account.cpf = sCpf;
        if (sTel) account.telefone = sTel;
        if (sCargo) account.cargo = sCargo;
        account.updatedAt = account.lastLoginAt;
      }
      writeStore(store);
      res.json({ allowed: true, account });
      return;
    }

    // Account not in local JSON store yet: verify if explicitly deleted or explicitly reset by admin.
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

    // No explicit admin deletion or reset affects this account: re-hydrate from Firestore profile seamlessly.
    const sNome = safeBoundedString(syncProfile?.nome ?? decoded.name, 120);
    const sCpf = safeBoundedString(syncProfile?.cpf, 20);
    const sTel = safeBoundedString(syncProfile?.telefone, 30);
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
        cargo: sCargo,
        role: 'user',
        status: 'active',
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
