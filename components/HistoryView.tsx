import React, { useMemo, useState } from 'react';
import {
  CopyPlus,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Currency,
  ExchangeRecord,
  ExchangeStatus,
  ExchangeWithDetails,
} from '../types';
import {
  formatBudget,
  formatDisplayPhone,
  formatExchangeDateES,
  formatTimestampLima,
  generateSafeId,
  getDefaultExchangeDate,
  getLimaCurrentYear,
  isDateInYear,
} from '../utils/formatters';
import {
  exportExchangeParticipantsToSpreadsheet,
  exportExchangeResultsToExcel,
  exportExchangeResultsToPDF,
  exportHistoryByYearToExcel,
} from '../utils/exportUtils';
import {
  deleteExchangeAndDetails,
  getExchangeDetails,
  saveExchangeWithDetails,
} from '../services/firestoreService';
import { Button } from './Button';

interface HistoryViewProps {
  exchanges: ExchangeRecord[];
  privacyMode: boolean;
  onOpenExchange: (details: ExchangeWithDetails) => void;
  onAlert: (message: string, title?: string) => void;
  onConfirm: (title: string, message: string, onConfirm: () => void) => void;
  onNotifySaved: (msg: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  exchanges,
  privacyMode,
  onOpenExchange,
  onAlert,
  onConfirm,
  onNotifySaved,
}) => {
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ExchangeStatus>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  // Inspect modal
  const [inspected, setInspected] = useState<ExchangeWithDetails | null>(null);

  // Duplicate modal
  const [duplicatingSource, setDuplicatingSource] = useState<ExchangeWithDetails | null>(null);
  const [dupYear, setDupYear] = useState<number>(getLimaCurrentYear());
  const [dupTitle, setDupTitle] = useState<string>('');
  const [dupDate, setDupDate] = useState<string>(getDefaultExchangeDate(getLimaCurrentYear()));
  const [dupBudget, setDupBudget] = useState<string>('');
  const [dupCurrency, setDupCurrency] = useState<Currency>('S/');
  const [keepParticipants, setKeepParticipants] = useState<boolean>(true);
  const [keepRestrictions, setKeepRestrictions] = useState<boolean>(true);
  const [keepTemplate, setKeepTemplate] = useState<boolean>(true);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set<number>(exchanges.map((e) => e.year))).sort((a, b) => b - a);
    return years;
  }, [exchanges]);

  const filteredExchanges = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...exchanges]
      .filter((ex) => {
        if (yearFilter !== 'all' && ex.year !== Number(yearFilter)) return false;
        if (statusFilter !== 'all' && ex.status !== statusFilter) return false;
        if (dateFilter && ex.exchangeDate !== dateFilter) return false;
        if (q) {
          const matchesTitle = ex.title.toLowerCase().includes(q);
          const matchesYear = String(ex.year).includes(q);
          if (!matchesTitle && !matchesYear) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        return b.exchangeDate.localeCompare(a.exchangeDate);
      });
  }, [exchanges, yearFilter, statusFilter, dateFilter, searchTerm]);

  const handleLoadDetails = async (
    exchangeId: string,
    action: 'open' | 'inspect' | 'duplicate' | 'xlsx' | 'pdf'
  ) => {
    setBusy(true);
    try {
      const details = await getExchangeDetails(exchangeId);
      if (!details) {
        onAlert('No se encontró el intercambio solicitado.');
        return;
      }

      if (action === 'open') {
        onOpenExchange(details);
      } else if (action === 'inspect') {
        setInspected(details);
      } else if (action === 'duplicate') {
        const nextYear = getLimaCurrentYear();
        setDuplicatingSource(details);
        setDupYear(nextYear);
        setDupTitle(`Intercambio de regalos ${nextYear}`);
        setDupDate(getDefaultExchangeDate(nextYear));
        setDupBudget(String(details.exchange.minimumBudget || ''));
        setDupCurrency(details.exchange.currency || 'S/');
        setKeepParticipants(true);
        setKeepRestrictions(true);
        setKeepTemplate(true);
      } else if (action === 'xlsx') {
        onConfirm(
          'Advertencia de confidencialidad',
          'Este archivo Excel contiene todas las asignaciones del intercambio. ¿Deseas descargarlo?',
          () => exportExchangeResultsToExcel(details.exchange, details.assignments)
        );
      } else if (action === 'pdf') {
        onConfirm(
          'Advertencia de confidencialidad',
          'Este archivo PDF contiene todas las asignaciones del intercambio. ¿Deseas descargarlo?',
          () => exportExchangeResultsToPDF(details.exchange, details.assignments)
        );
      }
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al consultar el intercambio.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicatingSource) return;

    if (!dupYear || dupYear < 2000 || dupYear > 2100) {
      onAlert('Ingresa un año válido.');
      return;
    }
    if (!isDateInYear(dupDate, dupYear)) {
      onAlert(`La fecha debe corresponder al año ${dupYear}.`);
      return;
    }
    const parsedBudget = Number(dupBudget);
    if (!dupBudget.trim() || !Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      onAlert('El presupuesto mínimo debe ser mayor a cero.');
      return;
    }

    setBusy(true);
    try {
      const newId = generateSafeId('exch');
      const participants = keepParticipants
        ? duplicatingSource.participants.map((p) => ({
            id: p.id,
            firstName: p.firstName,
            lastName: p.lastName,
            phoneNumber: p.phoneNumber,
            countryCode: p.countryCode,
            forcedReceiverId: '',
          }))
        : [];

      const restrictions = keepRestrictions
        ? duplicatingSource.exchange.restrictions
        : { avoidPreviousYears: 0 as const, avoidReciprocal: false, excludedPairs: [] };

      const template = keepTemplate
        ? duplicatingSource.exchange.messageTemplate
        : duplicatingSource.exchange.messageTemplate;

      await saveExchangeWithDetails({
        exchange: {
          id: newId,
          year: dupYear,
          title: dupTitle.trim() || `Intercambio de regalos ${dupYear}`,
          exchangeDate: dupDate,
          minimumBudget: parsedBudget,
          currency: dupCurrency,
          status: 'borrador',
          restrictions,
          messageTemplate: template,
          participantCount: participants.length,
          manualCount: 0,
          autoCount: 0,
          confirmedCount: 0,
          assignmentsLocked: false,
        },
        participants,
        assignments: [], // NEVER copy previous assignments
      });

      const created = await getExchangeDetails(newId);
      setDuplicatingSource(null);
      onNotifySaved('Intercambio duplicado como nuevo borrador sin copiar asignaciones anteriores.');
      if (created) {
        onOpenExchange(created);
      }
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al duplicar el intercambio.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = (ex: ExchangeRecord) => {
    onConfirm(
      '¿Eliminar intercambio?',
      `Se eliminará permanentemente "${ex.title}" (${ex.year}) y todas sus asignaciones históricas. Esta acción no se puede deshacer.`,
      async () => {
        setBusy(true);
        try {
          await deleteExchangeAndDetails(ex.id);
          onNotifySaved('Intercambio eliminado de Firebase.');
        } catch (err) {
          onAlert(err instanceof Error ? err.message : 'Error al eliminar el intercambio.');
        } finally {
          setBusy(false);
        }
      }
    );
  };

  return (
    <div className="w-full mx-auto relative z-10">
      <div className="bg-christmas-cream/95 backdrop-blur rounded-3xl p-6 md:p-8 shadow-2xl border-4 border-christmas-gold">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-christmas-green">
              Historial de intercambios
            </h2>
            <p className="text-xs md:text-sm text-gray-600 mt-1">
              Consulta intercambios por año, recupera borradores, duplica ediciones anteriores o exporta resultados.
            </p>
          </div>

          <Button
            variant="secondary"
            disabled={filteredExchanges.length === 0}
            onClick={() => exportHistoryByYearToExcel(filteredExchanges)}
            className="text-xs px-3 py-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar historial a Excel</span>
          </Button>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6 bg-white p-4 rounded-2xl border border-gray-200">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nombre o año..."
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-xl text-sm"
            />
          </div>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
          >
            <option value="all">Todos los años</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                Año {y}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ExchangeStatus)}
            className="px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
          >
            <option value="all">Todos los estados</option>
            <option value="borrador">Borrador</option>
            <option value="generado">Generado</option>
            <option value="confirmado">Confirmado</option>
            <option value="comunicado">Comunicado</option>
            <option value="finalizado">Finalizado</option>
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
            title="Filtrar por fecha"
          />
        </div>

        {filteredExchanges.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-gray-200 text-gray-500 text-sm">
            No se encontraron intercambios con los filtros seleccionados.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredExchanges.map((ex) => {
              const pct =
                ex.participantCount > 0
                  ? Math.round((ex.confirmedCount / ex.participantCount) * 100)
                  : 0;

              return (
                <div
                  key={ex.id}
                  className="bg-white rounded-2xl p-5 shadow-sm border-l-4 border-christmas-gold flex flex-col lg:flex-row justify-between gap-4"
                >
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-christmas-green text-white">
                        {ex.year}
                      </span>
                      <h3 className="text-lg font-bold text-gray-900">{ex.title}</h3>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-christmas-gold text-christmas-green">
                        {ex.status}
                      </span>
                    </div>

                    <div className="text-xs text-gray-600 flex flex-wrap gap-x-5 gap-y-1">
                      <span>📅 Fecha: <strong>{formatExchangeDateES(ex.exchangeDate)}</strong> ({ex.exchangeDate})</span>
                      <span>💰 Presupuesto: <strong>{formatBudget(ex.minimumBudget, ex.currency)}</strong></span>
                      <span>👥 Participantes: <strong>{ex.participantCount}</strong> (Manual: {ex.manualCount} / Auto: {ex.autoCount})</span>
                      <span>💬 Confirmados: <strong>{ex.confirmedCount}/{ex.participantCount}</strong> ({pct}%)</span>
                    </div>

                    <div className="text-[11px] text-gray-400">
                      ID: {ex.id} | Última modificación: {formatTimestampLima(ex.updatedAt)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLoadDetails(ex.id, 'open')}
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-christmas-red text-white hover:bg-christmas-darkRed flex items-center gap-1"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>{ex.status === 'borrador' ? 'Continuar borrador' : 'Abrir'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLoadDetails(ex.id, 'inspect')}
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-gray-100 text-gray-800 hover:bg-gray-200 flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Detalle</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLoadDetails(ex.id, 'duplicate')}
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 flex items-center gap-1"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                      <span>Duplicar</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLoadDetails(ex.id, 'xlsx')}
                      className="px-2.5 py-2 rounded-xl text-xs font-bold bg-green-50 text-green-800 border border-green-200 hover:bg-green-100 flex items-center gap-1"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLoadDetails(ex.id, 'pdf')}
                      className="px-2.5 py-2 rounded-xl text-xs font-bold bg-red-50 text-christmas-red border border-red-200 hover:bg-red-100 flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(ex)}
                      className="px-2.5 py-2 rounded-xl text-xs font-bold bg-white text-christmas-red border border-red-200 hover:bg-red-50 flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inspect Historical Exchange Modal */}
      {inspected && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 w-full max-w-4xl shadow-2xl border-4 border-christmas-gold max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-start gap-4 mb-4">
              <div>
                <h3 className="text-xl font-bold text-christmas-green">
                  {inspected.exchange.title} ({inspected.exchange.year})
                </h3>
                <p className="text-xs text-gray-600">
                  Fecha: {formatExchangeDateES(inspected.exchange.exchangeDate)} | Presupuesto:{' '}
                  {formatBudget(inspected.exchange.minimumBudget, inspected.exchange.currency)} | Estado:{' '}
                  <strong>{inspected.exchange.status}</strong>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportExchangeParticipantsToSpreadsheet(
                      inspected.exchange,
                      inspected.participants,
                      'xlsx'
                    )
                  }
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-800"
                >
                  Exportar participantes
                </button>
                <Button variant="primary" onClick={() => setInspected(null)} className="text-xs px-3 py-1.5">
                  Cerrar
                </Button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1 space-y-5 pr-1">
              {/* Applied Restrictions */}
              <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 text-xs">
                <strong>Restricciones aplicadas:</strong> Evitar años anteriores:{' '}
                {inspected.exchange.restrictions.avoidPreviousYears === 0
                  ? 'No'
                  : `${inspected.exchange.restrictions.avoidPreviousYears} año(s)`}{' '}
                | Evitar recíprocas:{' '}
                {inspected.exchange.restrictions.avoidReciprocal ? 'Sí' : 'No'} | Exclusiones:{' '}
                {inspected.exchange.restrictions.excludedPairs.length}
              </div>

              {/* Historical Participants Snapshot */}
              <div>
                <h4 className="text-sm font-bold text-christmas-green mb-2">
                  Participantes históricos ({inspected.participants.length})
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inspected.participants.map((p) => (
                    <div
                      key={p.id}
                      className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs flex justify-between"
                    >
                      <span className="font-bold">
                        {p.firstName} {p.lastName}
                      </span>
                      <span className="text-gray-600">
                        {formatDisplayPhone(p.phoneNumber, p.countryCode)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Assignments & Messages */}
              <div>
                <h4 className="text-sm font-bold text-christmas-green mb-2">
                  Parejas y estado de comunicaciones ({inspected.assignments.length})
                </h4>
                <div className="space-y-2">
                  {inspected.assignments.map((a) => (
                    <div
                      key={a.id}
                      className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap justify-between gap-2">
                        <span>
                          <strong>{a.giverName}</strong> →{' '}
                          <strong className="text-christmas-green">
                            {privacyMode ? '••••••••' : a.receiverName}
                          </strong>
                        </span>
                        <span className="flex gap-2">
                          <span className="px-2 py-0.5 rounded bg-white border border-gray-300 font-bold">
                            {a.assignmentType === 'manual' ? 'Manual' : 'Automática'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-green-100 text-green-800 font-bold">
                            {a.communicationStatus}
                          </span>
                        </span>
                      </div>
                      {!privacyMode && (
                        <div className="bg-white p-2 rounded border border-gray-200 whitespace-pre-line text-[11px] text-gray-700">
                          {a.whatsappMessage}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Modal */}
      {duplicatingSource && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <form
            onSubmit={handleConfirmDuplicate}
            className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl border-4 border-christmas-gold space-y-4"
          >
            <h3 className="text-xl font-bold text-christmas-green">
              Duplicar intercambio como nuevo borrador
            </h3>
            <p className="text-xs text-gray-600">
              Las asignaciones anteriores NO se copiarán y los estados de comunicación se reiniciarán.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-gray-600 block mb-1">Nuevo Año *</label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={dupYear}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    setDupYear(y);
                    setDupTitle(`Intercambio de regalos ${y}`);
                    setDupDate(getDefaultExchangeDate(y));
                  }}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-gray-600 block mb-1">Nueva Fecha *</label>
                <input
                  type="date"
                  value={dupDate}
                  onChange={(e) => setDupDate(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-600 block mb-1">Título *</label>
              <input
                type="text"
                value={dupTitle}
                onChange={(e) => setDupTitle(e.target.value)}
                className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs font-bold text-gray-600 block mb-1">Moneda</label>
                <select
                  value={dupCurrency}
                  onChange={(e) => setDupCurrency(e.target.value as Currency)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
                >
                  <option value="S/">S/</option>
                  <option value="US$">US$</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="text-xs font-bold text-gray-600 block mb-1">
                  Presupuesto mínimo *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={dupBudget}
                  onChange={(e) => setDupBudget(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2 bg-gray-50 p-3 rounded-xl border border-gray-200 text-xs font-semibold">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={keepParticipants}
                  onChange={(e) => setKeepParticipants(e.target.checked)}
                  className="accent-christmas-green"
                />
                <span>Conservar lista de participantes ({duplicatingSource.participants.length})</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={keepRestrictions}
                  onChange={(e) => setKeepRestrictions(e.target.checked)}
                  className="accent-christmas-green"
                />
                <span>Conservar restricciones</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={keepTemplate}
                  onChange={(e) => setKeepTemplate(e.target.checked)}
                  className="accent-christmas-green"
                />
                <span>Conservar plantilla del mensaje</span>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="danger" onClick={() => setDuplicatingSource(null)}>
                Cancelar
              </Button>
              <Button type="submit" variant="success" disabled={busy}>
                {busy ? 'Duplicando...' : 'Crear copia'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
