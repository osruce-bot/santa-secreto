import { Currency, ExchangeAssignment, ExchangeRecord, WhatsAppLaunchMode } from '../types';

export const LIMA_TIMEZONE = 'America/Lima';

export const DEFAULT_WHATSAPP_TEMPLATE = `🎁 ¡Intercambio de regalos [AÑO]!

Hola, [NOMBRE DEL PARTICIPANTE].

Ya realizamos el sorteo del intercambio de regalos.

La persona a quien deberás entregarle tu regalo es:

🎁 *[NOMBRE COMPLETO DE LA PERSONA ASIGNADA]*

📅 Fecha: [FECHA DEL INTERCAMBIO]
💰 Presupuesto mínimo: [PRESUPUESTO]

Recuerda mantener en secreto el nombre de la persona que te ha tocado.

¡Que disfrutes el intercambio!`;

const MONTHS_ES_UPPER = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

export function getLimaCurrentYear(): number {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: LIMA_TIMEZONE,
    year: 'numeric',
  });
  return Number(formatter.format(new Date())) || new Date().getFullYear();
}

export function getDefaultExchangeDate(year: number): string {
  const safeYear = Math.max(2000, Math.min(2100, Math.trunc(year)));
  return `${safeYear}-12-25`;
}

export function isDateInYear(isoDate: string, year: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const parsedYear = Number(isoDate.slice(0, 4));
  return parsedYear === year;
}

export function formatExchangeDateES(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [yStr, mStr, dStr] = isoDate.split('-');
  const monthIndex = Number(mStr) - 1;
  const monthLabel = MONTHS_ES_UPPER[monthIndex] || mStr;
  const shortYear = yStr.slice(-2);
  const day = String(Number(dStr)).padStart(2, '0');
  return `${day} ${monthLabel} ${shortYear}`;
}

export function formatBudget(amount: number, currency: Currency): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${safeAmount.toFixed(2)}`;
}

export interface CountryCodeOption {
  code: string;
  label: string;
}

export const INTERNATIONAL_COUNTRY_CODES: CountryCodeOption[] = [
  { code: '+51', label: '+51 Perú' },
  { code: '+54', label: '+54 Argentina' },
  { code: '+56', label: '+56 Chile' },
  { code: '+57', label: '+57 Colombia' },
  { code: '+593', label: '+593 Ecuador' },
  { code: '+591', label: '+591 Bolivia' },
  { code: '+52', label: '+52 México' },
  { code: '+58', label: '+58 Venezuela' },
  { code: '+55', label: '+55 Brasil' },
  { code: '+595', label: '+595 Paraguay' },
  { code: '+598', label: '+598 Uruguay' },
  { code: '+506', label: '+506 Costa Rica' },
  { code: '+507', label: '+507 Panamá' },
  { code: '+502', label: '+502 Guatemala' },
  { code: '+503', label: '+503 El Salvador' },
  { code: '+504', label: '+504 Honduras' },
  { code: '+505', label: '+505 Nicaragua' },
  { code: '+1', label: '+1 EE.UU. / Canadá' },
  { code: '+34', label: '+34 España' },
  { code: '+44', label: '+44 Reino Unido' },
  { code: '+33', label: '+33 Francia' },
  { code: '+39', label: '+39 Italia' },
  { code: '+49', label: '+49 Alemania' },
  { code: '+351', label: '+351 Portugal' },
];

// Ordered longest-first so 3-digit codes (e.g. 593) match before shorter prefixes
export const KNOWN_CALLING_CODE_DIGITS = [
  '591',
  '593',
  '595',
  '598',
  '502',
  '503',
  '504',
  '505',
  '506',
  '507',
  '351',
  '51',
  '52',
  '54',
  '55',
  '56',
  '57',
  '58',
  '33',
  '34',
  '39',
  '44',
  '49',
  '61',
  '81',
  '86',
  '1',
  '7',
];

export function stripInvisiblePhoneChars(raw: string): string {
  return raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ');
}

export function normalizeCountryCode(rawCode: string): string {
  const digits = rawCode.replace(/\D/g, '');
  return digits ? `+${digits}` : '+51';
}

export function normalizePhoneInput(
  rawPhone: string,
  defaultCountryCode = '+51'
): { countryCode: string; phoneNumber: string } {
  const trimmed = stripInvisiblePhoneChars(rawPhone).trim();
  const baseCode = normalizeCountryCode(defaultCountryCode);

  if (!trimmed) {
    return { countryCode: baseCode, phoneNumber: '' };
  }

  const startsWithDoubleZero = /^00[\s\d(]/.test(trimmed);
  const hasPlus = /^\s*(?:\+|\(\s*\+)/.test(trimmed) || startsWithDoubleZero;
  let digitsOnly = trimmed.replace(/\D/g, '');
  if (startsWithDoubleZero && digitsOnly.startsWith('00')) {
    digitsOnly = digitsOnly.slice(2);
  }

  if (!digitsOnly) {
    return { countryCode: baseCode, phoneNumber: '' };
  }

  // Explicit +51 / (+51) / 0051 always extracts +51 cleanly
  if (hasPlus && digitsOnly.startsWith('51') && digitsOnly.length > 2) {
    return { countryCode: '+51', phoneNumber: digitsOnly.slice(2) };
  }

  if (!hasPlus && baseCode === '+51') {
    if (digitsOnly.length === 11 && digitsOnly.startsWith('519')) {
      return { countryCode: '+51', phoneNumber: digitsOnly.slice(2) };
    }
    if (digitsOnly.length === 9 && digitsOnly.startsWith('9')) {
      return { countryCode: '+51', phoneNumber: digitsOnly };
    }
  }

  // If explicit international prefix with + or 00
  if (hasPlus) {
    for (const code of KNOWN_CALLING_CODE_DIGITS) {
      if (digitsOnly.startsWith(code) && digitsOnly.length >= code.length + 6) {
        return {
          countryCode: `+${code}`,
          phoneNumber: digitsOnly.slice(code.length),
        };
      }
    }
  }

  // Strip baseCode if pasted with country code without +
  const baseDigits = baseCode.replace(/\D/g, '');
  if (baseDigits && digitsOnly.startsWith(baseDigits) && digitsOnly.length >= baseDigits.length + 7) {
    return {
      countryCode: baseCode,
      phoneNumber: digitsOnly.slice(baseDigits.length),
    };
  }

  return { countryCode: baseCode, phoneNumber: digitsOnly };
}

export function isValidPhoneNumber(phoneNumber: string, countryCode = '+51'): boolean {
  const digits = phoneNumber.replace(/\D/g, '');
  const code = normalizeCountryCode(countryCode);
  if (code === '+51') {
    return /^9\d{8}$/.test(digits);
  }
  return /^\d{7,15}$/.test(digits);
}

export function getFullE164Digits(phoneNumber: string, countryCode = '+51'): string {
  const digits = phoneNumber.replace(/\D/g, '');
  if (!digits) return '';
  const codeDigits = normalizeCountryCode(countryCode).replace(/\D/g, '');
  if (digits.startsWith(codeDigits) && digits.length > codeDigits.length + 6) {
    return digits;
  }
  return `${codeDigits}${digits}`;
}

export function formatDisplayPhone(phoneNumber: string, countryCode = '+51'): string {
  const digits = phoneNumber.replace(/\D/g, '');
  if (!digits) return 'Sin celular';
  return `${normalizeCountryCode(countryCode)} ${digits}`;
}

export interface MessageTemplateVariables {
  year: number;
  participantFirstName: string;
  assignedFullName: string;
  exchangeDate: string; // YYYY-MM-DD
  minimumBudget: number;
  currency: Currency;
  participantPhone: string;
}

export function buildWhatsAppMessage(
  template: string,
  vars: MessageTemplateVariables
): string {
  const formattedDate = formatExchangeDateES(vars.exchangeDate);
  const formattedBudget = formatBudget(vars.minimumBudget, vars.currency);

  return template
    .replace(/\[AÑO\]/g, String(vars.year))
    .replace(/\[NOMBRE DEL PARTICIPANTE\]/g, vars.participantFirstName.trim())
    .replace(/\[NOMBRE COMPLETO DE LA PERSONA ASIGNADA\]/g, vars.assignedFullName.trim())
    .replace(/\[FECHA DEL INTERCAMBIO\]/g, formattedDate)
    .replace(/\[PRESUPUESTO\]/g, formattedBudget)
    .replace(/\[NÚMERO DE CELULAR\]/g, vars.participantPhone.trim());
}

export function findUnreplacedVariables(message: string): string[] {
  const matches = message.match(
    /\[(AÑO|NOMBRE DEL PARTICIPANTE|NOMBRE COMPLETO DE LA PERSONA ASIGNADA|FECHA DEL INTERCAMBIO|PRESUPUESTO|NÚMERO DE CELULAR)\]/g
  );
  return matches ? Array.from(new Set(matches)) : [];
}

export function syncAssignmentsWithExchangeConfig(params: {
  assignments: ExchangeAssignment[];
  participants: Array<{
    id: string;
    firstName: string;
    lastName: string;
    phoneNumber: string;
    countryCode: string;
  }>;
  year: number;
  exchangeDate: string;
  minimumBudget: number;
  currency: Currency;
  messageTemplate: string;
  lockedOverride?: boolean;
}): { assignments: ExchangeAssignment[]; changed: boolean } {
  let changed = false;
  const participantById = new Map(params.participants.map((p) => [p.id, p]));

  const nextAssignments = params.assignments.map((a) => {
    const nextLocked = params.lockedOverride ?? a.isLocked;
    if (nextLocked !== a.isLocked) {
      changed = true;
    }

    if (a.isCustomMessage) {
      return nextLocked !== a.isLocked ? { ...a, isLocked: nextLocked } : a;
    }

    const giver = participantById.get(a.giverId);
    const giverFull = giver ? `${giver.firstName} ${giver.lastName}`.trim() : a.giverName;
    const giverPhoneDisplay = giver
      ? formatDisplayPhone(giver.phoneNumber, giver.countryCode)
      : a.giverPhone;

    const autoMsg = buildWhatsAppMessage(params.messageTemplate, {
      year: params.year,
      participantFirstName: giver?.firstName || a.giverName,
      assignedFullName: a.receiverName,
      exchangeDate: params.exchangeDate,
      minimumBudget: params.minimumBudget,
      currency: params.currency,
      participantPhone: giverPhoneDisplay,
    });

    if (
      autoMsg !== a.whatsappMessage ||
      giverFull !== a.giverName ||
      giverPhoneDisplay !== a.giverPhone ||
      nextLocked !== a.isLocked
    ) {
      changed = true;
      return {
        ...a,
        giverName: giverFull,
        giverPhone: giverPhoneDisplay,
        whatsappMessage: autoMsg,
        isLocked: nextLocked,
      };
    }

    return a;
  });

  return { assignments: nextAssignments, changed };
}

export function buildWhatsAppUrl(
  phoneNumber: string,
  countryCode: string,
  message: string,
  mode: WhatsAppLaunchMode = 'web'
): string {
  const e164 = getFullE164Digits(phoneNumber, countryCode);
  const encoded = encodeURIComponent(message);
  if (mode === 'desktop') {
    return e164
      ? `whatsapp://send?phone=${e164}&text=${encoded}`
      : `whatsapp://send?text=${encoded}`;
  }
  if (mode === 'web' || mode === 'web_single_tab') {
    return e164
      ? `https://web.whatsapp.com/send?phone=${e164}&text=${encoded}`
      : `https://web.whatsapp.com/send?text=${encoded}`;
  }
  return e164 ? `https://wa.me/${e164}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function validateAssignmentForWhatsApp(
  exchange: Pick<ExchangeRecord, 'year' | 'exchangeDate' | 'minimumBudget' | 'status' | 'assignmentsLocked'>,
  assignment: ExchangeAssignment,
  phoneNumber: string,
  countryCode: string
): string[] {
  const errors: string[] = [];

  if (!exchange.year || exchange.year < 2000 || exchange.year > 2100) {
    errors.push('El año del intercambio no es válido.');
  }
  if (!exchange.exchangeDate || !/^\d{4}-\d{2}-\d{2}$/.test(exchange.exchangeDate)) {
    errors.push('Falta registrar la fecha del intercambio.');
  } else if (!isDateInYear(exchange.exchangeDate, exchange.year)) {
    errors.push('La fecha del intercambio no corresponde al año seleccionado.');
  }
  if (!exchange.minimumBudget || exchange.minimumBudget <= 0) {
    errors.push('El presupuesto mínimo debe ser mayor a cero.');
  }
  if (!['confirmado', 'comunicado', 'finalizado'].includes(exchange.status)) {
    errors.push('Debes confirmar el intercambio antes de habilitar WhatsApp.');
  }
  if (!assignment.receiverId || !assignment.receiverName.trim() || assignment.giverId === assignment.receiverId) {
    errors.push('El participante no tiene una asignación válida.');
  }
  if (!isValidPhoneNumber(phoneNumber, countryCode)) {
    errors.push(`El número de celular de ${assignment.giverName} no es válido.`);
  }
  const unreplaced = findUnreplacedVariables(assignment.whatsappMessage);
  if (unreplaced.length > 0) {
    errors.push(`Variables sin reemplazar en el mensaje: ${unreplaced.join(', ')}.`);
  }
  if (!assignment.whatsappMessage.trim()) {
    errors.push('El mensaje de WhatsApp está vacío.');
  }

  return errors;
}

export function formatTimestampLima(ts: unknown): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    date = new Date(ts);
  }
  if (!date || Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('es-PE', {
    timeZone: LIMA_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function generateSafeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}_${rand}`;
}

export function makePairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;
}
