import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Gift,
  History,
  MessageCircle,
  PlusCircle,
  Users,
} from 'lucide-react';
import { DirectoryParticipant, ExchangeRecord, NavSection } from '../types';
import { formatBudget, formatExchangeDateES } from '../utils/formatters';
import { Button } from './Button';

interface DashboardViewProps {
  directoryParticipants: DirectoryParticipant[];
  exchanges: ExchangeRecord[];
  currentExchange: ExchangeRecord | null;
  onNavigate: (section: NavSection) => void;
  onStartNewExchange: () => void;
  onOpenExchange: (exchangeId: string, openWhatsAppTab?: boolean) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  directoryParticipants,
  exchanges,
  currentExchange,
  onNavigate,
  onStartNewExchange,
  onOpenExchange,
}) => {
  const totalRegistered = directoryParticipants.length;
  const activeCount = directoryParticipants.filter((p) => p.active).length;
  const inactiveCount = totalRegistered - activeCount;
  const totalExchanges = exchanges.length;

  const latestOrCurrent =
    currentExchange ||
    exchanges.find((e) => e.status !== 'finalizado') ||
    exchanges[0] ||
    null;

  const pendingWhatsApp = latestOrCurrent
    ? Math.max(0, latestOrCurrent.participantCount - latestOrCurrent.confirmedCount)
    : 0;
  const confirmedWhatsApp = latestOrCurrent ? latestOrCurrent.confirmedCount : 0;
  const progressPct =
    latestOrCurrent && latestOrCurrent.participantCount > 0
      ? Math.round((confirmedWhatsApp / latestOrCurrent.participantCount) * 100)
      : 0;

  return (
    <div className="w-full mx-auto space-y-6 relative z-10">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-christmas-cream/95 rounded-2xl p-5 shadow-xl border-2 border-christmas-gold">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-gray-500">
              Personas registradas
            </span>
            <Users className="w-5 h-5 text-christmas-green" />
          </div>
          <div className="text-3xl font-bold text-christmas-green">{totalRegistered}</div>
          <div className="text-xs text-gray-600 mt-2 flex gap-3">
            <span className="text-green-700 font-semibold">Activos: {activeCount}</span>
            <span className="text-gray-500">Inactivos: {inactiveCount}</span>
          </div>
        </div>

        <div className="bg-christmas-cream/95 rounded-2xl p-5 shadow-xl border-2 border-christmas-gold">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-gray-500">
              Intercambios realizados
            </span>
            <History className="w-5 h-5 text-christmas-red" />
          </div>
          <div className="text-3xl font-bold text-christmas-red">{totalExchanges}</div>
          <div className="text-xs text-gray-600 mt-2">
            Guardados permanentemente en Firebase
          </div>
        </div>

        <div className="bg-christmas-cream/95 rounded-2xl p-5 shadow-xl border-2 border-christmas-gold">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-gray-500">
              WhatsApp pendientes
            </span>
            <Clock className="w-5 h-5 text-amber-600" />
          </div>
          <div className="text-3xl font-bold text-amber-700">{pendingWhatsApp}</div>
          <div className="text-xs text-gray-600 mt-2">
            Confirmados: <strong className="text-green-700">{confirmedWhatsApp}</strong>
          </div>
        </div>

        <div className="bg-christmas-cream/95 rounded-2xl p-5 shadow-xl border-2 border-christmas-gold">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-gray-500">
              Avance de comunicaciones
            </span>
            <CheckCircle2 className="w-5 h-5 text-green-600" />
          </div>
          <div className="text-3xl font-bold text-christmas-green">{progressPct}%</div>
          <div className="w-full bg-gray-200 rounded-full h-2.5 mt-3 overflow-hidden">
            <div
              className="bg-green-600 h-2.5 rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Grid: Current Exchange + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Current Exchange Card */}
        <div className="lg:col-span-2 bg-christmas-cream/95 rounded-3xl p-6 md:p-8 shadow-2xl border-4 border-christmas-gold">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <span className="text-xs font-bold uppercase text-christmas-red">
                Intercambio actual / reciente
              </span>
              <h2 className="text-2xl font-bold text-christmas-green">
                {latestOrCurrent ? latestOrCurrent.title : 'Sin intercambio activo'}
              </h2>
            </div>
            {latestOrCurrent && (
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-christmas-gold text-christmas-green">
                {latestOrCurrent.status}
              </span>
            )}
          </div>

          {latestOrCurrent ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-white rounded-2xl p-4 border border-gray-200">
                <div>
                  <div className="text-xs text-gray-500">Año</div>
                  <div className="text-lg font-bold text-gray-800">{latestOrCurrent.year}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-500">Fecha del intercambio</div>
                  <div className="text-lg font-bold text-gray-800">
                    {formatExchangeDateES(latestOrCurrent.exchangeDate)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500">Presupuesto mínimo</div>
                  <div className="text-lg font-bold text-christmas-green">
                    {formatBudget(latestOrCurrent.minimumBudget, latestOrCurrent.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500">Participantes</div>
                  <div className="text-lg font-bold text-gray-800">
                    {latestOrCurrent.participantCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500">Asignaciones manuales</div>
                  <div className="text-lg font-bold text-christmas-red">
                    {latestOrCurrent.manualCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-500">Asignaciones automáticas</div>
                  <div className="text-lg font-bold text-christmas-green">
                    {latestOrCurrent.autoCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button
                  variant="primary"
                  onClick={() => onOpenExchange(latestOrCurrent.id, false)}
                >
                  <span>Continuar intercambio pendiente</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
                {['confirmado', 'comunicado', 'finalizado'].includes(latestOrCurrent.status) && (
                  <Button
                    variant="success"
                    onClick={() => onOpenExchange(latestOrCurrent.id, true)}
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Continuar envío de WhatsApp</span>
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-6 border border-gray-200 text-center">
              <p className="text-gray-600 mb-4 text-sm">
                Aún no has guardado intercambios en Firebase. Agrega participantes en tu directorio o inicia tu primer intercambio ahora.
              </p>
              <Button variant="primary" onClick={onStartNewExchange}>
                <Gift className="w-5 h-5" />
                <span>Crear primer intercambio</span>
              </Button>
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="bg-christmas-cream/95 rounded-3xl p-6 shadow-2xl border-4 border-christmas-gold flex flex-col gap-3">
          <h3 className="text-xl font-bold text-christmas-green mb-1">
            Accesos rápidos
          </h3>

          <Button variant="primary" fullWidth onClick={onStartNewExchange}>
            <Gift className="w-4 h-4" />
            <span>Crear un nuevo intercambio</span>
          </Button>

          {latestOrCurrent && (
            <Button
              variant="secondary"
              fullWidth
              onClick={() => onOpenExchange(latestOrCurrent.id, false)}
            >
              <ArrowRight className="w-4 h-4" />
              <span>Continuar intercambio pendiente</span>
            </Button>
          )}

          <Button
            variant="success"
            fullWidth
            onClick={() => onNavigate('directorio')}
          >
            <PlusCircle className="w-4 h-4" />
            <span>Agregar participantes</span>
          </Button>

          <button
            type="button"
            onClick={() => onNavigate('directorio')}
            className="w-full px-4 py-3 rounded-xl font-bold text-sm bg-white text-christmas-green border border-gray-300 hover:bg-gray-50 flex items-center justify-center gap-2"
          >
            <Users className="w-4 h-4" />
            <span>Consultar el directorio</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('historial')}
            className="w-full px-4 py-3 rounded-xl font-bold text-sm bg-white text-christmas-green border border-gray-300 hover:bg-gray-50 flex items-center justify-center gap-2"
          >
            <History className="w-4 h-4" />
            <span>Consultar el historial</span>
          </button>

          {latestOrCurrent &&
            ['confirmado', 'comunicado', 'finalizado'].includes(latestOrCurrent.status) && (
              <button
                type="button"
                onClick={() => onOpenExchange(latestOrCurrent.id, true)}
                className="w-full px-4 py-3 rounded-xl font-bold text-sm bg-green-50 text-green-800 border border-green-300 hover:bg-green-100 flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Continuar envío de WhatsApp</span>
              </button>
            )}
        </div>
      </div>
    </div>
  );
};
