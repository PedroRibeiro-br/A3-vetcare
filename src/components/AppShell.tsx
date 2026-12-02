import React, { useEffect, useState } from 'react';
import {
  Bell,
  CalendarClock,
  ClipboardList,
  HardDrive,
  Home,
  LogOut,
  Menu,
  PackageCheck,
  PawPrint,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { AdminRole, ClinicNotification, DashboardTab, UserAccount } from '../types';
import { VetCareLogo } from './VetCareLogo';

export type AppUserRole = AdminRole | 'user';

interface AppShellProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  onLogout: () => void;
  user: UserAccount;
  userRole?: AppUserRole;
  notifications: ClinicNotification[];
  onMarkAllRead: () => void;
  onClickNotification: (notification: ClinicNotification) => void;
  children: React.ReactNode;
}

const ADMIN_CLINIC_NAV_ITEMS: {
  id: DashboardTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'inicio', label: 'Início', icon: Home },
  { id: 'animais', label: 'Animais', icon: PawPrint },
  { id: 'tutores', label: 'Tutores', icon: User },
  { id: 'estoque', label: 'Estoque', icon: PackageCheck },
  { id: 'consultas', label: 'Consultas', icon: CalendarClock },
  { id: 'relatorios', label: 'Relatórios', icon: ClipboardList },
  { id: 'drive', label: 'Documentos', icon: HardDrive },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
];

const REGULAR_USER_NAV_ITEMS: {
  id: DashboardTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'inicio', label: 'Início', icon: Home },
  { id: 'animais', label: 'Animais', icon: PawPrint },
  { id: 'consultas', label: 'Consultas', icon: CalendarClock },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  onLogout,
  user,
  userRole = 'user',
  notifications,
  onMarkAllRead,
  onClickNotification,
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [headerPetsFailed, setHeaderPetsFailed] = useState(false);

  const navItems =
    userRole === 'superadmin'
      ? [
          { id: 'admin-contas' as DashboardTab, label: 'Contas (Admin)', icon: ShieldCheck },
          ...ADMIN_CLINIC_NAV_ITEMS,
        ]
      : userRole === 'clinic_admin'
      ? ADMIN_CLINIC_NAV_ITEMS
      : REGULAR_USER_NAV_ITEMS;

  const canOpenSettings = true;

  const unreadCount = notifications.filter((n) => !n.lida).length;

  useEffect(() => {
    if (!notifOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notifOpen]);

  const handleNavClick = (tab: DashboardTab) => {
    onSelectTab(tab);
    setMobileNavOpen(false);
  };

  const toggleNotif = () => {
    setNotifOpen((v) => !v);
    setMobileNavOpen(false);
  };

  const renderSidebarContent = (inDrawer = false) => (
    <div className="flex flex-col h-full bg-[#347B55] text-white select-none">
      {/* Top Profile & Notifications Row */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => handleNavClick(canOpenSettings ? 'configuracoes' : 'inicio')}
          title={canOpenSettings ? `Perfil: ${user.nome}` : user.nome}
          aria-label={canOpenSettings ? 'Abrir perfil e configurações' : `Conta: ${user.nome}`}
          className="w-12 h-12 rounded-full border-2 border-slate-900 bg-[#286142] flex items-center justify-center text-white hover:bg-[#6CB288] transition-colors cursor-pointer shrink-0"
        >
          <User className="w-6 h-6" />
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleNotif}
            aria-label="Notificações da clínica"
            aria-expanded={notifOpen}
            className="relative p-2.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Bell className="w-5 h-5 text-white" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-[#286142] font-mono text-[11px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {inDrawer && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Fechar menu"
              className="p-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Menu da clínica" className="flex-1 px-3 py-2 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center gap-3.5 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#6CB288] text-slate-950 font-semibold'
                  : 'text-white/95 hover:bg-white/10'
              }`}
            >
              <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-slate-950' : 'text-white'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* User Footer + Logout */}
      <div className="p-4 border-t border-white/15 space-y-2">
        <div className="px-2">
          <div className="text-xs font-semibold text-white truncate">{user.nome}</div>
          <div className="text-[11px] text-white/75 truncate">
            {userRole === 'superadmin'
              ? 'Super Usuário (admin)'
              : userRole === 'clinic_admin'
              ? 'Admin Clínica (vetcareadm)'
              : user.cargo}
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="w-5 h-5 shrink-0" />
          <span>Sair</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white flex flex-col lg:flex-row overflow-x-clip">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[236px] xl:w-[252px] shrink-0 sticky top-0 h-screen z-30">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-[#347B55] text-white px-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Abrir menu lateral"
          className="p-2 -ml-2 rounded-lg hover:bg-white/10 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-display font-bold text-base tracking-tight">VetCare</span>
        <div className="flex items-center gap-1 -mr-2">
          <button
            type="button"
            onClick={toggleNotif}
            aria-label="Notificações da clínica"
            aria-expanded={notifOpen}
            className="relative p-2 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-white text-[#286142] font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleNavClick(canOpenSettings ? 'configuracoes' : 'inicio')}
            aria-label={canOpenSettings ? 'Conta' : 'Início'}
            className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <User className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Responsive Notifications Popover (viewport-contained on mobile, tablet, and desktop) */}
      {notifOpen && (
        <div className="fixed inset-0 z-50">
          <div
            className="fixed inset-0 bg-black/20 lg:bg-transparent"
            onClick={() => setNotifOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Central de notificações"
            className="fixed top-16 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-96 lg:right-auto lg:left-[248px] xl:left-[264px] lg:top-4 max-w-[calc(100vw-24px)] lg:max-w-[calc(100vw-280px)] max-h-[calc(100vh-5rem)] lg:max-h-[calc(100vh-2rem)] flex flex-col bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <span className="font-display text-sm font-bold text-slate-900">
                Notificações ({unreadCount})
              </span>
              <div className="flex items-center gap-3">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-medium text-[#347B55] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Marcar lidas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Fechar notificações"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <p className="px-4 py-8 text-xs text-slate-500 text-center">
                  Nenhuma notificação no momento.
                </p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onClickNotification(n);
                      setNotifOpen(false);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full text-left px-4 py-3 hover:bg-[#F6FAF7] transition-colors cursor-pointer ${
                      n.lida ? 'opacity-70' : 'bg-[#F6FAF7]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-xs font-semibold text-slate-900">{n.titulo}</span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {n.horario}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-snug">{n.descricao}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col bg-white">
        {/* Top Pets Banner + Crisp Vector Logo (exact original layout with 4x transparent PNG) */}
        <div className="bg-white relative overflow-hidden">
          <div className="w-full pr-3 sm:pr-6 lg:pr-8 flex items-end justify-between gap-3">
            <div className="relative w-full max-w-[340px] sm:w-[360px] sm:max-w-none md:w-[445px] xl:w-[500px] aspect-[402/96] shrink-0">
              {headerPetsFailed ? (
                <div className="w-full h-full flex items-center gap-2 text-sm font-medium text-[#286142]">
                  <PawPrint className="w-5 h-5" />
                  <span>VetCare · Pacientes da Clínica</span>
                </div>
              ) : (
                <img
                  src={`${import.meta.env.BASE_URL}assets/vetcare/header-pets.png`}
                  alt="Cães e gatos da clínica VetCare"
                  referrerPolicy="no-referrer"
                  onError={() => setHeaderPetsFailed(true)}
                  className="w-full h-full object-contain object-left-bottom block select-none"
                />
              )}
              {/* Continuous green horizontal line locked to exact image coordinates (rows 61-63 of 96) */}
              <div
                className="absolute left-[99.5%] w-[200vw] bg-[#347B55] pointer-events-none"
                style={{ bottom: '33.33%', height: '3.65%' }}
                aria-hidden="true"
              />
            </div>

            <div className="relative z-10 shrink-0 hidden sm:block mb-[30px] md:mb-[38px] xl:mb-[44px]">
              <VetCareLogo variant="default" size="md" />
            </div>
          </div>
        </div>

        {/* View Viewport */}
        <main className="flex-1 px-3.5 sm:px-6 lg:px-8 pb-8 pt-2">
          <div className="max-w-[1380px] 2xl:max-w-[1520px] mx-auto w-full">{children}</div>
        </main>
      </div>
    </div>
  );
};
