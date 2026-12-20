import {
  KNOWN_CALLING_CODE_DIGITS,
  normalizeCountryCode,
  stripInvisiblePhoneChars,
} from './formatters';

export interface ParsedContactEntry {
  firstName: string;
  lastName: string;
  countryCode: string;
  phoneNumber: string;
  notes: string;
  rawPhone: string;
  hasExplicitPlus51: boolean;
  needsPrefixConfirmation: boolean;
  prefixReason?: 'other_prefix' | 'missing_prefix_non_peru';
  detectedPrefix: string;
}

export interface AnalyzedPhone {
  countryCode: string;
  phoneNumber: string;
  hasExplicitPlus51: boolean;
  needsPrefixConfirmation: boolean;
  prefixReason?: 'other_prefix' | 'missing_prefix_non_peru';
  detectedPrefix: string;
}

const HEADER_KEYWORDS = new Set([
  'nombre',
  'nombres',
  'name',
  'firstname',
  'first name',
  'participante',
  'participantes',
  'contacto',
  'contactos',
  'persona',
  'personas',
  'nro',
  'n°',
  '#',
]);

const PHONE_CANDIDATE_REGEX =
  /(?:\(\s*(?:\+|00)?\s*\d{1,15}(?:[\s.\-]+\d{1,15})*\s*\)|(?:\+|00)\s*\(?\d{1,15}\)?|\(?\d{1,15}\)?)(?:[\s.\-()]+\(?\d{1,15}\)?)*/g;

function isWordBoundaryLetter(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(ch);
}

function cleanPhoneLabelsAndSeparators(text: string): string {
  return text
    .replace(/[📱📞☎️📲💬]/g, ' ')
    .replace(
      /(?:^|[\s,;|(\[-])(?:cel\.?|celular|tel\.?|telf\.?|tlf\.?|tel[eé]fono|wsp|whatsapp|m[oó]vil|movil|numero|n[uú]mero|nro\.?)\s*[:.\-]*/gi,
      ' '
    )
    .replace(/^[\s\-–—:|,;•*]+|[\s\-–—:|,;•*]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPhoneFromText(rawText: string): {
  phoneRaw: string;
  remainingText: string;
} {
  const text = stripInvisiblePhoneChars(rawText).trim();
  if (!text) return { phoneRaw: '', remainingText: '' };

  PHONE_CANDIDATE_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  const candidates: Array<{
    raw: string;
    start: number;
    end: number;
    digitCount: number;
    hasExplicitIntl: boolean;
  }> = [];

  while ((match = PHONE_CANDIDATE_REGEX.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    const beforeChar = start > 0 ? text[start - 1] : undefined;
    const afterChar = end < text.length ? text[end] : undefined;

    // Avoid numbers glued inside words
    if (isWordBoundaryLetter(beforeChar) || isWordBoundaryLetter(afterChar)) {
      continue;
    }

    const digits = raw.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      continue;
    }

    const hasExplicitIntl = /^\s*(?:\+|00|\(\s*(?:\+|00))/.test(raw);
    candidates.push({
      raw: raw.trim(),
      start,
      end,
      digitCount: digits.length,
      hasExplicitIntl,
    });
  }

  if (candidates.length === 0) {
    return { phoneRaw: '', remainingText: cleanPhoneLabelsAndSeparators(text) };
  }

  // Prefer candidate with explicit + / 00, or the rightmost candidate (most lists end with phone)
  const chosen =
    candidates.find((c) => c.hasExplicitIntl) || candidates[candidates.length - 1];

  const before = text.slice(0, chosen.start);
  const after = text.slice(chosen.end);
  const remaining = cleanPhoneLabelsAndSeparators(`${before} ${after}`);

  return {
    phoneRaw: chosen.raw,
    remainingText: remaining,
  };
}

export function analyzePhonePrefix(
  rawPhone: string,
  defaultCountryCode = '+51'
): AnalyzedPhone {
  const cleaned = stripInvisiblePhoneChars(rawPhone).trim();
  const baseCode = normalizeCountryCode(defaultCountryCode);

  if (!cleaned) {
    return {
      countryCode: baseCode,
      phoneNumber: '',
      hasExplicitPlus51: false,
      needsPrefixConfirmation: false,
      detectedPrefix: '',
    };
  }

  const startsWithDoubleZero = /^00[\s\d(]/.test(cleaned);
  const hasPlus = /^\s*(?:\+|\(\s*\+)/.test(cleaned) || startsWithDoubleZero;
  let digits = cleaned.replace(/\D/g, '');

  if (startsWithDoubleZero && digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (!digits) {
    return {
      countryCode: baseCode,
      phoneNumber: '',
      hasExplicitPlus51: false,
      needsPrefixConfirmation: false,
      detectedPrefix: '',
    };
  }

  // Case 1: Explicit +51 / (+51) / 0051 -> put +51 in phone field, no prompt
  if (hasPlus && digits.startsWith('51') && digits.length > 2) {
    return {
      countryCode: '+51',
      phoneNumber: digits.slice(2),
      hasExplicitPlus51: true,
      needsPrefixConfirmation: false,
      detectedPrefix: '+51',
    };
  }

  // Case 2: Explicit international prefix OTHER than +51 -> ask user ONLY for these cases
  if (hasPlus) {
    for (const code of KNOWN_CALLING_CODE_DIGITS) {
      if (digits.startsWith(code) && digits.length >= code.length + 6) {
        return {
          countryCode: `+${code}`,
          phoneNumber: digits.slice(code.length),
          hasExplicitPlus51: false,
          needsPrefixConfirmation: true,
          prefixReason: 'other_prefix',
          detectedPrefix: `+${code}`,
        };
      }
    }

    // Unknown/unlisted explicit international prefix (e.g. +999 or short digits)
    return {
      countryCode: '',
      phoneNumber: digits,
      hasExplicitPlus51: false,
      needsPrefixConfirmation: true,
      prefixReason: 'other_prefix',
      detectedPrefix: '',
    };
  }

  // Case 3: No explicit +/00, check Peruvian mobile formats (9XXXXXXXX or 519XXXXXXXX)
  if (baseCode === '+51') {
    if (digits.length === 9 && digits.startsWith('9')) {
      return {
        countryCode: '+51',
        phoneNumber: digits,
        hasExplicitPlus51: false,
        needsPrefixConfirmation: false,
        detectedPrefix: '+51',
      };
    }
    if (digits.length === 11 && digits.startsWith('519')) {
      return {
        countryCode: '+51',
        phoneNumber: digits.slice(2),
        hasExplicitPlus51: true,
        needsPrefixConfirmation: false,
        detectedPrefix: '+51',
      };
    }
  }

  // Case 4: No +51 and NOT a standard Peruvian 9-digit mobile -> consult prefix ONLY for these cases
  for (const code of KNOWN_CALLING_CODE_DIGITS) {
    if (code === '51') continue;
    if (digits.startsWith(code) && digits.length >= code.length + 8) {
      return {
        countryCode: `+${code}`,
        phoneNumber: digits.slice(code.length),
        hasExplicitPlus51: false,
        needsPrefixConfirmation: true,
        prefixReason: 'missing_prefix_non_peru',
        detectedPrefix: `+${code}`,
      };
    }
  }

  return {
    countryCode: '',
    phoneNumber: digits,
    hasExplicitPlus51: false,
    needsPrefixConfirmation: true,
    prefixReason: 'missing_prefix_non_peru',
    detectedPrefix: '',
  };
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const clean = cleanPhoneLabelsAndSeparators(fullName);
  if (!clean) return { firstName: '', lastName: '' };
  const parts = clean.split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' '),
  };
}

function detectDelimiter(line: string): string | null {
  if (line.includes('\t')) return '\t';
  if (line.includes(';')) return ';';
  if (line.includes('|')) return '|';
  if (line.includes(',')) return ',';
  return null;
}

function stripListBullet(line: string): string {
  // Strip leading "1. ", "2) ", "- ", "* ", "• " without touching "+51..." or "987654321"
  return line.replace(/^\s*(?:\d{1,3}[.)]\s+|[-*•]\s+)/, '').trim();
}

function isLikelyHeaderRow(cols: string[]): boolean {
  if (cols.length === 0) return false;
  const firstClean = cols[0].trim().toLowerCase();
  const hasAnyLongDigits = cols.some((c) => c.replace(/\D/g, '').length >= 7);
  if (hasAnyLongDigits) return false;

  if (HEADER_KEYWORDS.has(firstClean)) {
    return true;
  }

  const joined = cols.join(' ').toLowerCase();
  if (
    /\b(nombre|nombres|apellido|apellidos|celular|telefono|teléfono|phone|notas|observaciones)\b/.test(
      joined
    ) &&
    cols.length >= 2
  ) {
    return true;
  }

  return false;
}

function createEntry(
  firstName: string,
  lastName: string,
  rawPhone: string,
  notes: string,
  defaultCountryCode: string
): ParsedContactEntry {
  const analyzed = analyzePhonePrefix(rawPhone, defaultCountryCode);
  return {
    firstName: cleanPhoneLabelsAndSeparators(firstName),
    lastName: cleanPhoneLabelsAndSeparators(lastName),
    countryCode: analyzed.countryCode,
    phoneNumber: analyzed.phoneNumber,
    notes: notes.trim(),
    rawPhone: rawPhone.trim(),
    hasExplicitPlus51: analyzed.hasExplicitPlus51,
    needsPrefixConfirmation: analyzed.needsPrefixConfirmation,
    prefixReason: analyzed.prefixReason,
    detectedPrefix: analyzed.detectedPrefix,
  };
}

export function parsePastedContacts(
  rawText: string,
  defaultCountryCode = '+51'
): ParsedContactEntry[] {
  const normalizedText = stripInvisiblePhoneChars(rawText);
  const rawLines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');

  const results: ParsedContactEntry[] = [];

  for (const rawLine of rawLines) {
    const line = stripListBullet(rawLine);
    if (!line) continue;

    const sep = detectDelimiter(line);
    const cols = sep ? line.split(sep).map((c) => c.trim()) : [line];

    if (isLikelyHeaderRow(cols)) continue;

    // Handle Excel copy where col 0 is row number (e.g. "1\tCarlos\tMendoza\t+51 987654321")
    const effectiveCols =
      cols.length >= 3 && /^\d{1,4}$/.test(cols[0]) && /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(cols[1])
        ? cols.slice(1)
        : cols;

    if (effectiveCols.length >= 3) {
      // Find which column holds the phone (prefer col 2, then scan others)
      let phoneColIdx = -1;
      let extractedPhone = '';
      let leftoverInPhoneCol = '';

      const tryIndices = [2, ...effectiveCols.map((_, idx) => idx).filter((idx) => idx !== 2)];
      for (const idx of tryIndices) {
        const res = extractPhoneFromText(effectiveCols[idx] || '');
        if (res.phoneRaw) {
          phoneColIdx = idx;
          extractedPhone = res.phoneRaw;
          leftoverInPhoneCol = res.remainingText;
          break;
        }
      }

      if (phoneColIdx === 2) {
        const col0Clean = extractPhoneFromText(effectiveCols[0]).remainingText;
        const col1Clean = extractPhoneFromText(effectiveCols[1]).remainingText;
        const extraNotes = [leftoverInPhoneCol, ...effectiveCols.slice(3)]
          .map((s) => s.trim())
          .filter(Boolean)
          .join(', ');
        if (col0Clean) {
          results.push(
            createEntry(col0Clean, col1Clean, extractedPhone, extraNotes, defaultCountryCode)
          );
        }
      } else if (phoneColIdx === 1) {
        const nameParts = splitFullName(
          `${effectiveCols[0]} ${leftoverInPhoneCol}`.trim()
        );
        const notes = effectiveCols.slice(2).filter(Boolean).join(', ');
        if (nameParts.firstName) {
          results.push(
            createEntry(
              nameParts.firstName,
              nameParts.lastName,
              extractedPhone,
              notes,
              defaultCountryCode
            )
          );
        }
      } else if (phoneColIdx > 2) {
        const extraNotes = effectiveCols
          .slice(2)
          .map((c, idx) => (idx + 2 === phoneColIdx ? leftoverInPhoneCol : c))
          .filter(Boolean)
          .join(', ');
        results.push(
          createEntry(
            effectiveCols[0],
            effectiveCols[1],
            extractedPhone,
            extraNotes,
            defaultCountryCode
          )
        );
      } else {
        // No phone in any column
        results.push(
          createEntry(
            effectiveCols[0],
            effectiveCols[1],
            '',
            effectiveCols.slice(2).filter(Boolean).join(', '),
            defaultCountryCode
          )
        );
      }
      continue;
    }

    if (effectiveCols.length === 2) {
      const ext0 = extractPhoneFromText(effectiveCols[0]);
      const ext1 = extractPhoneFromText(effectiveCols[1]);

      if (ext1.phoneRaw && !ext0.phoneRaw) {
        // Case A: "Carlos Mendoza, +51 987 654 321" OR "Carlos, Mendoza +51 987654321"
        if (ext1.remainingText) {
          // Col 1 had both last name and phone
          results.push(
            createEntry(
              ext0.remainingText || effectiveCols[0],
              ext1.remainingText,
              ext1.phoneRaw,
              '',
              defaultCountryCode
            )
          );
        } else {
          // Col 0 is full name, Col 1 is phone
          const nameParts = splitFullName(ext0.remainingText || effectiveCols[0]);
          if (nameParts.firstName) {
            results.push(
              createEntry(
                nameParts.firstName,
                nameParts.lastName,
                ext1.phoneRaw,
                '',
                defaultCountryCode
              )
            );
          }
        }
      } else if (ext0.phoneRaw && !ext1.phoneRaw) {
        // Phone first: "+51 987 654 321, Carlos Mendoza"
        const combinedName = `${ext0.remainingText} ${ext1.remainingText}`.trim();
        const nameParts = splitFullName(combinedName);
        if (nameParts.firstName) {
          results.push(
            createEntry(
              nameParts.firstName,
              nameParts.lastName,
              ext0.phoneRaw,
              '',
              defaultCountryCode
            )
          );
        }
      } else {
        // Neither has a phone: "Carlos, Mendoza"
        const firstClean = ext0.remainingText || effectiveCols[0];
        const lastClean = ext1.remainingText || effectiveCols[1];
        if (firstClean) {
          results.push(createEntry(firstClean, lastClean, '', '', defaultCountryCode));
        }
      }
      continue;
    }

    // Single column line (space/dash/colon separated):
    // e.g. "Carlos Mendoza +51 987 654 321" or "+51 987654321" on its own line
    const single = effectiveCols[0];
    const extracted = extractPhoneFromText(single);

    if (extracted.phoneRaw && !extracted.remainingText) {
      // Line is ONLY a phone number -> pair with previous entry if it lacked a phone
      const prev = results[results.length - 1];
      if (prev && !prev.phoneNumber && !prev.rawPhone) {
        const updated = createEntry(
          prev.firstName,
          prev.lastName,
          extracted.phoneRaw,
          prev.notes,
          defaultCountryCode
        );
        results[results.length - 1] = updated;
      }
      continue;
    }

    const nameParts = splitFullName(extracted.remainingText || single);
    if (nameParts.firstName) {
      results.push(
        createEntry(
          nameParts.firstName,
          nameParts.lastName,
          extracted.phoneRaw,
          '',
          defaultCountryCode
        )
      );
    }
  }

  return results;
}

export function parseSpreadsheetRows(
  rows: unknown[][],
  defaultCountryCode = '+51'
): ParsedContactEntry[] {
  const results: ParsedContactEntry[] = [];

  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0) continue;
    const rawCols = row.map((cell) => stripInvisiblePhoneChars(String(cell ?? '')).trim());
    while (rawCols.length > 0 && rawCols[rawCols.length - 1] === '') {
      rawCols.pop();
    }
    if (rawCols.length === 0 || !rawCols[0]) continue;
    if (isLikelyHeaderRow(rawCols)) continue;

    // Normalize through the same line parser by joining with tab
    const joined = rawCols.join('\t');
    const parsed = parsePastedContacts(joined, defaultCountryCode);
    results.push(...parsed);
  }

  return results;
}
