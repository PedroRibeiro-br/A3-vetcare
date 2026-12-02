import {
  createUserWithEmailAndPassword,
  deleteUser,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { UserAccount } from '../types';
import {
  normalizeWhitespace,
  validateAddressText,
  validateBirthDate,
  validateDocumentCpf,
  validateEmailAddress,
  validateHouseNumber,
  validateNomeCompleto,
  validatePhoneBr11,
} from '../utils/validation';
import { registerUserInServerDirectory } from './adminApiService';
import { auth } from './firebase';

const PENDING_PROFILE_PREFIX = 'vetcare_pending_profile_';

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function getFirebaseAuthCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

export function mapFirebaseAuthError(error: unknown, fallback: string): string {
  const code = getFirebaseAuthCode(error);
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Este e-mail já está vinculado ao Firebase. Se os usuários foram zerados pelo administrador, faça login uma vez com ele para liberar o cadastro ou use outro e-mail.';
    case 'auth/invalid-email':
      return 'Informe um endereço de e-mail válido.';
    case 'auth/weak-password':
      return 'A senha deve ter pelo menos 6 caracteres.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'E-mail ou senha incorretos, ou conta ainda não cadastrada. Crie uma conta antes de entrar.';
    case 'auth/user-disabled':
      return 'Esta conta de usuário está desativada no Firebase.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas em sequência. Aguarde alguns instantes antes de tentar novamente.';
    case 'auth/operation-not-allowed':
      return 'O método E-mail/Senha ainda não está ativado no Firebase Console deste projeto (Authentication > Sign-in method). Ative-o no Console ou acesse com sua conta Google.';
    case 'auth/network-request-failed':
      return 'Erro de rede ao comunicar com o Firebase. Verifique sua conexão.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Login com Google cancelado.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return fallback;
  }
}

export function savePendingRegistrationProfile(
  uid: string,
  profile: Partial<Omit<UserAccount, 'id'>>
): void {
  try {
    localStorage.setItem(`${PENDING_PROFILE_PREFIX}${uid}`, JSON.stringify(profile));
  } catch {
    // Ignore storage failures
  }
}

export function loadPendingRegistrationProfile(
  uid: string
): Partial<Omit<UserAccount, 'id'>> | undefined {
  try {
    const raw = localStorage.getItem(`${PENDING_PROFILE_PREFIX}${uid}`);
    if (!raw) return undefined;
    return JSON.parse(raw) as Partial<Omit<UserAccount, 'id'>>;
  } catch {
    return undefined;
  }
}

export function clearPendingRegistrationProfile(uid: string): void {
  try {
    localStorage.removeItem(`${PENDING_PROFILE_PREFIX}${uid}`);
  } catch {
    // Ignore storage failures
  }
}

export function validateAndFormatRegistrationProfile(
  profile: Omit<UserAccount, 'id'>,
  options?: { skipEmail?: boolean }
): Omit<UserAccount, 'id'> {
  const nomeRes = validateNomeCompleto(profile.nome);
  if (!nomeRes.valid) throw new Error(nomeRes.error);

  let formattedEmail = profile.login.trim().toLowerCase();
  if (!options?.skipEmail) {
    const emailRes = validateEmailAddress(profile.login);
    if (!emailRes.valid) throw new Error(emailRes.error);
    formattedEmail = emailRes.formatted;
  }

  const cpfRes = validateDocumentCpf(profile.cpf);
  if (!cpfRes.valid) throw new Error(cpfRes.error);

  const phoneRes = validatePhoneBr11(profile.telefone, true);
  if (!phoneRes.valid) throw new Error(phoneRes.error);

  const birthRes = validateBirthDate(profile.dataNascimento, true, 12);
  if (!birthRes.valid) throw new Error(birthRes.error);

  const enderecoRes = validateAddressText(profile.endereco, 'Endereço', true, 3);
  if (!enderecoRes.valid) throw new Error(enderecoRes.error);

  const bairroRes = validateAddressText(profile.bairro, 'Bairro', true, 2);
  if (!bairroRes.valid) throw new Error(bairroRes.error);

  const numeroRes = validateHouseNumber(profile.numero, true);
  if (!numeroRes.valid) throw new Error(numeroRes.error);

  return {
    login: formattedEmail,
    nome: nomeRes.formatted,
    cpf: cpfRes.formatted,
    telefone: phoneRes.formatted,
    dataNascimento: birthRes.formatted,
    endereco: enderecoRes.formatted,
    bairro: bairroRes.formatted,
    complemento: normalizeWhitespace(profile.complemento),
    numero: numeroRes.formatted,
    cargo: normalizeWhitespace(profile.cargo) || 'Membro da Equipe VetCare',
  };
}

export async function registerWithFirebaseEmail(
  profile: Omit<UserAccount, 'id'>,
  password: string
): Promise<User> {
  if (!password || password.trim().length < 6) {
    throw new Error('A senha obrigatória deve ter pelo menos 6 caracteres válidos.');
  }

  const formattedProfile = validateAndFormatRegistrationProfile(profile);

  try {
    const cred = await createUserWithEmailAndPassword(auth, formattedProfile.login, password);
    await updateProfile(cred.user, { displayName: formattedProfile.nome });

    savePendingRegistrationProfile(cred.user.uid, formattedProfile);

    // Register immediately in server directory so Super Admin always displays newly registered users
    void registerUserInServerDirectory(cred.user, formattedProfile);

    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Even if verification email throttles right after creation, the verification screen offers resend
    }

    return cred.user;
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error, 'Não foi possível criar a conta no Firebase.'));
  }
}

export async function loginWithFirebaseEmail(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error('Informe seu e-mail e senha para entrar.');
  }
  if (!isValidEmailFormat(cleanEmail)) {
    throw new Error('Informe um e-mail válido cadastrado no Firebase.');
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return cred.user;
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error, 'Não foi possível entrar com este e-mail e senha.'));
  }
}

export async function resendFirebaseVerificationEmail(user: User): Promise<void> {
  try {
    await sendEmailVerification(user);
  } catch (error) {
    throw new Error(
      mapFirebaseAuthError(error, 'Não foi possível reenviar o e-mail de verificação.')
    );
  }
}

export async function reloadAndCheckEmailVerified(user: User): Promise<boolean> {
  try {
    await reload(user);
    if (user.emailVerified) {
      await user.getIdToken(true);
      return true;
    }
    return false;
  } catch (error) {
    throw new Error(
      mapFirebaseAuthError(error, 'Não foi possível verificar o status da sua conta.')
    );
  }
}

export async function sendFirebasePasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim();
  if (!isValidEmailFormat(cleanEmail)) {
    throw new Error('Digite um e-mail válido no campo acima para recuperar a senha.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (error) {
    throw new Error(
      mapFirebaseAuthError(error, 'Não foi possível enviar o e-mail de redefinição de senha.')
    );
  }
}

export async function releaseWipedFirebaseAccount(user: User): Promise<boolean> {
  try {
    await deleteUser(user);
    return true;
  } catch {
    try {
      await signOut(auth);
    } catch {
      // Ignore signOut failure
    }
    return false;
  }
}

