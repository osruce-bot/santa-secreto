import {
  AppSettings,
  DirectoryParticipant,
  ExchangeAssignment,
  ExchangeParticipantSnapshot,
  ExchangeRecord,
  ExchangeWithDetails,
} from '../types';
import {
  formatBudget,
  formatDisplayPhone,
  formatExchangeDateES,
  formatTimestampLima,
} from './formatters';

function commStatusLabel(status: string): string {
  if (status === 'confirmado') return 'Envío confirmado manualmente';
  if (status === 'abierto') return 'WhatsApp abierto';
  return 'Pendiente de envío';
}

export async function exportDirectoryToSpreadsheet(
  participants: DirectoryParticipant[],
  format: 'xlsx' | 'csv'
): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const rows = participants.map((p) => ({
    Nombres: p.firstName,
    Apellidos: p.lastName,
    CodigoPais: p.countryCode,
    Celular: p.phoneNumber,
    Estado: p.active ? 'Activo' : 'Inactivo',
    Observaciones: p.notes || '',
  }));

  const ws = utils.json_to_sheet(rows);
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, 'Directorio');
  const filename = `directorio_participantes.${format}`;
  writeFile(wb, filename, { bookType: format });
}

export async function exportExchangeParticipantsToSpreadsheet(
  exchange: ExchangeRecord,
  participants: ExchangeParticipantSnapshot[],
  format: 'xlsx' | 'csv'
): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const rows = participants.map((p) => ({
    Nombres: p.firstName,
    Apellidos: p.lastName,
    CodigoPais: p.countryCode,
    Celular: p.phoneNumber,
    CelularCompleto: formatDisplayPhone(p.phoneNumber, p.countryCode),
  }));
  const ws = utils.json_to_sheet(rows);
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, 'Participantes');
  writeFile(wb, `participantes_${exchange.year}_${exchange.id.slice(0, 8)}.${format}`, {
    bookType: format,
  });
}

export async function exportExchangeResultsToExcel(
  exchange: ExchangeRecord,
  assignments: ExchangeAssignment[]
): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const summaryRows = [
    { Campo: 'Nombre del intercambio', Valor: exchange.title },
    { Campo: 'Año', Valor: exchange.year },
    { Campo: 'Fecha', Valor: `${exchange.exchangeDate} (${formatExchangeDateES(exchange.exchangeDate)})` },
    { Campo: 'Presupuesto mínimo', Valor: formatBudget(exchange.minimumBudget, exchange.currency) },
    { Campo: 'Total participantes', Valor: exchange.participantCount },
    { Campo: 'Estado', Valor: exchange.status },
  ];

  const assignmentRows = assignments.map((a) => ({
    QuienRegala: a.giverName,
    Celular: a.giverPhone,
    PersonaAsignada: a.receiverName,
    TipoAsignacion: a.assignmentType === 'manual' ? 'Manual' : 'Automática',
    EstadoWhatsApp: commStatusLabel(a.communicationStatus),
    WhatsAppAbiertoEn: formatTimestampLima(a.whatsappOpenedAt),
    EnvioConfirmadoEn: formatTimestampLima(a.sentConfirmedAt),
    Mensaje: a.whatsappMessage,
  }));

  const wb = utils.book_new();
  utils.book_append_sheet(wb, utils.json_to_sheet(summaryRows), 'Resumen');
  utils.book_append_sheet(wb, utils.json_to_sheet(assignmentRows), 'Resultados');
  writeFile(wb, `resultados_${exchange.year}_${exchange.id.slice(0, 8)}.xlsx`);
}

export async function exportExchangeResultsToPDF(
  exchange: ExchangeRecord,
  assignments: ExchangeAssignment[]
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = 16;

  doc.setFontSize(16);
  doc.text(`Santa Secreto AI - ${exchange.title}`, 14, y);
  y += 8;

  doc.setFontSize(10);
  doc.text(`Año: ${exchange.year}   |   Fecha: ${formatExchangeDateES(exchange.exchangeDate)} (${exchange.exchangeDate})`, 14, y);
  y += 6;
  doc.text(
    `Presupuesto mínimo: ${formatBudget(exchange.minimumBudget, exchange.currency)}   |   Participantes: ${exchange.participantCount}   |   Estado: ${exchange.status}`,
    14,
    y
  );
  y += 8;

  doc.setFontSize(9);
  doc.text('CONFIDENCIAL: Documento con asignaciones completas del intercambio.', 14, y);
  y += 8;

  doc.setFontSize(10);
  doc.text('Quien regala  ->  Persona asignada  |  Tipo  |  Comunicación', 14, y);
  y += 3;
  doc.line(14, y, 196, y);
  y += 6;

  doc.setFontSize(9);
  assignments.forEach((a, index) => {
    if (y > 275) {
      doc.addPage();
      y = 16;
    }
    const line = `${index + 1}. ${a.giverName} (${a.giverPhone || 'sin tel.'}) -> ${a.receiverName} | ${
      a.assignmentType === 'manual' ? 'Manual' : 'Auto'
    } | ${commStatusLabel(a.communicationStatus)}`;
    const wrapped = doc.splitTextToSize(line, 180);
    doc.text(wrapped, 14, y);
    y += wrapped.length * 5 + 2;
  });

  doc.save(`resultados_${exchange.year}_${exchange.id.slice(0, 8)}.pdf`);
}

export async function exportHistoryByYearToExcel(exchanges: ExchangeRecord[]): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const rows = exchanges.map((ex) => ({
    ID: ex.id,
    Año: ex.year,
    Titulo: ex.title,
    FechaIntercambio: ex.exchangeDate,
    PresupuestoMinimo: formatBudget(ex.minimumBudget, ex.currency),
    Participantes: ex.participantCount,
    Manuales: ex.manualCount,
    Automaticas: ex.autoCount,
    ConfirmadosWhatsApp: ex.confirmedCount,
    Estado: ex.status,
    CreadoPor: ex.createdBy,
    UltimaModificacion: formatTimestampLima(ex.updatedAt),
  }));

  const wb = utils.book_new();
  utils.book_append_sheet(wb, utils.json_to_sheet(rows), 'Historial');
  writeFile(wb, `historial_intercambios.xlsx`);
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  participants: DirectoryParticipant[];
  exchanges: ExchangeWithDetails[];
  settings: AppSettings | null;
}

export function downloadBackupJson(payload: BackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `santa_secreto_respaldo_${datePart}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
