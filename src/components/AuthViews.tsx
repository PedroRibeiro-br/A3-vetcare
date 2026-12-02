import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, MailCheck, RefreshCw } from 'lucide-react';
import {
  bootstrapAdminAccount,
  fetchAdminStatus,
  loginAdminAccount,
} from '../services/adminApiService';
import {
  loginWithFirebaseEmail,
  mapFirebaseAuthError,
  registerWithFirebaseEmail,
  resendFirebaseVerificationEmail,
  sendFirebasePasswordReset,
  validateAndFormatRegistrationProfile,
} from '../services/firebaseAuthService';
import { getUserProfile } from '../services/firestoreService';
import { signInWithGoogleAccount } from '../services/googleDriveAuth';
import { AdminSessionInfo, AdminSetupStatus, UserAccount } from '../types';
import {
  formatCpfOrDoc,
  formatHouseNumber,
  formatPhoneBr,
  onlyDigits,
  validateEmailAddress,
} from '../utils/validation';
import { GoogleSignInButton } from './GoogleSignInButton';
import { VetCareLogo } from './VetCareLogo';

interface AuthBrandPanelProps {
  imageSrc: string;
  imageAlt: string;
  maxWidthClass?: string;
}

const AuthBrandPanel: React.FC<AuthBrandPanelProps> = ({
  imageSrc,
  imageAlt,
  maxWidthClass = 'w-[230px] sm:w-[330px] lg:w-full lg:max-w-[460px] xl:max-w-[540px] 2xl:max-w-[620px]',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="lg:col-span-5 bg-[#347B55] flex flex-col justify-between pt-6 px-4 sm:pt-10 sm:px-6 lg:pt-12 lg:px-8 pb-0 lg:sticky lg:top-0 lg:h-screen overflow-hidden">
      <div className="flex justify-center lg:justify-start lg:pl-2 xl:pl-4 shrink-0">
        <VetCareLogo variant="on-dark" size="lg" />
      </div>

      <div className="mt-4 sm:mt-6 lg:mt-auto flex justify-center items-end min-h-0">
        {imgFailed ? (
          <div className="py-12 px-6 text-center text-white/85 text-sm font-medium">
            VetCare · Clínica Veterinária
          </div>
        ) : (
          <img
            src={imageSrc}
            alt={imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`${maxWidthClass} max-h-[210px] sm:max-h-[280px] lg:max-h-[64vh] xl:max-h-[68vh] h-auto object-contain object-bottom block select-none`}
          />
        )}
      </div>
    </div>
  );
};

interface LoginViewProps {
  onFirebaseAuthSuccess: (firebaseUser: User) => Promise<void> | void;
  onAdminAuthSuccess: (adminSession: AdminSessionInfo) => Promise<void> | void;
  notice?: string;
  authenticatedEmail?: string | null;
  onContinueSession?: () => void;
  onGoToRegister: () => void;
  onBackToLanding: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onFirebaseAuthSuccess,
  onAdminAuthSuccess,
  notice,
  authenticatedEmail,
  onContinueSession,
  onGoToRegister,
  onBackToLanding,
}) => {
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmAdminSenha, setConfirmAdminSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isResettingPass, setIsResettingPass] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const [error, setError] = useState('');
  const [adminStatus, setAdminStatus] = useState<AdminSetupStatus | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);

  const isAdminLoginInput = login.trim().toLowerCase() === 'admin';

  useEffect(() => {
    if (!isAdminLoginInput) {
      setNeedsAdminSetup(false);
      return;
    }
    let active = true;
    void fetchAdminStatus()
      .then((status) => {
        if (!active) return;
        setAdminStatus(status);
        setNeedsAdminSetup(!status.configured);
      })
      .catch(() => {
        // Ignore background status errors until submit
      });
    return () => {
      active = false;
    };
  }, [isAdminLoginInput]);

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setError('');
    setResetMessage('');
    try {
      const firebaseUser = await signInWithGoogleAccount();
      await onFirebaseAuthSuccess(firebaseUser);
    } catch (err: unknown) {
      setError(mapFirebaseAuthError(err, 'Não foi possível entrar com a conta Google.'));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    if (isAdminLoginInput) {
      setError('A senha do administrador é gerenciada no servidor pela equipe responsável.');
      return;
    }
    setError('');
    setResetMessage('');
    setIsResettingPass(true);
    try {
      await sendFirebasePasswordReset(login);
      setResetMessage(
        `Enviamos um link de redefinição de senha para ${login.trim()}. Verifique sua caixa de entrada.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar o e-mail de recuperação de senha.'
      );
    } finally {
      setIsResettingPass(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResetMessage('');

    if (isAdminLoginInput) {
      if (!senha.trim()) {
        setError('Informe a senha do administrador.');
        return;
      }

      setIsSubmitting(true);
      try {
        const latestStatus = adminStatus ?? (await fetchAdminStatus());
        setAdminStatus(latestStatus);

        if (!latestStatus.configured) {
          if (!needsAdminSetup) {
            setNeedsAdminSetup(true);
            setIsSubmitting(false);
            return;
          }
          if (senha.length < 4) {
            setError('A senha inicial do administrador deve ter pelo menos 4 caracteres.');
            setIsSubmitting(false);
            return;
          }
          if (senha !== confirmAdminSenha) {
            setError('A confirmação da senha não confere.');
            setIsSubmitting(false);
            return;
          }
          const session = await bootstrapAdminAccount(senha, confirmAdminSenha);
          await onAdminAuthSuccess(session);
          return;
        }

        const session = await loginAdminAccount('admin', senha);
        await onAdminAuthSuccess(session);
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: string }).code ?? '')
            : '';
        if (code === 'ADMIN_SETUP_REQUIRED') {
          setNeedsAdminSetup(true);
          setError('Defina e confirme a senha inicial da conta admin abaixo para concluir.');
        } else {
          setError(
            err instanceof Error ? err.message : 'Login ou senha de administrador incorretos.'
          );
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const emailRes = validateEmailAddress(login);
    if (!emailRes.valid) {
      setError(emailRes.error ?? 'Informe um e-mail válido.');
      return;
    }
    if (!senha.trim()) {
      setError('Informe sua senha cadastrada para acessar o sistema.');
      return;
    }
    setIsSubmitting(true);
    try {
      const firebaseUser = await loginWithFirebaseEmail(emailRes.formatted, senha);
      await onFirebaseAuthSuccess(firebaseUser);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Conta não encontrada no Firebase. Crie uma conta antes de entrar.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      <AuthBrandPanel
        imageSrc={`${import.meta.env.BASE_URL}assets/vetcare/login-puppy.png`}
        imageAlt="Filhote de Golden Retriever da VetCare"
      />

      {/* Right Form Panel */}
      <div className="lg:col-span-7 flex flex-col justify-between p-4 sm:p-8 lg:p-12 xl:p-16 bg-white">
        <div>
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-[#347B55] transition-colors cursor-pointer py-1"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar à página inicial
          </button>
        </div>

        <div className="w-full max-w-md xl:max-w-lg mx-auto my-6 sm:my-10">
          {notice && (
            <div className="mb-6 rounded-xl border border-[#58A477] bg-[#EBF5EF] px-4 py-3 text-xs font-medium text-[#235A3A] text-center">
              {notice}
            </div>
          )}

          {authenticatedEmail && onContinueSession && (
            <div className="mb-6 rounded-xl border border-[#58A477] bg-[#EBF5EF] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#286142]">
                  Sessão Firebase ativa
                </p>
                <p className="text-sm font-medium text-slate-900 truncate">{authenticatedEmail}</p>
              </div>
              <button
                type="button"
                onClick={onContinueSession}
                className="px-4 py-2 rounded-lg bg-[#2E734B] hover:bg-[#235A3A] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Continuar no Painel
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div className="text-center">
              <label
                htmlFor="login-input"
                className="block font-display text-xl font-bold text-slate-900 mb-2"
              >
                E-mail ou Login:
              </label>
              <input
                id="login-input"
                type="text"
                inputMode="email"
                maxLength={160}
                autoComplete="username"
                value={login}
                onChange={(e) => {
                  setLogin(e.target.value);
                  if (error) setError('');
                }}
                placeholder="seu.email@clinica.com.br ou admin"
                className="w-full h-11 px-4 rounded-xl border border-slate-800 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/20 transition-colors"
              />
            </div>

            {isAdminLoginInput && (
              <div className="rounded-xl border border-[#347B55]/40 bg-[#F6FAF7] px-4 py-3 text-xs text-[#235A3A] space-y-1">
                <div className="font-semibold">Acesso Administrativo (Super Usuário)</div>
                <p>
                  {needsAdminSetup
                    ? 'Primeiro acesso detectado: defina e confirme a senha da conta "admin" abaixo para ativar o painel administrativo.'
                    : 'Entre com a senha do administrador para gerenciar as contas cadastradas.'}
                </p>
              </div>
            )}

            <div className="text-center">
              <label
                htmlFor="senha-input"
                className="block font-display text-xl font-bold text-slate-900 mb-2"
              >
                {needsAdminSetup ? 'Definir Senha Admin:' : 'Senha:'}
              </label>
              <div className="relative">
                <input
                  id="senha-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={needsAdminSetup ? 'new-password' : 'current-password'}
                  value={senha}
                  onChange={(e) => {
                    setSenha(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="••••••••"
                  className="w-full h-11 pl-4 pr-11 rounded-xl border border-slate-800 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/20 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {!isAdminLoginInput && (
                <div className="mt-1.5 flex justify-end">
                  <button
                    type="button"
                    disabled={isResettingPass}
                    onClick={handlePasswordReset}
                    className="text-xs font-medium text-slate-500 hover:text-[#347B55] hover:underline cursor-pointer disabled:opacity-60"
                  >
                    {isResettingPass ? 'Enviando...' : 'Esqueci minha senha'}
                  </button>
                </div>
              )}
            </div>

            {isAdminLoginInput && needsAdminSetup && (
              <div className="text-center">
                <label
                  htmlFor="admin-confirm-senha"
                  className="block font-display text-base font-bold text-slate-900 mb-2"
                >
                  Confirmar Senha Admin:
                </label>
                <input
                  id="admin-confirm-senha"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmAdminSenha}
                  onChange={(e) => {
                    setConfirmAdminSenha(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Repita a senha definida acima"
                  className="w-full h-11 px-4 rounded-xl border border-slate-800 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/20 transition-colors"
                />
              </div>
            )}

            {resetMessage && (
              <p
                role="status"
                className="text-xs text-[#235A3A] bg-[#EBF5EF] border border-[#58A477] rounded-lg px-3 py-2 font-medium text-center"
              >
                {resetMessage}
              </p>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-600 font-medium text-center">
                {error}
              </p>
            )}

            <div className="text-center text-sm text-slate-800 pt-1">
              Não tem uma conta?{' '}
              <button
                type="button"
                onClick={onGoToRegister}
                className="font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
              >
                Cadastrar
              </button>
            </div>

            <div className="pt-2 flex justify-center">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full max-w-[260px] sm:w-56 h-11 rounded-full bg-[#62A87C] hover:bg-[#347B55] text-slate-950 hover:text-white font-display font-semibold text-base transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#347B55]"
              >
                {isSubmitting
                  ? 'Autenticando...'
                  : needsAdminSetup
                  ? 'Ativar Admin e Entrar'
                  : 'Entrar'}
              </button>
            </div>

            {!isAdminLoginInput && (
              <div className="pt-3 space-y-2.5">
                <div className="flex items-center gap-3 text-xs text-slate-400">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span>ou acesse com sua conta na nuvem</span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
                <div className="flex justify-center">
                  <GoogleSignInButton
                    onClick={handleGoogleSignIn}
                    disabled={isGoogleLoading}
                    label={isGoogleLoading ? 'Conectando...' : 'Sign in with Google'}
                  />
                </div>
              </div>
            )}
          </form>
        </div>

        <p className="text-center text-xs text-slate-400">
          VetCare Clínica Veterinária · Autenticação vinculada ao Firebase e Painel Admin
        </p>
      </div>
    </div>
  );
};

interface RegisterViewProps {
  pendingGoogleUser?: User | null;
  notice?: string;
  onFirebaseAuthSuccess: (firebaseUser: User) => Promise<void> | void;
  onFirebaseRegisterSuccess: (
    firebaseUser: User,
    profileData: Partial<Omit<UserAccount, 'id'>>
  ) => Promise<void> | void;
  onGoToLogin: () => Promise<void> | void;
  onBackToLanding: () => Promise<void> | void;
}

export const RegisterView: React.FC<RegisterViewProps> = ({
  pendingGoogleUser,
  notice,
  onFirebaseAuthSuccess,
  onFirebaseRegisterSuccess,
  onGoToLogin,
  onBackToLanding,
}) => {
  const [nome, setNome] = useState(pendingGoogleUser?.displayName ?? '');
  const [login, setLogin] = useState(pendingGoogleUser?.email ?? '');
  const [cpf, setCpf] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [telefone, setTelefone] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [endereco, setEndereco] = useState('');
  const [bairro, setBairro] = useState('');
  const [complemento, setComplemento] = useState('');
  const [numero, setNumero] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const todayIso = new Date().toISOString().slice(0, 10);
  const isGooglePending = Boolean(
    pendingGoogleUser?.providerData.some((p) => p.providerId === 'google.com')
  );

  useEffect(() => {
    if (pendingGoogleUser) {
      if (pendingGoogleUser.displayName && !nome) {
        setNome(pendingGoogleUser.displayName);
      }
      if (pendingGoogleUser.email) {
        setLogin(pendingGoogleUser.email);
      }
    }
  }, [pendingGoogleUser]);

  const buildRawProfile = (emailOverride?: string): Omit<UserAccount, 'id'> => ({
    login: (emailOverride ?? login).trim(),
    nome,
    cpf,
    telefone,
    dataNascimento,
    endereco,
    bairro,
    complemento,
    numero,
    cargo: 'Membro da Equipe VetCare',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (pendingGoogleUser) {
      setIsSubmitting(true);
      try {
        const formatted = validateAndFormatRegistrationProfile(
          buildRawProfile(pendingGoogleUser.email ?? login),
          { skipEmail: true }
        );
        setNome(formatted.nome);
        setCpf(formatted.cpf);
        setTelefone(formatted.telefone);
        setEndereco(formatted.endereco);
        setBairro(formatted.bairro);
        setNumero(formatted.numero);
        setComplemento(formatted.complemento);

        await onFirebaseRegisterSuccess(pendingGoogleUser, formatted);
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Verifique os campos obrigatórios e informe dados válidos.'
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!senha || senha.trim().length < 6) {
      setError('A senha obrigatória deve ter pelo menos 6 caracteres válidos.');
      return;
    }

    setIsSubmitting(true);
    try {
      const formatted = validateAndFormatRegistrationProfile(buildRawProfile());
      setNome(formatted.nome);
      setLogin(formatted.login);
      setCpf(formatted.cpf);
      setTelefone(formatted.telefone);
      setEndereco(formatted.endereco);
      setBairro(formatted.bairro);
      setNumero(formatted.numero);
      setComplemento(formatted.complemento);

      const createdUser = await registerWithFirebaseEmail(formatted, senha);
      await onFirebaseAuthSuccess(createdUser);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível criar a conta no Firebase.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleRegister = async () => {
    setIsGoogleLoading(true);
    setError('');
    try {
      const firebaseUser = pendingGoogleUser ?? (await signInWithGoogleAccount());
      const existingProfile = await getUserProfile(firebaseUser.uid);
      if (existingProfile) {
        await onFirebaseAuthSuccess(firebaseUser);
        return;
      }

      const hasStartedFilling = Boolean(
        cpf.trim() || telefone.trim() || dataNascimento || endereco.trim() || bairro.trim() || numero.trim()
      );

      if (!hasStartedFilling && !pendingGoogleUser) {
        await onFirebaseAuthSuccess(firebaseUser);
        return;
      }

      const raw = buildRawProfile(firebaseUser.email ?? login);
      const formatted = validateAndFormatRegistrationProfile(raw, { skipEmail: true });
      await onFirebaseRegisterSuccess(firebaseUser, formatted);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? mapFirebaseAuthError(err, 'Não foi possível criar a conta com o Google.')
          : 'Não foi possível criar a conta com o Google.'
      );
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const cpfDigitsCount = onlyDigits(cpf).length;
  const phoneDigitsCount = onlyDigits(telefone).length;

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      <AuthBrandPanel
        imageSrc={`${import.meta.env.BASE_URL}assets/vetcare/register-kitten.png`}
        imageAlt="Gatinho laranja da VetCare"
        maxWidthClass="w-[225px] sm:w-[320px] lg:w-full lg:max-w-[450px] xl:max-w-[530px] 2xl:max-w-[610px]"
      />

      {/* Right Form Panel */}
      <div className="lg:col-span-7 flex flex-col justify-between p-4 sm:p-8 lg:p-12 xl:p-14 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={() => void onBackToLanding()}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-[#347B55] transition-colors cursor-pointer py-1"
          >
            <ArrowLeft className="w-4 h-4" />
            Página inicial
          </button>
          <button
            type="button"
            onClick={() => void onGoToLogin()}
            className="text-sm font-semibold text-[#11559E] hover:underline cursor-pointer py-1"
          >
            Já tenho conta · Entrar
          </button>
        </div>

        <div className="w-full max-w-lg xl:max-w-2xl mx-auto my-5 sm:my-6">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 text-center mb-5 sm:mb-6">
            Cadastrar usuário
          </h1>

          {notice && (
            <div className="mb-4 rounded-xl border border-[#58A477] bg-[#EBF5EF] px-4 py-3 text-xs font-medium text-[#235A3A]">
              {notice}
            </div>
          )}

          {pendingGoogleUser && (
            <div className="mb-4 rounded-xl border border-[#58A477] bg-[#EBF5EF] px-4 py-3 text-xs text-[#235A3A]">
              {isGooglePending
                ? `Conta Google conectada (${pendingGoogleUser.email}). Preencha todos os dados obrigatórios válidos abaixo para criar seu perfil no Firestore.`
                : `Sessão autenticada (${pendingGoogleUser.email}). Complete os dados obrigatórios abaixo para liberar seu perfil no Firestore.`}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-nome" className="block text-sm font-medium text-slate-800 mb-1">
                  Nome Completo <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-nome"
                  type="text"
                  required
                  maxLength={120}
                  value={nome}
                  onChange={(e) => {
                    setNome(e.target.value.replace(/\d/g, ''));
                    if (error) setError('');
                  }}
                  placeholder="Nome e sobrenome"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
              </div>

              <div>
                <label htmlFor="reg-login" className="block text-sm font-medium text-slate-800 mb-1">
                  E-mail <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-login"
                  type="email"
                  required
                  maxLength={160}
                  disabled={Boolean(pendingGoogleUser)}
                  value={login}
                  onChange={(e) => {
                    setLogin(e.target.value.trim());
                    if (error) setError('');
                  }}
                  placeholder="seu.email@clinica.com.br"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-cpf" className="block text-sm font-medium text-slate-800 mb-1">
                  CPF <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-cpf"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={14}
                  value={cpf}
                  onChange={(e) => {
                    setCpf(formatCpfOrDoc(e.target.value));
                    if (error) setError('');
                  }}
                  placeholder="000.000.000-00"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  Somente números · {cpfDigitsCount}/11 dígitos (CPF válido)
                </p>
              </div>

              {pendingGoogleUser ? (
                <div>
                  <span className="block text-sm font-medium text-slate-800 mb-1">
                    Autenticação
                  </span>
                  <div className="h-10 px-3.5 rounded-lg border border-[#58A477] bg-[#EBF5EF] text-[#235A3A] text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {isGooglePending ? 'Conectado via Google' : 'E-mail verificado'}
                  </div>
                </div>
              ) : (
                <div>
                  <label htmlFor="reg-senha" className="block text-sm font-medium text-slate-800 mb-1">
                    Senha <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="reg-senha"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={senha}
                      onChange={(e) => {
                        setSenha(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full h-10 pl-3.5 pr-10 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-tel" className="block text-sm font-medium text-slate-800 mb-1">
                  Telefone <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-tel"
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={15}
                  value={telefone}
                  onChange={(e) => {
                    setTelefone(formatPhoneBr(e.target.value));
                    if (error) setError('');
                  }}
                  placeholder="(00) 90000-0000"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  Somente números · {phoneDigitsCount}/11 dígitos válidos (DDD + 9)
                </p>
              </div>

              <div>
                <label htmlFor="reg-nasc" className="block text-sm font-medium text-slate-800 mb-1">
                  Data de Nascimento <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-nasc"
                  type="date"
                  required
                  min="1900-01-01"
                  max={todayIso}
                  value={dataNascimento}
                  onChange={(e) => {
                    setDataNascimento(e.target.value);
                    if (error) setError('');
                  }}
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-end" className="block text-sm font-medium text-slate-800 mb-1">
                  Endereço <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-end"
                  type="text"
                  required
                  maxLength={160}
                  value={endereco}
                  onChange={(e) => {
                    setEndereco(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Rua / Avenida"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
              </div>
              <div>
                <label htmlFor="reg-bairro" className="block text-sm font-medium text-slate-800 mb-1">
                  Bairro <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-bairro"
                  type="text"
                  required
                  maxLength={100}
                  value={bairro}
                  onChange={(e) => {
                    setBairro(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Bairro"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label htmlFor="reg-comp" className="block text-sm font-medium text-slate-800 mb-1">
                  Complemento
                </label>
                <input
                  id="reg-comp"
                  type="text"
                  maxLength={120}
                  value={complemento}
                  onChange={(e) => {
                    setComplemento(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Apartamento, sala, bloco..."
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
              </div>
              <div>
                <label htmlFor="reg-num" className="block text-sm font-medium text-slate-800 mb-1">
                  Número <span className="text-red-600">*</span>
                </label>
                <input
                  id="reg-num"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={numero}
                  onChange={(e) => {
                    setNumero(formatHouseNumber(e.target.value));
                    if (error) setError('');
                  }}
                  placeholder="Nº"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#347B55]/65 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#347B55] focus:ring-2 focus:ring-[#347B55]/15"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-600 font-medium pt-1">
                {error}
              </p>
            )}

            <div className="pt-3 flex flex-col items-center gap-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full max-w-[260px] sm:w-56 h-11 rounded-full bg-[#62A87C] hover:bg-[#347B55] text-slate-950 hover:text-white font-display font-semibold text-base sm:text-lg transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#347B55]"
              >
                {isSubmitting
                  ? 'Salvando...'
                  : pendingGoogleUser
                  ? 'Concluir cadastro'
                  : 'Criar'}
              </button>

              {!pendingGoogleUser && (
                <>
                  <div className="w-full flex items-center gap-3 text-xs text-slate-400 pt-1">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span>ou crie sua conta no Firebase com Google</span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>

                  <GoogleSignInButton
                    onClick={handleGoogleRegister}
                    disabled={isGoogleLoading}
                    label={isGoogleLoading ? 'Criando conta...' : 'Criar conta com Google'}
                  />
                </>
              )}
            </div>
          </form>
        </div>

        <div />
      </div>
    </div>
  );
};

interface EmailVerificationViewProps {
  firebaseUser: User;
  onVerified: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
  onBackToLanding: () => void;
}

export const EmailVerificationView: React.FC<EmailVerificationViewProps> = ({
  firebaseUser,
  onVerified,
  onSignOut,
  onBackToLanding,
}) => {
  const [isChecking, setIsChecking] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');

  const handleCheck = async () => {
    setIsChecking(true);
    setError('');
    setStatusMessage('');
    try {
      await onVerified();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Ainda não detectamos a confirmação do seu e-mail. Verifique sua caixa de entrada e clique no link.'
      );
    } finally {
      setIsChecking(false);
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    setError('');
    setStatusMessage('');
    try {
      await resendFirebaseVerificationEmail(firebaseUser);
      setStatusMessage(
        `Novo link de verificação enviado para ${firebaseUser.email}. Confira também a pasta de spam.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível reenviar o e-mail de verificação.'
      );
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      <AuthBrandPanel
        imageSrc={`${import.meta.env.BASE_URL}assets/vetcare/login-puppy.png`}
        imageAlt="Filhote de Golden Retriever da VetCare"
      />

      <div className="lg:col-span-7 flex flex-col justify-between p-4 sm:p-8 lg:p-12 xl:p-16 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-[#347B55] transition-colors cursor-pointer py-1"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar à página inicial
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-sm font-semibold text-slate-600 hover:text-red-600 cursor-pointer py-1"
          >
            Sair / Usar outra conta
          </button>
        </div>

        <div className="w-full max-w-md xl:max-w-lg mx-auto my-6 sm:my-10 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EBF5EF] border border-[#58A477] text-[#2E734B] flex items-center justify-center">
            <MailCheck className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Confirme seu e-mail
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sua conta foi criada no Firebase para{' '}
              <strong className="text-slate-900">{firebaseUser.email}</strong>. Clique no link de
              verificação enviado para esse endereço para liberar o acesso ao banco de dados.
            </p>
          </div>

          {statusMessage && (
            <div className="rounded-xl border border-[#58A477] bg-[#EBF5EF] px-4 py-3 text-xs font-medium text-[#235A3A]">
              {statusMessage}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-col gap-3">
            <button
              type="button"
              disabled={isChecking}
              onClick={() => void handleCheck()}
              className="w-full h-11 rounded-full bg-[#347B55] hover:bg-[#286142] text-white font-display font-semibold text-base transition-colors cursor-pointer disabled:opacity-60"
            >
              {isChecking ? 'Verificando confirmação...' : 'Já verifiquei meu e-mail · Entrar'}
            </button>

            <button
              type="button"
              disabled={isResending}
              onClick={() => void handleResend()}
              className="w-full h-10 rounded-full border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isResending ? 'animate-spin' : ''}`} />
              {isResending ? 'Reenviando...' : 'Reenviar e-mail de verificação'}
            </button>
          </div>
        </div>

        <p className="text-center text-xs text-slate-400">
          VetCare Clínica Veterinária · Verificação exigida pelas regras de segurança do Firestore
        </p>
      </div>
    </div>
  );
};
