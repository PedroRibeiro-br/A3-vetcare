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
} from './data/mockData';
import {
  checkUserAccessInServerDirectory,
  logoutAdminAccount,
  registerUserInServerDirectory,
} from './services/adminApiService';
import { auth } from './services/firebase';
import {
  clearPendingRegistrationProfile,
  loadPendingRegistrationProfile,
  releaseWipedFirebaseAccount,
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
  deleteOwnFirestoreWorkspace,
  deleteStockRecord,
  deleteTutorRecord,
  ensureUserProfile,
  getUserProfile,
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
  const [activeTab, setActiveTab] = useState<DashboardTab>('inicio');
  const [intendedTab, setIntendedTab] = useState<DashboardTab>('inicio');
  const [authNotice, setAuthNotice] = useState('');

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);
  const [pendingGoogleUser, setPendingGoogleUser] = useState<User | null>(null);
  const [hasCompletedProfile, setHasCompletedProfile] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const pendingProfileOverridesRef = useRef<Partial<Omit<UserAccount, 'id'>> | null>(null);

  const isSuperAdmin = Boolean(adminSession && adminSession.role === 'superadmin');

  const [user, setUser] = useState<UserAccount>(DEFAULT_USER);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [cloudFiles, setCloudFiles] = useState<UserFileRecord[]>([]);
  const [notifications, setNotifications] = useState<ClinicNotification[]>([]);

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
      if (!fbUser && !adminSession) {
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
  }, [adminSession]);

  // Attach Firestore listeners only when authenticated, email-verified, registered, and permitted by directory
  useEffect(() => {
    if (isSuperAdmin || !authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setProfileLoading(false);
      return;
    }

    let active = true;
    const unsubs: Array<() => void> = [];

    const setupUserWorkspace = async () => {
      setProfileLoading(true);
      try {
        const pendingStored = loadPendingRegistrationProfile(firebaseUser.uid);
        const overrides = pendingProfileOverridesRef.current ?? pendingStored;
        pendingProfileOverridesRef.current = null;

        let profile: UserAccount | null = null;
        if (overrides) {
          profile = await ensureUserProfile(firebaseUser, overrides);
          clearPendingRegistrationProfile(firebaseUser.uid);
        } else {
          profile = await getUserProfile(firebaseUser.uid);
        }

        if (!active) return;

        // Require complete registration profile for all users before unlocking the panel.
        if (!isProfileComplete(profile)) {
          setPendingGoogleUser(firebaseUser);
          setHasCompletedProfile(false);
          setProfileLoading(false);
          return;
        }

        const accessRes = overrides
          ? await registerUserInServerDirectory(firebaseUser, profile)
          : await checkUserAccessInServerDirectory(firebaseUser);

        if (!active) return;

        if (!accessRes.allowed) {
          if (accessRes.code === 'ACCOUNT_RESET_OR_NOT_REGISTERED') {
            const isGoogleOnly = firebaseUser.providerData.some(
              (p) => p.providerId === 'google.com'
            );
            if (isGoogleOnly) {
              setPendingGoogleUser(firebaseUser);
              setHasCompletedProfile(false);
              setAuthNotice(
                'Os cadastros anteriores foram zerados pelo administrador. Conclua seu cadastro para acessar o painel.'
              );
              setRoute('register');
            } else {
              await deleteOwnFirestoreWorkspace(firebaseUser.uid);
              const released = await releaseWipedFirebaseAccount(firebaseUser);
              setFirebaseUser(null);
              setPendingGoogleUser(null);
              setHasCompletedProfile(false);
              setAuthNotice(
                released
                  ? 'Os cadastros anteriores foram zerados pelo administrador. Crie uma nova conta para acessar o sistema.'
                  : accessRes.error ||
                      'Sua conta foi zerada ou removida pelo administrador. Cadastre-se novamente.'
              );
              setRoute('register');
            }
          } else {
            await signOutGoogleDrive();
            setFirebaseUser(null);
            setPendingGoogleUser(null);
            setHasCompletedProfile(false);
            setAuthNotice(accessRes.error || 'Esta conta foi bloqueada pelo administrador.');
            setRoute('login');
          }
          setProfileLoading(false);
          return;
        }

        setPendingGoogleUser(null);
        setHasCompletedProfile(true);
        setUser(profile);
        await seedInitialWorkspaceIfEmpty(firebaseUser.uid);
        if (!active) return;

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

    void setupUserWorkspace();

    return () => {
      active = false;
      unsubs.forEach((unsub) => unsub());
    };
  }, [authReady, firebaseUser, isSuperAdmin]);

  const runFirestoreAction = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  // Super-User Admin Auth handler
  const handleAdminAuthSuccess = async (session: AdminSessionInfo) => {
    await signOutGoogleDrive();
    setFirebaseUser(null);
    setPendingGoogleUser(null);
    setHasCompletedProfile(false);
    setAdminSession(session);
    setAuthNotice('');
    setUser({
      ...DEFAULT_USER,
      id: 'admin',
      login: 'admin',
      nome: session.nome,
      cargo: session.cargo,
    });
    setActiveTab('admin-contas');
    setIntendedTab('admin-contas');
    setRoute('app');
  };

  // Firebase Auth handlers
  const handleFirebaseAuthSuccess = async (fbUser: User) => {
    try {
      if (adminSession?.token) {
        void logoutAdminAccount(adminSession.token);
        setAdminSession(null);
      }
      setFirebaseUser(fbUser);
      setAuthNotice('');

      if (!fbUser.emailVerified) {
        setPendingGoogleUser(null);
        setHasCompletedProfile(false);
        return;
      }

      const pendingOverrides = loadPendingRegistrationProfile(fbUser.uid);
      let profile: UserAccount | null = null;

      if (pendingOverrides) {
        profile = await ensureUserProfile(fbUser, pendingOverrides);
        clearPendingRegistrationProfile(fbUser.uid);
      } else {
        profile = await getUserProfile(fbUser.uid);
      }

      if (!isProfileComplete(profile)) {
        setPendingGoogleUser(fbUser);
        setHasCompletedProfile(false);
        setRoute('register');
        return;
      }

      const accessRes = pendingOverrides
        ? await registerUserInServerDirectory(fbUser, profile)
        : await checkUserAccessInServerDirectory(fbUser);

      if (!accessRes.allowed) {
        if (accessRes.code === 'ACCOUNT_RESET_OR_NOT_REGISTERED') {
          const isGoogleOnly = fbUser.providerData.some((p) => p.providerId === 'google.com');
          if (isGoogleOnly) {
            setPendingGoogleUser(fbUser);
            setHasCompletedProfile(false);
            setAuthNotice(
              'Os cadastros anteriores foram zerados pelo administrador. Conclua seu cadastro para acessar o painel.'
            );
            setRoute('register');
          } else {
            await deleteOwnFirestoreWorkspace(fbUser.uid);
            const released = await releaseWipedFirebaseAccount(fbUser);
            setFirebaseUser(null);
            setPendingGoogleUser(null);
            setHasCompletedProfile(false);
            setAuthNotice(
              released
                ? 'Os cadastros anteriores foram zerados pelo administrador. Crie uma nova conta para acessar o sistema.'
                : accessRes.error ||
                    'Sua conta foi zerada ou removida pelo administrador. Cadastre-se novamente.'
            );
            setRoute('register');
          }
        } else {
          await signOutGoogleDrive();
          setFirebaseUser(null);
          setPendingGoogleUser(null);
          setHasCompletedProfile(false);
          setAuthNotice(accessRes.error || 'Esta conta foi bloqueada pelo administrador.');
          setRoute('login');
        }
        return;
      }

      setPendingGoogleUser(null);
      setHasCompletedProfile(true);
      setUser(profile);
      await seedInitialWorkspaceIfEmpty(fbUser.uid);
      const safeTarget = intendedTab === 'admin-contas' ? 'inicio' : intendedTab;
      setActiveTab(safeTarget);
      setIntendedTab('inicio');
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
      if (adminSession?.token) {
        void logoutAdminAccount(adminSession.token);
        setAdminSession(null);
      }
      pendingProfileOverridesRef.current = profileData;
      const profile = await ensureUserProfile(fbUser, profileData);
      pendingProfileOverridesRef.current = null;
      clearPendingRegistrationProfile(fbUser.uid);

      const accessRes = await registerUserInServerDirectory(fbUser, profile);
      if (!accessRes.allowed) {
        await signOutGoogleDrive();
        setFirebaseUser(null);
        setPendingGoogleUser(null);
        setHasCompletedProfile(false);
        setAuthNotice(accessRes.error || 'Esta conta foi bloqueada pelo administrador.');
        setRoute('login');
        return;
      }

      setPendingGoogleUser(null);
      setHasCompletedProfile(true);
      setFirebaseUser(fbUser);
      setUser(profile);
      await seedInitialWorkspaceIfEmpty(fbUser.uid);
      setAuthNotice('');
      const safeTarget = intendedTab === 'admin-contas' ? 'inicio' : intendedTab;
      setActiveTab(safeTarget);
      setIntendedTab('inicio');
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
      setRoute('login');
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

  const handleLogout = async () => {
    if (adminSession?.token) {
      void logoutAdminAccount(adminSession.token);
      setAdminSession(null);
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
    if (!firebaseUser) return;
    await runFirestoreAction(() => resetUserWorkspaceToDefaults(firebaseUser.uid));
  };

  const handleUpdateUser = async (updatedUser: UserAccount) => {
    setUser(updatedUser);
    if (firebaseUser) {
      await runFirestoreAction(() => updateUserProfile(firebaseUser.uid, updatedUser));
    }
  };

  const handleConnectGoogleFromSettings = async () => {
    const fbUser = await signInWithGoogleAccount();
    await handleFirebaseAuthSuccess(fbUser);
  };

  // Animal handlers
  const handleAddAnimal = (animal: Omit<Animal, 'id'>) => {
    if (firebaseUser) {
      void runFirestoreAction(() => createAnimalRecord(firebaseUser.uid, animal));
      return;
    }
    setAnimals((prev) => [{ id: `ani-${Date.now()}`, ...animal }, ...prev]);
  };
  const handleUpdateAnimal = (updated: Animal) => {
    if (firebaseUser) {
      void runFirestoreAction(() => updateAnimalRecord(firebaseUser.uid, updated));
      return;
    }
    setAnimals((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };
  const handleDeleteAnimal = (id: string) => {
    if (firebaseUser) {
      void runFirestoreAction(() => deleteAnimalRecord(firebaseUser.uid, id));
      return;
    }
    setAnimals((prev) => prev.filter((a) => a.id !== id));
  };

  // Tutor handlers
  const handleAddTutor = (tutor: Omit<Tutor, 'id'>) => {
    if (firebaseUser) {
      void runFirestoreAction(() => createTutorRecord(firebaseUser.uid, tutor));
      return;
    }
    setTutors((prev) => [{ id: `tut-${Date.now()}`, ...tutor }, ...prev]);
  };
  const handleUpdateTutor = (updated: Tutor) => {
    if (firebaseUser) {
      void runFirestoreAction(() => updateTutorRecord(firebaseUser.uid, updated));
      return;
    }
    setTutors((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setAnimals((prev) =>
      prev.map((a) => (a.tutorId === updated.id ? { ...a, tutorNome: updated.nome } : a))
    );
  };
  const handleDeleteTutor = (id: string) => {
    if (firebaseUser) {
      void runFirestoreAction(() => deleteTutorRecord(firebaseUser.uid, id));
      return;
    }
    setTutors((prev) => prev.filter((t) => t.id !== id));
  };

  // Stock handlers
  const handleAddStockItem = (item: Omit<StockItem, 'id'>) => {
    if (firebaseUser) {
      void runFirestoreAction(() => createStockRecord(firebaseUser.uid, item));
      return;
    }
    setStock((prev) => [{ id: `est-${Date.now()}`, ...item }, ...prev]);
  };
  const handleUpdateStockItem = (updated: StockItem) => {
    if (firebaseUser) {
      void runFirestoreAction(() => updateStockRecord(firebaseUser.uid, updated));
      return;
    }
    setStock((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };
  const handleDeleteStockItem = (id: string) => {
    if (firebaseUser) {
      void runFirestoreAction(() => deleteStockRecord(firebaseUser.uid, id));
      return;
    }
    setStock((prev) => prev.filter((s) => s.id !== id));
  };
  const handleAdjustQuantity = (id: string, delta: number) => {
    if (firebaseUser) {
      const target = stock.find((s) => s.id === id);
      if (!target) return;
      const nextQty = Math.max(0, target.quantidade + delta);
      void runFirestoreAction(() => adjustStockQuantityRecord(firebaseUser.uid, id, nextQty));
      return;
    }
    setStock((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, quantidade: Math.max(0, s.quantidade + delta) } : s
      )
    );
  };

  // Appointment handlers
  const handleAddAppointment = (item: Omit<Appointment, 'id'>) => {
    if (firebaseUser) {
      void runFirestoreAction(() => createAppointmentRecord(firebaseUser.uid, item));
      return;
    }
    setAppointments((prev) => [{ id: `con-${Date.now()}`, ...item }, ...prev]);
  };
  const handleUpdateAppointmentStatus = (id: string, status: StatusConsulta) => {
    if (firebaseUser) {
      void runFirestoreAction(() => updateAppointmentStatusRecord(firebaseUser.uid, id, status));
      return;
    }
    setAppointments((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
  };
  const handleDeleteAppointment = (id: string) => {
    if (firebaseUser) {
      void runFirestoreAction(() => deleteAppointmentRecord(firebaseUser.uid, id));
      return;
    }
    setAppointments((prev) => prev.filter((c) => c.id !== id));
  };

  // Notifications
  const handleMarkAllRead = () => {
    if (firebaseUser) {
      void runFirestoreAction(() => markAllNotificationsReadRecord(firebaseUser.uid));
      return;
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, lida: true })));
  };
  const handleClickNotification = (notif: ClinicNotification) => {
    if (firebaseUser && !notif.lida) {
      void runFirestoreAction(() => markNotificationReadRecord(firebaseUser.uid, notif.id));
    } else {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, lida: true } : n))
      );
    }
    setActiveTab(notif.targetTab === 'admin-contas' && !isSuperAdmin ? 'inicio' : notif.targetTab);
  };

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

  if (firebaseUser && !firebaseUser.emailVerified) {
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

  if (route === 'register' || (firebaseUser && pendingGoogleUser)) {
    return (
      <RegisterView
        pendingGoogleUser={pendingGoogleUser}
        onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
        onFirebaseRegisterSuccess={handleFirebaseRegisterSuccess}
        onGoToLogin={() => {
          setAuthNotice('');
          setRoute('login');
        }}
        onBackToLanding={() => {
          setAuthNotice('');
          setRoute('landing');
        }}
      />
    );
  }

  if (route === 'app' && !isSuperAdmin && (!authReady || (firebaseUser && profileLoading && !hasCompletedProfile))) {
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

  const hasValidRegularSession =
    authReady &&
    Boolean(firebaseUser) &&
    Boolean(firebaseUser?.emailVerified) &&
    hasCompletedProfile &&
    !pendingGoogleUser;

  const hasValidAppSession = isSuperAdmin || hasValidRegularSession;

  if (route === 'login' || !hasValidAppSession) {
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
