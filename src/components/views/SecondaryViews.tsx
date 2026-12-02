import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Download,
  HardDrive,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  getDriveAccessToken,
  signInWithGoogleDrive,
  uploadFileToDrive,
} from '../../services/googleDriveAuth';
import { GoogleSignInButton } from '../GoogleSignInButton';
import {
  AdminUsername,
  Animal,
  Appointment,
  StatusConsulta,
  StockItem,
  Tutor,
  UserAccount,
} from '../../types';
import {
  formatCpfOrDoc,
  formatHouseNumber,
  formatPhoneBr,
  normalizeWhitespace,
  onlyDigits,
  validateAddressText,
  validateAppointmentDate,
  validateAppointmentTime,
  validateBirthDate,
  validateDocumentCpf,
  validateEmailAddress,
  validateEntityName,
  validateHouseNumber,
  validateNomeCompleto,
  validatePhoneBr11,
} from '../../utils/validation';

/* -------------------------------------------------------------------------- */
/*                               CONSULTAS VIEW                               */
/* -------------------------------------------------------------------------- */

interface ConsultasViewProps {
  appointments: Appointment[];
  animals: Animal[];
  isAdminView?: boolean;
  currentUserId?: string;
  onAddAppointment: (item: Omit<Appointment, 'id'>) => Promise<void> | void;
  onUpdateAppointment?: (appointment: Appointment) => Promise<void> | void;
  onUpdateStatus: (id: string, status: StatusConsulta) => void;
  onDeleteAppointment: (id: string) => void;
}

export const ConsultasView: React.FC<ConsultasViewProps> = ({
  appointments,
  animals,
  isAdminView = false,
  currentUserId,
  onAddAppointment,
  onUpdateAppointment,
  onUpdateStatus,
  onDeleteAppointment,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingTarget, setEditingTarget] = useState<Appointment | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todas' | StatusConsulta>('Todas');

  const visibleAnimals = useMemo(() => {
    if (isAdminView) return animals;
    if (!currentUserId) return [];
    return animals.filter((a) => a.ownerUid === currentUserId);
  }, [animals, isAdminView, currentUserId]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [animalId, setAnimalId] = useState(visibleAnimals[0]?.id ?? '');
  const [horario, setHorario] = useState('17:00');
  const [data, setData] = useState(todayIso);
  const [tipo, setTipo] = useState('Consulta');
  const [veterinario, setVeterinario] = useState('Dra. Camila Nogueira');
  const [statusField, setStatusField] = useState<StatusConsulta>('Agendada');
  const [observacoes, setObservacoes] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (editingTarget) return;
    if (visibleAnimals.length === 0) {
      if (animalId) setAnimalId('');
      return;
    }
    if (!animalId || !visibleAnimals.some((a) => a.id === animalId)) {
      setAnimalId(visibleAnimals[0].id);
    }
  }, [visibleAnimals, animalId, editingTarget]);

  const openCreateForm = () => {
    setEditingTarget(null);
    setAnimalId(visibleAnimals[0]?.id ?? '');
    setData(todayIso);
    setHorario('17:00');
    setTipo('Consulta');
    setVeterinario('Dra. Camila Nogueira');
    setStatusField('Agendada');
    setObservacoes('');
    setFormError('');
    setShowForm(true);
  };

  const canModifyAppointment = (appt: Appointment) =>
    isAdminView || (Boolean(currentUserId) && appt.ownerUid === currentUserId);

  const openEditForm = (appt: Appointment) => {
    if (!canModifyAppointment(appt)) return;
    setEditingTarget(appt);
    setAnimalId(appt.animalId || visibleAnimals[0]?.id || '');
    setData(appt.data || todayIso);
    setHorario(appt.horario || '09:00');
    setTipo(appt.tipo || 'Consulta');
    setVeterinario(appt.veterinario || 'Dra. Camila Nogueira');
    setStatusField(appt.status);
    setObservacoes(appt.observacoes ?? '');
    setFormError('');
    setShowForm(true);
  };

  const visibleAppointments = useMemo(() => {
    if (isAdminView) return appointments;
    if (!currentUserId) return [];
    return appointments.filter((c) => c.ownerUid === currentUserId);
  }, [appointments, isAdminView, currentUserId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleAppointments
      .filter((c) => {
        const matchesStatus = statusFilter === 'Todas' || c.status === statusFilter;
        const matchesQuery =
          !q ||
          c.animalNome.toLowerCase().includes(q) ||
          c.tutorNome.toLowerCase().includes(q) ||
          c.tipo.toLowerCase().includes(q) ||
          (c.ownerNome && c.ownerNome.toLowerCase().includes(q));
        return matchesStatus && matchesQuery;
      })
      .sort((a, b) => {
        const dateCmp = a.data.localeCompare(b.data);
        return dateCmp !== 0 ? dateCmp : a.horario.localeCompare(b.horario);
      });
  }, [visibleAppointments, search, statusFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const matchedAnimal = visibleAnimals.find((a) => a.id === animalId);
    if (!matchedAnimal && !editingTarget) {
      setFormError('Cadastre ou selecione um animal válido antes de agendar a consulta.');
      return;
    }

    const dateRes = validateAppointmentDate(data);
    if (!dateRes.valid) {
      setFormError(dateRes.error ?? 'Informe uma data válida.');
      return;
    }

    const timeRes = validateAppointmentTime(horario);
    if (!timeRes.valid) {
      setFormError(timeRes.error ?? 'Informe um horário válido.');
      return;
    }

    const vetRes = validateEntityName(veterinario, 'Veterinário(a)', true, 3, 120);
    if (!vetRes.valid) {
      setFormError(vetRes.error ?? 'Informe o nome do(a) veterinário(a).');
      return;
    }

    const cleanObs = normalizeWhitespace(observacoes);
    if (cleanObs.length > 500) {
      setFormError('As observações clínicas devem ter no máximo 500 caracteres.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingTarget && onUpdateAppointment) {
        await onUpdateAppointment({
          ...editingTarget,
          horario: timeRes.formatted,
          data: dateRes.formatted,
          animalId: matchedAnimal?.id ?? editingTarget.animalId,
          animalNome: matchedAnimal?.nome ?? editingTarget.animalNome,
          tutorNome: matchedAnimal?.tutorNome ?? editingTarget.tutorNome,
          tipo,
          veterinario: vetRes.formatted,
          status: statusField,
          observacoes: cleanObs,
        });
      } else if (matchedAnimal) {
        await onAddAppointment({
          horario: timeRes.formatted,
          data: dateRes.formatted,
          animalId: matchedAnimal.id,
          animalNome: matchedAnimal.nome,
          tutorNome: matchedAnimal.tutorNome,
          tipo,
          veterinario: vetRes.formatted,
          status: 'Agendada',
          observacoes: cleanObs,
        });
      }
      setEditingTarget(null);
      setObservacoes('');
      setFormError('');
      setShowForm(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível salvar a consulta.');
    } finally {
      setIsSaving(false);
    }
  };

  if (showForm) {
    return (
      <div className="space-y-6 max-w-2xl xl:max-w-3xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setEditingTarget(null);
              setShowForm(false);
            }}
            aria-label="Voltar para consultas"
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {editingTarget ? 'Editar Consulta' : 'Nova Consulta'}
          </h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 border border-slate-200 rounded-2xl p-4 sm:p-6 bg-white" noValidate>
          <div>
            <label htmlFor="con-animal" className="block text-sm font-medium text-slate-800 mb-1">
              Animal (Paciente) <span className="text-red-600">*</span>
            </label>
            <select
              id="con-animal"
              value={animalId}
              onChange={(e) => {
                setAnimalId(e.target.value);
                if (formError) setFormError('');
              }}
              className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-sm"
            >
              {visibleAnimals.length === 0 ? (
                editingTarget ? (
                  <option value={editingTarget.animalId}>
                    {editingTarget.animalNome} (Tutor: {editingTarget.tutorNome})
                  </option>
                ) : (
                  <option value="">Nenhum animal cadastrado</option>
                )
              ) : (
                <>
                  {editingTarget && !visibleAnimals.some((a) => a.id === editingTarget.animalId) && (
                    <option value={editingTarget.animalId}>
                      {editingTarget.animalNome} (Tutor: {editingTarget.tutorNome})
                    </option>
                  )}
                  {visibleAnimals.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome} — {a.especie} (Tutor: {a.tutorNome})
                    </option>
                  ))}
                </>
              )}
            </select>
            {visibleAnimals.length === 0 && !editingTarget && (
              <p className="text-xs text-amber-700 mt-1">
                Cadastre um animal na aba Animais antes de agendar uma consulta.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="con-data" className="block text-sm font-medium text-slate-800 mb-1">
                Data <span className="text-red-600">*</span>
              </label>
              <input
                id="con-data"
                type="date"
                required
                min="2020-01-01"
                max="2035-12-31"
                value={data}
                onChange={(e) => {
                  setData(e.target.value);
                  if (formError) setFormError('');
                }}
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="con-hora" className="block text-sm font-medium text-slate-800 mb-1">
                Horário <span className="text-red-600">*</span>
              </label>
              <input
                id="con-hora"
                type="time"
                required
                value={horario}
                onChange={(e) => {
                  setHorario(e.target.value);
                  if (formError) setFormError('');
                }}
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="con-tipo" className="block text-sm font-medium text-slate-800 mb-1">
                Tipo de Atendimento <span className="text-red-600">*</span>
              </label>
              <select
                id="con-tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-sm"
              >
                <option value="Consulta">Consulta</option>
                <option value="Retorno">Retorno</option>
                <option value="Vacinação">Vacinação</option>
                <option value="Check-up Anual">Check-up Anual</option>
                <option value="Exame de Sangue">Exame de Sangue</option>
                <option value="Cirurgia">Cirurgia</option>
              </select>
            </div>
            <div>
              <label htmlFor="con-vet" className="block text-sm font-medium text-slate-800 mb-1">
                Veterinário(a) <span className="text-red-600">*</span>
              </label>
              <input
                id="con-vet"
                type="text"
                required
                maxLength={120}
                value={veterinario}
                onChange={(e) => {
                  setVeterinario(e.target.value.replace(/\d/g, ''));
                  if (formError) setFormError('');
                }}
                placeholder="Nome do(a) veterinário(a)"
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 text-sm"
              />
            </div>
          </div>

          {editingTarget && (
            <div>
              <label htmlFor="con-status" className="block text-sm font-medium text-slate-800 mb-1">
                Status da Consulta
              </label>
              <select
                id="con-status"
                value={statusField}
                onChange={(e) => setStatusField(e.target.value as StatusConsulta)}
                className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-sm"
              >
                <option value="Agendada">Agendada</option>
                <option value="Confirmada">Confirmada</option>
                <option value="Em atendimento">Em atendimento</option>
                <option value="Concluída">Concluída</option>
                <option value="Cancelada">Cancelada</option>
              </select>
            </div>
          )}

          <div>
            <label htmlFor="con-obs" className="block text-sm font-medium text-slate-800 mb-1">
              Observações Clínicas
            </label>
            <textarea
              id="con-obs"
              rows={3}
              maxLength={500}
              value={observacoes}
              onChange={(e) => {
                setObservacoes(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder="Sintomas, preparo ou orientações..."
              className="w-full p-3 rounded-lg border border-[#2E734B]/55 text-sm"
            />
          </div>

          {formError && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {formError}
            </p>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setEditingTarget(null);
                setShowForm(false);
              }}
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving || (visibleAnimals.length === 0 && !editingTarget)}
              className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSaving
                ? 'Salvando...'
                : editingTarget
                ? 'Salvar Alterações'
                : 'Agendar Consulta'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">Consultas</h1>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white font-display text-sm font-semibold uppercase tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Agendar Consulta
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full">
          {(
            ['Todas', 'Agendada', 'Confirmada', 'Em atendimento', 'Concluída', 'Cancelada'] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-[#2E734B] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por animal, tutor ou tipo..."
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 border border-slate-200 text-sm focus:outline-none focus:bg-white focus:border-[#2E734B]"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200 bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            Nenhuma consulta encontrada para este filtro.
          </div>
        ) : (
          filtered.map((c) => (
            <div
              key={c.id}
              className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 hover:bg-[#F6FAF7] transition-colors"
            >
              <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
                <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-[#EBF5EF] text-[#235A3A] font-mono text-xs sm:text-sm font-bold tabular-nums flex items-center gap-1.5 shrink-0">
                  <Clock className="w-4 h-4" />
                  {c.horario}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display font-semibold text-sm sm:text-base text-slate-900 break-words">
                    {c.animalNome} · {c.tipo}
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <span>Tutor: {c.tutorNome}</span>
                    <span aria-hidden="true">·</span>
                    <span>{c.veterinario}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {c.data}
                    </span>
                  </div>
                  {c.observacoes && (
                    <p className="text-xs text-slate-600 mt-1 break-words">{c.observacoes}</p>
                  )}
                  {isAdminView && c.ownerNome && (
                    <p className="text-[11px] font-medium text-[#286142] mt-1">
                      Agendada por usuário: {c.ownerNome}
                      {c.ownerEmail ? ` (${c.ownerEmail})` : ''}
                    </p>
                  )}
                </div>
              </div>

              {canModifyAppointment(c) && (
                <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-1 sm:pt-0">
                  {!isAdminView && (c.status === 'Concluída' || c.status === 'Cancelada') ? (
                    <span
                      title="Consultas concluídas ou canceladas ficam bloqueadas para alteração."
                      className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-semibold ${
                        c.status === 'Concluída'
                          ? 'border-[#347B55]/30 bg-[#EBF5EF] text-[#286142]'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Lock className="w-3 h-3" />
                      {c.status}
                    </span>
                  ) : (
                    <>
                      <select
                        aria-label={`Alterar status da consulta de ${c.animalNome}`}
                        value={c.status}
                        onChange={(e) => onUpdateStatus(c.id, e.target.value as StatusConsulta)}
                        className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#2E734B] cursor-pointer"
                      >
                        <option value="Agendada">Agendada</option>
                        <option value="Confirmada">Confirmada</option>
                        <option value="Em atendimento">Em atendimento</option>
                        <option value="Concluída">Concluída</option>
                        <option value="Cancelada">Cancelada</option>
                      </select>
                      {onUpdateAppointment && (
                        <button
                          type="button"
                          onClick={() => openEditForm(c)}
                          aria-label={`Editar consulta de ${c.animalNome}`}
                          title="Editar consulta"
                          className="p-2 rounded-lg text-slate-600 hover:text-[#2E734B] hover:bg-white cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteAppointment(c.id)}
                    aria-label={`Remover consulta de ${c.animalNome}`}
                    className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-white cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               RELATÓRIOS VIEW                              */
/* -------------------------------------------------------------------------- */

interface RelatoriosViewProps {
  animals: Animal[];
  tutors: Tutor[];
  stock: StockItem[];
  appointments: Appointment[];
}

export const RelatoriosView: React.FC<RelatoriosViewProps> = ({
  animals,
  tutors,
  stock,
  appointments,
}) => {
  const [exportedMessage, setExportedMessage] = useState(false);
  const [driveMessage, setDriveMessage] = useState('');
  const [driveError, setDriveError] = useState('');
  const [isSavingDrive, setIsSavingDrive] = useState(false);

  const speciesCounts = useMemo(() => {
    const map: Record<string, number> = {};
    animals.forEach((a) => {
      map[a.especie] = (map[a.especie] || 0) + 1;
    });
    return Object.entries(map);
  }, [animals]);

  const lowStockItems = stock.filter((item) => item.quantidade <= item.estoqueMinimo);

  const buildReportCsvContent = () => {
    const rows = [
      ['Categoria', 'Nome', 'Detalhe', 'Status/Info'],
      ...animals.map((a) => ['Animal', a.nome, `${a.especie} - ${a.raca}`, `Tutor: ${a.tutorNome}`]),
      ...tutors.map((t) => ['Tutor', t.nome, t.cpf, t.telefone]),
      ...appointments.map((c) => [
        'Consulta',
        `${c.animalNome} (${c.tipo})`,
        `${c.data} ${c.horario}`,
        `${c.veterinario} · ${c.status}`,
      ]),
      ...stock.map((s) => [
        'Estoque',
        s.produto,
        `${s.quantidade} ${s.unidade}`,
        s.quantidade <= s.estoqueMinimo ? 'Estoque baixo' : 'Em estoque',
      ]),
    ];
    return (
      '\uFEFF' +
      rows
        .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n')
    );
  };

  const handleExportCsv = () => {
    const csvContent = buildReportCsvContent();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'relatorio-vetcare.csv';
    link.click();
    URL.revokeObjectURL(url);
    setExportedMessage(true);
    setTimeout(() => setExportedMessage(false), 3000);
  };

  const handleSaveToDrive = async () => {
    setIsSavingDrive(true);
    setDriveError('');
    setDriveMessage('');
    try {
      if (!getDriveAccessToken()) {
        await signInWithGoogleDrive();
      }
      const csvContent = buildReportCsvContent();
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const stamp = new Date().toISOString().slice(0, 10);
      const uploaded = await uploadFileToDrive(
        `Relatorio_VetCare_${stamp}.csv`,
        blob,
        'text/csv'
      );
      setDriveMessage(`Relatório "${uploaded.name}" salvo no Google Drive.`);
    } catch (err: unknown) {
      setDriveError(
        err instanceof Error ? err.message : 'Não foi possível salvar no Google Drive.'
      );
    } finally {
      setIsSavingDrive(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">Relatórios</h1>
          <p className="text-sm text-slate-600 mt-1">
            Consolidado operacional de pacientes, tutores, consultas e estoque.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={handleSaveToDrive}
            disabled={isSavingDrive}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#347B55] bg-[#EBF5EF] hover:bg-[#DCEEE3] text-[#286142] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <HardDrive className="w-4 h-4" />
            {isSavingDrive ? 'Salvando no Drive...' : 'Salvar no Google Drive'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2E734B] hover:bg-[#235A3A] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>
        </div>
      </div>

      {exportedMessage && (
        <div className="px-4 py-3 rounded-xl bg-[#EBF5EF] border border-[#58A477] text-sm font-medium text-[#235A3A] flex items-center gap-2">
          <Check className="w-4 h-4" />
          Relatório CSV gerado e baixado com sucesso.
        </div>
      )}
      {driveMessage && (
        <div className="px-4 py-3 rounded-xl bg-[#EBF5EF] border border-[#58A477] text-sm font-medium text-[#235A3A] flex items-center gap-2">
          <Check className="w-4 h-4" />
          {driveMessage}
        </div>
      )}
      {driveError && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm font-medium text-red-700">
          {driveError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs font-medium text-slate-500">Pacientes Cadastrados</div>
          <div className="font-display text-3xl font-bold text-slate-900 mt-1 tabular-nums">
            {animals.length}
          </div>
        </div>
        <div className="p-5 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs font-medium text-slate-500">Tutores Ativos</div>
          <div className="font-display text-3xl font-bold text-slate-900 mt-1 tabular-nums">
            {tutors.length}
          </div>
        </div>
        <div className="p-5 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs font-medium text-slate-500">Consultas Registradas</div>
          <div className="font-display text-3xl font-bold text-slate-900 mt-1 tabular-nums">
            {appointments.length}
          </div>
        </div>
        <div className="p-5 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs font-medium text-slate-500">Itens em Reposição</div>
          <div className="font-display text-3xl font-bold text-amber-700 mt-1 tabular-nums">
            {lowStockItems.length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-200 rounded-2xl p-6 bg-white space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Distribuição por Espécie
          </h2>
          <div className="space-y-3">
            {speciesCounts.map(([especie, count]) => {
              const pct = animals.length ? Math.round((count / animals.length) * 100) : 0;
              return (
                <div key={especie} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-800">{especie}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2E734B]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="border border-slate-200 rounded-2xl p-6 bg-white space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Alertas de Reposição no Estoque
          </h2>
          {lowStockItems.length === 0 ? (
            <p className="text-sm text-slate-600">
              Todos os insumos estão acima do estoque mínimo configurado.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {lowStockItems.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-900 truncate">{item.produto}</div>
                    <div className="text-xs text-slate-500">
                      Mínimo recomendado: {item.estoqueMinimo} {item.unidade}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-amber-700 tabular-nums shrink-0">
                    {item.quantidade} {item.unidade}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                             CONFIGURAÇÕES VIEW                             */
/* -------------------------------------------------------------------------- */

interface ConfiguracoesViewProps {
  user: UserAccount;
  firebaseUser: User | null;
  isSuperAdmin?: boolean;
  adminUsername?: AdminUsername;
  onUpdateUser: (user: UserAccount) => Promise<void> | void;
  onConnectGoogle?: () => Promise<void>;
}

export const ConfiguracoesView: React.FC<ConfiguracoesViewProps> = ({
  user,
  firebaseUser,
  isSuperAdmin = false,
  adminUsername,
  onUpdateUser,
  onConnectGoogle,
}) => {
  const [form, setForm] = useState<UserAccount>(user);
  const [savedNotice, setSavedNotice] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setForm(user);
  }, [user]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const nomeRes = validateNomeCompleto(form.nome);
    if (!nomeRes.valid) {
      setFormError(nomeRes.error ?? 'Nome inválido.');
      return;
    }

    const emailRes = validateEmailAddress(form.login);
    if (!firebaseUser && !isSuperAdmin && !emailRes.valid) {
      setFormError(emailRes.error ?? 'E-mail inválido.');
      return;
    }

    const cpfRes = validateDocumentCpf(form.cpf);
    if (!cpfRes.valid) {
      setFormError(cpfRes.error ?? 'CPF inválido.');
      return;
    }

    const phoneRes = validatePhoneBr11(form.telefone, true);
    if (!phoneRes.valid) {
      setFormError(phoneRes.error ?? 'Telefone inválido.');
      return;
    }

    const birthRes = validateBirthDate(form.dataNascimento, true, 12);
    if (!birthRes.valid) {
      setFormError(birthRes.error ?? 'Data de nascimento inválida.');
      return;
    }

    const endRes = validateAddressText(form.endereco, 'Endereço', true, 3);
    if (!endRes.valid) {
      setFormError(endRes.error ?? 'Endereço inválido.');
      return;
    }

    const bairroRes = validateAddressText(form.bairro, 'Bairro', true, 2);
    if (!bairroRes.valid) {
      setFormError(bairroRes.error ?? 'Bairro inválido.');
      return;
    }

    const numRes = validateHouseNumber(form.numero, true);
    if (!numRes.valid) {
      setFormError(numRes.error ?? 'Número inválido.');
      return;
    }

    const formattedUser: UserAccount = {
      ...form,
      login: firebaseUser || isSuperAdmin ? form.login : emailRes.formatted,
      nome: nomeRes.formatted,
      cpf: cpfRes.formatted,
      telefone: phoneRes.formatted,
      dataNascimento: birthRes.formatted,
      endereco: endRes.formatted,
      bairro: bairroRes.formatted,
      complemento: normalizeWhitespace(form.complemento),
      numero: numRes.formatted,
      cargo: normalizeWhitespace(form.cargo) || 'Membro da Equipe VetCare',
    };

    setIsSaving(true);
    try {
      await onUpdateUser(formattedUser);
      setForm(formattedUser);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível salvar as alterações.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl xl:max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
          Configurações da Conta
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {isSuperAdmin
            ? 'Estes dados são utilizados no seu perfil e na opção "Usar informações da conta do app?" ao cadastrar tutores.'
            : 'Gerencie e mantenha atualizados os dados cadastrais da sua conta na clínica VetCare.'}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-[#F6FAF7] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <div className="text-sm font-semibold text-slate-900 break-words">
            {isSuperAdmin
              ? adminUsername === 'vetcareadm'
                ? 'Sessão administrativa ativa (Admin da Clínica: vetcareadm)'
                : 'Sessão administrativa ativa (Super Usuário: admin)'
              : firebaseUser
              ? `Conta conectada: ${firebaseUser.email || firebaseUser.uid}`
              : 'Conta VetCare'}
          </div>
          <div className="text-xs text-slate-600">
            {isSuperAdmin
              ? adminUsername === 'vetcareadm'
                ? 'Você tem acesso total aos módulos da clínica. A gestão de contas é exclusiva da conta admin.'
                : 'Utilize a aba "Contas (Admin)" no menu lateral para gerenciar ou zerar usuários cadastrados.'
              : 'Seus dados pessoais, animais e consultas ficam salvos exclusivamente na sua conta.'}
          </div>
        </div>
        {!firebaseUser && !isSuperAdmin && onConnectGoogle && (
          <GoogleSignInButton onClick={onConnectGoogle} label="Conectar com Google" />
        )}
      </div>

      <form onSubmit={handleSubmit} className="border border-slate-200 rounded-2xl p-4 sm:p-6 bg-white space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cfg-nome" className="block text-sm font-medium text-slate-800 mb-1">
              Nome Completo <span className="text-red-600">*</span>
            </label>
            <input
              id="cfg-nome"
              type="text"
              required
              maxLength={120}
              value={form.nome}
              onChange={(e) => {
                setForm((p) => ({ ...p, nome: e.target.value.replace(/\d/g, '') }));
                if (formError) setFormError('');
              }}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#2E734B]"
            />
          </div>
          <div>
            <label htmlFor="cfg-cargo" className="block text-sm font-medium text-slate-800 mb-1">
              Cargo / Função
            </label>
            <input
              id="cfg-cargo"
              type="text"
              maxLength={100}
              value={form.cargo}
              onChange={(e) => setForm((p) => ({ ...p, cargo: e.target.value }))}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#2E734B]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cfg-cpf" className="block text-sm font-medium text-slate-800 mb-1">
              CPF <span className="text-red-600">*</span>
            </label>
            <input
              id="cfg-cpf"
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
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
            />
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              Somente números · {onlyDigits(form.cpf).length}/11 dígitos
            </p>
          </div>
          <div>
            <label htmlFor="cfg-tel" className="block text-sm font-medium text-slate-800 mb-1">
              Telefone <span className="text-red-600">*</span>
            </label>
            <input
              id="cfg-tel"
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
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
            />
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              Somente números · {onlyDigits(form.telefone).length}/11 dígitos (DDD + 9)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cfg-email" className="block text-sm font-medium text-slate-800 mb-1">
              E-mail da Conta
            </label>
            <input
              id="cfg-email"
              type="email"
              maxLength={160}
              value={form.login}
              disabled={Boolean(firebaseUser)}
              onChange={(e) => setForm((p) => ({ ...p, login: e.target.value }))}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#2E734B] disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>
          <div>
            <label htmlFor="cfg-nasc" className="block text-sm font-medium text-slate-800 mb-1">
              Data de Nascimento <span className="text-red-600">*</span>
            </label>
            <input
              id="cfg-nasc"
              type="date"
              required
              min="1900-01-01"
              max={todayIso}
              value={form.dataNascimento}
              onChange={(e) => {
                setForm((p) => ({ ...p, dataNascimento: e.target.value }));
                if (formError) setFormError('');
              }}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-6">
            <label htmlFor="cfg-end" className="block text-sm font-medium text-slate-800 mb-1">
              Endereço <span className="text-red-600">*</span>
            </label>
            <input
              id="cfg-end"
              type="text"
              required
              maxLength={160}
              value={form.endereco}
              onChange={(e) => {
                setForm((p) => ({ ...p, endereco: e.target.value }));
                if (formError) setFormError('');
              }}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#2E734B]"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="cfg-bairro" className="block text-sm font-medium text-slate-800 mb-1">
              Bairro <span className="text-red-600">*</span>
            </label>
            <input
              id="cfg-bairro"
              type="text"
              required
              maxLength={100}
              value={form.bairro}
              onChange={(e) => {
                setForm((p) => ({ ...p, bairro: e.target.value }));
                if (formError) setFormError('');
              }}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#2E734B]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cfg-num" className="block text-sm font-medium text-slate-800 mb-1">
              Número <span className="text-red-600">*</span>
            </label>
            <input
              id="cfg-num"
              type="text"
              inputMode="numeric"
              required
              maxLength={6}
              value={form.numero}
              onChange={(e) => {
                setForm((p) => ({ ...p, numero: formatHouseNumber(e.target.value) }));
                if (formError) setFormError('');
              }}
              placeholder="Nº"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="cfg-comp" className="block text-sm font-medium text-slate-800 mb-1">
            Complemento
          </label>
          <input
            id="cfg-comp"
            type="text"
            maxLength={120}
            value={form.complemento}
            onChange={(e) => setForm((p) => ({ ...p, complemento: e.target.value }))}
            placeholder="Apartamento, sala, bloco..."
            className="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#2E734B]"
          />
        </div>

        {formError && (
          <div role="alert" className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm font-medium text-red-700">
            {formError}
          </div>
        )}
        {savedNotice && (
          <div className="px-4 py-2.5 rounded-lg bg-[#EBF5EF] text-sm font-medium text-[#235A3A]">
            Alterações salvas com sucesso.
          </div>
        )}

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-4">
          <span className="text-xs text-slate-500 text-center sm:text-left">
            {isSuperAdmin
              ? adminUsername === 'vetcareadm'
                ? 'Conta administrativa clínica (vetcareadm) · Perfil salvo no servidor.'
                : 'Contas de usuários são gerenciadas na aba Contas (Admin).'
              : 'As alterações atualizam o seu perfil e seu cadastro na clínica VetCare.'}
          </span>
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {isSaving ? 'Salvando...' : 'Salvar Alterações'}
          </button>
        </div>
      </form>
    </div>
  );
};
