import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  PawPrint,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { uploadEntityPhotoToCloud } from '../../services/firestoreService';
import { Animal, EspecieTipo, PorteTipo, Tutor } from '../../types';
import {
  formatWeightInput,
  validateAnimalBirthDate,
  validateAnimalWeightKg,
  validateEntityName,
} from '../../utils/validation';

interface AnimaisViewProps {
  animals: Animal[];
  tutors: Tutor[];
  firebaseUser?: User | null;
  canManageTutors?: boolean;
  defaultTutorName?: string;
  ownTutorId?: string;
  isAdminView?: boolean;
  currentUserId?: string;
  onAddAnimal: (animal: Omit<Animal, 'id'>) => Promise<void> | void;
  onUpdateAnimal: (animal: Animal) => Promise<void> | void;
  onDeleteAnimal: (id: string) => Promise<void> | void;
}

const ITEMS_PER_PAGE = 5;

const GENERIC_TUTOR_NAMES = new Set([
  'sem tutor vinculado',
  'usuário vetcare',
  'usuario vetcare',
  'tutor',
  'dra. camila nogueira',
  'membro da equipe vetcare',
]);

function isGenericTutorName(value?: string): boolean {
  const clean = (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return !clean || GENERIC_TUTOR_NAMES.has(clean);
}

const EMPTY_FORM: Omit<Animal, 'id'> = {
  nome: '',
  especie: 'Cachorro',
  raca: '',
  tutorId: '',
  tutorNome: '',
  dataNascimento: '',
  pesoKg: '',
  porte: 'Médio',
  fotoUrl: '',
};

export const AnimaisView: React.FC<AnimaisViewProps> = ({
  animals,
  tutors,
  firebaseUser,
  canManageTutors = true,
  defaultTutorName = '',
  ownTutorId = '',
  isAdminView = false,
  currentUserId,
  onAddAnimal,
  onUpdateAnimal,
  onDeleteAnimal,
}) => {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<Animal, 'id'>>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [search, setSearch] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState<'Todos' | 'Cachorro' | 'Gato'>('Todos');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Animal | null>(null);

  const canModifyAnimal = (animal: Animal) =>
    isAdminView || (Boolean(currentUserId) && animal.ownerUid === currentUserId);

  const visibleAnimals = useMemo(() => {
    if (isAdminView) return animals;
    if (!currentUserId) return [];
    return animals.filter((a) => a.ownerUid === currentUserId);
  }, [animals, isAdminView, currentUserId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleAnimals.filter((a) => {
      const matchesSpecies = speciesFilter === 'Todos' || a.especie === speciesFilter;
      const matchesQuery =
        !q ||
        a.nome.toLowerCase().includes(q) ||
        a.raca.toLowerCase().includes(q) ||
        a.tutorNome.toLowerCase().includes(q);
      return matchesSpecies && matchesQuery;
    });
  }, [visibleAnimals, search, speciesFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  const effectiveDefaultTutorName = !isGenericTutorName(defaultTutorName)
    ? defaultTutorName.trim()
    : '';

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      tutorId: canManageTutors ? tutors[0]?.id ?? '' : ownTutorId,
      tutorNome: canManageTutors
        ? tutors[0]?.nome ?? effectiveDefaultTutorName
        : effectiveDefaultTutorName,
    });
    setFormError('');
    setMode('form');
  };

  const openEditForm = (animal: Animal) => {
    if (!canModifyAnimal(animal)) return;
    setEditingId(animal.id);
    const matchingTutor = tutors.find((t) => t.id === animal.tutorId);
    const nonGenericAnimalTutor = !isGenericTutorName(animal.tutorNome) ? animal.tutorNome : '';
    setForm({
      nome: animal.nome,
      especie: animal.especie,
      raca: animal.raca,
      tutorId: canManageTutors
        ? matchingTutor?.id ?? (nonGenericAnimalTutor ? '__custom__' : '')
        : ownTutorId || matchingTutor?.id || animal.tutorId || '',
      tutorNome: canManageTutors
        ? matchingTutor?.nome ?? (nonGenericAnimalTutor || effectiveDefaultTutorName || 'Sem tutor vinculado')
        : effectiveDefaultTutorName || matchingTutor?.nome || nonGenericAnimalTutor,
      dataNascimento: animal.dataNascimento,
      pesoKg: animal.pesoKg,
      porte: animal.porte,
      fotoUrl: animal.fotoUrl ?? '',
      ownerUid: animal.ownerUid,
      ownerNome: animal.ownerNome,
      ownerEmail: animal.ownerEmail,
    });
    setFormError('');
    setMode('form');
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError('');

    if (firebaseUser) {
      setIsUploadingPhoto(true);
      try {
        const url = await uploadEntityPhotoToCloud(firebaseUser.uid, file, 'animals');
        setForm((prev) => ({ ...prev, fotoUrl: url }));
      } catch (err: unknown) {
        setFormError(
          err instanceof Error ? err.message : 'Não foi possível carregar a foto do animal.'
        );
      } finally {
        setIsUploadingPhoto(false);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, fotoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const nomeRes = validateEntityName(form.nome, 'Nome do Animal', true, 2, 100);
    if (!nomeRes.valid) {
      setFormError(nomeRes.error ?? 'Informe um nome válido para o animal.');
      return;
    }

    if (!form.especie) {
      setFormError('Selecione a espécie do animal.');
      return;
    }

    const racaRes = validateEntityName(form.raca, 'Raça', false, 2, 80);
    if (!racaRes.valid) {
      setFormError(racaRes.error ?? 'Informe uma raça válida.');
      return;
    }

    let resolvedTutorId = '';
    let resolvedTutorNome = '';

    if (canManageTutors && tutors.length > 0 && form.tutorId !== '__custom__') {
      const selectedTutor = tutors.find((t) => t.id === form.tutorId);
      if (!selectedTutor) {
        setFormError('Selecione um tutor responsável válido.');
        return;
      }
      resolvedTutorId = selectedTutor.id;
      resolvedTutorNome = selectedTutor.nome;
    } else if (!canManageTutors) {
      const tutorText =
        effectiveDefaultTutorName ||
        (!isGenericTutorName(form.tutorNome) ? form.tutorNome : '');
      const tutorNameRes = validateEntityName(tutorText, 'Tutor Responsável', true, 2, 120);
      if (!tutorNameRes.valid || isGenericTutorName(tutorNameRes.formatted)) {
        setFormError('Atualize seu nome completo na aba Configurações antes de cadastrar um animal.');
        return;
      }
      resolvedTutorId = ownTutorId || form.tutorId || '';
      resolvedTutorNome = tutorNameRes.formatted;
    } else {
      const tutorText = form.tutorNome || effectiveDefaultTutorName;
      const tutorNameRes = validateEntityName(tutorText, 'Tutor Responsável', true, 2, 120);
      if (!tutorNameRes.valid) {
        setFormError(tutorNameRes.error ?? 'Informe o nome do tutor responsável.');
        return;
      }
      resolvedTutorId = '';
      resolvedTutorNome = tutorNameRes.formatted;
    }

    const birthRes = validateAnimalBirthDate(form.dataNascimento, false);
    if (!birthRes.valid) {
      setFormError(birthRes.error ?? 'Data de nascimento inválida.');
      return;
    }

    const weightRes = validateAnimalWeightKg(form.pesoKg, false);
    if (!weightRes.valid) {
      setFormError(weightRes.error ?? 'Informe um peso válido em kg.');
      return;
    }

    const payload: Omit<Animal, 'id'> = {
      ...form,
      nome: nomeRes.formatted,
      raca: racaRes.formatted || 'SRD',
      tutorId: resolvedTutorId,
      tutorNome: resolvedTutorNome,
      dataNascimento: birthRes.formatted,
      pesoKg: weightRes.formatted,
    };

    setIsSaving(true);
    try {
      if (editingId) {
        await onUpdateAnimal({ id: editingId, ...payload });
      } else {
        await onAddAnimal(payload);
      }
      setMode('list');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível salvar os dados do animal.');
    } finally {
      setIsSaving(false);
    }
  };

  if (mode === 'form') {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMode('list')}
            aria-label="Voltar para lista de animais"
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-800 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-2xl font-bold text-slate-900 uppercase tracking-tight">
            {editingId ? 'Editar Animal' : 'Cadastrar Animal'}
          </h1>
        </div>

        <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-start" noValidate>
          {/* Left Photo Box */}
          <div className="md:col-span-5">
            <label className="group block w-full aspect-[4/5] max-h-[300px] sm:max-h-[380px] rounded-xl border-2 border-dashed border-slate-300 bg-slate-100 hover:bg-slate-200/70 transition-colors cursor-pointer overflow-hidden relative">
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                disabled={isUploadingPhoto}
                className="sr-only"
              />
              {form.fotoUrl ? (
                <img
                  src={form.fotoUrl}
                  alt={form.nome || 'Foto do animal'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-slate-700">
                  <Camera className="w-14 h-14 mb-3 stroke-[1.6]" />
                  <span className="font-display text-lg font-medium">
                    {isUploadingPhoto ? 'Enviando foto...' : 'Adicionar Foto'}
                  </span>
                  <span className="text-xs text-slate-500 mt-1">
                    Clique para selecionar uma imagem
                  </span>
                </div>
              )}
            </label>
            {form.fotoUrl && (
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, fotoUrl: '' }))}
                className="mt-2 text-xs font-medium text-red-600 hover:underline cursor-pointer"
              >
                Remover foto
              </button>
            )}
          </div>

          {/* Right Form Fields (Image 5) */}
          <div className="md:col-span-7 space-y-4">
            <div>
              <label htmlFor="ani-nome" className="block text-sm font-medium text-slate-800 mb-1">
                Nome Do Animal <span className="text-red-600">*</span>
              </label>
              <input
                id="ani-nome"
                type="text"
                required
                maxLength={100}
                value={form.nome}
                onChange={(e) => {
                  setForm((p) => ({ ...p, nome: e.target.value }));
                  if (formError) setFormError('');
                }}
                placeholder="Ex: Buddy"
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B] focus:ring-2 focus:ring-[#2E734B]/15"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="ani-especie"
                  className="block text-sm font-medium text-slate-800 mb-1"
                >
                  Espécie <span className="text-red-600">*</span>
                </label>
                <select
                  id="ani-especie"
                  value={form.especie}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, especie: e.target.value as EspecieTipo }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
                >
                  <option value="Cachorro">Cachorro</option>
                  <option value="Gato">Gato</option>
                  <option value="Ave">Ave</option>
                  <option value="Roedor">Roedor</option>
                  <option value="Réptil">Réptil</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>

              <div>
                <label htmlFor="ani-raca" className="block text-sm font-medium text-slate-800 mb-1">
                  Raça
                </label>
                <input
                  id="ani-raca"
                  type="text"
                  maxLength={80}
                  value={form.raca}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, raca: e.target.value }));
                    if (formError) setFormError('');
                  }}
                  placeholder="Ex: Golden, SRD, Siamês"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
                />
              </div>
            </div>

            <div>
              {canManageTutors && tutors.length > 0 ? (
                <>
                  <label htmlFor="ani-tutor" className="block text-sm font-medium text-slate-800 mb-1">
                    Tutor Responsável <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="ani-tutor"
                    value={form.tutorId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setForm((p) => ({ ...p, tutorId: '__custom__' }));
                      } else {
                        const t = tutors.find((item) => item.id === val);
                        setForm((p) => ({
                          ...p,
                          tutorId: val,
                          tutorNome: t?.nome ?? '',
                        }));
                      }
                      if (formError) setFormError('');
                    }}
                    className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
                  >
                    <option value="">Selecione um tutor</option>
                    {form.tutorId === '__custom__' && form.tutorNome && (
                      <option value="__custom__">
                        Informado pelo usuário: {form.tutorNome}
                      </option>
                    )}
                    {tutors.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome} ({t.cpf})
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <label htmlFor="ani-tutor-nome" className="block text-sm font-medium text-slate-800 mb-1">
                    Tutor Responsável <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="ani-tutor-nome"
                    type="text"
                    readOnly
                    value={effectiveDefaultTutorName || form.tutorNome}
                    className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/40 bg-[#F4FAF6] text-slate-900 font-medium text-sm focus:outline-none cursor-default"
                  />
                  <p className="text-xs text-[#286142] mt-1">
                    Você é definido automaticamente como o(a) tutor(a) responsável por este animal.
                  </p>
                </>
              )}
            </div>

            <div>
              <label htmlFor="ani-nasc" className="block text-sm font-medium text-slate-800 mb-1">
                Data de Nascimento
              </label>
              <input
                id="ani-nasc"
                type="date"
                min="1990-01-01"
                max={todayIso}
                value={form.dataNascimento}
                onChange={(e) => {
                  setForm((p) => ({ ...p, dataNascimento: e.target.value }));
                  if (formError) setFormError('');
                }}
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ani-peso" className="block text-sm font-medium text-slate-800 mb-1">
                  Peso (Kg)
                </label>
                <input
                  id="ani-peso"
                  type="text"
                  inputMode="decimal"
                  maxLength={10}
                  value={form.pesoKg}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, pesoKg: formatWeightInput(e.target.value) }));
                    if (formError) setFormError('');
                  }}
                  placeholder="Ex: 12.5"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
                />
              </div>

              <div>
                <label htmlFor="ani-porte" className="block text-sm font-medium text-slate-800 mb-1">
                  Porte
                </label>
                <select
                  id="ani-porte"
                  value={form.porte}
                  onChange={(e) => setForm((p) => ({ ...p, porte: e.target.value as PorteTipo }))}
                  className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
                >
                  <option value="Pequeno">Pequeno</option>
                  <option value="Médio">Médio</option>
                  <option value="Grande">Grande</option>
                </select>
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {formError}
              </p>
            )}

            <div className="pt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
              <button
                type="button"
                onClick={() => setMode('list')}
                className="w-full sm:w-auto px-6 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isUploadingPhoto || isSaving}
                className="w-full sm:w-auto px-7 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {isUploadingPhoto ? 'Enviando foto...' : isSaving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">Animais</h1>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white font-display text-sm font-semibold uppercase tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Cadastrar Animal
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full">
          {(['Todos', 'Cachorro', 'Gato'] as const).map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => {
                setSpeciesFilter(sp);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                speciesFilter === sp
                  ? 'bg-white text-[#2E734B] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {sp}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nome, raça..."
            aria-label="Buscar animais por nome ou raça"
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#2E734B]"
          />
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
        {paginated.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-3">
            <p className="text-sm text-slate-600">
              Nenhum animal encontrado para os filtros atuais.
            </p>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2E734B] text-white text-sm font-semibold cursor-pointer"
            >
              Cadastrar Primeiro Animal
            </button>
          </div>
        ) : (
          paginated.map((animal) => (
            <div key={animal.id} className="p-4 flex items-start justify-between gap-3 bg-white/50">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {animal.fotoUrl ? (
                  <img
                    src={animal.fotoUrl}
                    alt={animal.nome}
                    className="w-10 h-10 rounded-full object-cover border border-slate-300 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full border border-slate-800 flex items-center justify-center shrink-0 bg-white">
                    <PawPrint className="w-4 h-4 text-slate-900" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900 text-sm truncate">{animal.nome}</div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {animal.especie} · {animal.raca}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 truncate">
                    Tutor:{' '}
                    {!isAdminView && isGenericTutorName(animal.tutorNome) && effectiveDefaultTutorName
                      ? effectiveDefaultTutorName
                      : animal.tutorNome}
                  </div>
                  {isAdminView && animal.ownerNome && (
                    <div className="text-[11px] text-[#286142] font-medium mt-0.5 truncate">
                      Cadastrado por: {animal.ownerNome}
                    </div>
                  )}
                </div>
              </div>

              {canModifyAnimal(animal) && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditForm(animal)}
                    aria-label={`Editar ${animal.nome}`}
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-[#2E734B] hover:bg-white transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(animal)}
                    aria-label={`Excluir ${animal.nome}`}
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-12 px-5 py-2.5 text-sm font-bold text-slate-900">
            <div className="col-span-3">Nome</div>
            <div className="col-span-2">Espécie</div>
            <div className="col-span-2">Raça</div>
            <div className="col-span-3">Tutor</div>
            <div className="col-span-2 text-right">Ações</div>
          </div>

          <div className="rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
            {paginated.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  Nenhum animal encontrado para os filtros atuais.
                </p>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2E734B] text-white text-sm font-semibold cursor-pointer"
                >
                  Cadastrar Primeiro Animal
                </button>
              </div>
            ) : (
              paginated.map((animal) => (
                <div
                  key={animal.id}
                  className="grid grid-cols-12 items-center px-5 py-3.5 text-sm text-slate-800 hover:bg-white/75 transition-colors"
                >
                  <div className="col-span-3 flex items-center gap-3 font-medium text-slate-900 min-w-0">
                    {animal.fotoUrl ? (
                      <img
                        src={animal.fotoUrl}
                        alt={animal.nome}
                        className="w-8 h-8 rounded-full object-cover border border-slate-300 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full border border-slate-800 flex items-center justify-center shrink-0 bg-white">
                        <PawPrint className="w-4 h-4 text-slate-900" />
                      </div>
                    )}
                    <span className="truncate">{animal.nome}</span>
                  </div>
                  <div className="col-span-2">{animal.especie}</div>
                  <div className="col-span-2 truncate pr-2">{animal.raca}</div>
                  <div className="col-span-3 truncate pr-2">
                    <div className="truncate">
                      {!isAdminView && isGenericTutorName(animal.tutorNome) && effectiveDefaultTutorName
                        ? effectiveDefaultTutorName
                        : animal.tutorNome}
                    </div>
                    {isAdminView && animal.ownerNome && (
                      <div className="text-[11px] text-[#286142] font-medium truncate">
                        Usuário: {animal.ownerNome}
                      </div>
                    )}
                  </div>
                  <div className="col-span-2 flex items-center justify-end gap-2">
                    {canModifyAnimal(animal) && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditForm(animal)}
                          aria-label={`Editar ${animal.nome}`}
                          className="p-2 rounded-lg text-slate-700 hover:text-[#2E734B] hover:bg-white transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(animal)}
                          aria-label={`Excluir ${animal.nome}`}
                          className="p-2 rounded-lg text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 pt-2">
        <button
          type="button"
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={safePage === 1}
          aria-label="Página anterior"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => setPage(num)}
            className={`w-9 h-9 rounded-lg text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
              safePage === num
                ? 'bg-[#58A477] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {num}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          disabled={safePage === totalPages}
          aria-label="Próxima página"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-animal-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <h2 id="delete-animal-title" className="font-display text-lg font-bold text-slate-900">
              Excluir animal?
            </h2>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja remover <strong>{deleteTarget.nome}</strong> do cadastro da
              clínica?
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteAnimal(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
