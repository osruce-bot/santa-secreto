import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Download,
  FileSpreadsheet,
  FolderPlus,
  LayoutGrid,
  Pencil,
  Plus,
  Rows3,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { DirectoryParticipant, ParticipantGroup } from '../types';
import {
  formatDisplayPhone,
  formatTimestampLima,
  getFullE164Digits,
  isValidPhoneNumber,
  normalizeCountryCode,
  normalizePhoneInput,
} from '../utils/formatters';
import {
  ParsedContactEntry,
  parsePastedContacts,
  parseSpreadsheetRows,
} from '../utils/contactImportParser';
import { exportDirectoryToSpreadsheet } from '../utils/exportUtils';
import { ParticipantDirectoryCard } from './ParticipantDirectoryCard';
import { IndexedPrefixCandidate, PrefixConsultationModal } from './PrefixConsultationModal';
import {
  bulkCreateDirectoryParticipants,
  createDirectoryParticipant,
  createParticipantGroup,
  deleteDirectoryParticipant,
  deleteParticipantGroup,
  getParticipantGroupIds,
  updateDirectoryParticipant,
  updateParticipantGroup,
} from '../services/firestoreService';
import { Button } from './Button';

interface DirectoryViewProps {
  participants: DirectoryParticipant[];
  groups: ParticipantGroup[];
  defaultCountryCode: string;
  onAlert: (message: string, title?: string) => void;
  onConfirm: (title: string, message: string, onConfirm: () => void) => void;
  onNotifySaved: (msg: string) => void;
}

interface ImportPreviewRow {
  firstName: string;
  lastName: string;
  countryCode: string;
  phoneNumber: string;
  phoneDisplay: string;
  notes: string;
  isDuplicate: boolean;
  hasPhoneWarning: boolean;
  include: boolean;
}

export const DirectoryView: React.FC<DirectoryViewProps> = ({
  participants,
  groups,
  defaultCountryCode,
  onAlert,
  onConfirm,
  onNotifySaved,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [groupFilter, setGroupFilter] = useState<'all' | 'unassigned' | string>('all');
  const [sortBy, setSortBy] = useState<'firstName' | 'lastName'>('firstName');
  const [viewMode, setViewMode] = useState<'compact' | 'normal'>('compact');
  const [busy, setBusy] = useState(false);

  // Group management UI
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renameGroupName, setRenameGroupName] = useState('');
  const [draggedParticipantId, setDraggedParticipantId] = useState<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);

  // Bulk selection state
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
  const [bulkTargetGroupId, setBulkTargetGroupId] = useState('');

  // Add/Edit form modal
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [countryCode, setCountryCode] = useState(defaultCountryCode || '+51');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [participantGroupIds, setParticipantGroupIds] = useState<string[]>([]);

  // Paste & Import preview
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pendingParsedEntries, setPendingParsedEntries] = useState<ParsedContactEntry[] | null>(null);
  const [prefixCandidates, setPrefixCandidates] = useState<IndexedPrefixCandidate[] | null>(null);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Existing duplicate index
  const existingPhones = useMemo(() => {
    const map = new Map<string, string>();
    participants.forEach((p) => {
      const full = getFullE164Digits(p.phoneNumber, p.countryCode);
      if (full) map.set(full, `${p.firstName} ${p.lastName}`.trim());
    });
    return map;
  }, [participants]);

  const existingNames = useMemo(() => {
    const set = new Set<string>();
    participants.forEach((p) => {
      const full = `${p.firstName} ${p.lastName}`.trim().toLowerCase();
      if (full) set.add(full);
    });
    return set;
  }, [participants]);

  const duplicateParticipantIds = useMemo(() => {
    const dupIds = new Set<string>();
    const byPhone = new Map<string, string[]>();
    const byName = new Map<string, string[]>();

    participants.forEach((p) => {
      const phoneKey = getFullE164Digits(p.phoneNumber, p.countryCode);
      if (phoneKey) {
        const list = byPhone.get(phoneKey) || [];
        list.push(p.id);
        byPhone.set(phoneKey, list);
      }
      const nameKey = `${p.firstName} ${p.lastName}`.trim().toLowerCase();
      if (nameKey) {
        const list = byName.get(nameKey) || [];
        list.push(p.id);
        byName.set(nameKey, list);
      }
    });

    byPhone.forEach((ids) => {
      if (ids.length > 1) ids.forEach((id) => dupIds.add(id));
    });
    byName.forEach((ids) => {
      if (ids.length > 1) ids.forEach((id) => dupIds.add(id));
    });
    return dupIds;
  }, [participants]);

  const filteredParticipants = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return participants
      .filter((p) => {
        const pGroups = getParticipantGroupIds(p);
        if (groupFilter === 'unassigned' && pGroups.length > 0) return false;
        if (
          groupFilter !== 'all' &&
          groupFilter !== 'unassigned' &&
          !pGroups.includes(groupFilter)
        ) {
          return false;
        }
        if (statusFilter === 'active' && !p.active) return false;
        if (statusFilter === 'inactive' && p.active) return false;
        if (!term) return true;
        const fullName = `${p.firstName} ${p.lastName}`.toLowerCase();
        const fullPhone = formatDisplayPhone(p.phoneNumber, p.countryCode).toLowerCase();
        return (
          p.firstName.toLowerCase().includes(term) ||
          p.lastName.toLowerCase().includes(term) ||
          fullName.includes(term) ||
          p.phoneNumber.toLowerCase().includes(term) ||
          fullPhone.includes(term)
        );
      })
      .sort((a, b) => {
        const fieldA = (sortBy === 'lastName' ? a.lastName || a.firstName : a.firstName).toLowerCase();
        const fieldB = (sortBy === 'lastName' ? b.lastName || b.firstName : b.firstName).toLowerCase();
        return fieldA.localeCompare(fieldB, 'es');
      });
  }, [participants, searchTerm, statusFilter, groupFilter, sortBy]);

  const handleCopyCardPhone = (p: DirectoryParticipant) => {
    if (!isValidPhoneNumber(p.phoneNumber, p.countryCode)) {
      onAlert(
        `El participante ${p.firstName} ${p.lastName} no tiene un número de celular válido registrado.`,
        'Celular inválido'
      );
      return;
    }
    onNotifySaved(`Celular de ${p.firstName} copiado al portapapeles.`);
  };

  const toggleBulkSelect = (id: string) => {
    setBulkSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkAssignGroup = async () => {
    if (bulkSelectedIds.length === 0 || !bulkTargetGroupId) return;
    setBusy(true);
    try {
      const targets = participants.filter((p) => bulkSelectedIds.includes(p.id));
      await Promise.all(
        targets.map((p) => {
          const current = getParticipantGroupIds(p);
          if (current.includes(bulkTargetGroupId)) return Promise.resolve();
          return updateDirectoryParticipant(p.id, {
            groupIds: [...current, bulkTargetGroupId],
          });
        })
      );
      const gName = groups.find((g) => g.id === bulkTargetGroupId)?.name || 'grupo';
      onNotifySaved(`${targets.length} participantes agregados a "${gName}".`);
      setBulkSelectedIds([]);
      setBulkMode(false);
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al asignar grupo en lote.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkSetActive = async (nextActive: boolean) => {
    if (bulkSelectedIds.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(
        bulkSelectedIds.map((id) =>
          updateDirectoryParticipant(id, { active: nextActive })
        )
      );
      onNotifySaved(
        `${bulkSelectedIds.length} participantes marcados como ${nextActive ? 'activos' : 'inactivos'}.`
      );
      setBulkSelectedIds([]);
      setBulkMode(false);
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al actualizar estado en lote.');
    } finally {
      setBusy(false);
    }
  };

  const openNewModal = () => {
    setEditingId(null);
    setFirstName('');
    setLastName('');
    setCountryCode(defaultCountryCode || '+51');
    setPhoneNumber('');
    setActive(true);
    setNotes('');
    setParticipantGroupIds(
      groupFilter !== 'all' && groupFilter !== 'unassigned' ? [groupFilter] : []
    );
    setIsFormOpen(true);
  };

  const openEditModal = (p: DirectoryParticipant) => {
    setEditingId(p.id);
    setFirstName(p.firstName);
    setLastName(p.lastName);
    setCountryCode(p.countryCode || '+51');
    setPhoneNumber(p.phoneNumber);
    setActive(p.active);
    setNotes(p.notes || '');
    setParticipantGroupIds(getParticipantGroupIds(p));
    setIsFormOpen(true);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newGroupName.trim();
    if (!clean) {
      onAlert('Escribe un nombre para el grupo.');
      return;
    }
    if (groups.some((g) => g.name.toLowerCase() === clean.toLowerCase())) {
      onAlert(`Ya existe un grupo llamado "${clean}".`);
      return;
    }
    setBusy(true);
    try {
      const created = await createParticipantGroup(clean);
      setNewGroupName('');
      setIsCreatingGroup(false);
      setGroupFilter(created.id);
      onNotifySaved(`Grupo "${created.name}" creado.`);
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al crear grupo.');
    } finally {
      setBusy(false);
    }
  };

  const handleRenameGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingGroupId) return;
    const clean = renameGroupName.trim();
    if (!clean) {
      onAlert('El nombre del grupo no puede estar vacío.');
      return;
    }
    setBusy(true);
    try {
      await updateParticipantGroup(renamingGroupId, clean);
      setRenamingGroupId(null);
      setRenameGroupName('');
      onNotifySaved(`Grupo renombrado a "${clean}".`);
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al renombrar grupo.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGroup = (group: ParticipantGroup) => {
    const members = participants.filter((p) =>
      getParticipantGroupIds(p).includes(group.id)
    );
    onConfirm(
      '¿Eliminar grupo?',
      `Se eliminará el grupo "${group.name}". Los ${members.length} participantes que están dentro NO se borrarán; solo dejarán de pertenecer a este grupo.`,
      async () => {
        setBusy(true);
        try {
          await deleteParticipantGroup(group.id, members);
          if (groupFilter === group.id) setGroupFilter('all');
          onNotifySaved(`Grupo "${group.name}" eliminado.`);
        } catch (err) {
          onAlert(err instanceof Error ? err.message : 'Error al eliminar grupo.');
        } finally {
          setBusy(false);
        }
      }
    );
  };

  const handleUpdateParticipantGroups = async (
    p: DirectoryParticipant,
    nextGroupIds: string[]
  ) => {
    try {
      await updateDirectoryParticipant(p.id, { groupIds: nextGroupIds });
      if (nextGroupIds.length === 0) {
        onNotifySaved(`${p.firstName} quedó sin grupo.`);
      } else {
        const names = nextGroupIds
          .map((id) => groups.find((g) => g.id === id)?.name)
          .filter(Boolean)
          .join(', ');
        onNotifySaved(`${p.firstName} en: ${names}`);
      }
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al actualizar grupos del participante.');
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    if (!cleanFirst) {
      onAlert('El nombre es obligatorio.');
      return;
    }

    const norm = normalizePhoneInput(phoneNumber, countryCode);
    const explicitCodeInPhone = /^\s*(?:\+|\(\s*\+|00)/.test(phoneNumber);
    const finalCode = normalizeCountryCode(
      explicitCodeInPhone ? norm.countryCode : countryCode || norm.countryCode
    );
    const finalPhone = norm.phoneNumber;

    if (finalPhone && !isValidPhoneNumber(finalPhone, finalCode)) {
      onAlert(
        finalCode === '+51'
          ? 'Para Perú (+51), ingresa un celular válido de 9 dígitos que empiece con 9.'
          : 'El número de celular debe contener entre 7 y 15 dígitos.'
      );
      return;
    }

    // Check duplicate against other participants
    const fullE164 = getFullE164Digits(finalPhone, finalCode);
    const duplicateByPhone = participants.find(
      (p) => p.id !== editingId && fullE164 && getFullE164Digits(p.phoneNumber, p.countryCode) === fullE164
    );
    const fullNameLower = `${cleanFirst} ${cleanLast}`.trim().toLowerCase();
    const duplicateByName = participants.find(
      (p) =>
        p.id !== editingId &&
        `${p.firstName} ${p.lastName}`.trim().toLowerCase() === fullNameLower
    );

    const doSave = async () => {
      setBusy(true);
      try {
        if (editingId) {
          await updateDirectoryParticipant(editingId, {
            firstName: cleanFirst,
            lastName: cleanLast,
            countryCode: finalCode,
            phoneNumber: finalPhone,
            active,
            notes: notes.trim(),
            groupIds: participantGroupIds,
          });
          onNotifySaved('Participante actualizado en Firebase.');
        } else {
          await createDirectoryParticipant({
            firstName: cleanFirst,
            lastName: cleanLast,
            countryCode: finalCode,
            phoneNumber: finalPhone,
            active,
            notes: notes.trim(),
            groupIds: participantGroupIds,
          });
          onNotifySaved('Participante guardado en Firebase.');
        }
        setIsFormOpen(false);
      } catch (err) {
        onAlert(err instanceof Error ? err.message : 'Error al guardar participante.');
      } finally {
        setBusy(false);
      }
    };

    if (duplicateByPhone || duplicateByName) {
      const reason = duplicateByPhone
        ? `Ya existe "${duplicateByPhone.firstName} ${duplicateByPhone.lastName}" con el mismo número de celular.`
        : `Ya existe un participante llamado "${cleanFirst} ${cleanLast}".`;
      onConfirm('Posible registro duplicado', `${reason} ¿Deseas guardarlo de todas formas?`, doSave);
      return;
    }

    await doSave();
  };

  const handleToggleActive = async (p: DirectoryParticipant) => {
    setBusy(true);
    try {
      await updateDirectoryParticipant(p.id, { active: !p.active });
      onNotifySaved(p.active ? 'Participante marcado como inactivo.' : 'Participante activado.');
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al cambiar estado.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = (p: DirectoryParticipant) => {
    onConfirm(
      '¿Eliminar participante?',
      `Se eliminará a "${p.firstName} ${p.lastName}". Los intercambios anteriores conservarán su copia histórica sin verse afectados.`,
      async () => {
        setBusy(true);
        try {
          await deleteDirectoryParticipant(p.id);
          onNotifySaved('Participante eliminado del directorio.');
        } catch (err) {
          onAlert(err instanceof Error ? err.message : 'Error al eliminar participante.');
        } finally {
          setBusy(false);
        }
      }
    );
  };

  const buildPreviewFromEntries = (entries: ParsedContactEntry[]) => {
    const seenPhones = new Set<string>();
    const seenNames = new Set<string>();

    const mapped: ImportPreviewRow[] = entries
      .filter((r) => r.firstName.trim() !== '')
      .map((r) => {
        const finalCode = normalizeCountryCode(r.countryCode || defaultCountryCode || '+51');
        const finalPhone = r.phoneNumber.replace(/\D/g, '');
        const fullE164 = getFullE164Digits(finalPhone, finalCode);
        const nameKey = `${r.firstName} ${r.lastName}`.trim().toLowerCase();
        const isDuplicate =
          Boolean(fullE164 && (existingPhones.has(fullE164) || seenPhones.has(fullE164))) ||
          existingNames.has(nameKey) ||
          seenNames.has(nameKey);

        if (fullE164) seenPhones.add(fullE164);
        if (nameKey) seenNames.add(nameKey);

        const hasPhoneWarning = !finalPhone || !isValidPhoneNumber(finalPhone, finalCode);
        const phoneDisplay = finalPhone ? `${finalCode} ${finalPhone}`.trim() : '';

        return {
          firstName: r.firstName.trim(),
          lastName: r.lastName.trim(),
          countryCode: finalCode,
          phoneNumber: finalPhone,
          phoneDisplay,
          notes: r.notes.trim(),
          isDuplicate,
          hasPhoneWarning,
          include: !isDuplicate,
        };
      });

    if (mapped.length === 0) {
      onAlert('No se encontraron registros válidos para importar.');
      return;
    }

    setPreviewRows(mapped);
  };

  const processParsedEntries = (entries: ParsedContactEntry[]) => {
    const valid = entries.filter((e) => e.firstName.trim() !== '');
    if (valid.length === 0) {
      onAlert('No se encontraron registros válidos para importar.');
      return;
    }

    const candidates: IndexedPrefixCandidate[] = valid
      .map((entry, originalIndex) => ({ originalIndex, entry }))
      .filter((item) => item.entry.needsPrefixConfirmation);

    if (candidates.length > 0) {
      setPendingParsedEntries(valid);
      setPrefixCandidates(candidates);
      return;
    }

    buildPreviewFromEntries(valid);
  };

  const handleConfirmPrefixes = (
    resolved: Array<{ originalIndex: number; countryCode: string; phoneNumber: string }>
  ) => {
    if (!pendingParsedEntries) return;
    const byIndex = new Map(resolved.map((r) => [r.originalIndex, r]));
    const updated = pendingParsedEntries.map((entry, idx) => {
      const match = byIndex.get(idx);
      if (!match) return entry;
      return {
        ...entry,
        countryCode: match.countryCode,
        phoneNumber: match.phoneNumber,
        needsPrefixConfirmation: false,
      };
    });
    setPendingParsedEntries(null);
    setPrefixCandidates(null);
    buildPreviewFromEntries(updated);
  };

  const handlePastePrepare = () => {
    if (!pasteText.trim()) return;
    const parsed = parsePastedContacts(pasteText, defaultCountryCode || '+51');
    setIsPasteOpen(false);
    setPasteText('');
    processParsedEntries(parsed);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await file.arrayBuffer();
      const { read, utils } = await import('xlsx');
      const workbook = read(data);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];
      const parsed = parseSpreadsheetRows(rows, defaultCountryCode || '+51');
      processParsedEntries(parsed);
    } catch (err) {
      console.error(err);
      onAlert('Error al leer el archivo Excel o CSV.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const syncPreviewRowPhone = (row: ImportPreviewRow, rawPhoneDisplay: string): ImportPreviewRow => {
    const trimmed = rawPhoneDisplay.trim();
    if (!trimmed) {
      return {
        ...row,
        phoneDisplay: '',
        phoneNumber: '',
        hasPhoneWarning: true,
      };
    }
    const norm = normalizePhoneInput(trimmed, row.countryCode || defaultCountryCode || '+51');
    const finalCode = normalizeCountryCode(norm.countryCode);
    const finalPhone = norm.phoneNumber;
    const fullE164 = getFullE164Digits(finalPhone, finalCode);
    const nameKey = `${row.firstName} ${row.lastName}`.trim().toLowerCase();
    const isDuplicate =
      Boolean(fullE164 && existingPhones.has(fullE164)) || existingNames.has(nameKey);
    return {
      ...row,
      countryCode: finalCode,
      phoneNumber: finalPhone,
      phoneDisplay: finalPhone ? `${finalCode} ${finalPhone}`.trim() : '',
      isDuplicate,
      hasPhoneWarning: !finalPhone || !isValidPhoneNumber(finalPhone, finalCode),
    };
  };

  const handleConfirmImport = async () => {
    if (!previewRows) return;
    const normalizedRows = previewRows.map((r) => syncPreviewRowPhone(r, r.phoneDisplay));
    const selected = normalizedRows.filter((r) => r.include && r.firstName.trim() !== '');
    if (selected.length === 0) {
      onAlert('Selecciona al menos un registro válido para importar.');
      return;
    }

    setBusy(true);
    const activeGroupForImport =
      groupFilter !== 'all' && groupFilter !== 'unassigned' ? groupFilter : '';
    try {
      const count = await bulkCreateDirectoryParticipants(
        selected.map((r) => ({
          firstName: r.firstName.trim(),
          lastName: r.lastName.trim(),
          countryCode: r.countryCode,
          phoneNumber: r.phoneNumber,
          notes: r.notes,
          active: true,
          groupId: activeGroupForImport,
        }))
      );
      setPreviewRows(null);
      const targetGroupName = activeGroupForImport
        ? groups.find((g) => g.id === activeGroupForImport)?.name
        : null;
      onNotifySaved(
        targetGroupName
          ? `Se importaron ${count} participantes al grupo "${targetGroupName}".`
          : `Se importaron ${count} participantes al directorio.`
      );
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error durante la importación masiva.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full mx-auto">
      <div className="bg-christmas-cream/95 backdrop-blur rounded-3xl p-4 md:p-6 shadow-2xl border-4 border-christmas-gold">
        {/* Compact Header */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-4">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-christmas-green">
              Directorio de participantes
            </h2>
            <p className="text-xs text-gray-600 mt-0.5">
              Base permanente independiente de los intercambios anuales. Los números peruanos agregan +51 automáticamente.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button variant="primary" onClick={openNewModal} className="text-xs px-3 py-2">
              <Plus className="w-4 h-4" />
              <span>Nuevo participante</span>
            </Button>
            <Button variant="secondary" onClick={() => setIsPasteOpen(true)} className="text-xs px-3 py-2">
              📋 Pegar lista
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleFileUpload}
            />
            <Button
              variant="success"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs px-3 py-2"
            >
              <Upload className="w-4 h-4" />
              <span>Importar Excel/CSV</span>
            </Button>
            <button
              type="button"
              onClick={() => exportDirectoryToSpreadsheet(participants, 'xlsx')}
              disabled={participants.length === 0}
              className="px-2.5 py-2 rounded-xl text-xs font-bold bg-white text-christmas-green border border-gray-300 hover:bg-gray-50 flex items-center gap-1 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => exportDirectoryToSpreadsheet(participants, 'csv')}
              disabled={participants.length === 0}
              className="px-2.5 py-2 rounded-xl text-xs font-bold bg-white text-christmas-green border border-gray-300 hover:bg-gray-50 flex items-center gap-1 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Duplicate warning banner */}
        {duplicateParticipantIds.size > 0 && (
          <div className="mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>
              Se detectaron posibles registros duplicados (mismo nombre completo o número de celular). Revisa las tarjetas marcadas.
            </span>
          </div>
        )}

        {/* Groups Bar */}
        <div className="mb-3 bg-white p-3 rounded-2xl border border-gray-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGroupFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  groupFilter === 'all'
                    ? 'bg-christmas-green text-white border-christmas-green shadow-sm'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                Todos ({participants.length})
              </button>

              {groups.map((g) => {
                const count = participants.filter((p) =>
                  getParticipantGroupIds(p).includes(g.id)
                ).length;
                const isSelected = groupFilter === g.id;
                const isDropTarget = dragOverGroupId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGroupFilter(g.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverGroupId !== g.id) setDragOverGroupId(g.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverGroupId === g.id) setDragOverGroupId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverGroupId(null);
                      const pid = e.dataTransfer.getData('text/plain') || draggedParticipantId;
                      setDraggedParticipantId(null);
                      const targetP = participants.find((p) => p.id === pid);
                      if (targetP) {
                        const current = getParticipantGroupIds(targetP);
                        if (!current.includes(g.id)) {
                          void handleUpdateParticipantGroups(targetP, [...current, g.id]);
                        }
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      isDropTarget
                        ? 'ring-2 ring-christmas-gold scale-105 bg-christmas-gold/25 text-gray-900 border-christmas-gold shadow-md'
                        : isSelected
                          ? 'bg-christmas-red text-white border-christmas-red shadow-sm'
                          : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {g.name} ({count})
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setGroupFilter('unassigned')}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverGroupId !== 'unassigned') setDragOverGroupId('unassigned');
                }}
                onDragLeave={() => {
                  if (dragOverGroupId === 'unassigned') setDragOverGroupId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverGroupId(null);
                  const pid = e.dataTransfer.getData('text/plain') || draggedParticipantId;
                  setDraggedParticipantId(null);
                  const targetP = participants.find((p) => p.id === pid);
                  if (targetP && getParticipantGroupIds(targetP).length > 0) {
                    void handleUpdateParticipantGroups(targetP, []);
                  }
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  dragOverGroupId === 'unassigned'
                    ? 'ring-2 ring-christmas-gold scale-105 bg-christmas-gold/25 text-gray-900 border-christmas-gold shadow-md'
                    : groupFilter === 'unassigned'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                      : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                }`}
              >
                Sin grupo ({participants.filter((p) => getParticipantGroupIds(p).length === 0).length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {groupFilter !== 'all' &&
                groupFilter !== 'unassigned' &&
                (() => {
                  const selectedGroup = groups.find((g) => g.id === groupFilter);
                  if (!selectedGroup) return null;
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingGroupId(selectedGroup.id);
                          setRenameGroupName(selectedGroup.name);
                        }}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 inline-flex items-center gap-1"
                        title="Renombrar grupo seleccionado"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Renombrar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGroup(selectedGroup)}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-red-50 hover:bg-red-100 text-christmas-red inline-flex items-center gap-1"
                        title="Eliminar grupo seleccionado"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar grupo</span>
                      </button>
                    </>
                  );
                })()}

              <button
                type="button"
                onClick={() => setIsCreatingGroup((v) => !v)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-christmas-gold/25 hover:bg-christmas-gold/40 text-gray-900 border border-christmas-gold inline-flex items-center gap-1"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Nuevo grupo</span>
              </button>
            </div>
          </div>

          {groups.length > 0 && (
            <div className="text-[11px] text-gray-500">
              Arrastra cualquier tarjeta sobre un grupo de arriba para moverla (o usa el selector en la tarjeta).
            </div>
          )}

          {isCreatingGroup && (
            <form onSubmit={handleCreateGroup} className="flex flex-wrap items-center gap-2 pt-1 border-t border-gray-100">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Ej. Familia, Amigos Colegio, Amigos Oficina..."
                maxLength={80}
                autoFocus
                className="flex-1 min-w-[200px] border border-gray-300 rounded-xl px-3 py-1.5 text-xs md:text-sm focus:border-christmas-green focus:outline-none"
              />
              <Button type="submit" variant="success" disabled={busy} className="text-xs px-3 py-1.5">
                Crear grupo
              </Button>
              <button
                type="button"
                onClick={() => {
                  setIsCreatingGroup(false);
                  setNewGroupName('');
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-100 text-gray-700 hover:bg-gray-200"
              >
                Cancelar
              </button>
            </form>
          )}

          {renamingGroupId && (
            <form onSubmit={handleRenameGroup} className="flex flex-wrap items-center gap-2 pt-1 border-t border-gray-100">
              <input
                type="text"
                value={renameGroupName}
                onChange={(e) => setRenameGroupName(e.target.value)}
                placeholder="Nuevo nombre del grupo..."
                maxLength={80}
                autoFocus
                className="flex-1 min-w-[200px] border border-gray-300 rounded-xl px-3 py-1.5 text-xs md:text-sm focus:border-christmas-green focus:outline-none"
              />
              <Button type="submit" variant="primary" disabled={busy} className="text-xs px-3 py-1.5">
                Guardar nombre
              </Button>
              <button
                type="button"
                onClick={() => {
                  setRenamingGroupId(null);
                  setRenameGroupName('');
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-100 text-gray-700 hover:bg-gray-200"
              >
                Cancelar
              </button>
            </form>
          )}
        </div>

        {/* Filters + View Mode Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 mb-4 bg-white p-3 rounded-2xl border border-gray-200 items-center">
          <div className="relative lg:col-span-5">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nombre, apellido o celular..."
              className="w-full pl-9 pr-3 py-1.5 border border-gray-300 rounded-xl text-xs md:text-sm focus:border-christmas-green focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="lg:col-span-2 px-2.5 py-1.5 border border-gray-300 rounded-xl text-xs md:text-sm bg-white focus:border-christmas-green focus:outline-none"
          >
            <option value="all">Todos ({participants.length})</option>
            <option value="active">Activos ({participants.filter((p) => p.active).length})</option>
            <option value="inactive">Inactivos ({participants.filter((p) => !p.active).length})</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'firstName' | 'lastName')}
            className="lg:col-span-3 px-2.5 py-1.5 border border-gray-300 rounded-xl text-xs md:text-sm bg-white focus:border-christmas-green focus:outline-none"
          >
            <option value="firstName">Ordenar A–Z por Nombre</option>
            <option value="lastName">Ordenar A–Z por Apellido</option>
          </select>

          {/* Compact vs Normal View Toggle + Bulk Mode */}
          <div className="lg:col-span-2 flex items-center gap-1.5">
            <div className="flex-1 flex bg-gray-100 p-0.5 rounded-xl border border-gray-200">
              <button
                type="button"
                onClick={() => setViewMode('compact')}
                title="Vista compacta"
                className={`flex-1 px-2 py-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                  viewMode === 'compact'
                    ? 'bg-christmas-green text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Compacta</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('normal')}
                title="Vista normal"
                className={`flex-1 px-2 py-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                  viewMode === 'normal'
                    ? 'bg-christmas-green text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5" />
                <span>Normal</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setBulkMode((v) => !v);
                setBulkSelectedIds([]);
              }}
              title="Selección múltiple para acciones en lote"
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 transition-colors ${
                bulkMode
                  ? 'bg-christmas-red text-white border-christmas-red shadow-sm'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Lote</span>
            </button>
          </div>
        </div>

        {/* Bulk Actions Bar */}
        {bulkMode && (
          <div className="mb-3 p-3 rounded-2xl bg-emerald-50 border-2 border-christmas-green/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-christmas-green">
              <span>{bulkSelectedIds.length} seleccionados</span>
              <button
                type="button"
                onClick={() => setBulkSelectedIds(filteredParticipants.map((p) => p.id))}
                className="px-2 py-1 rounded-lg bg-white border border-christmas-green/30 hover:bg-green-100"
              >
                Seleccionar visibles ({filteredParticipants.length})
              </button>
              {bulkSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkSelectedIds([])}
                  className="px-2 py-1 rounded-lg bg-white border border-gray-300 text-gray-600 hover:bg-gray-100"
                >
                  Limpiar
                </button>
              )}
            </div>

            {bulkSelectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {groups.length > 0 && (
                  <div className="flex items-center gap-1">
                    <select
                      value={bulkTargetGroupId}
                      onChange={(e) => setBulkTargetGroupId(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-white border border-gray-300"
                    >
                      <option value="">Elegir grupo...</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="success"
                      disabled={busy || !bulkTargetGroupId}
                      onClick={() => void handleBulkAssignGroup()}
                      className="text-xs px-3 py-1.5"
                    >
                      Agregar al grupo
                    </Button>
                  </div>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleBulkSetActive(true)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-white border border-green-300 text-green-800 hover:bg-green-100"
                >
                  Activar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleBulkSetActive(false)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-white border border-gray-300 text-gray-700 hover:bg-gray-100"
                >
                  Desactivar
                </button>
              </div>
            )}
          </div>
        )}

        {/* Participant Responsive Card Grid */}
        {filteredParticipants.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-gray-200 text-gray-500 text-sm">
            No se encontraron participantes con los filtros actuales.
          </div>
        ) : (
          <>
            <div
              className={
                viewMode === 'compact'
                  ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2.5'
                  : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-3'
              }
            >
              {filteredParticipants.map((p) => (
                <ParticipantDirectoryCard
                  key={p.id}
                  firstName={p.firstName}
                  lastName={p.lastName}
                  phoneNumber={p.phoneNumber}
                  countryCode={p.countryCode}
                  active={p.active}
                  notes={p.notes}
                  groupIds={getParticipantGroupIds(p)}
                  groups={groups}
                  onChangeGroups={(gids) => void handleUpdateParticipantGroups(p, gids)}
                  registrationLabel={formatTimestampLima(p.createdAt)}
                  isDuplicate={duplicateParticipantIds.has(p.id)}
                  viewMode={viewMode}
                  selectable={bulkMode}
                  selected={bulkSelectedIds.includes(p.id)}
                  onToggleSelect={() => toggleBulkSelect(p.id)}
                  draggable={!bulkMode && groups.length > 0}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', p.id);
                    e.dataTransfer.effectAllowed = 'move';
                    setDraggedParticipantId(p.id);
                  }}
                  onDragEnd={() => {
                    setDraggedParticipantId(null);
                    setDragOverGroupId(null);
                  }}
                  disabled={busy}
                  onCopyPhone={() => handleCopyCardPhone(p)}
                  menuItems={[
                    {
                      label: 'Editar participante',
                      onClick: () => openEditModal(p),
                    },
                    {
                      label: p.active ? 'Desactivar' : 'Activar',
                      onClick: () => handleToggleActive(p),
                    },
                    {
                      label: 'Eliminar',
                      onClick: () => handleDelete(p),
                      danger: true,
                    },
                  ]}
                />
              ))}
            </div>

            <div className="mt-3 pt-2.5 border-t border-gray-200 text-xs text-gray-600 font-bold">
              Mostrando {filteredParticipants.length} participante{filteredParticipants.length === 1 ? '' : 's'}
            </div>
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveForm}
            className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl border-4 border-christmas-gold space-y-4"
          >
            <h3 className="text-xl font-bold text-christmas-green">
              {editingId ? 'Editar participante' : 'Nuevo participante'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
                  Nombres *
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Ej. María"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:border-christmas-green focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
                  Apellidos
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Ej. Fernández"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:border-christmas-green focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
                  Código país
                </label>
                <input
                  type="text"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  placeholder="+51"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:border-christmas-green focus:outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
                  Celular (9 dígitos para Perú)
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="Ej. 987654321"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:border-christmas-green focus:outline-none"
                />
              </div>
            </div>

            {groups.length > 0 && (
              <div>
                <label className="text-xs font-bold text-gray-600 uppercase block mb-1.5">
                  Grupos (puedes elegir uno o varios)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {groups.map((g) => {
                    const checked = participantGroupIds.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setParticipantGroupIds((prev) =>
                            checked ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                          )
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                          checked
                            ? 'bg-christmas-green text-white border-christmas-green shadow-sm'
                            : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100'
                        }`}
                      >
                        {checked ? '✓ ' : ''}
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
                Observaciones opcionales
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notas opcionales..."
                className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:border-christmas-green focus:outline-none resize-none"
              />
            </div>

            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-christmas-green"
              />
              <span>Participante activo</span>
            </label>

            <div className="flex gap-3 justify-end pt-2">
              <Button type="button" variant="danger" onClick={() => setIsFormOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="success" disabled={busy}>
                {busy ? 'Guardando...' : 'Guardar'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Paste Modal */}
      {isPasteOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl border-4 border-christmas-gold">
            <h3 className="text-xl font-bold text-christmas-green mb-2">
              Pegar lista masiva
            </h3>
            <p className="text-xs text-gray-600 mb-3">
              Un participante por línea (separado por espacios, comas o tabulaciones). Si el celular incluye <strong>+51</strong>, se colocará completo en el campo celular; si tiene otro prefijo o no es +51, te consultaremos únicamente en esos casos.
            </p>
            <textarea
              className="w-full h-44 border-2 border-gray-200 rounded-xl p-3 text-sm focus:border-christmas-green focus:outline-none mb-4 resize-none"
              placeholder={'Carlos Mendoza +51 987654321\nMaría, Fernández, 912345678\nAna García +34 612345678'}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <div className="flex gap-3 justify-end">
              <Button
                variant="danger"
                onClick={() => {
                  setIsPasteOpen(false);
                  setPasteText('');
                }}
              >
                Cancelar
              </Button>
              <Button variant="success" onClick={handlePastePrepare}>
                Ver vista previa
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Prefix Consultation Modal (only when non-+51 prefixes exist) */}
      {prefixCandidates && prefixCandidates.length > 0 && (
        <PrefixConsultationModal
          items={prefixCandidates}
          onCancel={() => {
            setPrefixCandidates(null);
            setPendingParsedEntries(null);
          }}
          onConfirm={handleConfirmPrefixes}
        />
      )}

      {/* Import Preview Modal */}
      {previewRows && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 w-full max-w-4xl shadow-2xl border-4 border-christmas-gold max-h-[88vh] flex flex-col">
            <h3 className="text-xl font-bold text-christmas-green mb-1">
              Vista previa de importación ({previewRows.filter((r) => r.include).length} seleccionados)
            </h3>
            <p className="text-xs text-gray-600 mb-4">
              Verifica los campos separados (Nombres, Apellidos y Celular) antes de guardar en Firebase. Puedes editar cualquier celda si es necesario.
            </p>

            <div className="overflow-y-auto flex-1 space-y-2 pr-1 mb-4">
              {previewRows.map((row, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border text-sm ${
                    row.isDuplicate ? 'bg-amber-50 border-amber-200' : 'bg-gray-50 border-gray-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={row.include}
                      onChange={(e) =>
                        setPreviewRows((prev) =>
                          prev
                            ? prev.map((r, i) => (i === idx ? { ...r, include: e.target.checked } : r))
                            : null
                        )
                      }
                      className="w-4 h-4 accent-christmas-green mt-6 flex-shrink-0"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 flex-1 min-w-0">
                      <div className="sm:col-span-4">
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-0.5">
                          Nombres
                        </label>
                        <input
                          type="text"
                          value={row.firstName}
                          onChange={(e) =>
                            setPreviewRows((prev) =>
                              prev
                                ? prev.map((r, i) =>
                                    i === idx ? { ...r, firstName: e.target.value } : r
                                  )
                                : null
                            )
                          }
                          className="w-full border border-gray-300 bg-white rounded-lg px-2.5 py-1.5 text-xs md:text-sm font-bold text-gray-800 focus:border-christmas-green focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-0.5">
                          Apellidos
                        </label>
                        <input
                          type="text"
                          value={row.lastName}
                          onChange={(e) =>
                            setPreviewRows((prev) =>
                              prev
                                ? prev.map((r, i) =>
                                    i === idx ? { ...r, lastName: e.target.value } : r
                                  )
                                : null
                            )
                          }
                          placeholder="(opcional)"
                          className="w-full border border-gray-300 bg-white rounded-lg px-2.5 py-1.5 text-xs md:text-sm text-gray-800 focus:border-christmas-green focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-0.5">
                          Celular
                        </label>
                        <input
                          type="tel"
                          value={row.phoneDisplay}
                          onChange={(e) =>
                            setPreviewRows((prev) =>
                              prev
                                ? prev.map((r, i) =>
                                    i === idx ? { ...r, phoneDisplay: e.target.value } : r
                                  )
                                : null
                            )
                          }
                          onBlur={(e) =>
                            setPreviewRows((prev) =>
                              prev
                                ? prev.map((r, i) =>
                                    i === idx ? syncPreviewRowPhone(r, e.target.value) : r
                                  )
                                : null
                            )
                          }
                          placeholder="+51 987654321"
                          className={`w-full border bg-white rounded-lg px-2.5 py-1.5 text-xs md:text-sm focus:outline-none ${
                            row.hasPhoneWarning
                              ? 'border-red-300 text-christmas-red focus:border-christmas-red'
                              : 'border-gray-300 text-gray-800 focus:border-christmas-green'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 items-end justify-center pt-4 flex-shrink-0">
                      {row.isDuplicate && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-900">
                          Duplicado
                        </span>
                      )}
                      {row.hasPhoneWarning && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-christmas-red">
                          Celular inválido
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-3 justify-end">
              <Button variant="danger" onClick={() => setPreviewRows(null)}>
                Cancelar
              </Button>
              <Button variant="success" disabled={busy} onClick={handleConfirmImport}>
                {busy ? 'Importando...' : 'Confirmar importación'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
