export type AppRoute = 'landing' | 'login' | 'register' | 'app';

export type DashboardTab =
  | 'inicio'
  | 'animais'
  | 'tutores'
  | 'estoque'
  | 'consultas'
  | 'relatorios'
  | 'drive'
  | 'configuracoes'
  | 'admin-contas';

export type AdminUsername = 'admin' | 'vetcareadm';
export type AdminRole = 'superadmin' | 'clinic_admin';

export interface AdminSessionInfo {
  token: string;
  username: AdminUsername;
  nome: string;
  cargo: string;
  role: AdminRole;
}

export interface ManagedAccountRecord {
  uid: string;
  email: string;
  nome: string;
  cpf: string;
  telefone: string;
  cargo: string;
  role: 'user';
  status: 'active' | 'blocked';
  emailVerified?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
}

export interface AdminSetupStatus {
  configured: boolean;
  usesEnvPasscode: boolean;
  adminLogin: AdminUsername;
  superAdminConfigured?: boolean;
  clinicAdminConfigured?: boolean;
  totalUsers: number;
  lastResetAt: string;
}

export interface UserAccount {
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

export type FileCategory = 'Prontuário' | 'Exame' | 'Vacina' | 'Imagem' | 'Documento' | 'Outro';

export interface UserFileRecord {
  id: string;
  ownerId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: FileCategory;
  petName?: string;
  storagePath: string;
  downloadUrl?: string;
  storageProvider: 'firebase-storage' | 'google-drive';
  uploadedAtIso?: string;
  updatedAtIso?: string;
}

export type EspecieTipo = 'Cachorro' | 'Gato' | 'Ave' | 'Roedor' | 'Réptil' | 'Outro';
export type PorteTipo = 'Pequeno' | 'Médio' | 'Grande';

export interface Animal {
  id: string;
  nome: string;
  especie: EspecieTipo;
  raca: string;
  tutorId: string;
  tutorNome: string;
  dataNascimento: string;
  pesoKg: string;
  porte: PorteTipo;
  fotoUrl?: string;
  ownerUid?: string;
  ownerNome?: string;
  ownerEmail?: string;
  updatedAt?: string;
}

export interface Tutor {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  dataNascimento: string;
  endereco: string;
  bairro: string;
  numero: string;
  complemento: string;
  fotoUrl?: string;
}

export type UnidadeEstoque = 'Dose' | 'Kg' | 'Frasco' | 'Caixa' | 'Unidade';

export interface StockItem {
  id: string;
  produto: string;
  categoria: string;
  quantidade: number;
  unidade: UnidadeEstoque;
  estoqueMinimo: number;
}

export type StatusConsulta = 'Agendada' | 'Confirmada' | 'Em atendimento' | 'Concluída' | 'Cancelada';

export interface Appointment {
  id: string;
  horario: string;
  data: string;
  animalId: string;
  animalNome: string;
  tutorNome: string;
  tipo: string;
  veterinario: string;
  status: StatusConsulta;
  observacoes?: string;
  ownerUid?: string;
  ownerNome?: string;
  ownerEmail?: string;
  updatedAt?: string;
}

export interface ClinicNotification {
  id: string;
  titulo: string;
  descricao: string;
  horario: string;
  lida: boolean;
  targetTab: DashboardTab;
}
