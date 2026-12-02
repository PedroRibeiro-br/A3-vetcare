import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  Menu,
  Package,
  PawPrint,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import clinicHeroImg from '../assets/images/vetcare_clinic_hero_1795042144704.jpg';
import { VetCareLogo } from './VetCareLogo';
import { DashboardTab } from '../types';

interface LandingPageProps {
  onGoToLogin: () => void;
  onGoToRegister: () => void;
  onEnterPanel: (initialTab?: DashboardTab) => void;
}

type PreviewModuleKey = 'inicio' | 'animais' | 'tutores' | 'estoque';

const MODULE_PREVIEWS: Record<
  PreviewModuleKey,
  {
    title: string;
    subtitle: string;
    bullets: string[];
    metrics: { label: string; value: string }[];
    targetTab: DashboardTab;
  }
> = {
  inicio: {
    title: 'Painel Inicial da Clínica',
    subtitle:
      'Visualize instantaneamente o total de animais atendidos, tutores cadastrados, consultas do dia e os próximos horários na recepção.',
    bullets: [
      'Resumo diário com contagem de animais, tutores e agenda',
      'Lista de próximas consultas com horário e tipo de atendimento',
      'Central de notificações para alertas de estoque e retornos',
    ],
    metrics: [
      { label: 'Total de animais', value: '98' },
      { label: 'Total de tutores', value: '72' },
      { label: 'Consultas hoje', value: '38' },
    ],
    targetTab: 'inicio',
  },
  animais: {
    title: 'Gestão Completa de Animais',
    subtitle:
      'Cadastre pacientes com foto, espécie, raça, data de nascimento, peso e porte, sempre vinculados ao respectivo tutor.',
    bullets: [
      'Busca rápida por nome do pet, raça ou nome do tutor',
      'Cadastro visual com upload de foto do animal',
      'Edição e exclusão rápidas com paginação organizada',
    ],
    metrics: [
      { label: 'Espécies suportadas', value: '6' },
      { label: 'Fichas ativas', value: '98' },
      { label: 'Retornos no mês', value: '44' },
    ],
    targetTab: 'animais',
  },
  tutores: {
    title: 'Cadastro Estruturado de Tutores',
    subtitle:
      'Mantenha dados de contato, CPF, endereço completo e vínculo com todos os animais sob responsabilidade de cada tutor.',
    bullets: [
      'Pesquisa instantânea por nome ou CPF do responsável',
      'Endereço detalhado com bairro, número e complemento',
      'Importação automática dos dados da conta do aplicativo',
    ],
    metrics: [
      { label: 'Tutores ativos', value: '72' },
      { label: 'Cadastros completos', value: '100%' },
      { label: 'Atendimentos/tutor', value: '1,4' },
    ],
    targetTab: 'tutores',
  },
  estoque: {
    title: 'Controle de Estoque Clínico',
    subtitle:
      'Acompanhe vacinas, rações, soros e medicamentos por unidade de medida, com alertas claros quando algum item atinge o nível mínimo.',
    bullets: [
      'Monitoramento de doses, quilos, frascos e caixas',
      'Indicador visual claro de disponibilidade e estoque baixo',
      'Ajuste rápido de entrada e saída diretamente na tabela',
    ],
    metrics: [
      { label: 'Itens monitorados', value: '8' },
      { label: 'Vacinas em dia', value: '25 doses' },
      { label: 'Alertas ativos', value: '2' },
    ],
    targetTab: 'estoque',
  },
};

export const LandingPage: React.FC<LandingPageProps> = ({
  onGoToLogin,
  onGoToRegister,
  onEnterPanel,
}) => {
  const [activeModule, setActiveModule] = useState<PreviewModuleKey>('inicio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentModule = MODULE_PREVIEWS[activeModule];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones, 1 row, clean typography */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/80">
        <div className="max-w-[1360px] 2xl:max-w-[1480px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#inicio"
            aria-label="VetCare — Clínica Veterinária"
            className="whitespace-nowrap shrink-0 flex items-center focus-visible:outline-2 focus-visible:outline-[#2E734B] rounded-lg"
          >
            <VetCareLogo size="sm" showSubtitle={false} />
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#visao-geral"
              className="hover:text-[#2E734B] transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Visão Geral
            </a>
            <a
              href="#modulos"
              className="hover:text-[#2E734B] transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Módulos
            </a>
            <a
              href="#fluxo"
              className="hover:text-[#2E734B] transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Fluxo Clínico
            </a>
            <a
              href="#sobre"
              className="hover:text-[#2E734B] transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Sobre
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onGoToLogin}
              className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2E734B] rounded-lg hover:bg-[#235A3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E734B]"
            >
              Acessar Sistema
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menu"
              className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 sm:px-6 py-4 flex flex-col gap-3 text-sm font-medium text-slate-700">
            <a
              href="#visao-geral"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-[#2E734B]"
            >
              Visão Geral
            </a>
            <a
              href="#modulos"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-[#2E734B]"
            >
              Módulos
            </a>
            <a
              href="#fluxo"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-[#2E734B]"
            >
              Fluxo Clínico
            </a>
            <a
              href="#sobre"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-[#2E734B]"
            >
              Sobre
            </a>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section id="inicio" className="max-w-[1360px] 2xl:max-w-[1480px] mx-auto px-4 sm:px-6 pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-wider uppercase text-[#2E734B] mb-3">
                VetCare · Clínica Veterinária
              </p>
              <h1
                className="font-display font-bold text-slate-900 tracking-tight leading-[1.12] mb-5"
                style={{ fontSize: 'clamp(1.75rem, 3.8vw, 3.4rem)', textWrap: 'balance' }}
              >
                Sua clínica veterinária, sempre organizada.
              </h1>
              <p className="text-sm sm:text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl mb-7 sm:mb-8">
                Centralize o cadastro de animais, histórico de tutores, agenda de consultas e
                controle de estoque em uma interface clara, rápida e pensada para a rotina
                veterinária.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => onEnterPanel('inicio')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#2E734B] hover:bg-[#235A3A] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E734B]"
                >
                  Acessar Painel
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onGoToLogin}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-[#2E734B] bg-[#EBF5EF] hover:bg-[#DCEEE3] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Fazer Login
                </button>
                <button
                  type="button"
                  onClick={onGoToRegister}
                  className="text-sm font-medium text-slate-600 hover:text-[#11559E] underline underline-offset-4 px-2 py-2 whitespace-nowrap shrink-0 text-center cursor-pointer"
                >
                  Criar conta
                </button>
              </div>

              <div className="mt-8 sm:mt-10 pt-5 sm:pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                <span>Cadastro de Animais e Tutores</span>
                <span aria-hidden="true">·</span>
                <span>Controle de Vacinas e Estoque</span>
                <span aria-hidden="true">·</span>
                <span>Agenda Diária de Consultas</span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[220px] sm:min-h-[320px] lg:min-h-[440px] xl:min-h-[480px] rounded-2xl overflow-hidden border border-slate-200 bg-[#EBF5EF]">
                <img
                  src={clinicHeroImg}
                  alt="Médica veterinária examinando um golden retriever em clínica organizada da VetCare"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-Column Workflow Strip below hero */}
          <div
            id="visao-geral"
            className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
          >
            <button
              type="button"
              onClick={() => onEnterPanel('animais')}
              className="text-left p-5 rounded-xl border border-slate-200 bg-white hover:border-[#58A477] transition-colors cursor-pointer group"
            >
              <PawPrint className="w-5 h-5 text-[#2E734B] mb-3" />
              <h2 className="font-display font-semibold text-base text-slate-900 mb-1 group-hover:text-[#2E734B] transition-colors">
                Animais e Fichas
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Registre espécie, raça, peso, porte e foto vinculada ao tutor responsável.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onEnterPanel('tutores')}
              className="text-left p-5 rounded-xl border border-slate-200 bg-white hover:border-[#58A477] transition-colors cursor-pointer group"
            >
              <Users className="w-5 h-5 text-[#2E734B] mb-3" />
              <h2 className="font-display font-semibold text-base text-slate-900 mb-1 group-hover:text-[#2E734B] transition-colors">
                Tutores e Contatos
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Busca rápida por nome ou CPF com endereço completo e preenchimento ágil.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onEnterPanel('estoque')}
              className="text-left p-5 rounded-xl border border-slate-200 bg-white hover:border-[#58A477] transition-colors cursor-pointer group"
            >
              <Package className="w-5 h-5 text-[#2E734B] mb-3" />
              <h2 className="font-display font-semibold text-base text-slate-900 mb-1 group-hover:text-[#2E734B] transition-colors">
                Estoque de Insumos
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Acompanhe vacinas, medicamentos e rações com alerta automático de reposição.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onEnterPanel('consultas')}
              className="text-left p-5 rounded-xl border border-slate-200 bg-white hover:border-[#58A477] transition-colors cursor-pointer group"
            >
              <CalendarClock className="w-5 h-5 text-[#2E734B] mb-3" />
              <h2 className="font-display font-semibold text-base text-slate-900 mb-1 group-hover:text-[#2E734B] transition-colors">
                Consultas e Retornos
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Organize horários do dia, status de atendimento e próximas revisões.
              </p>
            </button>
          </div>
        </section>

        {/* Interactive Modules Showcase */}
        <section id="modulos" className="bg-[#F6FAF7] border-y border-slate-200/80 py-12 sm:py-16">
          <div className="max-w-[1360px] 2xl:max-w-[1480px] mx-auto px-4 sm:px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2E734B] mb-2">
                  Módulos Integrados
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  Cada tela projetada para a rotina da clínica
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Módulos do sistema VetCare"
                className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg self-stretch sm:self-start"
              >
                {(
                  [
                    { key: 'inicio', label: 'Início' },
                    { key: 'animais', label: 'Animais' },
                    { key: 'tutores', label: 'Tutores' },
                    { key: 'estoque', label: 'Estoque' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={activeModule === tab.key}
                    onClick={() => setActiveModule(tab.key)}
                    className={`flex-1 sm:flex-none px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 text-center cursor-pointer ${
                      activeModule === tab.key
                        ? 'bg-[#2E734B] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
              <div className="lg:col-span-7">
                <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mb-3">
                  {currentModule.title}
                </h3>
                <p className="text-slate-600 text-sm sm:text-base leading-relaxed mb-6">
                  {currentModule.subtitle}
                </p>
                <ul className="space-y-3 mb-7">
                  {currentModule.bullets.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                      <Check className="w-4 h-4 text-[#2E734B] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => onEnterPanel(currentModule.targetTab)}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-[#2E734B] hover:bg-[#235A3A] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Abrir módulo {MODULE_PREVIEWS[activeModule].title.split(' ')[0]}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-white">
                  <img
                    src={`${import.meta.env.BASE_URL}assets/vetcare/header-pets.png`}
                    alt="Animais atendidos pela clínica VetCare"
                    referrerPolicy="no-referrer"
                    className="w-full h-36 sm:h-40 object-contain object-bottom bg-white pt-3 px-3"
                  />
                  <div className="border-t-2 border-[#2E734B] px-4 py-4 grid grid-cols-1 min-[400px]:grid-cols-3 gap-3 bg-[#F9FCFA]">
                    {currentModule.metrics.map((m) => (
                      <div key={m.label}>
                        <div className="text-xs text-slate-500 mb-1">{m.label}</div>
                        <div className="font-display text-lg font-bold text-[#2E734B] tabular-nums">
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Clinical Workflow Section */}
        <section id="fluxo" className="max-w-[1360px] 2xl:max-w-[1480px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2E734B] mb-2">
              Fluxo de Trabalho
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mb-3">
              Do primeiro acesso à gestão diária sem complicações
            </h2>
            <p className="text-slate-600 text-base">
              Estruturado para recepção, veterinários e gestores operarem com agilidade desde o
              primeiro atendimento.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-xl border border-slate-200 bg-white">
              <div className="font-mono text-sm font-semibold text-[#2E734B] mb-2 tabular-nums">
                01. Acesso e Equipe
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
                Login e Cadastro de Usuário
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                Autenticação limpa com dados cadastrais completos da equipe e opção de criação de
                novas contas em segundos.
              </p>
              <button
                type="button"
                onClick={onGoToRegister}
                className="text-sm font-semibold text-[#11559E] hover:underline cursor-pointer"
              >
                Testar cadastro de usuário →
              </button>
            </div>

            <div className="p-6 rounded-xl border border-slate-200 bg-white">
              <div className="font-mono text-sm font-semibold text-[#2E734B] mb-2 tabular-nums">
                02. Cadastro Integrado
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
                Tutores e Pacientes Conectados
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                Vincule animais a tutores, adicione fotos reais da galeria e reutilize dados da
                conta para acelerar o preenchimento.
              </p>
              <button
                type="button"
                onClick={() => onEnterPanel('animais')}
                className="text-sm font-semibold text-[#11559E] hover:underline cursor-pointer"
              >
                Ver cadastro de animais →
              </button>
            </div>

            <div className="p-6 rounded-xl border border-slate-200 bg-white">
              <div className="font-mono text-sm font-semibold text-[#2E734B] mb-2 tabular-nums">
                03. Controle Contínuo
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
                Agenda, Estoque e Relatórios
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                Monitore consultas do dia, ajuste saldos de vacinas e medicamentos e exporte
                relatórios da operação clínica.
              </p>
              <button
                type="button"
                onClick={() => onEnterPanel('estoque')}
                className="text-sm font-semibold text-[#11559E] hover:underline cursor-pointer"
              >
                Abrir controle de estoque →
              </button>
            </div>
          </div>
        </section>

        {/* About / Trust CTA */}
        <section id="sobre" className="max-w-[1360px] 2xl:max-w-[1480px] mx-auto px-4 sm:px-6 pb-12 sm:pb-16">
          <div className="rounded-2xl bg-[#2E734B] text-white p-6 sm:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 sm:gap-8">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-[#BDE0CC] text-sm font-medium mb-3">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>VetCare · Gestão Clínica Completa</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold mb-2">
                Pronto para organizar os atendimentos da sua clínica?
              </h2>
              <p className="text-white/85 text-sm sm:text-base leading-relaxed">
                Entre com sua conta cadastrada ou crie seu acesso no sistema para gerenciar
                pacientes, tutores e atendimentos com segurança.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 w-full lg:w-auto shrink-0">
              <button
                type="button"
                onClick={() => onEnterPanel('inicio')}
                className="px-5 py-3 text-sm font-semibold text-[#235A3A] bg-white hover:bg-[#EBF5EF] rounded-lg transition-colors whitespace-nowrap shrink-0 text-center cursor-pointer"
              >
                Acessar Painel
              </button>
              <button
                type="button"
                onClick={onGoToRegister}
                className="px-5 py-3 text-sm font-semibold text-white border border-white/35 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 text-center cursor-pointer"
              >
                Criar Conta
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] 2xl:max-w-[1480px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <VetCareLogo size="md" />
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-slate-600">
            <button
              type="button"
              onClick={onGoToLogin}
              className="hover:text-[#2E734B] cursor-pointer py-1"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={onGoToRegister}
              className="hover:text-[#2E734B] cursor-pointer py-1"
            >
              Cadastrar usuário
            </button>
            <button
              type="button"
              onClick={() => onEnterPanel('inicio')}
              className="hover:text-[#2E734B] cursor-pointer py-1"
            >
              Painel da Clínica
            </button>
          </div>
          <p className="text-xs text-slate-500">
            © 2026 VetCare Clínica Veterinária. Todos os direitos reservados.
          </p>
        </div>
      </footer>
    </div>
  );
};
