import React, { useMemo, useState } from 'react';
import { Globe, AlertCircle } from 'lucide-react';
import { ParsedContactEntry } from '../utils/contactImportParser';
import { INTERNATIONAL_COUNTRY_CODES, normalizeCountryCode } from '../utils/formatters';
import { Button } from './Button';

export interface IndexedPrefixCandidate {
  originalIndex: number;
  entry: ParsedContactEntry;
}

interface PrefixConsultationModalProps {
  items: IndexedPrefixCandidate[];
  onCancel: () => void;
  onConfirm: (resolved: Array<{ originalIndex: number; countryCode: string; phoneNumber: string }>) => void;
}

interface DraftRow {
  originalIndex: number;
  fullName: string;
  rawPhone: string;
  prefixReason?: 'other_prefix' | 'missing_prefix_non_peru';
  selectedMode: string; // preset code (e.g. '+34'), '__custom__', or ''
  customPrefix: string;
  phoneNumber: string;
}

const PRESET_SET = new Set(INTERNATIONAL_COUNTRY_CODES.map((c) => c.code));

export const PrefixConsultationModal: React.FC<PrefixConsultationModalProps> = ({
  items,
  onCancel,
  onConfirm,
}) => {
  const [drafts, setDrafts] = useState<DraftRow[]>(() =>
    items.map(({ originalIndex, entry }) => {
      const initialCode = entry.countryCode || entry.detectedPrefix || '';
      const isPreset = initialCode ? PRESET_SET.has(initialCode) : false;
      return {
        originalIndex,
        fullName: `${entry.firstName} ${entry.lastName}`.trim(),
        rawPhone: entry.rawPhone,
        prefixReason: entry.prefixReason,
        selectedMode: initialCode ? (isPreset ? initialCode : '__custom__') : '',
        customPrefix: initialCode && !isPreset ? initialCode : '',
        phoneNumber: entry.phoneNumber,
      };
    })
  );
  const [validationError, setValidationError] = useState('');

  const getEffectivePrefix = (row: DraftRow): string => {
    if (row.selectedMode === '__custom__') {
      const digits = row.customPrefix.replace(/\D/g, '');
      return digits ? `+${digits}` : '';
    }
    return row.selectedMode;
  };

  const missingCount = useMemo(
    () => drafts.filter((d) => !/^\+\d{1,4}$/.test(getEffectivePrefix(d))).length,
    [drafts]
  );

  const handleSelectChange = (idx: number, value: string) => {
    setValidationError('');
    setDrafts((prev) =>
      prev.map((d, i) =>
        i === idx
          ? {
              ...d,
              selectedMode: value,
              customPrefix: value === '__custom__' ? d.customPrefix || '+' : d.customPrefix,
            }
          : d
      )
    );
  };

  const handleCustomPrefixChange = (idx: number, value: string) => {
    setValidationError('');
    const digits = value.replace(/\D/g, '').slice(0, 4);
    setDrafts((prev) =>
      prev.map((d, i) => (i === idx ? { ...d, customPrefix: digits ? `+${digits}` : '+' } : d))
    );
  };

  const handlePhoneChange = (idx: number, value: string) => {
    setValidationError('');
    const digits = value.replace(/\D/g, '').slice(0, 15);
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, phoneNumber: digits } : d)));
  };

  const handleApplyToUnassigned = (sourcePrefix: string) => {
    if (!/^\+\d{1,4}$/.test(sourcePrefix)) return;
    setValidationError('');
    const isPreset = PRESET_SET.has(sourcePrefix);
    setDrafts((prev) =>
      prev.map((d) => {
        if (/^\+\d{1,4}$/.test(getEffectivePrefix(d))) return d;
        return {
          ...d,
          selectedMode: isPreset ? sourcePrefix : '__custom__',
          customPrefix: isPreset ? '' : sourcePrefix,
        };
      })
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (missingCount > 0) {
      setValidationError(
        `Falta indicar el prefijo de país en ${missingCount} contacto(s) para continuar.`
      );
      return;
    }
    onConfirm(
      drafts.map((d) => ({
        originalIndex: d.originalIndex,
        countryCode: normalizeCountryCode(getEffectivePrefix(d)),
        phoneNumber: d.phoneNumber.replace(/\D/g, ''),
      }))
    );
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl p-6 w-full max-w-2xl shadow-2xl border-4 border-christmas-gold max-h-[88vh] flex flex-col"
      >
        <div className="flex items-start gap-3 mb-2">
          <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg md:text-xl font-bold text-christmas-green">
              Consultar prefijo internacional ({drafts.length})
            </h3>
            <p className="text-xs text-gray-600 mt-0.5">
              Los siguientes contactos no tienen prefijo <strong>+51</strong>. Confirma o indica cuál es el prefijo que corresponde únicamente para estos casos:
            </p>
          </div>
        </div>

        {validationError && (
          <div className="mb-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-christmas-red flex items-center gap-2 font-bold">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <div className="overflow-y-auto flex-1 space-y-2.5 pr-1 my-3">
          {drafts.map((row, idx) => {
            const effective = getEffectivePrefix(row);
            const hasValidPrefix = /^\+\d{1,4}$/.test(effective);
            const hasOthersPending = drafts.some(
              (other, oIdx) => oIdx !== idx && !/^\+\d{1,4}$/.test(getEffectivePrefix(other))
            );

            return (
              <div
                key={row.originalIndex}
                className={`p-3 rounded-xl border text-sm transition-colors ${
                  hasValidPrefix
                    ? 'bg-gray-50 border-gray-200'
                    : 'bg-amber-50/70 border-amber-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div>
                    <div className="font-bold text-gray-800">{row.fullName}</div>
                    <div className="text-[11px] text-gray-500">
                      Número pegado: <span className="font-bold text-gray-700">{row.rawPhone}</span>
                      {' · '}
                      {row.prefixReason === 'other_prefix'
                        ? 'Tiene prefijo distinto a +51'
                        : 'Sin prefijo +51 detectado'}
                    </div>
                  </div>
                  {hasValidPrefix && (
                    <span className="px-2 py-0.5 rounded-md bg-green-100 text-green-800 text-[11px] font-bold">
                      Celular: {effective} {row.phoneNumber}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className={row.selectedMode === '__custom__' ? 'sm:col-span-5' : 'sm:col-span-7'}>
                    <label className="text-[11px] font-bold text-gray-600 uppercase block mb-1">
                      Prefijo a poner *
                    </label>
                    <select
                      value={row.selectedMode}
                      onChange={(e) => handleSelectChange(idx, e.target.value)}
                      className={`w-full border rounded-xl px-2.5 py-1.5 text-xs md:text-sm bg-white focus:outline-none ${
                        hasValidPrefix
                          ? 'border-gray-300 focus:border-christmas-green'
                          : 'border-amber-400 focus:border-amber-600'
                      }`}
                    >
                      <option value="">-- Seleccionar prefijo --</option>
                      {INTERNATIONAL_COUNTRY_CODES.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="__custom__">Otro prefijo (+...)</option>
                    </select>
                  </div>

                  {row.selectedMode === '__custom__' && (
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-bold text-gray-600 uppercase block mb-1">
                        Código *
                      </label>
                      <input
                        type="text"
                        value={row.customPrefix}
                        onChange={(e) => handleCustomPrefixChange(idx, e.target.value)}
                        placeholder="+81"
                        className="w-full border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs md:text-sm focus:border-christmas-green focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-5">
                    <label className="text-[11px] font-bold text-gray-600 uppercase block mb-1">
                      Resto del número
                    </label>
                    <input
                      type="tel"
                      value={row.phoneNumber}
                      onChange={(e) => handlePhoneChange(idx, e.target.value)}
                      className="w-full border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs md:text-sm focus:border-christmas-green focus:outline-none"
                    />
                  </div>
                </div>

                {hasValidPrefix && hasOthersPending && (
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleApplyToUnassigned(effective)}
                      className="text-[11px] font-bold text-christmas-green hover:underline"
                    >
                      Aplicar {effective} a los demás sin prefijo
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex gap-3 justify-end pt-2 border-t border-gray-200">
          <Button type="button" variant="danger" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" variant="success">
            Aplicar prefijos y continuar
          </Button>
        </div>
      </form>
    </div>
  );
};
