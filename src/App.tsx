import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AppShell } from './components/AppShell';
import { EmailVerificationView, LoginView, RegisterView } from './components/AuthViews';
import { LandingPage } from './components/LandingPage';
import { AdminContasView } from './components/views/AdminContasView';
import { AnimaisView } from './components/views/AnimaisView';
import { DashboardHome } from './components/views/DashboardHome';
import { DriveView } from './components/views/DriveView';
import { EstoqueView } from './components/views/EstoqueView';
import {
  ConfiguracoesView,
  ConsultasView,
  RelatoriosView,
} from './components/views/SecondaryViews';
import { TutoresView } from './components/views/TutoresView';
import {
  DEFAULT_USER,
  INITIAL_ANIMALS,
  INITIAL_APPOINTMENTS,
  INITIAL_NOTIFICATIONS,
  INITIAL_STOCK,
  INITIAL_TUTORS,
} from './data/mockData';
import {
  AdminWorkspacePayload,
  checkUserAccessInServerDirectory,
  ClinicSyncResponse,
  deleteSharedAnimal,
  deleteSharedAppointment,
  fetchAdminWorkspace,
  logoutAdminAccount,
  registerUserInServerDirectory,
  saveAdminWorkspace,
  syncClinicRecords,
  updateSharedAppointment,
  updateSharedAppointmentStatus,
  upsertSharedAnimal,
  upsertSharedAppointment,
} from './services/adminApiService';
import { auth } from './services/firebase';
import {
  clearPendingRegistrationProfile,
  loadPendingRegistrationProfile,
  reloadAndCheckEmailVerified,
} from './services/firebaseAuthService';
import {
  adjustStockQuantityRecord,
  createAnimalRecord,
  createAppointmentRecord,
  createStockRecord,
  createTutorRecord,
  deleteAnimalRecord,
  deleteAppointmentRecord,
  deleteStockRecord,
  deleteTutorRecord,
  ensureUserProfile,
  getUserProfileWithMeta,
  markAllNotificationsReadRecord,
  markNotificationReadRecord,
  seedInitialWorkspaceIfEmpty,
  subscribeAnimals,
  subscribeAppointments,
  subscribeNotifications,
  subscribeStock,
  subscribeTutors,
  subscribeUserFiles,
  updateAnimalRecord,
  updateAppointmentRecord,
  updateAppointmentStatusRecord,
  updateStockRecord,
  updateTutorRecord,
  updateUserProfile,
  getClientTutorId,
  upsertOwnTutorRecord,
} from './services/firestoreService';
import { signInWithGoogleAccount, signOutGoogleDrive } from './services/googleDriveAuth';
import {
  AdminSessionInfo,
  Animal,
  Appointment,
  AppRoute,
  ClinicNotification,
  DashboardTab,
  StatusConsulta,
  StockItem,
  Tutor,
  UserAccount,
  UserFileRecord,
} from './types';
import {
  validateAddressText,
  validateBirthDate,
  validateDocumentCpf,
  validateHouseNumber,
  validateNomeCompleto,
  validatePhoneBr11,
} from './utils/validation';

const CLIENT_EXCLUDED_ANIMAL_IDS = new Set(['ani-1', 'ani-2']);
const CLIENT_EXCLUDED_APPOINTMENT_IDS = new Set(['con-1']);
const GENERIC_CLINIC_NAMES = new Set([
  'sem tutor vinculado',
  'usuário vetcare',
  'usuario vetcare',
  'tutor',
  'dra. camila nogueira',
  'membro da equipe vetcare',
]);

function isGenericClinicName(value?: string | null): boolean {
  const clean = (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return !clean || GENERIC_CLINIC_NAMES.has(clean);
}

function resolveRegularUserNome(profile?: UserAccount | null, fbUser?: User | null): string {
  if (profile?.nome && !isGenericClinicName(profile.nome)) {
    return profile.nome.trim();
  }
  if (fbUser?.displayName && !isGenericClinicName(fbUser.displayName)) {
    return fbUser.displayName.trim();
  }
  const email = fbUser?.email || profile?.login || '';
  const prefix = email.split('@')[0]?.trim();
  return prefix || 'Cliente VetCare';
}

function isProfileComplete(profile: UserAccount | null): profile is UserAccount {
  if (!profile) return false;
  return (
    validateNomeCompleto(profile.nome).valid &&
    validateDocumentCpf(profile.cpf).valid &&
    validatePhoneBr11(profile.telefone, true).valid &&
    validateBirthDate(profile.dataNascimento, true, 12).valid &&
    validateAddressText(profile.endereco, 'Endereço', true, 3).valid &&
    validateAddressText(profile.bairro, 'Bairro', true, 2).valid &&
    validateHouseNumber(profile.numero, true).valid
  );
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const routeRef = useRef<AppRoute>('landing');
  routeRef.current = route;

  const [activeTab, setActiveTab] = useState<DashboardTab>('inicio');
  const [intendedTab, setIntendedTab] = useState<DashboardTab>('inicio');
  const [authNotice, setAuthNotice] = useState('');

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);
  const adminSessionRef = useRef<AdminSessionInfo | null>(null);
  adminSessionRef.current = adminSession;

  const [pendingGoogleUser, setPendingGoogleUser] = useState<User | null>(null);
  const [hasCompletedProfile, setHasCompletedProfile] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceTrigger, setWorkspaceTrigger] = useState(0);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const pendingProfileOverridesRef = useRef<Partial<Omit<UserAccount, 'id'>> | null>(null);
  const setupInFlightRef = useRef<
    Map<
      string,
      Promise<
        | { status: 'ok'; profile: UserAccount }
        | { status: 'incomplete'; reason?: string }
        | { status: 'blocked'; reason: string }
      >
    >
  >(new Map());

  const isSuperAdmin = Boolean(adminSession && adminSession.role === 'superadmin');
  const isClinicAdmin = Boolean(adminSession && adminSession.role === 'clinic_admin');
  const isAnyAdmin = isSuperAdmin || isClinicAdmin;
  const currentRole = isSuperAdmin ? 'superadmin' : isClinicAdmin ? 'clinic_admin' : 'user';

  const getAllowedTabsForRole = (role: 'superadmin' | 'clinic_admin' | 'user'): DashboardTab[] => {
    if (role === 'superadmin') {
      return [
        'admin-contas',
        'inicio',
        'animais',
        'tutores',
        'estoque',
        'consultas',
        'relatorios',
        'drive',
        'configuracoes',
      ];
    }
    if (role === 'clinic_admin') {
      return [
        'inicio',
        'animais',
        'tutores',
        'estoque',
        'consultas',
        'relatorios',
        'drive',
        'configuracoes',
      ];
    }
    return ['inicio', 'animais', 'consultas', 'configuracoes'];
  };

  const clampTabForRole = (
    tab: DashboardTab,
    role: 'superadmin' | 'clinic_admin' | 'user'
  ): DashboardTab => {
    const allowed = getAllowedTabsForRole(role);
    return allowed.includes(tab) ? tab : 'inicio';
  };

  const [user, setUser] = useState<UserAccount>(DEFAULT_USER);
  const userRef = useRef<UserAccount>(DEFAULT_USER);
  userRef.current = user;

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const stockRef = useRef<StockItem[]>([]);
  stockRef.current = stock;
  const stockWriteQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [cloudFiles, setCloudFiles] = useState<UserFileRecord[]>([]);
  const [notifications, setNotifications] = useState<ClinicNotification[]>([]);

  const firestoreAnimalsRef = useRef<Animal[]>([]);
  const firestoreAppointmentsRef = useRef<Appointment[]>([]);
  const latestClinicSyncRef = useRef<ClinicSyncResponse | null>(null);
  const adminWorkspaceUpdatedAtRef = useRef<string | undefined>(undefined);
  const adminSaveInFlightRef = useRef<number>(0);

  const adminWorkspaceRef = useRef<Omit<AdminWorkspacePayload, 'updatedAt'>>({
    profile: DEFAULT_USER,
    animals: INITIAL_ANIMALS,
    tutors: INITIAL_TUTORS,
    stock: INITIAL_STOCK,
    appointments: INITIAL_APPOINTMENTS,
    notifications: INITIAL_NOTIFICATIONS,
  });

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    const allowed = getAllowedTabsForRole(currentRole);
    if (!allowed.includes(activeTab)) {
      setActiveTab('inicio');
    }
  }, [currentRole, activeTab]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (!fbUser && !adminSessionRef.current) {
        setPendingGoogleUser(null);
        setHasCompletedProfile(false);
        setProfileLoading(false);
        setCloudFiles([]);
        setAnimals([]);
        setTutors([]);
        setStock([]);
        setAppointments([]);
        setNotifications([]);
        setRoute((prev) => (prev === 'app' ? 'login' : prev));
      }
    });
    return () => unsubscribeAuth();
  }, []);

  /**
   * Deduplicated verification & hydration for a verified Firebase user.
   * Ensures concurrent runs from login/register and useEffect share one lock per UID.
   */
  const resolveAndVerifyUserSession = (
    fbUser: User,
    explicitOverrides?: Partial<Omit<UserAccount, 'id'>>
  ) => {
    const key = fbUser.uid;
    const existing = setupInFlightRef.current.get(key);
    if (existing && !explicitOverrides) {
      return existing;
    }

    const task = (async () => {
      const pendingStored = loadPendingRegistrationProfile(fbUser.uid);
      const overrides = explicitOverrides ?? pendingProfileOverridesRef.current ?? pendingStored;
      pendingProfileOverridesRef.current = null;

      let profile: UserAccount | null = null;
      let createdAtIso: string | undefined;
      let updatedAtIso: string | undefined;

      if (overrides) {
        profile = await ensureUserProfile(fbUser, overrides);
        clearPendingRegistrationProfile(fbUser.uid);
        createdAtIso = new Date().toISOString();
        updatedAtIso = createdAtIso;
      } else {
        const meta = await getUserProfileWithMeta(fbUser.uid);
        profile = meta?.profile ?? null;
        createdAtIso = meta?.createdAtIso;
        updatedAtIso = meta?.updatedAtIso;
      }

      if (!isProfileComplete(profile)) {
        return { status: 'incomplete' as const };
      }

      const accessRes = overrides
        ? await registerUserInServerDirectory(fbUser, profile)
        : await checkUserAccessInServerDirectory(fbUser, {
            nome: profile.nome,
            cpf: profile.cpf,
            telefone: profile.telefone,
            dataNascimento: profile.dataNascimento,
            endereco: profile.endereco,
            bairro: profile.bairro,
            numero: profile.numero,
            complemento: profile.complemento,
            cargo: profile.cargo,
            createdAtIso,
            updatedAtIso,
          });

      if (!accessRes.allowed) {
        if (accessRes.code === 'ACCOUNT_RESET_OR_NOT_REGISTERED') {
          return {
            status: 'incomplete' as const,
            reason:
              accessRes.error ||
              'Os cadastros anteriores foram zerados pelo administrador. Conclua seu cadastro para continuar.',
          };
        }
        return {
          status: 'blocked' as const,
          reason: accessRes.error || 'Esta conta foi bloqueada pelo administrador.',
        };
      }

      await seedInitialWorkspaceIfEmpty(fbUser.uid);
      try {
        await upsertOwnTutorRecord(fbUser.uid, profile);
      } catch {
        // Best-effort auto-registration of client as Tutor in Firestore
      }
      return { status: 'ok' as const, profile };
    })();

    setupInFlightRef.current.set(key, task);
    void task.finally(() => {
      if (setupInFlightRef.current.get(key) === task) {
        setupInFlightRef.current.delete(key);
      }
    });

    return task;
  };

  const applyMergedRegularRecords = (
    rawFirestoreAnimals: Animal[],
    rawFirestoreAppts: Appointment[],
    syncRes: ClinicSyncResponse | null,
    currentUid?: string
  ) => {
    const deletedAniSet = new Set(syncRes?.deletedAnimalIds ?? []);
    const deletedApptSet = new Set(syncRes?.deletedAppointmentIds ?? []);
    const belongsToClient = (ownerUid?: string) =>
      Boolean(currentUid) && ownerUid === currentUid;
    const fallbackClientNome = resolveRegularUserNome(userRef.current, auth.currentUser);
    const fallbackTutorId = currentUid ? getClientTutorId(currentUid) : '';

    const normalizeAnimal = (animal: Animal): Animal => ({
      ...animal,
      ownerUid: currentUid ? animal.ownerUid || currentUid : animal.ownerUid,
      ownerNome: !isGenericClinicName(animal.ownerNome) ? animal.ownerNome : fallbackClientNome,
      tutorId: animal.tutorId || fallbackTutorId,
      tutorNome: !isGenericClinicName(animal.tutorNome) ? animal.tutorNome : fallbackClientNome,
    });

    const normalizeAppt = (appt: Appointment): Appointment => ({
      ...appt,
      ownerUid: currentUid ? appt.ownerUid || currentUid : appt.ownerUid,
      ownerNome: !isGenericClinicName(appt.ownerNome) ? appt.ownerNome : fallbackClientNome,
      tutorNome: !isGenericClinicName(appt.tutorNome) ? appt.tutorNome : fallbackClientNome,
    });

    const aniMap = new Map<string, Animal>();
    for (const srv of syncRes?.animals ?? []) {
      if (CLIENT_EXCLUDED_ANIMAL_IDS.has(srv.id) || !belongsToClient(srv.ownerUid)) continue;
      aniMap.set(srv.id, normalizeAnimal(srv));
    }
    for (const fsAni of rawFirestoreAnimals) {
      if (
        CLIENT_EXCLUDED_ANIMAL_IDS.has(fsAni.id) ||
        deletedAniSet.has(fsAni.id) ||
        !belongsToClient(fsAni.ownerUid)
      ) {
        continue;
      }
      if (!aniMap.has(fsAni.id)) {
        aniMap.set(fsAni.id, normalizeAnimal(fsAni));
      }
    }
    setAnimals(Array.from(aniMap.values()));

    const apptMap = new Map<string, Appointment>();
    for (const srv of syncRes?.appointments ?? []) {
      if (CLIENT_EXCLUDED_APPOINTMENT_IDS.has(srv.id) || !belongsToClient(srv.ownerUid)) continue;
      apptMap.set(srv.id, normalizeAppt(srv));
    }
    for (const fsAppt of rawFirestoreAppts) {
      if (
        CLIENT_EXCLUDED_APPOINTMENT_IDS.has(fsAppt.id) ||
        deletedApptSet.has(fsAppt.id) ||
        !belongsToClient(fsAppt.ownerUid)
      ) {
        continue;
      }
      if (!apptMap.has(fsAppt.id)) {
        apptMap.set(fsAppt.id, normalizeAppt(fsAppt));
      }
    }
    setAppointments(Array.from(apptMap.values()));
  };

  // Attach Firestore listeners & clinic sync whenever verified Firebase user session is ready
  useEffect(() => {
    if (isAnyAdmin || !authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setProfileLoading(false);
      return;
    }

    let active = true;
    const unsubs: Array<() => void> = [];
    let pollTimer: number | null = null;
    let onFocusHandler: (() => void) | null = null;

    const runSyncWithServer = async (fbUser: User, ownerNome: string) => {
      const clientNome = !isGenericClinicName(ownerNome)
        ? ownerNome.trim()
        : resolveRegularUserNome(userRef.current, fbUser);
      const clientTutorId = getClientTutorId(fbUser.uid);
      const ownedAnimals = firestoreAnimalsRef.current
        .filter(
          (a) => !CLIENT_EXCLUDED_ANIMAL_IDS.has(a.id) && (!a.ownerUid || a.ownerUid === fbUser.uid)
        )
        .map((a) => ({
          ...a,
          tutorId: a.tutorId || clientTutorId,
          tutorNome: !isGenericClinicName(a.tutorNome) ? a.tutorNome : clientNome,
        }));
      const ownedAppointments = firestoreAppointmentsRef.current
        .filter(
          (c) =>
            !CLIENT_EXCLUDED_APPOINTMENT_IDS.has(c.id) && (!c.ownerUid || c.ownerUid === fbUser.uid)
        )
        .map((c) => ({
          ...c,
          tutorNome: !isGenericClinicName(c.tutorNome) ? c.tutorNome : clientNome,
        }));
      const syncRes = await syncClinicRecords(fbUser, {
        animals: ownedAnimals,
        appointments: ownedAppointments,
        ownerNome: clientNome,
        ownerProfile: !isGenericClinicName(userRef.current.nome)
          ? userRef.current
          : { ...userRef.current, nome: clientNome },
      });
      if (!active || !syncRes) return;
      latestClinicSyncRef.current = syncRes;
      applyMergedRegularRecords(
        firestoreAnimalsRef.current,
        firestoreAppointmentsRef.current,
        syncRes,
        fbUser.uid
      );

      // Clean up Firestore docs explicitly deleted by admin/vetcareadm
      for (const delAniId of syncRes.deletedAnimalIds) {
        if (firestoreAnimalsRef.current.some((a) => a.id === delAniId)) {
          void deleteAnimalRecord(fbUser.uid, delAniId).catch(() => undefined);
        }
      }
      for (const delApptId of syncRes.deletedAppointmentIds) {
        if (firestoreAppointmentsRef.current.some((c) => c.id === delApptId)) {
          void deleteAppointmentRecord(fbUser.uid, delApptId).catch(() => undefined);
        }
      }
    };

    const attachWorkspace = async () => {
      setProfileLoading(true);
      try {
        const result = await resolveAndVerifyUserSession(firebaseUser);
        if (!active) return;

        if (result.status === 'incomplete') {
          setPendingGoogleUser(firebaseUser);
          setHasCompletedProfile(false);
          if (result.reason) {
            setAuthNotice(result.reason);
          }
          if (routeRef.current === 'app') {
            setRoute('register');
          }
          setProfileLoading(false);
          return;
        }

        if (result.status === 'blocked') {
          await signOutGoogleDrive();
          if (!active) return;
          setFirebaseUser(null);
          setPendingGoogleUser(null);
          setHasCompletedProfile(false);
          setAuthNotice(result.reason);
          if (routeRef.current === 'app') {
            setRoute('login');
          }
          setProfileLoading(false);
          return;
        }

        setPendingGoogleUser(null);
        setHasCompletedProfile(true);
        setUser(result.profile);

        unsubs.push(
          subscribeAnimals(firebaseUser.uid, (data) => {
            if (!active) return;
            firestoreAnimalsRef.current = data;
            applyMergedRegularRecords(
              data,
              firestoreAppointmentsRef.current,
              latestClinicSyncRef.current,
              firebaseUser.uid
            );
            void runSyncWithServer(firebaseUser, result.profile.nome);
          })
        );
        unsubs.push(subscribeTutors(firebaseUser.uid, (data) => active && setTutors(data)));
        unsubs.push(subscribeStock(firebaseUser.uid, (data) => active && setStock(data)));
        unsubs.push(
          subscribeAppointments(firebaseUser.uid, (data) => {
            if (!active) return;
            firestoreAppointmentsRef.current = data;
            applyMergedRegularRecords(
              firestoreAnimalsRef.current,
              data,
              latestClinicSyncRef.current,
              firebaseUser.uid
            );
            void runSyncWithServer(firebaseUser, result.profile.nome);
          })
        );
        unsubs.push(subscribeUserFiles(firebaseUser.uid, (data) => active && setCloudFiles(data)));
        unsubs.push(
          subscribeNotifications(firebaseUser.uid, (data) => active && setNotifications(data))
        );

        void runSyncWithServer(firebaseUser, result.profile.nome);
        pollTimer = window.setInterval(() => {
          void runSyncWithServer(firebaseUser, userRef.current.nome);
        }, 6000);
        onFocusHandler = () => {
          void runSyncWithServer(firebaseUser, userRef.current.nome);
        };
        window.addEventListener('focus', onFocusHandler);
      } catch (err) {
        if (active) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      } finally {
        if (active) {
          setProfileLoading(false);
        }
      }
    };

    void attachWorkspace();

    return () => {
      active = false;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (onFocusHandler) window.removeEventListener('focus', onFocusHandler);
      unsubs.forEach((unsub) => unsub());
    };
  }, [authReady, firebaseUser, firebaseUser?.emailVerified, isAnyAdmin, workspaceTrigger]);

  // Live refresh for admin and vetcareadm sessions so new user registrations & user animals/consultas appear immediately
  useEffect(() => {
    if (!isAnyAdmin || !adminSession || route !== 'app') return;
    let active = true;
    const pollAdminWorkspace = async () => {
      if (adminSaveInFlightRef.current > 0) return;
      try {
        const ws = await fetchAdminWorkspace(adminSession.token);
        if (!active || adminSaveInFlightRef.current > 0) return;
        if (ws.updatedAt && ws.updatedAt === adminWorkspaceUpdatedAtRef.current) return;
        adminWorkspaceUpdatedAtRef.current = ws.updatedAt;
        applyAdminWorkspaceState({
          profile: {
            ...ws.profile,
            id: adminSession.username,
            login: adminSession.username,
            nome: ws.profile?.nome || adminSession.nome,
            cargo: ws.profile?.cargo || adminSession.cargo,
          },
          animals: ws.animals ?? [],
          tutors: ws.tutors ?? [],
          stock: ws.stock ?? [],
          appointments: ws.appointments ?? [],
          notifications: ws.notifications ?? [],
        });
      } catch {
        // Ignore transient poll errors
      }
    };

    const timer = window.setInterval(() => {
      void pollAdminWorkspace();
    }, 5000);
    const onFocus = () => {
      void pollAdminWorkspace();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [isAnyAdmin, adminSession, route]);

  const runFirestoreAction = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const applyAdminWorkspaceState = (workspace: Omit<AdminWorkspacePayload, 'updatedAt'>) => {
    adminWorkspaceRef.current = workspace;
    setUser(workspace.profile);
    setAnimals(workspace.animals);
    setTutors(workspace.tutors);
    setStock(workspace.stock);
    setAppointments(workspace.appointments);
    setNotifications(workspace.notifications);
  };

  const persistAdminWorkspace = async (
    patch: Partial<Omit<AdminWorkspacePayload, 'updatedAt'>>
  ) => {
    const current = adminWorkspaceRef.current;
    const nextWorkspace: Omit<AdminWorkspacePayload, 'updatedAt'> = {
      profile: patch.profile ?? current.profile,
      animals: patch.animals ?? current.animals,
      tutors: patch.tutors ?? current.tutors,
      stock: patch.stock ?? current.stock,
      appointments: patch.appointments ?? current.appointments,
      notifications: patch.notifications ?? current.notifications,
    };
    applyAdminWorkspaceState(nextWorkspace);

    const token = adminSessionRef.current?.token;
    if (!token) return;
    adminSaveInFlightRef.current += 1;
    try {
      const saved = await saveAdminWorkspace(
        token,
        nextWorkspace,
        adminWorkspaceUpdatedAtRef.current
      );
      if (saved.updatedAt) {
        adminWorkspaceUpdatedAtRef.current = saved.updatedAt;
      }
      if (saved.animals || saved.appointments) {
        applyAdminWorkspaceState({
          ...nextWorkspace,
          animals: saved.animals ?? nextWorkspace.animals,
          appointments: saved.appointments ?? nextWorkspace.appointments,
        });
      }
    } finally {
      adminSaveInFlightRef.current = Math.max(0, adminSaveInFlightRef.current - 1);
    }
  };

  // Multi-role Admin Auth handler (admin + vetcareadm)
  const handleAdminAuthSuccess = async (session: AdminSessionInfo) => {
    await signOutGoogleDrive();
    setFirebaseUser(null);
    setPendingGoogleUser(null);
    setHasCompletedProfile(false);
    setCloudFiles([]);
    firestoreAnimalsRef.current = [];
    firestoreAppointmentsRef.current = [];
    latestClinicSyncRef.current = null;
    setAdminSession(session);
    adminSessionRef.current = session;
    setAuthNotice('');

    try {
      const workspace = await fetchAdminWorkspace(session.token);
      adminWorkspaceUpdatedAtRef.current = workspace.updatedAt;
      applyAdminWorkspaceState({
        profile: {
          ...workspace.profile,
          id: session.username,
          login: session.username,
          nome: workspace.profile?.nome || session.nome,
          cargo: workspace.profile?.cargo || session.cargo,
        },
        animals: workspace.animals ?? [],
        tutors: workspace.tutors ?? [],
        stock: workspace.stock ?? [],
        appointments: workspace.appointments ?? [],
        notifications: workspace.notifications ?? [],
      });
    } catch {
      adminWorkspaceUpdatedAtRef.current = undefined;
      applyAdminWorkspaceState({
        profile: {
          ...DEFAULT_USER,
          id: session.username,
          login: session.username,
          nome: session.nome,
          cargo: session.cargo,
        },
        animals: INITIAL_ANIMALS,
        tutors: INITIAL_TUTORS,
        stock: INITIAL_STOCK,
        appointments: INITIAL_APPOINTMENTS,
        notifications: INITIAL_NOTIFICATIONS,
      });
    }

    const defaultTab: DashboardTab = session.role === 'superadmin' ? 'admin-contas' : 'inicio';
    setActiveTab(defaultTab);
    setIntendedTab(defaultTab);
    setRoute('app');
  };

  // Firebase Auth handlers
  const handleFirebaseAuthSuccess = async (fbUser: User) => {
    try {
      if (adminSessionRef.current?.token) {
        void logoutAdminAccount(adminSessionRef.current.token);
        setAdminSession(null);
        adminSessionRef.current = null;
      }
      firestoreAnimalsRef.current = [];
      firestoreAppointmentsRef.current = [];
      latestClinicSyncRef.current = null;
      adminWorkspaceUpdatedAtRef.current = undefined;
      setAnimals([]);
      setTutors([]);
      setStock([]);
      setAppointments([]);
      setNotifications([]);
      setFirebaseUser(fbUser);
      setAuthNotice('');

      if (!fbUser.emailVerified) {
        setPendingGoogleUser(null);
        setHasCompletedProfile(false);
        setRoute('app');
        return;
      }

      const result = await resolveAndVerifyUserSession(fbUser);

      if (result.status === 'incomplete') {
        setPendingGoogleUser(fbUser);
        setHasCompletedProfile(false);
        if (result.reason) {
          setAuthNotice(result.reason);
        }
        setRoute('register');
        return;
      }

      if (result.status === 'blocked') {
        await signOutGoogleDrive();
        setFirebaseUser(null);
        setPendingGoogleUser(null);
        setHasCompletedProfile(false);
        setAuthNotice(result.reason);
        setRoute('login');
        return;
      }

      setPendingGoogleUser(null);
      setHasCompletedProfile(true);
      setUser(result.profile);
      const safeTarget = clampTabForRole(intendedTab, 'user');
      setActiveTab(safeTarget);
      setIntendedTab('inicio');
      setWorkspaceTrigger((n) => n + 1);
      setRoute('app');
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleCheckEmailVerified = async () => {
    const current = auth.currentUser ?? firebaseUser;
    if (!current) {
      throw new Error('Sessão expirada. Faça login novamente.');
    }
    const verified = await reloadAndCheckEmailVerified(current);
    if (!verified) {
      throw new Error(
        'Seu e-mail ainda não foi confirmado. Clique no link enviado para sua caixa de entrada e tente novamente.'
      );
    }
    await handleFirebaseAuthSuccess(current);
  };

  const handleFirebaseRegisterSuccess = async (
    fbUser: User,
    profileData: Partial<Omit<UserAccount, 'id'>>
  ) => {
    try {
      if (adminSessionRef.current?.token) {
        void logoutAdminAccount(adminSessionRef.current.token);
        setAdminSession(null);
        adminSessionRef.current = null;
      }
      firestoreAnimalsRef.current = [];
      firestoreAppointmentsRef.current = [];
      latestClinicSyncRef.current = null;
      adminWorkspaceUpdatedAtRef.current = undefined;
      setAnimals([]);
      setTutors([]);
      setStock([]);
      setAppointments([]);
      setNotifications([]);

      const result = await resolveAndVerifyUserSession(fbUser, profileData);

      if (result.status === 'blocked') {
        await signOutGoogleDrive();
        setFirebaseUser(null);
        setPendingGoogleUser(null);
        setHasCompletedProfile(false);
        setAuthNotice(result.reason);
        setRoute('login');
        return;
      }

      if (result.status === 'incomplete') {
        setPendingGoogleUser(fbUser);
        setHasCompletedProfile(false);
        setAuthNotice(
          result.reason || 'Verifique os campos obrigatórios e conclua seu cadastro.'
        );
        setRoute('register');
        return;
      }

      setPendingGoogleUser(null);
      setHasCompletedProfile(true);
      setFirebaseUser(fbUser);
      setUser(result.profile);
      setAuthNotice('');
      const safeTarget = clampTabForRole(intendedTab, 'user');
      setActiveTab(safeTarget);
      setIntendedTab('inicio');
      setWorkspaceTrigger((n) => n + 1);
      setRoute('app');
    } catch (err) {
      pendingProfileOverridesRef.current = null;
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleRequestPanelAccess = (targetTab: DashboardTab = 'inicio') => {
    if (isAnyAdmin && adminSession) {
      setAuthNotice('');
      const fallback = isSuperAdmin && targetTab === 'inicio' ? 'admin-contas' : targetTab;
      setActiveTab(clampTabForRole(fallback, currentRole));
      setRoute('app');
      return;
    }

    const safeTarget = clampTabForRole(targetTab, 'user');

    if (
      authReady &&
      firebaseUser &&
      firebaseUser.emailVerified &&
      hasCompletedProfile &&
      !pendingGoogleUser
    ) {
      setAuthNotice('');
      setActiveTab(safeTarget);
      setRoute('app');
      return;
    }

    setIntendedTab(safeTarget);

    if (firebaseUser && !firebaseUser.emailVerified) {
      setAuthNotice('Confirme seu e-mail para acessar o painel da clínica.');
      setRoute('app');
      return;
    }

    if (firebaseUser && pendingGoogleUser) {
      setAuthNotice('');
      setRoute('register');
      return;
    }

    setAuthNotice('Faça login ou cadastre sua conta para acessar o painel da clínica.');
    setRoute('login');
  };

  const handleLeaveRegisterForLogin = async () => {
    if (pendingGoogleUser || (firebaseUser && !hasCompletedProfile)) {
      await signOutGoogleDrive();
      setFirebaseUser(null);
      setPendingGoogleUser(null);
      setHasCompletedProfile(false);
    }
    setAuthNotice('');
    setRoute('login');
  };

  const handleLeaveRegisterForLanding = async () => {
    setAuthNotice('');
    setRoute('landing');
  };

  const handleLogout = async () => {
    if (adminSession?.token) {
      void logoutAdminAccount(adminSession.token);
      setAdminSession(null);
      adminSessionRef.current = null;
    }
    await signOutGoogleDrive();
    setFirebaseUser(null);
    setPendingGoogleUser(null);
    setHasCompletedProfile(false);
    setAuthNotice('');
    setActiveTab('inicio');
    setIntendedTab('inicio');
    firestoreAnimalsRef.current = [];
    firestoreAppointmentsRef.current = [];
    latestClinicSyncRef.current = null;
    adminWorkspaceUpdatedAtRef.current = undefined;
    setCloudFiles([]);
    setUser(DEFAULT_USER);
    setAnimals([]);
    setTutors([]);
    setStock([]);
    setAppointments([]);
    setNotifications([]);
    setRoute('login');
  };

  const handleUpdateUser = async (updatedUser: UserAccount) => {
    if (isAnyAdmin && adminSession) {
      await persistAdminWorkspace({ profile: updatedUser });
      return;
    }
    if (firebaseUser) {
      await updateUserProfile(firebaseUser.uid, updatedUser);
      userRef.current = updatedUser;
      setUser(updatedUser);
      void upsertOwnTutorRecord(firebaseUser.uid, updatedUser).catch(() => undefined);
      void registerUserInServerDirectory(firebaseUser, updatedUser);
      void syncClinicRecords(firebaseUser, {
        animals: firestoreAnimalsRef.current.filter(
          (a) => !CLIENT_EXCLUDED_ANIMAL_IDS.has(a.id) && (!a.ownerUid || a.ownerUid === firebaseUser.uid)
        ),
        appointments: firestoreAppointmentsRef.current.filter(
          (c) =>
            !CLIENT_EXCLUDED_APPOINTMENT_IDS.has(c.id) &&
            (!c.ownerUid || c.ownerUid === firebaseUser.uid)
        ),
        ownerNome: resolveRegularUserNome(updatedUser, firebaseUser),
        ownerProfile: updatedUser,
      });
      return;
    }
    setUser(updatedUser);
  };

  const handleConnectGoogleFromSettings = async () => {
    const fbUser = await signInWithGoogleAccount();
    await handleFirebaseAuthSuccess(fbUser);
  };

  // Animal handlers
  const handleAddAnimal = async (animal: Omit<Animal, 'id'>) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          animals: [{ id: `ani-${Date.now()}`, ...animal }, ...adminWorkspaceRef.current.animals],
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(async () => {
        const clientNome = resolveRegularUserNome(userRef.current, firebaseUser);
        const clientTutorId = getClientTutorId(firebaseUser.uid);
        void upsertOwnTutorRecord(firebaseUser.uid, {
          ...userRef.current,
          nome: clientNome,
        }).catch(() => undefined);

        const enriched: Omit<Animal, 'id'> = {
          ...animal,
          tutorId: clientTutorId,
          tutorNome: clientNome,
          ownerUid: firebaseUser.uid,
          ownerNome: clientNome,
          ownerEmail: firebaseUser.email ?? userRef.current.login,
        };
        const createdId = await createAnimalRecord(firebaseUser.uid, enriched);
        const createdAnimal: Animal = { id: createdId, ...enriched };
        const synced = await upsertSharedAnimal(
          firebaseUser,
          createdAnimal,
          clientNome,
          { ...userRef.current, nome: clientNome }
        );
        if (synced && latestClinicSyncRef.current) {
          latestClinicSyncRef.current = {
            ...latestClinicSyncRef.current,
            animals: [
              synced,
              ...latestClinicSyncRef.current.animals.filter((a) => a.id !== synced.id),
            ],
          };
          applyMergedRegularRecords(
            firestoreAnimalsRef.current,
            firestoreAppointmentsRef.current,
            latestClinicSyncRef.current,
            firebaseUser.uid
          );
        }
      });
      return;
    }
    setAnimals((prev) => [{ id: `ani-${Date.now()}`, ...animal }, ...prev]);
  };

  const handleUpdateAnimal = async (updated: Animal) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          animals: adminWorkspaceRef.current.animals.map((a) => (a.id === updated.id ? updated : a)),
        })
      );
      return;
    }
    if (firebaseUser) {
      const existingTarget = animals.find((a) => a.id === updated.id);
      if (
        CLIENT_EXCLUDED_ANIMAL_IDS.has(updated.id) ||
        !existingTarget ||
        existingTarget.ownerUid !== firebaseUser.uid ||
        (updated.ownerUid && updated.ownerUid !== firebaseUser.uid)
      ) {
        throw new Error('Você só pode editar animais cadastrados por você.');
      }
      await runFirestoreAction(async () => {
        const clientNome = resolveRegularUserNome(userRef.current, firebaseUser);
        const clientTutorId = getClientTutorId(firebaseUser.uid);
        void upsertOwnTutorRecord(firebaseUser.uid, {
          ...userRef.current,
          nome: clientNome,
        }).catch(() => undefined);

        const resolvedTutorNome = !isGenericClinicName(updated.tutorNome)
          ? updated.tutorNome
          : clientNome;
        const enriched: Animal = {
          ...updated,
          tutorId: updated.tutorId || clientTutorId,
          tutorNome: resolvedTutorNome,
          ownerUid: firebaseUser.uid,
          ownerNome: clientNome,
          ownerEmail: firebaseUser.email || userRef.current.login,
        };
        await updateAnimalRecord(firebaseUser.uid, enriched);
        const synced = await upsertSharedAnimal(
          firebaseUser,
          enriched,
          clientNome,
          { ...userRef.current, nome: clientNome }
        );
        if (synced && latestClinicSyncRef.current) {
          latestClinicSyncRef.current = {
            ...latestClinicSyncRef.current,
            animals: latestClinicSyncRef.current.animals.map((a) =>
              a.id === synced.id ? synced : a
            ),
          };
          applyMergedRegularRecords(
            firestoreAnimalsRef.current,
            firestoreAppointmentsRef.current,
            latestClinicSyncRef.current,
            firebaseUser.uid
          );
        }
      });
      return;
    }
    setAnimals((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };

  const handleDeleteAnimal = async (id: string) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          animals: adminWorkspaceRef.current.animals.filter((a) => a.id !== id),
        })
      );
      return;
    }
    if (firebaseUser) {
      const target = animals.find((a) => a.id === id);
      if (
        CLIENT_EXCLUDED_ANIMAL_IDS.has(id) ||
        !target ||
        target.ownerUid !== firebaseUser.uid
      ) {
        return;
      }
      await runFirestoreAction(async () => {
        await deleteAnimalRecord(firebaseUser.uid, id);
        await deleteSharedAnimal(firebaseUser, id);
        if (latestClinicSyncRef.current) {
          latestClinicSyncRef.current = {
            ...latestClinicSyncRef.current,
            animals: latestClinicSyncRef.current.animals.filter((a) => a.id !== id),
          };
          applyMergedRegularRecords(
            firestoreAnimalsRef.current,
            firestoreAppointmentsRef.current,
            latestClinicSyncRef.current,
            firebaseUser.uid
          );
        }
      });
      return;
    }
    setAnimals((prev) => prev.filter((a) => a.id !== id));
  };

  // Tutor handlers
  const handleAddTutor = async (tutor: Omit<Tutor, 'id'>) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          tutors: [{ id: `tut-${Date.now()}`, ...tutor }, ...adminWorkspaceRef.current.tutors],
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => createTutorRecord(firebaseUser.uid, tutor));
      return;
    }
    setTutors((prev) => [{ id: `tut-${Date.now()}`, ...tutor }, ...prev]);
  };

  const handleUpdateTutor = async (updated: Tutor) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          tutors: adminWorkspaceRef.current.tutors.map((t) => (t.id === updated.id ? updated : t)),
          animals: adminWorkspaceRef.current.animals.map((a) =>
            a.tutorId === updated.id ? { ...a, tutorNome: updated.nome } : a
          ),
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => updateTutorRecord(firebaseUser.uid, updated));
      return;
    }
    setTutors((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setAnimals((prev) =>
      prev.map((a) => (a.tutorId === updated.id ? { ...a, tutorNome: updated.nome } : a))
    );
  };

  const handleDeleteTutor = async (id: string) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          tutors: adminWorkspaceRef.current.tutors.filter((t) => t.id !== id),
          animals: adminWorkspaceRef.current.animals.map((a) =>
            a.tutorId === id ? { ...a, tutorId: '', tutorNome: 'Sem tutor vinculado' } : a
          ),
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => deleteTutorRecord(firebaseUser.uid, id));
      return;
    }
    setTutors((prev) => prev.filter((t) => t.id !== id));
    setAnimals((prev) =>
      prev.map((a) => (a.tutorId === id ? { ...a, tutorId: '', tutorNome: 'Sem tutor vinculado' } : a))
    );
  };

  // Stock handlers
  const handleAddStockItem = async (item: Omit<StockItem, 'id'>) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          stock: [{ id: `est-${Date.now()}`, ...item }, ...adminWorkspaceRef.current.stock],
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => createStockRecord(firebaseUser.uid, item));
      return;
    }
    setStock((prev) => [{ id: `est-${Date.now()}`, ...item }, ...prev]);
  };

  const handleUpdateStockItem = async (updated: StockItem) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          stock: adminWorkspaceRef.current.stock.map((s) => (s.id === updated.id ? updated : s)),
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => updateStockRecord(firebaseUser.uid, updated));
      return;
    }
    setStock((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleDeleteStockItem = async (id: string) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          stock: adminWorkspaceRef.current.stock.filter((s) => s.id !== id),
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => deleteStockRecord(firebaseUser.uid, id));
      return;
    }
    setStock((prev) => prev.filter((s) => s.id !== id));
  };

  const handleAdjustQuantity = (id: string, delta: number) => {
    if (delta === 0) return;

    if (isAnyAdmin) {
      const nextStock = adminWorkspaceRef.current.stock.map((s) =>
        s.id === id ? { ...s, quantidade: Math.max(0, s.quantidade + delta) } : s
      );
      void runFirestoreAction(() => persistAdminWorkspace({ stock: nextStock }));
      return;
    }

    if (firebaseUser) {
      const target = stockRef.current.find((s) => s.id === id);
      if (!target) return;
      const nextQty = Math.max(0, target.quantidade + delta);
      const nextStock = stockRef.current.map((s) =>
        s.id === id ? { ...s, quantidade: nextQty } : s
      );
      stockRef.current = nextStock;
      setStock(nextStock);

      const uid = firebaseUser.uid;
      const previousWrite = stockWriteQueueRef.current.get(id) ?? Promise.resolve();
      const queuedWrite = previousWrite
        .catch(() => undefined)
        .then(() => runFirestoreAction(() => adjustStockQuantityRecord(uid, id, nextQty)));
      stockWriteQueueRef.current.set(id, queuedWrite);
      void queuedWrite.finally(() => {
        if (stockWriteQueueRef.current.get(id) === queuedWrite) {
          stockWriteQueueRef.current.delete(id);
        }
      });
      return;
    }

    setStock((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, quantidade: Math.max(0, s.quantidade + delta) } : s
      )
    );
  };

  // Appointment handlers
  const handleAddAppointment = async (item: Omit<Appointment, 'id'>) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          appointments: [
            { id: `con-${Date.now()}`, ...item },
            ...adminWorkspaceRef.current.appointments,
          ],
        })
      );
      return;
    }
    if (firebaseUser) {
      const ownAnimal = animals.find(
        (a) =>
          a.id === item.animalId &&
          !CLIENT_EXCLUDED_ANIMAL_IDS.has(a.id) &&
          a.ownerUid === firebaseUser.uid
      );
      if (!ownAnimal) {
        throw new Error('Você só pode agendar consultas para animais cadastrados por você.');
      }
      await runFirestoreAction(async () => {
        const clientNome = resolveRegularUserNome(userRef.current, firebaseUser);
        const enriched: Omit<Appointment, 'id'> = {
          ...item,
          tutorNome: !isGenericClinicName(ownAnimal.tutorNome)
            ? ownAnimal.tutorNome
            : !isGenericClinicName(item.tutorNome)
            ? item.tutorNome
            : clientNome,
          ownerUid: firebaseUser.uid,
          ownerNome: clientNome,
          ownerEmail: firebaseUser.email ?? userRef.current.login,
        };
        const createdId = await createAppointmentRecord(firebaseUser.uid, enriched);
        const createdAppt: Appointment = { id: createdId, ...enriched };
        const synced = await upsertSharedAppointment(
          firebaseUser,
          createdAppt,
          clientNome
        );
        if (synced && latestClinicSyncRef.current) {
          latestClinicSyncRef.current = {
            ...latestClinicSyncRef.current,
            appointments: [
              synced,
              ...latestClinicSyncRef.current.appointments.filter((c) => c.id !== synced.id),
            ],
          };
          applyMergedRegularRecords(
            firestoreAnimalsRef.current,
            firestoreAppointmentsRef.current,
            latestClinicSyncRef.current,
            firebaseUser.uid
          );
        }
      });
      return;
    }
    setAppointments((prev) => [{ id: `con-${Date.now()}`, ...item }, ...prev]);
  };

  const handleUpdateAppointment = async (updated: Appointment) => {
    if (isAnyAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          appointments: adminWorkspaceRef.current.appointments.map((c) =>
            c.id === updated.id ? updated : c
          ),
        })
      );
      return;
    }
    if (firebaseUser) {
      const existingTarget = appointments.find((c) => c.id === updated.id);
      const ownAnimal = animals.find(
        (a) =>
          a.id === updated.animalId &&
          !CLIENT_EXCLUDED_ANIMAL_IDS.has(a.id) &&
          a.ownerUid === firebaseUser.uid
      );
      if (
        CLIENT_EXCLUDED_APPOINTMENT_IDS.has(updated.id) ||
        !existingTarget ||
        existingTarget.ownerUid !== firebaseUser.uid ||
        (updated.ownerUid && updated.ownerUid !== firebaseUser.uid)
      ) {
        throw new Error('Você só pode editar consultas agendadas por você.');
      }
      if (!ownAnimal) {
        throw new Error('Você só pode vincular consultas a animais cadastrados por você.');
      }
      await runFirestoreAction(async () => {
        const clientNome = resolveRegularUserNome(userRef.current, firebaseUser);
        const enriched: Appointment = {
          ...updated,
          tutorNome: !isGenericClinicName(ownAnimal.tutorNome)
            ? ownAnimal.tutorNome
            : !isGenericClinicName(updated.tutorNome)
            ? updated.tutorNome
            : clientNome,
          ownerUid: firebaseUser.uid,
          ownerNome: clientNome,
          ownerEmail: firebaseUser.email || userRef.current.login,
        };
        await updateAppointmentRecord(firebaseUser.uid, enriched);
        const synced = await updateSharedAppointment(firebaseUser, enriched, clientNome);
        if (synced && latestClinicSyncRef.current) {
          latestClinicSyncRef.current = {
            ...latestClinicSyncRef.current,
            appointments: latestClinicSyncRef.current.appointments.map((c) =>
              c.id === synced.id ? synced : c
            ),
          };
          applyMergedRegularRecords(
            firestoreAnimalsRef.current,
            firestoreAppointmentsRef.current,
            latestClinicSyncRef.current,
            firebaseUser.uid
          );
        }
      });
    }
  };

  const handleUpdateAppointmentStatus = (id: string, status: StatusConsulta) => {
    if (isAnyAdmin) {
      void runFirestoreAction(() =>
        persistAdminWorkspace({
          appointments: adminWorkspaceRef.current.appointments.map((c) =>
            c.id === id ? { ...c, status } : c
          ),
        })
      );
      return;
    }
    if (firebaseUser) {
      const target = appointments.find((c) => c.id === id);
      if (
        CLIENT_EXCLUDED_APPOINTMENT_IDS.has(id) ||
        !target ||
        target.ownerUid !== firebaseUser.uid
      ) {
        return;
      }
      void runFirestoreAction(async () => {
        await updateAppointmentStatusRecord(firebaseUser.uid, id, status);
        await updateSharedAppointmentStatus(firebaseUser, id, status);
        if (latestClinicSyncRef.current) {
          latestClinicSyncRef.current = {
            ...latestClinicSyncRef.current,
            appointments: latestClinicSyncRef.current.appointments.map((c) =>
              c.id === id ? { ...c, status } : c
            ),
          };
          applyMergedRegularRecords(
            firestoreAnimalsRef.current,
            firestoreAppointmentsRef.current,
            latestClinicSyncRef.current,
            firebaseUser.uid
          );
        }
      });
      return;
    }
    setAppointments((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
  };

  const handleDeleteAppointment = (id: string) => {
    if (isAnyAdmin) {
      void runFirestoreAction(() =>
        persistAdminWorkspace({
          appointments: adminWorkspaceRef.current.appointments.filter((c) => c.id !== id),
        })
      );
      return;
    }
    if (firebaseUser) {
      const target = appointments.find((c) => c.id === id);
      if (
        CLIENT_EXCLUDED_APPOINTMENT_IDS.has(id) ||
        !target ||
        target.ownerUid !== firebaseUser.uid
      ) {
        return;
      }
      void runFirestoreAction(async () => {
        await deleteAppointmentRecord(firebaseUser.uid, id);
        await deleteSharedAppointment(firebaseUser, id);
        if (latestClinicSyncRef.current) {
          latestClinicSyncRef.current = {
            ...latestClinicSyncRef.current,
            appointments: latestClinicSyncRef.current.appointments.filter((c) => c.id !== id),
          };
          applyMergedRegularRecords(
            firestoreAnimalsRef.current,
            firestoreAppointmentsRef.current,
            latestClinicSyncRef.current,
            firebaseUser.uid
          );
        }
      });
      return;
    }
    setAppointments((prev) => prev.filter((c) => c.id !== id));
  };

  // Notifications
  const handleMarkAllRead = () => {
    if (isAnyAdmin) {
      void runFirestoreAction(() =>
        persistAdminWorkspace({
          notifications: adminWorkspaceRef.current.notifications.map((n) => ({ ...n, lida: true })),
        })
      );
      return;
    }
    if (firebaseUser) {
      void runFirestoreAction(() => markAllNotificationsReadRecord(firebaseUser.uid));
      return;
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, lida: true })));
  };

  const handleClickNotification = (notif: ClinicNotification) => {
    if (isAnyAdmin) {
      void runFirestoreAction(() =>
        persistAdminWorkspace({
          notifications: adminWorkspaceRef.current.notifications.map((n) =>
            n.id === notif.id ? { ...n, lida: true } : n
          ),
        })
      );
    } else if (firebaseUser && !notif.lida) {
      void runFirestoreAction(() => markNotificationReadRecord(firebaseUser.uid, notif.id));
    } else {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, lida: true } : n))
      );
    }
    setActiveTab(clampTabForRole(notif.targetTab, currentRole));
  };

  const hasValidRegularSession =
    authReady &&
    Boolean(firebaseUser) &&
    Boolean(firebaseUser?.emailVerified) &&
    hasCompletedProfile &&
    !pendingGoogleUser;

  const hasValidAppSession = isAnyAdmin || hasValidRegularSession;

  if (route === 'landing') {
    return (
      <LandingPage
        onGoToLogin={() => {
          setAuthNotice('');
          setRoute('login');
        }}
        onGoToRegister={() => {
          setAuthNotice('');
          setRoute('register');
        }}
        onEnterPanel={handleRequestPanelAccess}
      />
    );
  }

  if (route === 'login') {
    return (
      <LoginView
        onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
        onAdminAuthSuccess={handleAdminAuthSuccess}
        notice={authNotice || undefined}
        authenticatedEmail={
          isSuperAdmin
            ? 'admin (Super Usuário)'
            : isClinicAdmin
            ? 'vetcareadm (Admin Clínica)'
            : hasValidRegularSession
            ? firebaseUser?.email || firebaseUser?.displayName || null
            : null
        }
        onContinueSession={() => {
          setAuthNotice('');
          if (isSuperAdmin) {
            setActiveTab('admin-contas');
          } else {
            setActiveTab(clampTabForRole(intendedTab, currentRole));
          }
          setIntendedTab('inicio');
          setRoute('app');
        }}
        onGoToRegister={() => {
          setAuthNotice('');
          setRoute('register');
        }}
        onBackToLanding={() => {
          setAuthNotice('');
          setRoute('landing');
        }}
      />
    );
  }

  if (route === 'register') {
    return (
      <RegisterView
        pendingGoogleUser={pendingGoogleUser}
        notice={authNotice || undefined}
        onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
        onFirebaseRegisterSuccess={handleFirebaseRegisterSuccess}
        onGoToLogin={handleLeaveRegisterForLogin}
        onBackToLanding={handleLeaveRegisterForLanding}
      />
    );
  }

  if (!isAnyAdmin && firebaseUser && !firebaseUser.emailVerified) {
    return (
      <EmailVerificationView
        firebaseUser={firebaseUser}
        onVerified={handleCheckEmailVerified}
        onSignOut={handleLogout}
        onBackToLanding={() => {
          setAuthNotice('');
          setRoute('landing');
        }}
      />
    );
  }

  if (!isAnyAdmin && authReady && firebaseUser && pendingGoogleUser) {
    return (
      <RegisterView
        pendingGoogleUser={pendingGoogleUser}
        notice={authNotice || undefined}
        onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
        onFirebaseRegisterSuccess={handleFirebaseRegisterSuccess}
        onGoToLogin={handleLeaveRegisterForLogin}
        onBackToLanding={handleLeaveRegisterForLanding}
      />
    );
  }

  if (
    route === 'app' &&
    !isAnyAdmin &&
    (!authReady || (firebaseUser && profileLoading && !hasCompletedProfile))
  ) {
    return (
      <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-8 py-7 text-center space-y-2 shadow-sm">
          <div className="w-8 h-8 mx-auto rounded-full border-2 border-[#347B55] border-t-transparent animate-spin" />
          <p className="font-display text-base font-semibold text-slate-900">
            Verificando sua conta VetCare...
          </p>
          <p className="text-xs text-slate-500">
            Validando autenticação e carregamento seguro no Firestore.
          </p>
        </div>
      </div>
    );
  }

  if (!hasValidAppSession) {
    return (
      <LoginView
        onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
        onAdminAuthSuccess={handleAdminAuthSuccess}
        notice={
          authNotice ||
          (route === 'app'
            ? 'É obrigatório fazer login ou cadastrar uma conta para acessar o painel.'
            : undefined)
        }
        authenticatedEmail={null}
        onGoToRegister={() => {
          setAuthNotice('');
          setRoute('register');
        }}
        onBackToLanding={() => {
          setAuthNotice('');
          setRoute('landing');
        }}
      />
    );
  }

  const handleSelectTab = (tab: DashboardTab) => {
    setActiveTab(clampTabForRole(tab, currentRole));
  };

  const safeActiveTab = clampTabForRole(activeTab, currentRole);
  const clientUid = !isAnyAdmin ? firebaseUser?.uid : undefined;
  const scopedAnimals = isAnyAdmin
    ? animals
    : clientUid
    ? animals.filter((a) => !CLIENT_EXCLUDED_ANIMAL_IDS.has(a.id) && a.ownerUid === clientUid)
    : [];
  const scopedAppointments = isAnyAdmin
    ? appointments
    : clientUid
    ? appointments.filter(
        (c) => !CLIENT_EXCLUDED_APPOINTMENT_IDS.has(c.id) && c.ownerUid === clientUid
      )
    : [];

  return (
    <AppShell
      activeTab={safeActiveTab}
      onSelectTab={handleSelectTab}
      onLogout={() => void handleLogout()}
      user={user}
      userRole={currentRole}
      notifications={notifications}
      onMarkAllRead={handleMarkAllRead}
      onClickNotification={handleClickNotification}
    >
      {safeActiveTab === 'admin-contas' && isSuperAdmin && adminSession && (
        <AdminContasView
          adminSession={adminSession}
          onAdminSessionExpired={() => {
            setAdminSession(null);
            adminSessionRef.current = null;
            setUser(DEFAULT_USER);
            setAuthNotice('Sessão administrativa expirada. Faça login novamente.');
            setRoute('login');
          }}
        />
      )}

      {safeActiveTab === 'inicio' && (
        <DashboardHome
          totalAnimais={scopedAnimals.length}
          totalTutores={tutors.length}
          consultasHoje={scopedAppointments.filter((a) => a.status !== 'Cancelada').length}
          proximasConsultas={scopedAppointments.filter((a) => a.status !== 'Cancelada')}
          showTutorsCard={isAnyAdmin}
          onNavigate={handleSelectTab}
        />
      )}

      {safeActiveTab === 'animais' && (
        <AnimaisView
          animals={scopedAnimals}
          tutors={isAnyAdmin ? tutors : []}
          firebaseUser={firebaseUser}
          canManageTutors={isAnyAdmin}
          defaultTutorName={isAnyAdmin ? '' : resolveRegularUserNome(user, firebaseUser)}
          ownTutorId={!isAnyAdmin && firebaseUser ? getClientTutorId(firebaseUser.uid) : ''}
          isAdminView={isAnyAdmin}
          currentUserId={clientUid}
          onAddAnimal={handleAddAnimal}
          onUpdateAnimal={handleUpdateAnimal}
          onDeleteAnimal={handleDeleteAnimal}
        />
      )}

      {safeActiveTab === 'tutores' && isAnyAdmin && (
        <TutoresView
          tutors={tutors}
          currentUser={user}
          firebaseUser={firebaseUser}
          onAddTutor={handleAddTutor}
          onUpdateTutor={handleUpdateTutor}
          onDeleteTutor={handleDeleteTutor}
        />
      )}

      {safeActiveTab === 'estoque' && isAnyAdmin && (
        <EstoqueView
          items={stock}
          onAddItem={handleAddStockItem}
          onUpdateItem={handleUpdateStockItem}
          onDeleteItem={handleDeleteStockItem}
          onAdjustQuantity={handleAdjustQuantity}
        />
      )}

      {safeActiveTab === 'consultas' && (
        <ConsultasView
          appointments={scopedAppointments}
          animals={scopedAnimals}
          isAdminView={isAnyAdmin}
          currentUserId={clientUid}
          onAddAppointment={handleAddAppointment}
          onUpdateAppointment={handleUpdateAppointment}
          onUpdateStatus={handleUpdateAppointmentStatus}
          onDeleteAppointment={handleDeleteAppointment}
        />
      )}

      {safeActiveTab === 'relatorios' && isAnyAdmin && (
        <RelatoriosView
          animals={animals}
          tutors={tutors}
          stock={stock}
          appointments={appointments}
        />
      )}

      {safeActiveTab === 'drive' && isAnyAdmin && (
        <DriveView
          firebaseUser={firebaseUser}
          isSuperAdmin={isAnyAdmin}
          adminUsername={adminSession?.username}
          cloudFiles={cloudFiles}
          animals={animals}
          tutors={tutors}
          stock={stock}
          appointments={appointments}
          onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
        />
      )}

      {safeActiveTab === 'configuracoes' && (
        <ConfiguracoesView
          user={user}
          firebaseUser={firebaseUser}
          isSuperAdmin={isAnyAdmin}
          adminUsername={adminSession?.username}
          onUpdateUser={handleUpdateUser}
          onConnectGoogle={handleConnectGoogleFromSettings}
        />
      )}
    </AppShell>
  );
}
