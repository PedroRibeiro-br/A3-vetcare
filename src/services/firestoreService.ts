import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import {
  INITIAL_ANIMALS,
  INITIAL_APPOINTMENTS,
  INITIAL_NOTIFICATIONS,
  INITIAL_STOCK,
  INITIAL_TUTORS,
} from '../data/mockData';
import {
  Animal,
  Appointment,
  ClinicNotification,
  DashboardTab,
  EspecieTipo,
  FileCategory,
  PorteTipo,
  StatusConsulta,
  StockItem,
  Tutor,
  UnidadeEstoque,
  UserAccount,
  UserFileRecord,
} from '../types';
import { db, handleFirestoreError, OperationType, storage } from './firebase';

const VALID_SPECIES: EspecieTipo[] = ['Cachorro', 'Gato', 'Ave', 'Roedor', 'Réptil', 'Outro'];
const VALID_PORTES: PorteTipo[] = ['Pequeno', 'Médio', 'Grande'];
const VALID_UNITS: UnidadeEstoque[] = ['Dose', 'Kg', 'Frasco', 'Caixa', 'Unidade'];
const VALID_STATUSES: StatusConsulta[] = [
  'Agendada',
  'Confirmada',
  'Em atendimento',
  'Concluída',
  'Cancelada',
];
const VALID_FILE_CATEGORIES: FileCategory[] = [
  'Prontuário',
  'Exame',
  'Vacina',
  'Imagem',
  'Documento',
  'Outro',
];
const VALID_TABS: DashboardTab[] = [
  'inicio',
  'animais',
  'tutores',
  'estoque',
  'consultas',
  'relatorios',
  'drive',
  'configuracoes',
];

function clampStr(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const clean = (value ?? '').trim();
  if (!clean) return fallback;
  return clean.slice(0, maxLen);
}

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function timestampToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return undefined;
}

function safeFotoUrl(url?: string): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed || trimmed.length > 1200) return '';
  return trimmed;
}

async function commitDeletesInChunks(refs: DocumentReference[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

/* -------------------------------------------------------------------------- */
/*                                USER PROFILE                                */
/* -------------------------------------------------------------------------- */

export interface UserProfileWithMeta {
  profile: UserAccount;
  createdAtIso?: string;
  updatedAtIso?: string;
}

export async function getUserProfileWithMeta(uid: string): Promise<UserProfileWithMeta | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      profile: {
        id: uid,
        login: String(d.email ?? ''),
        nome: String(d.nome ?? ''),
        cpf: String(d.cpf ?? ''),
        telefone: String(d.telefone ?? ''),
        dataNascimento: String(d.dataNascimento ?? ''),
        endereco: String(d.endereco ?? ''),
        bairro: String(d.bairro ?? ''),
        complemento: String(d.complemento ?? ''),
        numero: String(d.numero ?? ''),
        cargo: String(d.cargo ?? 'Membro da Equipe VetCare'),
      },
      createdAtIso: timestampToIso(d.createdAt),
      updatedAtIso: timestampToIso(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getUserProfile(uid: string): Promise<UserAccount | null> {
  const res = await getUserProfileWithMeta(uid);
  return res?.profile ?? null;
}

export async function ensureUserProfile(
  firebaseUser: User,
  overrides?: Partial<Omit<UserAccount, 'id'>>
): Promise<UserAccount> {
  const uid = firebaseUser.uid;
  const path = `users/${uid}`;
  try {
    const userDocRef = doc(db, 'users', uid);
    const existing = await getDoc(userDocRef);

    const email = clampStr(
      overrides?.login || firebaseUser.email || `${uid}@vetcare.app`,
      160,
      `${uid}@vetcare.app`
    );

    if (!existing.exists()) {
      const payload = {
        uid,
        email,
        nome: clampStr(
          overrides?.nome || firebaseUser.displayName || 'Usuário VetCare',
          120,
          'Usuário VetCare'
        ),
        cpf: clampStr(overrides?.cpf, 20),
        telefone: clampStr(overrides?.telefone, 30),
        dataNascimento: clampStr(overrides?.dataNascimento, 20),
        endereco: clampStr(overrides?.endereco, 160),
        bairro: clampStr(overrides?.bairro, 100),
        complemento: clampStr(overrides?.complemento, 120),
        numero: clampStr(overrides?.numero, 20),
        cargo: clampStr(overrides?.cargo || 'Membro da Equipe VetCare', 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDocRef, payload);
      return {
        id: uid,
        login: payload.email,
        nome: payload.nome,
        cpf: payload.cpf,
        telefone: payload.telefone,
        dataNascimento: payload.dataNascimento,
        endereco: payload.endereco,
        bairro: payload.bairro,
        complemento: payload.complemento,
        numero: payload.numero,
        cargo: payload.cargo,
      };
    }

    if (overrides && Object.keys(overrides).length > 0) {
      const current = existing.data();
      const pick = (overrideVal: string | undefined, currentKey: string, maxLen: number, fallback = '') => {
        const cleanOverride = (overrideVal ?? '').trim();
        const cleanCurrent = String(current[currentKey] ?? '').trim();
        return clampStr(cleanOverride || cleanCurrent, maxLen, fallback);
      };

      const updatedFields = {
        email: clampStr(overrides.login || String(current.email ?? email), 160, email),
        nome: pick(overrides.nome, 'nome', 120, 'Usuário VetCare'),
        cpf: pick(overrides.cpf, 'cpf', 20),
        telefone: pick(overrides.telefone, 'telefone', 30),
        dataNascimento: pick(overrides.dataNascimento, 'dataNascimento', 20),
        endereco: pick(overrides.endereco, 'endereco', 160),
        bairro: pick(overrides.bairro, 'bairro', 100),
        complemento: pick(overrides.complemento, 'complemento', 120),
        numero: pick(overrides.numero, 'numero', 20),
        cargo: pick(overrides.cargo, 'cargo', 100, 'Membro da Equipe VetCare'),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(userDocRef, updatedFields);
      return {
        id: uid,
        login: updatedFields.email,
        nome: updatedFields.nome,
        cpf: updatedFields.cpf,
        telefone: updatedFields.telefone,
        dataNascimento: updatedFields.dataNascimento,
        endereco: updatedFields.endereco,
        bairro: updatedFields.bairro,
        complemento: updatedFields.complemento,
        numero: updatedFields.numero,
        cargo: updatedFields.cargo,
      };
    }

    const d = existing.data();
    return {
      id: uid,
      login: String(d.email ?? email),
      nome: String(d.nome ?? ''),
      cpf: String(d.cpf ?? ''),
      telefone: String(d.telefone ?? ''),
      dataNascimento: String(d.dataNascimento ?? ''),
      endereco: String(d.endereco ?? ''),
      bairro: String(d.bairro ?? ''),
      complemento: String(d.complemento ?? ''),
      numero: String(d.numero ?? ''),
      cargo: String(d.cargo ?? 'Membro da Equipe VetCare'),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(uid: string, account: UserAccount): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      email: clampStr(account.login, 160, `${uid}@vetcare.app`),
      nome: clampStr(account.nome, 120, 'Usuário VetCare'),
      cpf: clampStr(account.cpf, 20),
      telefone: clampStr(account.telefone, 30),
      dataNascimento: clampStr(account.dataNascimento, 20),
      endereco: clampStr(account.endereco, 160),
      bairro: clampStr(account.bairro, 100),
      complemento: clampStr(account.complemento, 120),
      numero: clampStr(account.numero, 20),
      cargo: clampStr(account.cargo, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                       ENTITY PHOTO UPLOAD (STORAGE)                        */
/* -------------------------------------------------------------------------- */

export async function uploadEntityPhotoToCloud(
  uid: string,
  file: File,
  kind: 'animals' | 'tutors'
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('A foto deve ter no máximo 10 MB.');
  }

  const photoId = generateSafeId(kind === 'animals' ? 'pet' : 'tut');
  const safeName = (file.name || 'foto.jpg').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const fullStoragePath = `users/${uid}/photos/${photoId}_${safeName}`;

  try {
    const refObj = storageRef(storage, fullStoragePath);
    await uploadBytes(refObj, file, { contentType: file.type });
    return await getDownloadURL(refObj);
  } catch (storageErr: unknown) {
    const code =
      typeof storageErr === 'object' && storageErr !== null && 'code' in storageErr
        ? String((storageErr as { code?: string }).code)
        : '';
    if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
      throw new Error(
        'Sem permissão no Firebase Storage para guardar fotos. Verifique as regras de storage.rules no Firebase Console.'
      );
    }
    throw new Error(
      storageErr instanceof Error
        ? `Erro ao guardar foto: ${storageErr.message}`
        : 'Não foi possível carregar a foto para o Firebase Storage.'
    );
  }
}

/* -------------------------------------------------------------------------- */
/*                       USER FILES (STORAGE + FIRESTORE)                     */
/* -------------------------------------------------------------------------- */

export function subscribeUserFiles(
  uid: string,
  onData: (files: UserFileRecord[]) => void
): Unsubscribe {
  const path = `users/${uid}/files`;
  const q = query(collection(db, 'users', uid, 'files'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: UserFileRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId ?? uid),
          name: String(d.name ?? ''),
          mimeType: String(d.mimeType ?? 'application/octet-stream'),
          sizeBytes: Number(d.sizeBytes ?? 0),
          category: VALID_FILE_CATEGORIES.includes(d.category) ? d.category : 'Outro',
          petName: d.petName ? String(d.petName) : undefined,
          storagePath: String(d.storagePath ?? ''),
          downloadUrl: d.downloadUrl ? String(d.downloadUrl) : undefined,
          storageProvider:
            d.storageProvider === 'google-drive' ? 'google-drive' : 'firebase-storage',
          uploadedAtIso: timestampToIso(d.uploadedAt),
          updatedAtIso: timestampToIso(d.updatedAt),
        };
      });
      items.sort((a, b) => (b.uploadedAtIso ?? '').localeCompare(a.uploadedAtIso ?? ''));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function uploadUserFileToCloud(
  uid: string,
  file: File,
  category: FileCategory,
  petName?: string
): Promise<UserFileRecord> {
  if (file.size > 50 * 1024 * 1024) {
    throw new Error('O arquivo excede o limite máximo permitido de 50 MB.');
  }

  const fileId = generateSafeId('fil');
  const safeFileName = (file.name || 'arquivo')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  const fullStoragePath = `users/${uid}/files/${fileId}_${safeFileName}`.slice(0, 350);
  const mimeType = clampStr(file.type || 'application/octet-stream', 120, 'application/octet-stream');

  let downloadUrl = '';
  try {
    const refObj = storageRef(storage, fullStoragePath);
    await uploadBytes(refObj, file, { contentType: mimeType });
    downloadUrl = await getDownloadURL(refObj);
  } catch (storageErr: unknown) {
    const code =
      typeof storageErr === 'object' && storageErr !== null && 'code' in storageErr
        ? String((storageErr as { code?: string }).code)
        : '';
    if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
      throw new Error(
        'Sem permissão no Firebase Storage. Verifique as regras de storage.rules no Firebase Console para este projeto.'
      );
    }
    throw new Error(
      storageErr instanceof Error
        ? `Erro no Firebase Storage: ${storageErr.message}`
        : 'Não foi possível enviar o arquivo para o Firebase Storage.'
    );
  }

  const firestorePath = `users/${uid}/files/${fileId}`;
  try {
    const safeCategory = VALID_FILE_CATEGORIES.includes(category) ? category : 'Documento';
    const docPayload = {
      ownerId: uid,
      name: clampStr(file.name, 200, 'arquivo'),
      mimeType,
      sizeBytes: Math.max(0, Number(file.size) || 0),
      category: safeCategory,
      petName: clampStr(petName, 100),
      storagePath: fullStoragePath,
      downloadUrl: clampStr(downloadUrl, 1200),
      storageProvider: 'firebase-storage' as const,
      uploadedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'files', fileId), docPayload);
    return {
      id: fileId,
      ownerId: uid,
      name: docPayload.name,
      mimeType: docPayload.mimeType,
      sizeBytes: docPayload.sizeBytes,
      category: safeCategory,
      petName: docPayload.petName || undefined,
      storagePath: docPayload.storagePath,
      downloadUrl: docPayload.downloadUrl,
      storageProvider: 'firebase-storage',
      uploadedAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, firestorePath);
  }
}

export async function updateUserFileMetadata(
  uid: string,
  fileId: string,
  updates: { name: string; category: FileCategory; petName?: string }
): Promise<void> {
  const path = `users/${uid}/files/${fileId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'files', fileId), {
      name: clampStr(updates.name, 200, 'arquivo'),
      category: VALID_FILE_CATEGORIES.includes(updates.category) ? updates.category : 'Outro',
      petName: clampStr(updates.petName, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserFileFromCloud(
  uid: string,
  fileRecord: UserFileRecord
): Promise<void> {
  if (fileRecord.storageProvider === 'firebase-storage' && fileRecord.storagePath) {
    try {
      await deleteObject(storageRef(storage, fileRecord.storagePath));
    } catch (storageErr: unknown) {
      const code =
        typeof storageErr === 'object' && storageErr !== null && 'code' in storageErr
          ? String((storageErr as { code?: string }).code)
          : '';
      if (code !== 'storage/object-not-found') {
        throw new Error(
          storageErr instanceof Error
            ? `Não foi possível remover o arquivo do Storage: ${storageErr.message}`
            : 'Erro ao remover o arquivo do Firebase Storage.'
        );
      }
    }
  }

  const path = `users/${uid}/files/${fileRecord.id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'files', fileRecord.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                                  ANIMALS                                   */
/* -------------------------------------------------------------------------- */

export function subscribeAnimals(uid: string, onData: (animals: Animal[]) => void): Unsubscribe {
  const path = `users/${uid}/animals`;
  const q = query(collection(db, 'users', uid, 'animals'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Animal[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          nome: String(d.nome ?? ''),
          especie: VALID_SPECIES.includes(d.especie) ? d.especie : 'Outro',
          raca: String(d.raca ?? ''),
          tutorId: String(d.tutorId ?? ''),
          tutorNome: String(d.tutorNome ?? ''),
          dataNascimento: String(d.dataNascimento ?? ''),
          pesoKg: String(d.pesoKg ?? ''),
          porte: VALID_PORTES.includes(d.porte) ? d.porte : 'Médio',
          fotoUrl: d.fotoUrl ? String(d.fotoUrl) : undefined,
          ownerUid: String(d.ownerId ?? uid),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createAnimalRecord(
  uid: string,
  animal: Omit<Animal, 'id'>,
  explicitId?: string
): Promise<string> {
  const id = explicitId || generateSafeId('ani');
  const path = `users/${uid}/animals/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'animals', id), {
      ownerId: uid,
      nome: clampStr(animal.nome, 100, 'Sem nome'),
      especie: VALID_SPECIES.includes(animal.especie) ? animal.especie : 'Outro',
      raca: clampStr(animal.raca, 80),
      tutorId: clampStr(animal.tutorId, 128),
      tutorNome: clampStr(animal.tutorNome, 120),
      dataNascimento: clampStr(animal.dataNascimento, 20),
      pesoKg: clampStr(animal.pesoKg, 20),
      porte: VALID_PORTES.includes(animal.porte) ? animal.porte : 'Médio',
      fotoUrl: safeFotoUrl(animal.fotoUrl),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAnimalRecord(uid: string, animal: Animal): Promise<void> {
  const path = `users/${uid}/animals/${animal.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'animals', animal.id), {
      nome: clampStr(animal.nome, 100, 'Sem nome'),
      especie: VALID_SPECIES.includes(animal.especie) ? animal.especie : 'Outro',
      raca: clampStr(animal.raca, 80),
      tutorId: clampStr(animal.tutorId, 128),
      tutorNome: clampStr(animal.tutorNome, 120),
      dataNascimento: clampStr(animal.dataNascimento, 20),
      pesoKg: clampStr(animal.pesoKg, 20),
      porte: VALID_PORTES.includes(animal.porte) ? animal.porte : 'Médio',
      fotoUrl: safeFotoUrl(animal.fotoUrl),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAnimalRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/animals/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'animals', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                                   TUTORS                                   */
/* -------------------------------------------------------------------------- */

export function subscribeTutors(uid: string, onData: (tutors: Tutor[]) => void): Unsubscribe {
  const path = `users/${uid}/tutors`;
  const q = query(collection(db, 'users', uid, 'tutors'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Tutor[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          nome: String(d.nome ?? ''),
          cpf: String(d.cpf ?? ''),
          telefone: String(d.telefone ?? ''),
          dataNascimento: String(d.dataNascimento ?? ''),
          endereco: String(d.endereco ?? ''),
          bairro: String(d.bairro ?? ''),
          numero: String(d.numero ?? ''),
          complemento: String(d.complemento ?? ''),
          fotoUrl: d.fotoUrl ? String(d.fotoUrl) : undefined,
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createTutorRecord(uid: string, tutor: Omit<Tutor, 'id'>): Promise<void> {
  const id = generateSafeId('tut');
  const path = `users/${uid}/tutors/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'tutors', id), {
      ownerId: uid,
      nome: clampStr(tutor.nome, 120, 'Tutor'),
      cpf: clampStr(tutor.cpf, 20, '000.000.000-00'),
      telefone: clampStr(tutor.telefone, 30),
      dataNascimento: clampStr(tutor.dataNascimento, 20),
      endereco: clampStr(tutor.endereco, 160),
      bairro: clampStr(tutor.bairro, 100),
      numero: clampStr(tutor.numero, 20),
      complemento: clampStr(tutor.complemento, 120),
      fotoUrl: safeFotoUrl(tutor.fotoUrl),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTutorRecord(uid: string, tutor: Tutor): Promise<void> {
  const path = `users/${uid}/tutors/${tutor.id}`;
  const cleanName = clampStr(tutor.nome, 120, 'Tutor');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'tutors', tutor.id), {
      nome: cleanName,
      cpf: clampStr(tutor.cpf, 20, '000.000.000-00'),
      telefone: clampStr(tutor.telefone, 30),
      dataNascimento: clampStr(tutor.dataNascimento, 20),
      endereco: clampStr(tutor.endereco, 160),
      bairro: clampStr(tutor.bairro, 100),
      numero: clampStr(tutor.numero, 20),
      complemento: clampStr(tutor.complemento, 120),
      fotoUrl: safeFotoUrl(tutor.fotoUrl),
      updatedAt: serverTimestamp(),
    });

    const animalsSnap = await getDocs(
      query(collection(db, 'users', uid, 'animals'), where('ownerId', '==', uid))
    );
    animalsSnap.docs.forEach((aniDoc) => {
      if (aniDoc.data().tutorId === tutor.id && aniDoc.data().tutorNome !== cleanName) {
        batch.update(aniDoc.ref, {
          tutorNome: cleanName,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function getClientTutorId(uid: string): string {
  return `tut-user-${uid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export async function upsertOwnTutorRecord(uid: string, account: UserAccount): Promise<Tutor> {
  const tutorId = getClientTutorId(uid);
  const path = `users/${uid}/tutors/${tutorId}`;
  const cleanName = clampStr(account.nome, 120, 'Tutor');
  const cleanCpf = clampStr(account.cpf, 20, '000.000.000-00');
  const cleanTelefone = clampStr(account.telefone, 30);
  const cleanNascimento = clampStr(account.dataNascimento, 20);
  const cleanEndereco = clampStr(account.endereco, 160);
  const cleanBairro = clampStr(account.bairro, 100);
  const cleanNumero = clampStr(account.numero, 20);
  const cleanComplemento = clampStr(account.complemento, 120);

  try {
    const tutorRef = doc(db, 'users', uid, 'tutors', tutorId);
    const snap = await getDoc(tutorRef);
    if (!snap.exists()) {
      await setDoc(tutorRef, {
        ownerId: uid,
        nome: cleanName,
        cpf: cleanCpf,
        telefone: cleanTelefone,
        dataNascimento: cleanNascimento,
        endereco: cleanEndereco,
        bairro: cleanBairro,
        numero: cleanNumero,
        complemento: cleanComplemento,
        fotoUrl: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const cur = snap.data();
      const needsUpdate =
        String(cur.nome ?? '') !== cleanName ||
        String(cur.cpf ?? '') !== cleanCpf ||
        String(cur.telefone ?? '') !== cleanTelefone ||
        String(cur.dataNascimento ?? '') !== cleanNascimento ||
        String(cur.endereco ?? '') !== cleanEndereco ||
        String(cur.bairro ?? '') !== cleanBairro ||
        String(cur.numero ?? '') !== cleanNumero ||
        String(cur.complemento ?? '') !== cleanComplemento;

      if (needsUpdate) {
        await updateDoc(tutorRef, {
          nome: cleanName,
          cpf: cleanCpf,
          telefone: cleanTelefone,
          dataNascimento: cleanNascimento,
          endereco: cleanEndereco,
          bairro: cleanBairro,
          numero: cleanNumero,
          complemento: cleanComplemento,
          updatedAt: serverTimestamp(),
        });
      }
    }

    return {
      id: tutorId,
      nome: cleanName,
      cpf: cleanCpf,
      telefone: cleanTelefone,
      dataNascimento: cleanNascimento,
      endereco: cleanEndereco,
      bairro: cleanBairro,
      numero: cleanNumero,
      complemento: cleanComplemento,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTutorRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/tutors/${id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'tutors', id));
    const animalsSnap = await getDocs(
      query(collection(db, 'users', uid, 'animals'), where('ownerId', '==', uid))
    );
    animalsSnap.docs.forEach((aniDoc) => {
      if (aniDoc.data().tutorId === id) {
        batch.update(aniDoc.ref, {
          tutorId: '',
          tutorNome: 'Sem tutor vinculado',
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                                   STOCK                                    */
/* -------------------------------------------------------------------------- */

export function subscribeStock(uid: string, onData: (items: StockItem[]) => void): Unsubscribe {
  const path = `users/${uid}/stock`;
  const q = query(collection(db, 'users', uid, 'stock'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: StockItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          produto: String(d.produto ?? ''),
          categoria: String(d.categoria ?? 'Geral'),
          quantidade: Math.max(0, Number(d.quantidade ?? 0)),
          unidade: VALID_UNITS.includes(d.unidade) ? d.unidade : 'Unidade',
          estoqueMinimo: Math.max(0, Number(d.estoqueMinimo ?? 0)),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createStockRecord(uid: string, item: Omit<StockItem, 'id'>): Promise<void> {
  const id = generateSafeId('est');
  const path = `users/${uid}/stock/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'stock', id), {
      ownerId: uid,
      produto: clampStr(item.produto, 120, 'Produto'),
      categoria: clampStr(item.categoria, 60, 'Geral'),
      quantidade: Math.max(0, Number(item.quantidade) || 0),
      unidade: VALID_UNITS.includes(item.unidade) ? item.unidade : 'Unidade',
      estoqueMinimo: Math.max(0, Number(item.estoqueMinimo) || 0),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStockRecord(uid: string, item: StockItem): Promise<void> {
  const path = `users/${uid}/stock/${item.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'stock', item.id), {
      produto: clampStr(item.produto, 120, 'Produto'),
      categoria: clampStr(item.categoria, 60, 'Geral'),
      quantidade: Math.max(0, Number(item.quantidade) || 0),
      unidade: VALID_UNITS.includes(item.unidade) ? item.unidade : 'Unidade',
      estoqueMinimo: Math.max(0, Number(item.estoqueMinimo) || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustStockQuantityRecord(
  uid: string,
  id: string,
  newQuantity: number
): Promise<void> {
  const path = `users/${uid}/stock/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'stock', id), {
      quantidade: Math.max(0, newQuantity),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStockRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/stock/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'stock', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                                APPOINTMENTS                                */
/* -------------------------------------------------------------------------- */

export function subscribeAppointments(
  uid: string,
  onData: (appointments: Appointment[]) => void
): Unsubscribe {
  const path = `users/${uid}/appointments`;
  const q = query(collection(db, 'users', uid, 'appointments'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Appointment[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          horario: String(d.horario ?? ''),
          data: String(d.data ?? ''),
          animalId: String(d.animalId ?? ''),
          animalNome: String(d.animalNome ?? ''),
          tutorNome: String(d.tutorNome ?? ''),
          tipo: String(d.tipo ?? 'Consulta'),
          veterinario: String(d.veterinario ?? ''),
          status: VALID_STATUSES.includes(d.status) ? d.status : 'Agendada',
          observacoes: d.observacoes ? String(d.observacoes) : undefined,
          ownerUid: String(d.ownerId ?? uid),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createAppointmentRecord(
  uid: string,
  item: Omit<Appointment, 'id'>,
  explicitId?: string
): Promise<string> {
  const id = explicitId || generateSafeId('con');
  const path = `users/${uid}/appointments/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'appointments', id), {
      ownerId: uid,
      horario: clampStr(item.horario, 10, '09:00'),
      data: clampStr(item.data, 20, new Date().toISOString().slice(0, 10)),
      animalId: clampStr(item.animalId, 128, 'sem-id'),
      animalNome: clampStr(item.animalNome, 100, 'Paciente'),
      tutorNome: clampStr(item.tutorNome, 120),
      tipo: clampStr(item.tipo, 80, 'Consulta'),
      veterinario: clampStr(item.veterinario, 120, 'Equipe VetCare'),
      status: VALID_STATUSES.includes(item.status) ? item.status : 'Agendada',
      observacoes: clampStr(item.observacoes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAppointmentRecord(uid: string, item: Appointment): Promise<void> {
  const path = `users/${uid}/appointments/${item.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'appointments', item.id), {
      horario: clampStr(item.horario, 10, '09:00'),
      data: clampStr(item.data, 20, new Date().toISOString().slice(0, 10)),
      animalId: clampStr(item.animalId, 128, 'sem-id'),
      animalNome: clampStr(item.animalNome, 100, 'Paciente'),
      tutorNome: clampStr(item.tutorNome, 120),
      tipo: clampStr(item.tipo, 80, 'Consulta'),
      veterinario: clampStr(item.veterinario, 120, 'Equipe VetCare'),
      status: VALID_STATUSES.includes(item.status) ? item.status : 'Agendada',
      observacoes: clampStr(item.observacoes, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAppointmentStatusRecord(
  uid: string,
  id: string,
  status: StatusConsulta
): Promise<void> {
  const path = `users/${uid}/appointments/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'appointments', id), {
      status: VALID_STATUSES.includes(status) ? status : 'Agendada',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAppointmentRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/appointments/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'appointments', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                               NOTIFICATIONS                                */
/* -------------------------------------------------------------------------- */

export function subscribeNotifications(
  uid: string,
  onData: (notifications: ClinicNotification[]) => void
): Unsubscribe {
  const path = `users/${uid}/notifications`;
  const q = query(collection(db, 'users', uid, 'notifications'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ClinicNotification[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          titulo: String(d.titulo ?? ''),
          descricao: String(d.descricao ?? ''),
          horario: String(d.horario ?? ''),
          lida: Boolean(d.lida),
          targetTab: VALID_TABS.includes(d.targetTab) ? d.targetTab : 'inicio',
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function markNotificationReadRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/notifications/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', id), {
      lida: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsReadRecord(uid: string): Promise<void> {
  const path = `users/${uid}/notifications`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'notifications'), where('ownerId', '==', uid))
    );
    const unreadDocs = snap.docs.filter((d) => d.data().lida === false);
    if (unreadDocs.length === 0) return;

    const batch = writeBatch(db);
    unreadDocs.forEach((docSnap) => {
      batch.update(docSnap.ref, {
        lida: true,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                    WORKSPACE SEEDING & DATABASE REBUILD                    */
/* -------------------------------------------------------------------------- */

const workspaceLocks = new Map<string, Promise<void>>();

async function writeDefaultDatasetBatch(uid: string): Promise<void> {
  const batch = writeBatch(db);

  for (const tutor of INITIAL_TUTORS) {
    batch.set(doc(db, 'users', uid, 'tutors', tutor.id), {
      ownerId: uid,
      nome: clampStr(tutor.nome, 120, 'Tutor'),
      cpf: clampStr(tutor.cpf, 20, '000.000.000-00'),
      telefone: clampStr(tutor.telefone, 30),
      dataNascimento: clampStr(tutor.dataNascimento, 20),
      endereco: clampStr(tutor.endereco, 160),
      bairro: clampStr(tutor.bairro, 100),
      numero: clampStr(tutor.numero, 20),
      complemento: clampStr(tutor.complemento, 120),
      fotoUrl: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const animal of INITIAL_ANIMALS) {
    batch.set(doc(db, 'users', uid, 'animals', animal.id), {
      ownerId: uid,
      nome: clampStr(animal.nome, 100, 'Animal'),
      especie: animal.especie,
      raca: clampStr(animal.raca, 80),
      tutorId: clampStr(animal.tutorId, 128),
      tutorNome: clampStr(animal.tutorNome, 120),
      dataNascimento: clampStr(animal.dataNascimento, 20),
      pesoKg: clampStr(animal.pesoKg, 20),
      porte: animal.porte,
      fotoUrl: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const stockItem of INITIAL_STOCK) {
    batch.set(doc(db, 'users', uid, 'stock', stockItem.id), {
      ownerId: uid,
      produto: clampStr(stockItem.produto, 120, 'Produto'),
      categoria: clampStr(stockItem.categoria, 60, 'Geral'),
      quantidade: Math.max(0, stockItem.quantidade),
      unidade: stockItem.unidade,
      estoqueMinimo: Math.max(0, stockItem.estoqueMinimo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const appt of INITIAL_APPOINTMENTS) {
    batch.set(doc(db, 'users', uid, 'appointments', appt.id), {
      ownerId: uid,
      horario: clampStr(appt.horario, 10, '09:00'),
      data: clampStr(appt.data, 20),
      animalId: clampStr(appt.animalId, 128),
      animalNome: clampStr(appt.animalNome, 100),
      tutorNome: clampStr(appt.tutorNome, 120),
      tipo: clampStr(appt.tipo, 80),
      veterinario: clampStr(appt.veterinario, 120),
      status: appt.status,
      observacoes: clampStr(appt.observacoes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const notif of INITIAL_NOTIFICATIONS) {
    batch.set(doc(db, 'users', uid, 'notifications', notif.id), {
      ownerId: uid,
      titulo: clampStr(notif.titulo, 120, 'Aviso'),
      descricao: clampStr(notif.descricao, 300, 'Notificação da clínica'),
      horario: clampStr(notif.horario, 40, 'Agora'),
      lida: Boolean(notif.lida),
      targetTab: VALID_TABS.includes(notif.targetTab) ? notif.targetTab : 'inicio',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

const SEEDED_KEY_PREFIX = 'vetcare_seeded_';

function isWorkspaceMarkedSeeded(uid: string): boolean {
  try {
    return localStorage.getItem(`${SEEDED_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function markWorkspaceSeeded(uid: string, seeded: boolean): void {
  try {
    if (seeded) {
      localStorage.setItem(`${SEEDED_KEY_PREFIX}${uid}`, '1');
    } else {
      localStorage.removeItem(`${SEEDED_KEY_PREFIX}${uid}`);
    }
  } catch {
    // Ignore storage failures
  }
}

export async function seedInitialWorkspaceIfEmpty(uid: string): Promise<void> {
  if (isWorkspaceMarkedSeeded(uid)) {
    return;
  }

  const existingLock = workspaceLocks.get(uid);
  if (existingLock) {
    return existingLock;
  }

  const task = (async () => {
    const checkPath = `users/${uid}/notifications`;
    try {
      const notifSnap = await getDocs(
        query(collection(db, 'users', uid, 'notifications'), where('ownerId', '==', uid))
      );

      if (notifSnap.empty) {
        await setDoc(doc(db, 'users', uid, 'notifications', 'not-welcome'), {
          ownerId: uid,
          titulo: 'Bem-vindo(a) ao VetCare',
          descricao: 'Cadastre seus animais e acompanhe suas consultas diretamente no painel.',
          horario: 'Agora',
          lida: false,
          targetTab: 'consultas',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      markWorkspaceSeeded(uid, true);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, checkPath);
    } finally {
      workspaceLocks.delete(uid);
    }
  })();

  workspaceLocks.set(uid, task);
  return task;
}

export async function resetUserWorkspaceToDefaults(uid: string): Promise<void> {
  const checkPath = `users/${uid}`;
  try {
    const subcollections = ['animals', 'tutors', 'stock', 'appointments', 'notifications'] as const;
    const snapshots = await Promise.all(
      subcollections.map((sub) =>
        getDocs(query(collection(db, 'users', uid, sub), where('ownerId', '==', uid)))
      )
    );
    const refsToDelete = snapshots.flatMap((snap) => snap.docs.map((d) => d.ref));
    if (refsToDelete.length > 0) {
      await commitDeletesInChunks(refsToDelete);
    }
    await writeDefaultDatasetBatch(uid);
    markWorkspaceSeeded(uid, true);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, checkPath);
  }
}

export async function deleteOwnFirestoreWorkspace(uid: string): Promise<void> {
  const subcollections = [
    'files',
    'animals',
    'tutors',
    'stock',
    'appointments',
    'notifications',
  ] as const;
  try {
    const snapshots = await Promise.all(
      subcollections.map((sub) =>
        getDocs(query(collection(db, 'users', uid, sub), where('ownerId', '==', uid)))
      )
    );
    const refsToDelete = snapshots.flatMap((snap) => snap.docs.map((d) => d.ref));
    if (refsToDelete.length > 0) {
      await commitDeletesInChunks(refsToDelete);
    }
    await deleteDoc(doc(db, 'users', uid));
    markWorkspaceSeeded(uid, false);
  } catch {
    // Best-effort cleanup of own workspace if user doc does not exist or session is stale
  }
}

