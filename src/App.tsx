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
  fetchAdminWorkspace,
  logoutAdminAccount,
  registerUserInServerDirectory,
  resetAdminWorkspace,
  saveAdminWorkspace,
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
  resetUserWorkspaceToDefaults,
  seedInitialWorkspaceIfEmpty,
  subscribeAnimals,
  subscribeAppointments,
  subscribeNotifications,
  subscribeStock,
  subscribeTutors,
  subscribeUserFiles,
  updateAnimalRecord,
  updateAppointmentStatusRecord,
  updateStockRecord,
  updateTutorRecord,
  updateUserProfile,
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

  const [user, setUser] = useState<UserAccount>(DEFAULT_USER);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const stockRef = useRef<StockItem[]>([]);
  stockRef.current = stock;
  const stockWriteQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [cloudFiles, setCloudFiles] = useState<UserFileRecord[]>([]);
  const [notifications, setNotifications] = useState<ClinicNotification[]>([]);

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
    if (!isSuperAdmin && activeTab === 'admin-contas') {
      setActiveTab('inicio');
    }
  }, [isSuperAdmin, activeTab]);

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

  // Attach Firestore listeners whenever verified Firebase user session is ready
  useEffect(() => {
    if (isSuperAdmin || !authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setProfileLoading(false);
      return;
    }

    let active = true;
    const unsubs: Array<() => void> = [];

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

        unsubs.push(subscribeAnimals(firebaseUser.uid, (data) => active && setAnimals(data)));
        unsubs.push(subscribeTutors(firebaseUser.uid, (data) => active && setTutors(data)));
        unsubs.push(subscribeStock(firebaseUser.uid, (data) => active && setStock(data)));
        unsubs.push(
          subscribeAppointments(firebaseUser.uid, (data) => active && setAppointments(data))
        );
        unsubs.push(subscribeUserFiles(firebaseUser.uid, (data) => active && setCloudFiles(data)));
        unsubs.push(
          subscribeNotifications(firebaseUser.uid, (data) => active && setNotifications(data))
        );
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
      unsubs.forEach((unsub) => unsub());
    };
  }, [authReady, firebaseUser, firebaseUser?.emailVerified, isSuperAdmin, workspaceTrigger]);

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
    await saveAdminWorkspace(token, nextWorkspace);
  };

  // Super-User Admin Auth handler
  const handleAdminAuthSuccess = async (session: AdminSessionInfo) => {
    await signOutGoogleDrive();
    setFirebaseUser(null);
    setPendingGoogleUser(null);
    setHasCompletedProfile(false);
    setCloudFiles([]);
    setAdminSession(session);
    adminSessionRef.current = session;
    setAuthNotice('');

    try {
      const workspace = await fetchAdminWorkspace(session.token);
      applyAdminWorkspaceState({
        profile: {
          ...workspace.profile,
          id: 'admin',
          login: 'admin',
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
      applyAdminWorkspaceState({
        profile: {
          ...DEFAULT_USER,
          id: 'admin',
          login: 'admin',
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

    setActiveTab('admin-contas');
    setIntendedTab('admin-contas');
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
      const safeTarget = intendedTab === 'admin-contas' ? 'inicio' : intendedTab;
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
      const safeTarget = intendedTab === 'admin-contas' ? 'inicio' : intendedTab;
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
    if (isSuperAdmin && adminSession) {
      setAuthNotice('');
      setActiveTab(targetTab === 'inicio' ? 'admin-contas' : targetTab);
      setRoute('app');
      return;
    }

    const safeTarget = targetTab === 'admin-contas' ? 'inicio' : targetTab;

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
    setCloudFiles([]);
    setUser(DEFAULT_USER);
    setAnimals([]);
    setTutors([]);
    setStock([]);
    setAppointments([]);
    setNotifications([]);
    setRoute('login');
  };

  const handleResetDemoData = async () => {
    if (isSuperAdmin && adminSession) {
      const workspace = await resetAdminWorkspace(adminSession.token);
      applyAdminWorkspaceState({
        profile: workspace.profile,
        animals: workspace.animals,
        tutors: workspace.tutors,
        stock: workspace.stock,
        appointments: workspace.appointments,
        notifications: workspace.notifications,
      });
      return;
    }
    if (!firebaseUser) return;
    await resetUserWorkspaceToDefaults(firebaseUser.uid);
  };

  const handleUpdateUser = async (updatedUser: UserAccount) => {
    if (isSuperAdmin && adminSession) {
      await persistAdminWorkspace({ profile: updatedUser });
      return;
    }
    if (firebaseUser) {
      await updateUserProfile(firebaseUser.uid, updatedUser);
      setUser(updatedUser);
      void registerUserInServerDirectory(firebaseUser, updatedUser);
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
    if (isSuperAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          animals: [{ id: `ani-${Date.now()}`, ...animal }, ...adminWorkspaceRef.current.animals],
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => createAnimalRecord(firebaseUser.uid, animal));
      return;
    }
    setAnimals((prev) => [{ id: `ani-${Date.now()}`, ...animal }, ...prev]);
  };

  const handleUpdateAnimal = async (updated: Animal) => {
    if (isSuperAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          animals: adminWorkspaceRef.current.animals.map((a) => (a.id === updated.id ? updated : a)),
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => updateAnimalRecord(firebaseUser.uid, updated));
      return;
    }
    setAnimals((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };

  const handleDeleteAnimal = async (id: string) => {
    if (isSuperAdmin) {
      await runFirestoreAction(() =>
        persistAdminWorkspace({
          animals: adminWorkspaceRef.current.animals.filter((a) => a.id !== id),
        })
      );
      return;
    }
    if (firebaseUser) {
      await runFirestoreAction(() => deleteAnimalRecord(firebaseUser.uid, id));
      return;
    }
    setAnimals((prev) => prev.filter((a) => a.id !== id));
  };

  // Tutor handlers
  const handleAddTutor = async (tutor: Omit<Tutor, 'id'>) => {
    if (isSuperAdmin) {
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
    if (isSuperAdmin) {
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
    if (isSuperAdmin) {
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
    if (isSuperAdmin) {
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
    if (isSuperAdmin) {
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
    if (isSuperAdmin) {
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

    if (isSuperAdmin) {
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
    if (isSuperAdmin) {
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
      await runFirestoreAction(() => createAppointmentRecord(firebaseUser.uid, item));
      return;
    }
    setAppointments((prev) => [{ id: `con-${Date.now()}`, ...item }, ...prev]);
  };

  const handleUpdateAppointmentStatus = (id: string, status: StatusConsulta) => {
    if (isSuperAdmin) {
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
      void runFirestoreAction(() => updateAppointmentStatusRecord(firebaseUser.uid, id, status));
      return;
    }
    setAppointments((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
  };

  const handleDeleteAppointment = (id: string) => {
    if (isSuperAdmin) {
      void runFirestoreAction(() =>
        persistAdminWorkspace({
          appointments: adminWorkspaceRef.current.appointments.filter((c) => c.id !== id),
        })
      );
      return;
    }
    if (firebaseUser) {
      void runFirestoreAction(() => deleteAppointmentRecord(firebaseUser.uid, id));
      return;
    }
    setAppointments((prev) => prev.filter((c) => c.id !== id));
  };

  // Notifications
  const handleMarkAllRead = () => {
    if (isSuperAdmin) {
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
    if (isSuperAdmin) {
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
    setActiveTab(notif.targetTab === 'admin-contas' && !isSuperAdmin ? 'inicio' : notif.targetTab);
  };

  const hasValidRegularSession =
    authReady &&
    Boolean(firebaseUser) &&
    Boolean(firebaseUser?.emailVerified) &&
    hasCompletedProfile &&
    !pendingGoogleUser;

  const hasValidAppSession = isSuperAdmin || hasValidRegularSession;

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
            : hasValidRegularSession
            ? firebaseUser?.email || firebaseUser?.displayName || null
            : null
        }
        onContinueSession={() => {
          setAuthNotice('');
          if (isSuperAdmin) {
            setActiveTab('admin-contas');
          } else {
            const safeTarget = intendedTab === 'admin-contas' ? 'inicio' : intendedTab;
            setActiveTab(safeTarget);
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

  if (!isSuperAdmin && firebaseUser && !firebaseUser.emailVerified) {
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

  if (!isSuperAdmin && authReady && firebaseUser && pendingGoogleUser) {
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
    !isSuperAdmin &&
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
    if (tab === 'admin-contas' && !isSuperAdmin) {
      setActiveTab('inicio');
      return;
    }
    setActiveTab(tab);
  };

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      onLogout={() => void handleLogout()}
      user={user}
      isSuperAdmin={isSuperAdmin}
      notifications={notifications}
      onMarkAllRead={handleMarkAllRead}
      onClickNotification={handleClickNotification}
    >
      {activeTab === 'admin-contas' && isSuperAdmin && adminSession && (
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

      {activeTab === 'inicio' && (
        <DashboardHome
          totalAnimais={animals.length}
          totalTutores={tutors.length}
          consultasHoje={appointments.filter((a) => a.status !== 'Cancelada').length}
          proximasConsultas={appointments.filter((a) => a.status !== 'Cancelada')}
          onNavigate={handleSelectTab}
        />
      )}

      {activeTab === 'animais' && (
        <AnimaisView
          animals={animals}
          tutors={tutors}
          firebaseUser={firebaseUser}
          onAddAnimal={handleAddAnimal}
          onUpdateAnimal={handleUpdateAnimal}
          onDeleteAnimal={handleDeleteAnimal}
        />
      )}

      {activeTab === 'tutores' && (
        <TutoresView
          tutors={tutors}
          currentUser={user}
          firebaseUser={firebaseUser}
          onAddTutor={handleAddTutor}
          onUpdateTutor={handleUpdateTutor}
          onDeleteTutor={handleDeleteTutor}
        />
      )}

      {activeTab === 'estoque' && (
        <EstoqueView
          items={stock}
          onAddItem={handleAddStockItem}
          onUpdateItem={handleUpdateStockItem}
          onDeleteItem={handleDeleteStockItem}
          onAdjustQuantity={handleAdjustQuantity}
        />
      )}

      {activeTab === 'consultas' && (
        <ConsultasView
          appointments={appointments}
          animals={animals}
          onAddAppointment={handleAddAppointment}
          onUpdateStatus={handleUpdateAppointmentStatus}
          onDeleteAppointment={handleDeleteAppointment}
        />
      )}

      {activeTab === 'relatorios' && (
        <RelatoriosView
          animals={animals}
          tutors={tutors}
          stock={stock}
          appointments={appointments}
        />
      )}

      {activeTab === 'drive' && (
        <DriveView
          firebaseUser={firebaseUser}
          isSuperAdmin={isSuperAdmin}
          cloudFiles={cloudFiles}
          animals={animals}
          tutors={tutors}
          stock={stock}
          appointments={appointments}
          onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
        />
      )}

      {activeTab === 'configuracoes' && (
        <ConfiguracoesView
          user={user}
          firebaseUser={firebaseUser}
          isSuperAdmin={isSuperAdmin}
          onUpdateUser={handleUpdateUser}
          onConnectGoogle={handleConnectGoogleFromSettings}
          onResetDemoData={handleResetDemoData}
        />
      )}
    </AppShell>
  );
}
