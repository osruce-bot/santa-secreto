import React from 'react';
import {
  Eye,
  EyeOff,
  Gift,
  History,
  Home,
  LogOut,
  Settings as SettingsIcon,
  Users,
} from 'lucide-react';
import { NavSection } from '../types';

interface NavbarProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  privacyMode: boolean;
  onTogglePrivacy: () => void;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  userEmail: string;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
  { id: 'inicio', label: 'Inicio', icon: <Home className="w-4 h-4" /> },
  { id: 'nuevo', label: 'Nuevo intercambio', icon: <Gift className="w-4 h-4" /> },
  { id: 'directorio', label: 'Directorio de participantes', icon: <Users className="w-4 h-4" /> },
  { id: 'historial', label: 'Historial de intercambios', icon: <History className="w-4 h-4" /> },
  { id: 'configuracion', label: 'Configuración', icon: <SettingsIcon className="w-4 h-4" /> },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeSection,
  onNavigate,
  privacyMode,
  onTogglePrivacy,
  hasUnsavedChanges,
  isSaving,
  userEmail,
  onSignOut,
}) => {
  return (
    <nav className="w-full mx-auto mb-4 relative z-10">
      <div className="bg-christmas-cream/95 backdrop-blur rounded-2xl p-2.5 sm:p-3 shadow-xl border-2 border-christmas-gold flex flex-col gap-2">
        {/* Top bar: section tabs + utility controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`px-3 py-2 rounded-xl text-xs md:text-sm font-bold flex items-center gap-1.5 transition-all ${
                    active
                      ? 'bg-christmas-red text-white shadow border-b-2 border-christmas-darkRed'
                      : 'bg-white text-christmas-green hover:bg-green-50 border border-gray-200'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Save status pill */}
            {isSaving ? (
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
                Guardando...
              </span>
            ) : hasUnsavedChanges ? (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-300 text-xs font-bold">
                Pendiente de guardar
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-green-50 text-christmas-green border border-green-200 text-xs font-bold">
                Guardado en Firebase
              </span>
            )}

            {/* Privacy mode toggle */}
            <button
              type="button"
              onClick={onTogglePrivacy}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                privacyMode
                  ? 'bg-amber-500 text-white border-amber-600'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
              title="Ocultar o mostrar nombres asignados"
            >
              {privacyMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{privacyMode ? 'Privacidad: Oculto' : 'Privacidad: Visible'}</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-gray-300">
              <span className="text-xs text-gray-600 max-w-[160px] truncate" title={userEmail}>
                {userEmail}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="p-1.5 rounded-lg text-christmas-red hover:bg-red-50 border border-red-200"
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="sm:hidden px-2.5 py-1.5 rounded-lg text-xs font-bold text-christmas-red bg-white border border-red-200 flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </div>
    </nav>
  );
};
