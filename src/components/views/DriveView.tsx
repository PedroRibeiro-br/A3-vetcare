import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteUserFileFromCloud,
  updateUserFileMetadata,
  uploadUserFileToCloud,
} from '../../services/firestoreService';
import {
  createDriveFolder,
  deleteDriveFile,
  DriveFileItem,
  getCurrentGoogleUser,
  getDriveAccessToken,
  initDriveAuth,
  listDriveFiles,
  renameDriveFile,
  signInWithGoogleAccount,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadFileToDrive,
} from '../../services/googleDriveAuth';
import {
  AdminUsername,
  Animal,
  Appointment,
  FileCategory,
  StockItem,
  Tutor,
  UserFileRecord,
} from '../../types';
import { GoogleSignInButton } from '../GoogleSignInButton';

interface DriveViewProps {
  firebaseUser: User | null;
  isSuperAdmin?: boolean;
  adminUsername?: AdminUsername;
  cloudFiles: UserFileRecord[];
  animals: Animal[];
  tutors: Tutor[];
  stock: StockItem[];
  appointments: Appointment[];
  onFirebaseAuthSuccess?: (user: User) => Promise<void> | void;
}

type ProviderTab = 'cloud' | 'drive';
type DriveCategoryFilter = 'Todos' | 'Pastas' | 'Documentos' | 'Imagens';
type CloudCategoryFilter = 'Todos' | FileCategory;

const FILE_CATEGORIES: FileCategory[] = [
  'Prontuário',
  'Exame',
  'Vacina',
  'Imagem',
  'Documento',
  'Outro',
];

function formatBytes(sizeValue?: string | number): string {
  if (sizeValue === undefined || sizeValue === null) return '—';
  const bytes = Number(sizeValue);
  if (Number.isNaN(bytes) || bytes === 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function getFileTypeLabel(mime: string): string {
  if (mime === 'application/vnd.google-apps.folder') return 'Pasta';
  if (mime === 'application/vnd.google-apps.document') return 'Google Docs';
  if (mime === 'application/vnd.google-apps.spreadsheet') return 'Google Sheets';
  if (mime === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mime === 'application/pdf') return 'PDF';
  if (mime.startsWith('image/')) return 'Imagem';
  if (mime === 'text/csv') return 'CSV';
  return 'Arquivo';
}

function FileIcon({ mime }: { mime: string }) {
  if (mime === 'application/vnd.google-apps.folder') {
    return <Folder className="w-5 h-5 text-[#347B55] shrink-0" />;
  }
  if (mime.startsWith('image/')) {
    return <ImageIcon className="w-5 h-5 text-[#11559E] shrink-0" />;
  }
  if (mime === 'application/vnd.google-apps.spreadsheet' || mime === 'text/csv') {
    return <FileSpreadsheet className="w-5 h-5 text-[#16A34A] shrink-0" />;
  }
  return <FileText className="w-5 h-5 text-slate-600 shrink-0" />;
}

export const DriveView: React.FC<DriveViewProps> = ({
  firebaseUser,
  isSuperAdmin = false,
  adminUsername = 'admin',
  cloudFiles,
  animals,
  tutors,
  stock,
  appointments,
  onFirebaseAuthSuccess,
}) => {
  const [providerTab, setProviderTab] = useState<ProviderTab>('cloud');

  /* ------------------------- Firebase Cloud Storage ------------------------- */
  const [cloudSearch, setCloudSearch] = useState('');
  const [cloudCategoryFilter, setCloudCategoryFilter] = useState<CloudCategoryFilter>('Todos');
  const [uploadCategory, setUploadCategory] = useState<FileCategory>('Exame');
  const [uploadPetName, setUploadPetName] = useState('');
  const [isCloudUploading, setIsCloudUploading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [cloudStatus, setCloudStatus] = useState('');
  const [isCloudAuthLoading, setIsCloudAuthLoading] = useState(false);

  const [previewTarget, setPreviewTarget] = useState<UserFileRecord | null>(null);
  const [editCloudTarget, setEditCloudTarget] = useState<UserFileRecord | null>(null);
  const [editCloudName, setEditCloudName] = useState('');
  const [editCloudCategory, setEditCloudCategory] = useState<FileCategory>('Documento');
  const [editCloudPet, setEditCloudPet] = useState('');
  const [deleteCloudTarget, setDeleteCloudTarget] = useState<UserFileRecord | null>(null);
  const [isCloudMutating, setIsCloudMutating] = useState(false);
  const [modalError, setModalError] = useState('');

  const handleCloudSignIn = async () => {
    setIsCloudAuthLoading(true);
    setCloudError('');
    try {
      const user = await signInWithGoogleAccount();
      await onFirebaseAuthSuccess?.(user);
    } catch (err: unknown) {
      setCloudError(
        err instanceof Error ? err.message : 'Não foi possível autenticar sua conta Google.'
      );
    } finally {
      setIsCloudAuthLoading(false);
    }
  };

  const handleCloudUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;

    setIsCloudUploading(true);
    setCloudError('');
    setCloudStatus('');
    try {
      const uploaded = await uploadUserFileToCloud(
        firebaseUser.uid,
        file,
        uploadCategory,
        uploadPetName
      );
      setCloudStatus(`Arquivo "${uploaded.name}" salvo com sucesso no seu armazenamento privado.`);
      setUploadPetName('');
    } catch (err: unknown) {
      setCloudError(
        err instanceof Error ? err.message : 'Falha ao carregar arquivo para a nuvem.'
      );
    } finally {
      setIsCloudUploading(false);
    }
  };

  const handleConfirmCloudEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !editCloudTarget) return;
    const cleanName = editCloudName.trim();
    if (!cleanName) {
      setModalError('Informe o nome do ficheiro.');
      return;
    }
    if (cleanName.length > 200) {
      setModalError('O nome do ficheiro deve ter no máximo 200 caracteres.');
      return;
    }
    setModalError('');
    setIsCloudMutating(true);
    setCloudError('');
    try {
      await updateUserFileMetadata(firebaseUser.uid, editCloudTarget.id, {
        name: cleanName,
        category: editCloudCategory,
        petName: editCloudPet.trim().slice(0, 100),
      });
      setCloudStatus(`Metadados de "${cleanName}" atualizados no Firestore.`);
      setEditCloudTarget(null);
    } catch (err: unknown) {
      setCloudError(err instanceof Error ? err.message : 'Erro ao atualizar arquivo.');
    } finally {
      setIsCloudMutating(false);
    }
  };

  const handleConfirmCloudDelete = async () => {
    if (!firebaseUser || !deleteCloudTarget) return;
    setIsCloudMutating(true);
    setCloudError('');
    try {
      await deleteUserFileFromCloud(firebaseUser.uid, deleteCloudTarget);
      setCloudStatus(`Arquivo "${deleteCloudTarget.name}" eliminado com segurança.`);
      setDeleteCloudTarget(null);
    } catch (err: unknown) {
      setCloudError(err instanceof Error ? err.message : 'Erro ao eliminar arquivo.');
    } finally {
      setIsCloudMutating(false);
    }
  };

  const filteredCloudFiles = useMemo(() => {
    const q = cloudSearch.trim().toLowerCase();
    return cloudFiles.filter((file) => {
      const matchesCat =
        cloudCategoryFilter === 'Todos' || file.category === cloudCategoryFilter;
      const matchesSearch =
        !q ||
        file.name.toLowerCase().includes(q) ||
        (file.petName ?? '').toLowerCase().includes(q) ||
        file.category.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [cloudFiles, cloudSearch, cloudCategoryFilter]);

  /* ------------------------------ Google Drive ------------------------------ */
  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentGoogleUser());
  const [needsDriveAuth, setNeedsDriveAuth] = useState<boolean>(() => !getDriveAccessToken());
  const [isLoggingInDrive, setIsLoggingInDrive] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);
  const [driveErrorMsg, setDriveErrorMsg] = useState('');
  const [driveStatusMsg, setDriveStatusMsg] = useState('');

  const [driveSearch, setDriveSearch] = useState('');
  const [driveCategoryFilter, setDriveCategoryFilter] = useState<DriveCategoryFilter>('Todos');

  const [createFolderModalOpen, setCreateFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('VetCare - Prontuários');

  const [renameTarget, setRenameTarget] = useState<DriveFileItem | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [deleteDriveTarget, setDeleteDriveTarget] = useState<DriveFileItem | null>(null);
  const [isMutatingDrive, setIsMutatingDrive] = useState(false);

  const fetchDriveFiles = useCallback(async (searchText?: string) => {
    setIsLoadingDrive(true);
    setDriveErrorMsg('');
    try {
      const list = await listDriveFiles(searchText);
      setDriveFiles(list);
      setNeedsDriveAuth(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao carregar arquivos.';
      if (message === 'AUTH_REQUIRED') {
        setNeedsDriveAuth(true);
      } else {
        setDriveErrorMsg(message);
      }
    } finally {
      setIsLoadingDrive(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsDriveAuth(false);
        void fetchDriveFiles();
      },
      () => {
        setNeedsDriveAuth(true);
      }
    );
    if (getDriveAccessToken()) {
      void fetchDriveFiles();
    }
    return () => unsubscribe();
  }, [fetchDriveFiles]);

  const handleGoogleDriveLogin = async () => {
    setIsLoggingInDrive(true);
    setDriveErrorMsg('');
    try {
      const { user } = await signInWithGoogleDrive();
      setGoogleUser(user);
      setNeedsDriveAuth(false);
      await fetchDriveFiles();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Não foi possível conectar com o Google Drive.';
      setDriveErrorMsg(message);
    } finally {
      setIsLoggingInDrive(false);
    }
  };

  const handleGoogleDriveLogout = async () => {
    await signOutGoogleDrive();
    setGoogleUser(null);
    setDriveFiles([]);
    setNeedsDriveAuth(true);
    setDriveStatusMsg('');
  };

  const handleDriveSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchDriveFiles(driveSearch);
  };

  const handleDriveFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingDrive(true);
    setDriveErrorMsg('');
    setDriveStatusMsg('');
    try {
      const uploaded = await uploadFileToDrive(
        file.name,
        file,
        file.type || 'application/octet-stream'
      );
      setDriveFiles((prev) => [uploaded, ...prev]);
      setDriveStatusMsg(`Arquivo "${uploaded.name}" enviado ao Google Drive.`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao enviar arquivo.';
      if (message === 'AUTH_REQUIRED') setNeedsDriveAuth(true);
      else setDriveErrorMsg(message);
    } finally {
      setIsUploadingDrive(false);
    }
  };

  const handleBackupClinicCsv = async () => {
    setIsUploadingDrive(true);
    setDriveErrorMsg('');
    setDriveStatusMsg('');
    try {
      const rows = [
        ['Tipo', 'Nome', 'Detalhe', 'Info'],
        ...animals.map((a) => ['Animal', a.nome, `${a.especie} (${a.raca})`, `Tutor: ${a.tutorNome}`]),
        ...tutors.map((t) => ['Tutor', t.nome, t.cpf, t.telefone]),
        ...stock.map((s) => ['Estoque', s.produto, `${s.quantidade} ${s.unidade}`, s.categoria]),
        ...appointments.map((c) => ['Consulta', c.animalNome, `${c.data} ${c.horario}`, c.tipo]),
      ];
      const csv =
        '\uFEFF' +
        rows
          .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
          .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const dateStamp = new Date().toISOString().slice(0, 10);
      const uploaded = await uploadFileToDrive(
        `VetCare_Backup_${dateStamp}.csv`,
        blob,
        'text/csv'
      );
      setDriveFiles((prev) => [uploaded, ...prev]);
      setDriveStatusMsg(`Backup "${uploaded.name}" salvo no seu Google Drive.`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao salvar backup no Drive.';
      if (message === 'AUTH_REQUIRED') setNeedsDriveAuth(true);
      else setDriveErrorMsg(message);
    } finally {
      setIsUploadingDrive(false);
    }
  };

  const handleConfirmCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newFolderName.trim();
    if (!cleanName) {
      setModalError('Informe o nome da pasta.');
      return;
    }
    setModalError('');
    setIsMutatingDrive(true);
    setDriveErrorMsg('');
    try {
      const created = await createDriveFolder(cleanName);
      setDriveFiles((prev) => [created, ...prev]);
      setDriveStatusMsg(`Pasta "${created.name}" criada no Google Drive.`);
      setCreateFolderModalOpen(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro ao criar pasta.';
      if (message === 'AUTH_REQUIRED') setNeedsDriveAuth(true);
      else setDriveErrorMsg(message);
    } finally {
      setIsMutatingDrive(false);
    }
  };

  const handleConfirmDriveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const cleanName = renameValue.trim();
    if (!cleanName) {
      setModalError('Informe o novo nome do arquivo.');
      return;
    }
    setModalError('');
    setIsMutatingDrive(true);
    setDriveErrorMsg('');
    try {
      const updated = await renameDriveFile(renameTarget.id, cleanName);
      setDriveFiles((prev) => prev.map((f) => (f.id === updated.id ? { ...f, ...updated } : f)));
      setDriveStatusMsg(`Arquivo renomeado para "${updated.name}".`);
      setRenameTarget(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro ao renomear arquivo.';
      if (message === 'AUTH_REQUIRED') setNeedsDriveAuth(true);
      else setDriveErrorMsg(message);
    } finally {
      setIsMutatingDrive(false);
    }
  };

  const handleConfirmDriveDelete = async () => {
    if (!deleteDriveTarget) return;
    setIsMutatingDrive(true);
    setDriveErrorMsg('');
    try {
      await deleteDriveFile(deleteDriveTarget.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== deleteDriveTarget.id));
      setDriveStatusMsg(`"${deleteDriveTarget.name}" foi excluído do Google Drive.`);
      setDeleteDriveTarget(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro ao excluir arquivo.';
      if (message === 'AUTH_REQUIRED') setNeedsDriveAuth(true);
      else setDriveErrorMsg(message);
    } finally {
      setIsMutatingDrive(false);
    }
  };

  const filteredDriveFiles = useMemo(() => {
    const q = driveSearch.trim().toLowerCase();
    return driveFiles.filter((file) => {
      const matchesSearch = !q || file.name.toLowerCase().includes(q);
      const matchesCat =
        driveCategoryFilter === 'Todos' ||
        (driveCategoryFilter === 'Pastas' &&
          file.mimeType === 'application/vnd.google-apps.folder') ||
        (driveCategoryFilter === 'Imagens' && file.mimeType.startsWith('image/')) ||
        (driveCategoryFilter === 'Documentos' &&
          file.mimeType !== 'application/vnd.google-apps.folder' &&
          !file.mimeType.startsWith('image/'));
      return matchesSearch && matchesCat;
    });
  }, [driveFiles, driveSearch, driveCategoryFilter]);

  return (
    <div className="space-y-6">
      {/* Top Provider Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Documentos &amp; Arquivos
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gerencie seus ficheiros privados no Firebase Storage ou sincronize backups com o Google Drive.
          </p>
        </div>

        <div className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-stretch sm:self-start w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setProviderTab('cloud')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              providerTab === 'cloud'
                ? 'bg-white text-[#347B55] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Cloud className="w-4 h-4" />
            Meus Arquivos ({cloudFiles.length})
          </button>
          <button
            type="button"
            onClick={() => setProviderTab('drive')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              providerTab === 'drive'
                ? 'bg-white text-[#347B55] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            Google Drive
          </button>
        </div>
      </div>

      {/* ==================================================================== */}
      {/*                TAB 1: FIREBASE STORAGE + FIRESTORE                   */}
      {/* ==================================================================== */}
      {providerTab === 'cloud' && (
        <>
          {!firebaseUser ? (
            <div className="rounded-2xl border border-slate-200 bg-[#F6FAF7] p-8 sm:p-10 max-w-2xl space-y-5">
              <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#347B55]">
                <Cloud className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Inicie sessão para gerir os seus ficheiros privados
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Os seus prontuários, exames e imagens ficam isolados por conta no Firebase Storage
                  e os metadados (nome, categoria e data de carregamento) são guardados no Firestore
                  apenas para o seu utilizador autenticado.
                </p>
                {isSuperAdmin && (
                  <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                    Você está conectado como administrador local (<strong>{adminUsername}</strong>). A aba
                    &ldquo;Meus Arquivos&rdquo; do Firebase Storage pertence a usuários individuais
                    autenticados no Firebase; utilize a aba <strong>Google Drive</strong> ao lado para
                    enviar backups e documentos desta clínica.
                  </p>
                )}
              </div>
              {cloudError && (
                <p role="alert" className="text-sm font-medium text-red-600">
                  {cloudError}
                </p>
              )}
              {!isSuperAdmin && (
                <GoogleSignInButton
                  onClick={handleCloudSignIn}
                  disabled={isCloudAuthLoading}
                  label={isCloudAuthLoading ? 'Autenticando...' : 'Sign in with Google'}
                />
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Upload Bar */}
              <div className="rounded-2xl border border-slate-200 bg-[#F6FAF7] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                  <div>
                    <label
                      htmlFor="cloud-upload-cat"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Categoria do ficheiro
                    </label>
                    <select
                      id="cloud-upload-cat"
                      value={uploadCategory}
                      onChange={(e) => setUploadCategory(e.target.value as FileCategory)}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#347B55]"
                    >
                      {FILE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="cloud-upload-pet"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Paciente / Pet (opcional)
                    </label>
                    <input
                      id="cloud-upload-pet"
                      type="text"
                      list="cloud-pets-list"
                      value={uploadPetName}
                      onChange={(e) => setUploadPetName(e.target.value)}
                      placeholder="Ex: Buddy, Luna..."
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#347B55]"
                    />
                    <datalist id="cloud-pets-list">
                      {animals.map((a) => (
                        <option key={a.id} value={a.nome} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <label className="inline-flex items-center justify-center gap-2 px-5 h-10 rounded-lg bg-[#58A477] hover:bg-[#347B55] text-white font-display text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {isCloudUploading ? 'Carregando...' : 'Carregar Ficheiro'}
                  <input
                    type="file"
                    onChange={handleCloudUpload}
                    disabled={isCloudUploading}
                    className="sr-only"
                  />
                </label>
              </div>

              {cloudStatus && (
                <div className="px-4 py-3 rounded-xl bg-[#EBF5EF] border border-[#58A477] text-sm font-medium text-[#286142]">
                  {cloudStatus}
                </div>
              )}
              {cloudError && (
                <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm font-medium text-red-700">
                  {cloudError}
                </div>
              )}

              {/* Filters & Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full">
                  {(['Todos', ...FILE_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCloudCategoryFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        cloudCategoryFilter === cat
                          ? 'bg-white text-[#347B55] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={cloudSearch}
                    onChange={(e) => setCloudSearch(e.target.value)}
                    placeholder="Buscar ficheiro ou paciente..."
                    aria-label="Buscar nos meus arquivos"
                    className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#347B55]"
                  />
                </div>
              </div>

              {/* Mobile Cloud Files Cards (< md) */}
              <div className="md:hidden rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
                {filteredCloudFiles.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-700">
                      Nenhum ficheiro carregado ainda nesta categoria.
                    </p>
                    <p className="text-xs text-slate-500">
                      Selecione uma categoria acima e clique em &ldquo;Carregar Ficheiro&rdquo; para
                      guardar documentos privados na sua conta.
                    </p>
                  </div>
                ) : (
                  filteredCloudFiles.map((file) => (
                    <div key={file.id} className="p-4 space-y-2.5 bg-white/50">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <FileIcon mime={file.mimeType} />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-slate-900 text-sm truncate">
                              {file.name}
                            </div>
                            {file.petName && (
                              <div className="text-xs text-slate-500 truncate">
                                Paciente: {file.petName}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="inline-flex px-2 py-0.5 rounded-md bg-[#EBF5EF] text-[#286142] text-xs font-semibold shrink-0">
                          {file.category}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatDateTime(file.uploadedAtIso)} · {formatBytes(file.sizeBytes)}
                        </div>
                        <div className="flex items-center gap-1">
                          {file.downloadUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewTarget(file)}
                              aria-label={`Visualizar ${file.name}`}
                              className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-[#11559E] hover:bg-white transition-colors cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setModalError('');
                              setEditCloudTarget(file);
                              setEditCloudName(file.name);
                              setEditCloudCategory(file.category);
                              setEditCloudPet(file.petName ?? '');
                            }}
                            aria-label={`Editar ${file.name}`}
                            className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-[#347B55] hover:bg-white transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteCloudTarget(file)}
                            aria-label={`Eliminar ${file.name}`}
                            className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Files Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <div className="min-w-[680px]">
                  <div className="grid grid-cols-12 px-5 py-2.5 text-sm font-bold text-slate-900">
                    <div className="col-span-4">Ficheiro</div>
                    <div className="col-span-2">Categoria</div>
                    <div className="col-span-3">Data de Carregamento</div>
                    <div className="col-span-1 text-right">Tamanho</div>
                    <div className="col-span-2 text-right">Ações</div>
                  </div>

                  <div className="rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
                    {filteredCloudFiles.length === 0 ? (
                      <div className="py-12 px-6 text-center space-y-2">
                        <p className="text-sm font-medium text-slate-700">
                          Nenhum ficheiro carregado ainda nesta categoria.
                        </p>
                        <p className="text-xs text-slate-500">
                          Selecione uma categoria acima e clique em &ldquo;Carregar Ficheiro&rdquo;
                          para guardar documentos privados na sua conta.
                        </p>
                      </div>
                    ) : (
                      filteredCloudFiles.map((file) => (
                        <div
                          key={file.id}
                          className="grid grid-cols-12 items-center px-5 py-3.5 text-sm text-slate-800 hover:bg-white/75 transition-colors"
                        >
                          <div className="col-span-4 flex items-center gap-3 min-w-0 pr-3">
                            <FileIcon mime={file.mimeType} />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 truncate">{file.name}</div>
                              {file.petName && (
                                <div className="text-xs text-slate-500 truncate">
                                  Paciente: {file.petName}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="col-span-2">
                            <span className="inline-flex px-2.5 py-0.5 rounded-md bg-[#EBF5EF] text-[#286142] text-xs font-semibold">
                              {file.category}
                            </span>
                          </div>
                          <div className="col-span-3 font-mono text-xs text-slate-600 tabular-nums">
                            {formatDateTime(file.uploadedAtIso)}
                          </div>
                          <div className="col-span-1 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {formatBytes(file.sizeBytes)}
                          </div>
                          <div className="col-span-2 flex items-center justify-end gap-1">
                            {file.downloadUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewTarget(file)}
                                aria-label={`Visualizar ${file.name}`}
                                className="p-2 rounded-lg text-slate-700 hover:text-[#11559E] hover:bg-white transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setModalError('');
                                setEditCloudTarget(file);
                                setEditCloudName(file.name);
                                setEditCloudCategory(file.category);
                                setEditCloudPet(file.petName ?? '');
                              }}
                              aria-label={`Editar ${file.name}`}
                              className="p-2 rounded-lg text-slate-700 hover:text-[#347B55] hover:bg-white transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteCloudTarget(file)}
                              aria-label={`Eliminar ${file.name}`}
                              className="p-2 rounded-lg text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================================================================== */}
      {/*                         TAB 2: GOOGLE DRIVE                          */}
      {/* ==================================================================== */}
      {providerTab === 'drive' && (
        <>
          {needsDriveAuth ? (
            <div className="rounded-2xl border border-slate-200 bg-[#F6FAF7] p-8 sm:p-10 max-w-2xl space-y-5">
              <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#347B55]">
                <HardDrive className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Conectar ao Google Drive
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Com a sua permissão, o VetCare pode listar seus arquivos do Drive, enviar laudos e
                  exames em PDF ou imagem, criar pastas para a clínica e salvar backups em CSV.
                </p>
              </div>

              {driveErrorMsg && (
                <p role="alert" className="text-sm font-medium text-red-600">
                  {driveErrorMsg}
                </p>
              )}

              <div className="pt-1">
                <GoogleSignInButton
                  onClick={handleGoogleDriveLogin}
                  disabled={isLoggingInDrive}
                  label={isLoggingInDrive ? 'Conectando...' : 'Sign in with Google'}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                {googleUser && (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    {googleUser.photoURL && (
                      <img
                        src={googleUser.photoURL}
                        alt={googleUser.displayName || 'Conta Google'}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full object-cover"
                      />
                    )}
                    <span>Conectado ao Drive: {googleUser.email || googleUser.displayName}</span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={handleGoogleDriveLogout}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-red-600 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Desconectar
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError('');
                      setCreateFolderModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4 text-[#347B55]" />
                    Nova Pasta
                  </button>

                  <button
                    type="button"
                    onClick={handleBackupClinicCsv}
                    disabled={isUploadingDrive}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#347B55] bg-[#EBF5EF] hover:bg-[#DCEEE3] text-[#286142] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Salvar Backup CSV
                  </button>

                  <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#347B55] text-white font-display text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    {isUploadingDrive ? 'Enviando...' : 'Enviar para o Drive'}
                    <input
                      type="file"
                      onChange={handleDriveFileUpload}
                      disabled={isUploadingDrive}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {driveStatusMsg && (
                <div className="px-4 py-3 rounded-xl bg-[#EBF5EF] border border-[#58A477] text-sm font-medium text-[#286142]">
                  {driveStatusMsg}
                </div>
              )}
              {driveErrorMsg && (
                <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm font-medium text-red-700">
                  {driveErrorMsg}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full">
                  {(['Todos', 'Pastas', 'Documentos', 'Imagens'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDriveCategoryFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        driveCategoryFilter === cat
                          ? 'bg-white text-[#347B55] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleDriveSearchSubmit} className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-72">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={driveSearch}
                      onChange={(e) => setDriveSearch(e.target.value)}
                      placeholder="Buscar no Google Drive..."
                      aria-label="Buscar arquivos no Google Drive"
                      className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#347B55]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchDriveFiles(driveSearch)}
                    aria-label="Atualizar lista de arquivos"
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoadingDrive ? 'animate-spin' : ''}`} />
                  </button>
                </form>
              </div>

              {/* Mobile Drive Cards (< md) */}
              <div className="md:hidden rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
                {isLoadingDrive ? (
                  <div className="p-4 space-y-3">
                    {[1, 2, 3].map((row) => (
                      <div key={row} className="h-16 rounded-lg bg-slate-200/70 animate-pulse" />
                    ))}
                  </div>
                ) : filteredDriveFiles.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-3">
                    <p className="text-sm text-slate-600">
                      Nenhum arquivo encontrado no Google Drive para este filtro.
                    </p>
                    <button
                      type="button"
                      onClick={handleBackupClinicCsv}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#347B55] text-white text-sm font-semibold cursor-pointer"
                    >
                      Enviar Primeiro Backup da Clínica
                    </button>
                  </div>
                ) : (
                  filteredDriveFiles.map((file) => (
                    <div key={file.id} className="p-4 space-y-2.5 bg-white/50">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <FileIcon mime={file.mimeType} />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-slate-900 text-sm truncate">
                              {file.name}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {getFileTypeLabel(file.mimeType)}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatDate(file.modifiedTime)} · {formatBytes(file.size)}
                        </div>
                        <div className="flex items-center gap-1">
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Abrir ${file.name} no Google Drive`}
                              className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-[#11559E] hover:bg-white transition-colors"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setModalError('');
                              setRenameTarget(file);
                              setRenameValue(file.name);
                            }}
                            aria-label={`Renomear ${file.name}`}
                            className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-[#347B55] hover:bg-white transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteDriveTarget(file)}
                            aria-label={`Excluir ${file.name}`}
                            className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Drive Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <div className="min-w-[640px]">
                  <div className="grid grid-cols-12 px-5 py-2.5 text-sm font-bold text-slate-900">
                    <div className="col-span-5">Arquivo</div>
                    <div className="col-span-2">Tipo</div>
                    <div className="col-span-2">Modificado</div>
                    <div className="col-span-1 text-right">Tamanho</div>
                    <div className="col-span-2 text-right">Ações</div>
                  </div>

                  <div className="rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
                    {isLoadingDrive ? (
                      <div className="p-6 space-y-3">
                        {[1, 2, 3, 4].map((row) => (
                          <div key={row} className="h-10 rounded-lg bg-slate-200/70 animate-pulse" />
                        ))}
                      </div>
                    ) : filteredDriveFiles.length === 0 ? (
                      <div className="py-12 px-6 text-center space-y-3">
                        <p className="text-sm text-slate-600">
                          Nenhum arquivo encontrado no Google Drive para este filtro.
                        </p>
                        <button
                          type="button"
                          onClick={handleBackupClinicCsv}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#347B55] text-white text-sm font-semibold cursor-pointer"
                        >
                          Enviar Primeiro Backup da Clínica
                        </button>
                      </div>
                    ) : (
                      filteredDriveFiles.map((file) => (
                        <div
                          key={file.id}
                          className="grid grid-cols-12 items-center px-5 py-3.5 text-sm text-slate-800 hover:bg-white/75 transition-colors"
                        >
                          <div className="col-span-5 flex items-center gap-3 min-w-0 pr-3">
                            <FileIcon mime={file.mimeType} />
                            <span className="font-medium text-slate-900 truncate">{file.name}</span>
                          </div>
                          <div className="col-span-2 text-xs text-slate-600">
                            {getFileTypeLabel(file.mimeType)}
                          </div>
                          <div className="col-span-2 font-mono text-xs text-slate-600 tabular-nums">
                            {formatDate(file.modifiedTime)}
                          </div>
                          <div className="col-span-1 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {formatBytes(file.size)}
                          </div>
                          <div className="col-span-2 flex items-center justify-end gap-1.5">
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Abrir ${file.name} no Google Drive`}
                                className="p-2 rounded-lg text-slate-700 hover:text-[#11559E] hover:bg-white transition-colors"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setModalError('');
                                setRenameTarget(file);
                                setRenameValue(file.name);
                              }}
                              aria-label={`Renomear ${file.name}`}
                              className="p-2 rounded-lg text-slate-700 hover:text-[#347B55] hover:bg-white transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteDriveTarget(file)}
                              aria-label={`Excluir ${file.name}`}
                              className="p-2 rounded-lg text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================================================================== */}
      {/*                      CLOUD FILE PREVIEW & MODALS                     */}
      {/* ==================================================================== */}
      {previewTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-cloud-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h2 id="preview-cloud-title" className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                  {previewTarget.name}
                </h2>
                <p className="text-xs text-slate-500">
                  {previewTarget.category} · Carregado em {formatDateTime(previewTarget.uploadedAtIso)} ·{' '}
                  {formatBytes(previewTarget.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                aria-label="Fechar visualização"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 bg-slate-50 flex-1 min-h-0 overflow-auto flex items-center justify-center">
              {previewTarget.downloadUrl && previewTarget.mimeType.startsWith('image/') ? (
                <img
                  src={previewTarget.downloadUrl}
                  alt={previewTarget.name}
                  className="max-h-[55vh] w-auto rounded-lg object-contain"
                />
              ) : previewTarget.downloadUrl && previewTarget.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewTarget.name}
                  src={previewTarget.downloadUrl}
                  className="w-full h-[55vh] rounded-lg border border-slate-200 bg-white"
                />
              ) : (
                <div className="text-center py-8 space-y-3">
                  <FileText className="w-12 h-12 text-slate-400 mx-auto" />
                  <p className="text-sm text-slate-600">
                    Pré-visualização embutida indisponível para este formato ({previewTarget.mimeType}).
                  </p>
                </div>
              )}
            </div>

            <div className="px-4 sm:px-6 py-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Fechar
              </button>
              {previewTarget.downloadUrl && (
                <a
                  href={previewTarget.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2 rounded-lg bg-[#347B55] hover:bg-[#286142] text-white text-sm font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Abrir / Baixar Ficheiro
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {editCloudTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-cloud-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmCloudEdit}
            noValidate
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
          >
            <h2 id="edit-cloud-title" className="font-display text-lg font-bold text-slate-900">
              Editar metadados do ficheiro
            </h2>
            <div>
              <label htmlFor="edit-cloud-name" className="block text-sm font-medium text-slate-700 mb-1">
                Nome do ficheiro <span className="text-red-600">*</span>
              </label>
              <input
                id="edit-cloud-name"
                type="text"
                required
                maxLength={200}
                value={editCloudName}
                onChange={(e) => {
                  setEditCloudName(e.target.value);
                  if (modalError) setModalError('');
                }}
                className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#347B55]"
              />
            </div>
            <div>
              <label htmlFor="edit-cloud-cat" className="block text-sm font-medium text-slate-700 mb-1">
                Categoria
              </label>
              <select
                id="edit-cloud-cat"
                value={editCloudCategory}
                onChange={(e) => setEditCloudCategory(e.target.value as FileCategory)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-[#347B55]"
              >
                {FILE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-cloud-pet" className="block text-sm font-medium text-slate-700 mb-1">
                Paciente / Pet
              </label>
              <input
                id="edit-cloud-pet"
                type="text"
                maxLength={100}
                value={editCloudPet}
                onChange={(e) => setEditCloudPet(e.target.value)}
                placeholder="Nome do animal (opcional)"
                className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#347B55]"
              />
            </div>
            {modalError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {modalError}
              </p>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setEditCloudTarget(null);
                }}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isCloudMutating}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-[#347B55] hover:bg-[#286142] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {isCloudMutating ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteCloudTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-cloud-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <h2 id="delete-cloud-title" className="font-display text-lg font-bold text-slate-900">
              Eliminar ficheiro da nuvem?
            </h2>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja eliminar permanentemente <strong>{deleteCloudTarget.name}</strong>{' '}
              do armazenamento e do Firestore? Esta ação não pode ser desfeita.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteCloudTarget(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmCloudDelete}
                disabled={isCloudMutating}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {isCloudMutating ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/*                          GOOGLE DRIVE MODALS                         */}
      {/* ==================================================================== */}
      {createFolderModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-folder-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmCreateFolder}
            noValidate
            className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
          >
            <h2 id="create-folder-title" className="font-display text-lg font-bold text-slate-900">
              Criar pasta no Google Drive
            </h2>
            <div>
              <label htmlFor="drive-folder-name" className="block text-sm font-medium text-slate-700 mb-1">
                Nome da pasta <span className="text-red-600">*</span>
              </label>
              <input
                id="drive-folder-name"
                type="text"
                required
                maxLength={120}
                value={newFolderName}
                onChange={(e) => {
                  setNewFolderName(e.target.value);
                  if (modalError) setModalError('');
                }}
                className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#347B55]"
              />
            </div>
            {modalError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {modalError}
              </p>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setCreateFolderModalOpen(false);
                }}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isMutatingDrive}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-[#347B55] hover:bg-[#286142] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {isMutatingDrive ? 'Criando...' : 'Criar Pasta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-drive-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmDriveRename}
            noValidate
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
          >
            <h2 id="rename-drive-title" className="font-display text-lg font-bold text-slate-900">
              Confirmar alteração no Google Drive
            </h2>
            <p className="text-sm text-slate-600">
              Deseja renomear o arquivo <strong>{renameTarget.name}</strong> diretamente na sua
              conta do Google Drive?
            </p>
            <div>
              <label htmlFor="rename-drive-input" className="block text-sm font-medium text-slate-700 mb-1">
                Novo nome <span className="text-red-600">*</span>
              </label>
              <input
                id="rename-drive-input"
                type="text"
                required
                maxLength={200}
                value={renameValue}
                onChange={(e) => {
                  setRenameValue(e.target.value);
                  if (modalError) setModalError('');
                }}
                className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#347B55]"
              />
            </div>
            {modalError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {modalError}
              </p>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setRenameTarget(null);
                }}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isMutatingDrive}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-[#347B55] hover:bg-[#286142] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {isMutatingDrive ? 'Salvando...' : 'Confirmar Alteração'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteDriveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-drive-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <h2 id="delete-drive-title" className="font-display text-lg font-bold text-slate-900">
              Excluir arquivo do Google Drive?
            </h2>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir permanentemente <strong>{deleteDriveTarget.name}</strong>{' '}
              do seu Google Drive? Esta ação não pode ser desfeita.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteDriveTarget(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDriveDelete}
                disabled={isMutatingDrive}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {isMutatingDrive ? 'Excluindo...' : 'Excluir do Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
