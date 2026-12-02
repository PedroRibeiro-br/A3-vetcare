import React from 'react';
import { ArrowRight, Calendar, Clock, PawPrint, Users } from 'lucide-react';
import { Appointment, DashboardTab } from '../../types';

interface DashboardHomeProps {
  totalAnimais: number;
  totalTutores: number;
  consultasHoje: number;
  proximasConsultas: Appointment[];
  onNavigate: (tab: DashboardTab) => void;
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  totalAnimais,
  totalTutores,
  consultasHoje,
  proximasConsultas,
  onNavigate,
}) => {
  return (
    <div className="space-y-8">
      {/* Welcome Banner (Image 3) */}
      <div className="flex flex-col sm:flex-row items-center sm:items-center gap-5 sm:gap-7 pt-2">
        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-[3px] border-slate-900 flex items-center justify-center shrink-0 bg-white">
          <PawPrint className="w-12 h-12 sm:w-14 sm:h-14 text-slate-900 fill-slate-900" />
        </div>
        <div className="text-center sm:text-left">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mb-1">
            Seja bem-vindo(a) ao VetCare!
          </h1>
          <p className="text-base sm:text-lg text-slate-600">
            Sua clínica veterinária, sempre organizada.
          </p>
        </div>
      </div>

      {/* 3 Sage Metric Cards (Image 3) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-7">
        <button
          type="button"
          onClick={() => onNavigate('animais')}
          className="group rounded-2xl bg-[#BDE0CC] hover:bg-[#B0D9C1] border border-slate-900/50 px-6 py-7 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 flex items-center justify-center mb-3 text-slate-900">
            <PawPrint className="w-11 h-11" />
          </div>
          <span className="text-base font-medium text-slate-900 mb-1">Total de animais</span>
          <span className="font-display text-4xl font-bold text-slate-950 tabular-nums">
            {totalAnimais}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tutores')}
          className="group rounded-2xl bg-[#BDE0CC] hover:bg-[#B0D9C1] border border-slate-900/50 px-6 py-7 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 flex items-center justify-center mb-3 text-slate-900">
            <Users className="w-11 h-11" />
          </div>
          <span className="text-base font-medium text-slate-900 mb-1">Total de tutores</span>
          <span className="font-display text-4xl font-bold text-slate-950 tabular-nums">
            {totalTutores}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('consultas')}
          className="group rounded-2xl bg-[#BDE0CC] hover:bg-[#B0D9C1] border border-slate-900/50 px-6 py-7 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 flex items-center justify-center mb-3 text-slate-900">
            <Calendar className="w-11 h-11" />
          </div>
          <span className="text-base font-medium text-slate-900 mb-1">Consultas hoje</span>
          <span className="font-display text-4xl font-bold text-slate-950 tabular-nums">
            {consultasHoje}
          </span>
        </button>
      </div>

      {/* Horizontal Green Divider (Image 3) */}
      <div className="h-[3px] bg-[#2E734B] rounded-full" />

      {/* Próximas consultas (Image 3) */}
      <section aria-labelledby="proximas-consultas-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="proximas-consultas-heading"
            className="font-display text-xl font-bold text-slate-900"
          >
            Próximas consultas
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('consultas')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#11559E] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Ver todas
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {proximasConsultas.length === 0 ? (
          <div className="rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            Nenhuma consulta agendada para hoje.{' '}
            <button
              type="button"
              onClick={() => onNavigate('consultas')}
              className="text-[#2E734B] font-semibold hover:underline cursor-pointer"
            >
              Agendar consulta
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
            {proximasConsultas.slice(0, 4).map((consulta) => (
              <div
                key={consulta.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F6FAF7] transition-colors"
              >
                <div className="flex items-center gap-4">
                  <Clock className="w-5 h-5 text-slate-800 shrink-0" />
                  <span className="font-mono text-base font-medium text-slate-900 tabular-nums">
                    {consulta.horario}
                  </span>
                  <span className="text-base text-slate-900 font-medium">
                    {consulta.animalNome} - {consulta.tipo}
                  </span>
                </div>
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span>Tutor: {consulta.tutorNome}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#2E734B]">{consulta.status}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
