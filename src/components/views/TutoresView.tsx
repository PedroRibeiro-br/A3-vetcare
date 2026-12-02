import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { uploadEntityPhotoToCloud } from '../../services/firestoreService';
import { Tutor, UserAccount } from '../../types';
import {
  formatCpfOrDoc,
  formatHouseNumber,
  formatPhoneBr,
  normalizeWhitespace,
  onlyDigits,
  validateAddressText,
  validateBirthDate,
  validateDocumentCpf,
  validateHouseNumber,
  validateNomeCompleto,
  validatePhoneBr11,
} from '../../utils/validation';

interface TutoresViewProps {
  tutors: Tutor[];
  currentUser: UserAccount;
  firebaseUser?: User | null;
  onAddTutor: (tutor: Omit<Tutor, 'id'>) => Promise<void> | void;
  onUpdateTutor: (tutor: Tutor) => Promise<void> | void;
  onDeleteTutor: (id: string) => Promise<void> | void;
}

const ITEMS_PER_PAGE = 5;

const EMPTY_FORM: Omit<Tutor, 'id'> = {
  nome: '',
  cpf: '',
  telefone: '',
  dataNascimento: '',
  endereco: '',
  bairro: '',
  numero: '',
  complemento: '',
  fotoUrl: '',
};

export const TutoresView: React.FC<TutoresViewProps> = ({
  tutors,
  currentUser,
  firebaseUser,
  onAddTutor,
  onUpdateTutor,
  onDeleteTutor,
}) => {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<Tutor, 'id'>>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [autofillNotice, setAutofillNotice] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Tutor | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tutors;
    return tutors.filter(
      (t) =>
        t.nome.toLowerCase().includes(q) ||
        t.cpf.toLowerCase().includes(q) ||
        t.telefone.toLowerCase().includes(q)
    );
  }, [tutors, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  const openCreateForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setAutofillNotice(false);
    setMode('form');
  };

  const openEditForm = (tutor: Tutor) => {
    setEditingId(tutor.id);
    setForm({
      nome: tutor.nome,
      cpf: tutor.cpf,
      telefone: tutor.telefone,
      dataNascimento: tutor.dataNascimento,
      endereco: tutor.endereco,
      bairro: tutor.bairro,
      numero: tutor.numero,
      complemento: tutor.complemento,
      fotoUrl: tutor.fotoUrl ?? '',
    });
    setFormError('');
    setAutofillNotice(false);
    setMode('form');
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  const handleUseAccountInfo = () => {
    setForm((prev) => ({
      ...prev,
      nome: currentUser.nome,
      cpf: formatCpfOrDoc(currentUser.cpf),
      telefone: formatPhoneBr(currentUser.telefone),
      dataNascimento: currentUser.dataNascimento,
      endereco: currentUser.endereco,
      bairro: currentUser.bairro,
      numero: formatHouseNumber(currentUser.numero),
      complemento: currentUser.complemento,
    }));
    setFormError('');
    setAutofillNotice(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError('');

    if (firebaseUser) {
      setIsUploadingPhoto(true);
      try {
        const url = await uploadEntityPhotoToCloud(firebaseUser.uid, file, 'tutors');
        setForm((prev) => ({ ...prev, fotoUrl: url }));
      } catch (err: unknown) {
        setFormError(
          err instanceof Error ? err.message : 'Não foi possível carregar a foto do tutor.'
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const nomeRes = validateNomeCompleto(form.nome);
    if (!nomeRes.valid) {
      setFormError(nomeRes.error ?? 'Informe o nome completo do tutor.');
      return;
    }

    const cpfRes = validateDocumentCpf(form.cpf);
    if (!cpfRes.valid) {
      setFormError(cpfRes.error ?? 'Informe um CPF válido.');
      return;
    }

    const phoneRes = validatePhoneBr11(form.telefone, true);
    if (!phoneRes.valid) {
      setFormError(phoneRes.error ?? 'Informe um telefone válido com 11 dígitos.');
      return;
    }

    const birthRes = validateBirthDate(form.dataNascimento, false, 12);
    if (!birthRes.valid) {
      setFormError(birthRes.error ?? 'Data de nascimento inválida.');
      return;
    }

    const endRes = validateAddressText(form.endereco, 'Endereço', false, 3);
    if (!endRes.valid) {
      setFormError(endRes.error ?? 'Endereço inválido.');
      return;
    }

    const bairroRes = validateAddressText(form.bairro, 'Bairro', false, 2);
    if (!bairroRes.valid) {
      setFormError(bairroRes.error ?? 'Bairro inválido.');
      return;
    }

    const numRes = validateHouseNumber(form.numero, false);
    if (!numRes.valid) {
      setFormError(numRes.error ?? 'Número inválido.');
      return;
    }

    const payload: Omit<Tutor, 'id'> = {
      ...form,
      nome: nomeRes.formatted,
      cpf: cpfRes.formatted,
      telefone: phoneRes.formatted,
      dataNascimento: birthRes.formatted,
      endereco: endRes.formatted,
      bairro: bairroRes.formatted,
      numero: numRes.formatted,
      complemento: normalizeWhitespace(form.complemento),
    };

    setIsSaving(true);
    try {
      if (editingId) {
        await onUpdateTutor({ id: editingId, ...payload });
      } else {
        await onAddTutor(payload);
      }
      setMode('list');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível salvar os dados do tutor.');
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
            aria-label="Voltar para lista de tutores"
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-800 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-2xl font-bold text-slate-900 uppercase tracking-tight">
            {editingId ? 'Editar Tutor' : 'Cadastrar Tutor'}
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
                  alt={form.nome || 'Foto do tutor'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-slate-700">
                  <Camera className="w-14 h-14 mb-3 stroke-[1.6]" />
                  <span className="font-display text-lg font-medium">
                    {isUploadingPhoto ? 'Enviando foto...' : 'Adicionar Foto'}
                  </span>
                  <span className="text-xs text-slate-500 mt-1">
                    Clique para selecionar uma foto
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

          {/* Right Form Fields (Image 7) */}
          <div className="md:col-span-7 space-y-4">
            <div>
              <label htmlFor="tut-nome" className="block text-sm font-medium text-slate-800 mb-1">
                Nome do Tutor <span className="text-red-600">*</span>
              </label>
              <input
                id="tut-nome"
                type="text"
                required
                maxLength={120}
                value={form.nome}
                onChange={(e) => {
                  setForm((p) => ({ ...p, nome: e.target.value.replace(/\d/g, '') }));
                  if (formError) setFormError('');
                }}
                placeholder="Nome completo"
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
              />
            </div>

            <div>
              <label htmlFor="tut-cpf" className="block text-sm font-medium text-slate-800 mb-1">
                CPF <span className="text-red-600">*</span>
              </label>
              <input
                id="tut-cpf"
                type="text"
                inputMode="numeric"
                required
                maxLength={14}
                value={form.cpf}
                onChange={(e) => {
                  setForm((p) => ({ ...p, cpf: formatCpfOrDoc(e.target.value) }));
                  if (formError) setFormError('');
                }}
                placeholder="000.000.000-00"
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
              />
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                Somente números · {onlyDigits(form.cpf).length}/11 dígitos
              </p>
            </div>

            <div>
              <label htmlFor="tut-tel" className="block text-sm font-medium text-slate-800 mb-1">
                Telefone <span className="text-red-600">*</span>
              </label>
              <input
                id="tut-tel"
                type="tel"
                inputMode="numeric"
                required
                maxLength={15}
                value={form.telefone}
                onChange={(e) => {
                  setForm((p) => ({ ...p, telefone: formatPhoneBr(e.target.value) }));
                  if (formError) setFormError('');
                }}
                placeholder="(00) 90000-0000"
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
              />
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                Somente números · {onlyDigits(form.telefone).length}/11 dígitos (DDD + 9)
              </p>
            </div>

            <div>
              <label htmlFor="tut-nasc" className="block text-sm font-medium text-slate-800 mb-1">
                Data de Nascimento
              </label>
              <input
                id="tut-nasc"
                type="date"
                min="1900-01-01"
                max={todayIso}
                value={form.dataNascimento}
                onChange={(e) => {
                  setForm((p) => ({ ...p, dataNascimento: e.target.value }));
                  if (formError) setFormError('');
                }}
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label htmlFor="tut-end" className="block text-sm font-medium text-slate-800 mb-1">
                  Endereço
                </label>
                <input
                  id="tut-end"
                  type="text"
                  maxLength={160}
                  value={form.endereco}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, endereco: e.target.value }));
                    if (formError) setFormError('');
                  }}
                  placeholder="Rua / Avenida"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
                />
              </div>
              <div className="sm:col-span-4">
                <label
                  htmlFor="tut-bairro"
                  className="block text-sm font-medium text-slate-800 mb-1"
                >
                  Bairro
                </label>
                <input
                  id="tut-bairro"
                  type="text"
                  maxLength={100}
                  value={form.bairro}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, bairro: e.target.value }));
                    if (formError) setFormError('');
                  }}
                  placeholder="Bairro"
                  className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="tut-num" className="block text-sm font-medium text-slate-800 mb-1">
                  Número
                </label>
                <input
                  id="tut-num"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={form.numero}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, numero: formatHouseNumber(e.target.value) }));
                    if (formError) setFormError('');
                  }}
                  placeholder="Nº"
                  className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="tut-comp" className="block text-sm font-medium text-slate-800 mb-1">
                Complemento
              </label>
              <input
                id="tut-comp"
                type="text"
                maxLength={120}
                value={form.complemento}
                onChange={(e) => {
                  setForm((p) => ({ ...p, complemento: e.target.value }));
                  if (formError) setFormError('');
                }}
                placeholder="Casa, apartamento, bloco..."
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#2E734B]"
              />
            </div>

            {/* Autofill action link from Image 7 */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleUseAccountInfo}
                className="text-sm font-semibold text-[#11559E] hover:underline text-left cursor-pointer"
              >
                Usar informações da conta do app?
              </button>
              {autofillNotice && (
                <span className="text-xs font-medium text-[#2E734B]">
                  Dados preenchidos com a conta de {currentUser.nome}.
                </span>
              )}
            </div>

            {formError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {formError}
              </p>
            )}

            <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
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
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">Tutores</h1>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white font-display text-sm font-semibold uppercase tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Cadastrar Tutor
        </button>
      </div>

      {/* Search Bar */}
      <div className="flex justify-end">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nome, cpf..."
            aria-label="Buscar tutores por nome ou CPF"
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#2E734B]"
          />
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
        {paginated.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-3">
            <p className="text-sm text-slate-600">Nenhum tutor encontrado para esta busca.</p>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2E734B] text-white text-sm font-semibold cursor-pointer"
            >
              Cadastrar Primeiro Tutor
            </button>
          </div>
        ) : (
          paginated.map((tutor) => (
            <div key={tutor.id} className="p-4 flex items-start justify-between gap-3 bg-white/50">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-semibold text-slate-900 text-sm truncate">{tutor.nome}</div>
                <div className="font-mono text-xs text-slate-700 tabular-nums">{tutor.cpf}</div>
                <div className="font-mono text-xs text-slate-500 tabular-nums">{tutor.telefone}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditForm(tutor)}
                  aria-label={`Editar ${tutor.nome}`}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-[#2E734B] hover:bg-white transition-colors cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(tutor)}
                  aria-label={`Excluir ${tutor.nome}`}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block overflow-x-auto">
        <div className="min-w-[600px]">
          <div className="grid grid-cols-12 px-5 py-2.5 text-sm font-bold text-slate-900">
            <div className="col-span-4">Nome</div>
            <div className="col-span-3">CPF</div>
            <div className="col-span-3">Telefone</div>
            <div className="col-span-2 text-right">Ações</div>
          </div>

          <div className="rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
            {paginated.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-3">
                <p className="text-sm text-slate-600">Nenhum tutor encontrado para esta busca.</p>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2E734B] text-white text-sm font-semibold cursor-pointer"
                >
                  Cadastrar Primeiro Tutor
                </button>
              </div>
            ) : (
              paginated.map((tutor) => (
                <div
                  key={tutor.id}
                  className="grid grid-cols-12 items-center px-5 py-3.5 text-sm text-slate-800 hover:bg-white/75 transition-colors"
                >
                  <div className="col-span-4 font-medium text-slate-900 truncate pr-2">
                    {tutor.nome}
                  </div>
                  <div className="col-span-3 font-mono text-[13px] tabular-nums">{tutor.cpf}</div>
                  <div className="col-span-3 font-mono text-[13px] tabular-nums">
                    {tutor.telefone}
                  </div>
                  <div className="col-span-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEditForm(tutor)}
                      aria-label={`Editar ${tutor.nome}`}
                      className="p-2 rounded-lg text-slate-700 hover:text-[#2E734B] hover:bg-white transition-colors cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(tutor)}
                      aria-label={`Excluir ${tutor.nome}`}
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
          aria-labelledby="delete-tutor-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <h2 id="delete-tutor-title" className="font-display text-lg font-bold text-slate-900">
              Excluir tutor?
            </h2>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja remover <strong>{deleteTarget.nome}</strong> da lista de
              tutores?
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
                  onDeleteTutor(deleteTarget.id);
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
