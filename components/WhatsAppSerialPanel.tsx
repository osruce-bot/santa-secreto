import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Copy,
  Edit3,
  Pause,
  RotateCcw,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { ExchangeAssignment, WhatsAppLaunchMode } from '../types';
import { normalizeCountryCode } from '../utils/formatters';
import { Button } from './Button';

interface WhatsAppSerialPanelProps {
  exchangeId: string;
  exchangeConfirmed: boolean;
  assignments: ExchangeAssignment[];
  whatsappMode: WhatsAppLaunchMode;
  onChangeWhatsappMode: (mode: WhatsAppLaunchMode) => void;
  privacyMode: boolean;
  getValidationErrors: (assignment: ExchangeAssignment) => string[];
  getPhoneForAssignment: (assignment: ExchangeAssignment) => {
    phoneNumber: string;
    countryCode: string;
  };
  onMarkOpened: (assignmentId: string) => Promise<void>;
  onConfirmSent: (assignmentId: string) => Promise<void>;
  onEditMessage: (assignment: ExchangeAssignment) => void;
  onCopyMessage: (message: string) => void;
  resolveMessage?: (assignment: ExchangeAssignment) => string;
  selectedAssignmentId?: string | null;
  onClearSelectedAssignment?: () => void;
  onConfirmExchangeClick?: () => void;
  onNotifySaved: (msg: string) => void;
  onAlert: (message: string, title?: string) => void;
}

function getSearchablePhoneText(phoneNumber: string, countryCode: string): string {
  const digits = phoneNumber.replace(/\D/g, '');
  if (!digits) return '';
  const code = normalizeCountryCode(countryCode);
  if (code === '+51') {
    if (digits.startsWith('51') && digits.length === 11) {
      return digits.slice(2);
    }
    return digits;
  }
  const codeDigits = code.replace(/\D/g, '');
  if (digits.startsWith(codeDigits) && digits.length > codeDigits.length + 6) {
    return `+${digits}`;
  }
  return `${code}${digits}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const WhatsAppSerialPanel: React.FC<WhatsAppSerialPanelProps> = ({
  exchangeId,
  exchangeConfirmed,
  assignments,
  privacyMode,
  getValidationErrors,
  getPhoneForAssignment,
  onConfirmSent,
  onEditMessage,
  resolveMessage,
  selectedAssignmentId,
  onClearSelectedAssignment,
  onConfirmExchangeClick,
  onNotifySaved,
  onAlert,
}) => {
  const [activeAssignmentId, setActiveAssignmentId] = useState<string | null>(null);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [historyIds, setHistoryIds] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [serialCompleted, setSerialCompleted] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [msgCopied, setMsgCopied] = useState<boolean>(false);
  const [phoneCopied, setPhoneCopied] = useState<boolean>(false);

  useEffect(() => {
    setActiveAssignmentId(null);
    setSkippedIds([]);
    setHistoryIds([]);
    setSaveError(null);
    setSerialCompleted(false);
    setMsgCopied(false);
    setPhoneCopied(false);
  }, [exchangeId]);

  useEffect(() => {
    if (!selectedAssignmentId) return;
    const found = assignments.find((a) => a.id === selectedAssignmentId);
    if (!found) return;
    setActiveAssignmentId(found.id);
    setSerialCompleted(false);
    setSaveError(null);
    setMsgCopied(false);
    setPhoneCopied(false);
    onClearSelectedAssignment?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAssignmentId]);

  const pendingAssignments = useMemo(
    () => assignments.filter((a) => a.communicationStatus !== 'confirmado'),
    [assignments]
  );

  const confirmedCount = assignments.length - pendingAssignments.length;

  const activeAssignment = useMemo(
    () =>
      activeAssignmentId
        ? assignments.find((a) => a.id === activeAssignmentId) || null
        : null,
    [assignments, activeAssignmentId]
  );

  const findNextPending = (
    afterAssignmentId: string,
    extraConfirmedId?: string,
    nextSkippedList: string[] = skippedIds
  ): ExchangeAssignment | null => {
    const remaining = assignments.filter(
      (a) =>
        a.id !== afterAssignmentId &&
        a.id !== extraConfirmedId &&
        a.communicationStatus !== 'confirmado'
    );
    if (remaining.length === 0) return null;

    const currentIdx = assignments.findIndex((a) => a.id === afterAssignmentId);
    const ordered =
      currentIdx >= 0
        ? [
            ...assignments.slice(currentIdx + 1),
            ...assignments.slice(0, currentIdx),
          ].filter((a) => remaining.some((r) => r.id === a.id))
        : remaining;

    const nonSkipped = ordered.find((a) => !nextSkippedList.includes(a.id));
    return nonSkipped || ordered[0] || null;
  };

  const handleStartSerial = () => {
    if (pendingAssignments.length === 0) {
      onAlert('Todos los participantes ya han sido avisados.', 'Lista completa');
      return;
    }
    const first =
      pendingAssignments.find((a) => !skippedIds.includes(a.id)) || pendingAssignments[0];
    setActiveAssignmentId(first.id);
    setSerialCompleted(false);
    setSaveError(null);
    setMsgCopied(false);
    setPhoneCopied(false);
  };

  const handleCopyAndNext = async (markConfirmed: boolean) => {
    if (!activeAssignment || busy) return;
    setBusy(true);
    setSaveError(null);
    try {
      const msgText = resolveMessage
        ? resolveMessage(activeAssignment)
        : activeAssignment.whatsappMessage;
      const ok = await copyTextToClipboard(msgText);
      if (!ok) {
        onAlert('No se pudo copiar automáticamente al portapapeles.');
        setBusy(false);
        return;
      }

      setMsgCopied(true);

      if (markConfirmed && exchangeConfirmed) {
        await onConfirmSent(activeAssignment.id);
        const updatedSkipped = skippedIds.filter((id) => id !== activeAssignment.id);
        setSkippedIds(updatedSkipped);
        setHistoryIds((prev) =>
          prev[prev.length - 1] === activeAssignment.id
            ? prev
            : [...prev, activeAssignment.id]
        );

        const next = findNextPending(
          activeAssignment.id,
          activeAssignment.id,
          updatedSkipped
        );

        if (!next) {
          setActiveAssignmentId(null);
          setSerialCompleted(true);
          onNotifySaved(
            `Mensaje de ${activeAssignment.giverName} copiado. ¡Todos los participantes avisados!`
          );
          return;
        }

        setActiveAssignmentId(next.id);
        setMsgCopied(false);
        setPhoneCopied(false);
        onNotifySaved(
          `Mensaje de ${activeAssignment.giverName} copiado y marcado como avisado. Siguiente: ${next.giverName}.`
        );
      } else {
        onNotifySaved(
          exchangeConfirmed
            ? `Mensaje de ${activeAssignment.giverName} copiado al portapapeles.`
            : `Mensaje de ${activeAssignment.giverName} copiado. Confirma el intercambio para guardar el avance.`
        );
      }
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la confirmación en Firebase.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = () => {
    if (!activeAssignment) return;
    const nextSkipped = skippedIds.includes(activeAssignment.id)
      ? skippedIds
      : [...skippedIds, activeAssignment.id];
    setSkippedIds(nextSkipped);

    const next = findNextPending(activeAssignment.id, undefined, nextSkipped);
    if (!next || next.id === activeAssignment.id) {
      onNotifySaved('No hay otros participantes pendientes para saltar.');
      return;
    }
    setActiveAssignmentId(next.id);
    setMsgCopied(false);
    setPhoneCopied(false);
    setSaveError(null);
  };

  const handlePrevious = () => {
    if (historyIds.length === 0) return;
    const prevId = historyIds[historyIds.length - 1];
    setHistoryIds((prev) => prev.slice(0, -1));
    setActiveAssignmentId(prevId);
    setMsgCopied(false);
    setPhoneCopied(false);
    setSaveError(null);
  };

  const handleCopyPhone = async () => {
    if (!activeAssignment) return;
    const { phoneNumber, countryCode } = getPhoneForAssignment(activeAssignment);
    const searchable = getSearchablePhoneText(phoneNumber, countryCode);
    if (!searchable) {
      onAlert('Este participante no tiene celular registrado.');
      return;
    }
    const ok = await copyTextToClipboard(searchable);
    if (ok) {
      setPhoneCopied(true);
      onNotifySaved(`Celular ${searchable} copiado para buscar en WhatsApp.`);
    }
  };

  const activeMessage = activeAssignment
    ? resolveMessage
      ? resolveMessage(activeAssignment)
      : activeAssignment.whatsappMessage
    : '';

  const activePhone = activeAssignment ? getPhoneForAssignment(activeAssignment) : null;
  const activeSearchablePhone = activePhone
    ? getSearchablePhoneText(activePhone.phoneNumber, activePhone.countryCode)
    : '';
  const activeErrors = activeAssignment ? getValidationErrors(activeAssignment) : [];

  return (
    <div className="bg-christmas-cream/95 rounded-3xl p-4 sm:p-5 shadow-xl border-4 border-christmas-gold space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base md:text-lg font-bold text-christmas-green font-serif flex items-center gap-2">
            <ClipboardCopy className="w-5 h-5 text-emerald-700" />
            <span>Copia rápida para WhatsApp</span>
          </h3>
          <p className="text-xs text-gray-600 mt-0.5">
            Copia el texto de cada participante en 1 clic para pegarlo directamente en su chat de WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-gray-200 text-gray-700">
            {confirmedCount}/{assignments.length} avisados
          </span>

          {!exchangeConfirmed && onConfirmExchangeClick && (
            <Button
              variant="primary"
              onClick={onConfirmExchangeClick}
              className="text-xs px-3 py-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirmar intercambio</span>
            </Button>
          )}

          {!activeAssignment && pendingAssignments.length > 0 && (
            <Button
              variant="success"
              onClick={handleStartSerial}
              className="text-xs px-4 py-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>Iniciar copia en serie ({pendingAssignments.length})</span>
            </Button>
          )}
        </div>
      </div>

      {serialCompleted && pendingAssignments.length === 0 && (
        <div className="bg-green-50 border-2 border-green-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-green-900">
            <CheckCircle2 className="w-6 h-6 text-green-600 flex-shrink-0" />
            <div>
              <div className="font-bold text-sm">¡Todos los mensajes copiados y avisados!</div>
              <div className="text-xs text-green-800">
                Los {assignments.length} participantes están marcados como confirmados.
              </div>
            </div>
          </div>
          <Button
            variant="secondary"
            onClick={() => setSerialCompleted(false)}
            className="text-xs px-3 py-1.5"
          >
            Cerrar aviso
          </Button>
        </div>
      )}

      {activeAssignment && (
        <div className="bg-white rounded-2xl p-4 border-2 border-emerald-400 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                Turno actual
              </span>
              <span className="text-base font-bold text-gray-900">
                {activeAssignment.giverName}
              </span>
              {activeSearchablePhone && (
                <button
                  type="button"
                  onClick={() => void handleCopyPhone()}
                  className="text-xs px-2 py-0.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold inline-flex items-center gap-1"
                  title="Copiar número de celular para buscar en WhatsApp"
                >
                  {phoneCopied ? (
                    <Check className="w-3 h-3 text-green-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{activeSearchablePhone}</span>
                </button>
              )}
              {!privacyMode && (
                <span className="text-xs text-gray-500">
                  → Regala a <strong className="text-christmas-green">{activeAssignment.receiverName}</strong>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {historyIds.length > 0 && (
                <button
                  type="button"
                  onClick={handlePrevious}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSkip}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 inline-flex items-center gap-1"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Omitir</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveAssignmentId(null)}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-600 inline-flex items-center gap-1"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pausar</span>
              </button>
            </div>
          </div>

          {activeErrors.length > 0 && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{activeErrors[0]}</span>
            </div>
          )}

          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs sm:text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">
            {privacyMode
              ? 'Modo privacidad activo: el contenido del mensaje está oculto en pantalla, pero se copiará completo al portapapeles.'
              : activeMessage}
          </div>

          {saveError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2">
              {saveError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="success"
                disabled={busy}
                onClick={() => void handleCopyAndNext(true)}
                className="text-xs sm:text-sm px-4 py-2"
              >
                {msgCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>
                  {exchangeConfirmed
                    ? 'Copiar mensaje y pasar al siguiente'
                    : 'Copiar mensaje'}
                </span>
              </Button>

              {exchangeConfirmed && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleCopyAndNext(false)}
                  className="text-xs px-3 py-2"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Solo copiar</span>
                </Button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onEditMessage(activeAssignment)}
              className="px-3 py-2 rounded-xl text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Editar texto</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
