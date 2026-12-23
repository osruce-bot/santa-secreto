import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  MoreVertical,
} from 'lucide-react';
import { formatDisplayPhone, isValidPhoneNumber } from '../utils/formatters';
import { ParticipantGroup } from '../types';

export interface DirectoryCardMenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

interface ParticipantDirectoryCardProps {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  countryCode: string;
  active: boolean;
  notes?: string;
  groupIds?: string[];
  groups?: ParticipantGroup[];
  onChangeGroups?: (groupIds: string[]) => void;
  registrationLabel?: string;
  isDuplicate?: boolean;
  viewMode: 'compact' | 'normal';
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  selectable?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onToggleSelect?: () => void;
  onCopyPhone?: () => void;
  menuItems: DirectoryCardMenuItem[];
}

function getInitials(firstName: string, lastName: string): string {
  const f = firstName.trim().charAt(0).toUpperCase();
  const l = lastName.trim().charAt(0).toUpperCase();
  if (f && l) return `${f}${l}`;
  const parts = `${firstName} ${lastName}`.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return (parts[0]?.slice(0, 2) || '?').toUpperCase();
}

export const ParticipantDirectoryCard: React.FC<ParticipantDirectoryCardProps> = ({
  firstName,
  lastName,
  phoneNumber,
  countryCode,
  active,
  notes,
  groupIds = [],
  groups,
  onChangeGroups,
  registrationLabel,
  isDuplicate = false,
  viewMode,
  draggable = false,
  onDragStart,
  onDragEnd,
  selectable = false,
  selected = false,
  disabled = false,
  onToggleSelect,
  onCopyPhone,
  menuItems,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [phoneCopied, setPhoneCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const groupsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !groupsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (groupsOpen && groupsRef.current && !groupsRef.current.contains(e.target as Node)) {
        setGroupsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen, groupsOpen]);

  const fullName = `${firstName} ${lastName}`.trim();
  const initials = getInitials(firstName, lastName);
  const displayPhone = formatDisplayPhone(phoneNumber, countryCode);
  const phoneValid = isValidPhoneNumber(phoneNumber, countryCode);
  const isCompact = viewMode === 'compact';

  const cardSurface = selectable
    ? selected
      ? 'bg-green-50 border-christmas-green ring-1 ring-christmas-green/40 shadow-sm'
      : 'bg-white border-gray-200 hover:border-christmas-green/50'
    : active
    ? 'bg-white border-christmas-green/40 hover:border-christmas-green shadow-sm'
    : 'bg-gray-50 border-gray-300 opacity-80';

  return (
    <div
      draggable={draggable && !disabled}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={() => {
        if (selectable && !disabled && onToggleSelect) {
          onToggleSelect();
        }
      }}
      className={`relative rounded-xl border transition-all flex flex-col justify-between ${
        isCompact ? 'p-2.5 gap-1.5 min-h-[88px]' : 'p-3.5 gap-2 min-h-[112px]'
      } ${selectable && !disabled ? 'cursor-pointer select-none' : draggable && !disabled ? 'cursor-grab active:cursor-grabbing' : ''} ${
        menuOpen || groupsOpen ? 'z-30' : 'z-0'
      } ${cardSurface}`}
    >
      {/* Top Row: Avatar + Name + Selection/Menu */}
      <div className="flex items-start gap-2 min-w-0">
        {selectable && (
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled && onToggleSelect) onToggleSelect();
            }}
            aria-label={selected ? `Desmarcar a ${fullName}` : `Seleccionar a ${fullName}`}
            title={selected ? 'Seleccionado' : 'Seleccionar'}
            className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border flex-shrink-0 transition-colors ${
              selected
                ? 'bg-christmas-green border-christmas-green text-white'
                : 'bg-white border-gray-400 text-transparent hover:border-christmas-green'
            }`}
          >
            <Check className="w-3 h-3 stroke-[3]" />
          </button>
        )}

        <div
          className={`rounded-full flex items-center justify-center font-bold text-white flex-shrink-0 ${
            isCompact ? 'w-7 h-7 text-[11px]' : 'w-9 h-9 text-xs'
          } ${
            selected
              ? 'bg-christmas-green'
              : active
              ? 'bg-christmas-red'
              : 'bg-gray-400'
          }`}
          title={fullName}
        >
          {initials}
        </div>

        <div className="min-w-0 flex-1">
          <div
            className={`font-bold text-gray-900 truncate leading-tight ${
              isCompact ? 'text-xs' : 'text-sm'
            }`}
            title={fullName}
          >
            {fullName}
          </div>
          <div
            className={`text-gray-600 truncate leading-tight mt-0.5 flex items-center gap-1 ${
              isCompact ? 'text-[11px]' : 'text-xs'
            }`}
            title={displayPhone}
          >
            <span className="truncate">{displayPhone}</span>
            {!phoneValid && (
              <span title="Celular inválido o faltante" className="text-christmas-red flex-shrink-0">
                <AlertTriangle className="w-3 h-3" />
              </span>
            )}
          </div>
        </div>

        {/* 3-dot Menu */}
        <div className="relative flex-shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            title="Opciones"
            aria-label={`Opciones para ${fullName}`}
            className="p-1 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-7 w-44 bg-white rounded-xl shadow-xl border border-gray-200 py-1 z-40"
            >
              {menuItems.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => {
                    setMenuOpen(false);
                    item.onClick();
                  }}
                  className={`w-full text-left px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-40 ${
                    item.danger
                      ? 'text-christmas-red hover:bg-red-50'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Normal Mode extra detail line */}
      {!isCompact && (notes || registrationLabel) && (
        <div className="text-[11px] text-gray-500 truncate pl-1" title={notes || registrationLabel}>
          {notes ? notes : `Reg: ${registrationLabel}`}
        </div>
      )}

      {/* Bottom Row: Active indicator + Duplicate hint + WhatsApp icon */}
      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-gray-100">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
              active
                ? 'bg-green-100 text-green-800'
                : 'bg-gray-200 text-gray-600'
            }`}
            title={active ? 'Participante activo' : 'Participante inactivo'}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                active ? 'bg-green-600' : 'bg-gray-500'
              }`}
            />
            <span>{active ? 'Activo' : 'Inactivo'}</span>
          </span>

          {isDuplicate && (
            <span
              title="Posible registro duplicado"
              className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 truncate"
            >
              Dup
            </span>
          )}

          {groups && onChangeGroups && (
            <div className="relative" ref={groupsRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setGroupsOpen((v) => !v);
                }}
                title="Seleccionar grupos del contacto"
                aria-label={`Grupos de ${fullName}`}
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border inline-flex items-center gap-1 max-w-[130px] truncate cursor-pointer transition-colors ${
                  groupIds.length > 0
                    ? 'bg-christmas-green/10 border-christmas-green/40 text-christmas-green hover:bg-christmas-green/20'
                    : 'bg-gray-50 border-gray-200 text-gray-600 hover:border-christmas-green'
                }`}
              >
                <span className="truncate">
                  {groupIds.length === 0
                    ? 'Sin grupo'
                    : groupIds.length === 1
                      ? groups.find((g) => g.id === groupIds[0])?.name || '1 grupo'
                      : `${groupIds.length} grupos`}
                </span>
                <ChevronDown className="w-2.5 h-2.5 flex-shrink-0" />
              </button>

              {groupsOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 bottom-7 w-48 bg-white rounded-xl shadow-xl border border-gray-200 p-1.5 z-40 space-y-0.5"
                >
                  <div className="text-[10px] font-bold uppercase text-gray-400 px-2 py-1">
                    Grupos de {firstName}
                  </div>
                  {groups.length === 0 ? (
                    <div className="text-[11px] text-gray-500 px-2 py-1">
                      Crea un grupo arriba primero.
                    </div>
                  ) : (
                    groups.map((g) => {
                      const checked = groupIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            const next = checked
                              ? groupIds.filter((id) => id !== g.id)
                              : [...groupIds, g.id];
                            onChangeGroups(next);
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors ${
                            checked
                              ? 'bg-green-50 text-christmas-green'
                              : 'text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded flex items-center justify-center border flex-shrink-0 ${
                              checked
                                ? 'bg-christmas-green border-christmas-green text-white'
                                : 'bg-white border-gray-300'
                            }`}
                          >
                            {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                          <span className="truncate">{g.name}</span>
                        </button>
                      );
                    })
                  )}
                  {groupIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeGroups([]);
                        setGroupsOpen(false);
                      }}
                      className="w-full text-left px-2 py-1 mt-1 border-t border-gray-100 text-[11px] font-bold text-gray-500 hover:text-christmas-red"
                    >
                      Quitar de todos los grupos
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!phoneNumber.trim()) {
              onCopyPhone?.();
              return;
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(displayPhone).then(() => {
                setPhoneCopied(true);
                window.setTimeout(() => setPhoneCopied(false), 1500);
                onCopyPhone?.();
              });
            }
          }}
          title={
            phoneValid
              ? `Copiar celular de ${fullName}`
              : 'Celular inválido o faltante'
          }
          aria-label={`Copiar celular de ${fullName}`}
          className={`p-1.5 rounded-lg transition-colors flex-shrink-0 ${
            phoneCopied
              ? 'bg-emerald-600 text-white shadow-sm'
              : phoneValid
                ? 'bg-gray-100 hover:bg-emerald-600 hover:text-white text-gray-600'
                : 'bg-gray-200 text-gray-400 hover:bg-gray-300'
          }`}
        >
          {phoneCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};
