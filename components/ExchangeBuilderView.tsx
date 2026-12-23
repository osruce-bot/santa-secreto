import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  Lock,
  MessageCircle,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import {
  AppSettings,
  AppStage,
  Currency,
  DirectoryParticipant,
  ExchangeAssignment,
  ExchangeParticipantSnapshot,
  ExchangeRecord,
  ExchangeRestrictions,
  ExchangeWithDetails,
  Match,
  Participant,
  ParticipantGroup,
  WhatsAppLaunchMode,
} from '../types';
import {
  DEFAULT_WHATSAPP_TEMPLATE,
  buildWhatsAppMessage,
  formatBudget,
  formatDisplayPhone,
  formatExchangeDateES,
  formatTimestampLima,
  generateSafeId,
  getDefaultExchangeDate,
  getFullE164Digits,
  getLimaCurrentYear,
  isDateInYear,
  isValidPhoneNumber,
  makePairKey,
  normalizeCountryCode,
  normalizePhoneInput,
  syncAssignmentsWithExchangeConfig,
  validateAssignmentForWhatsApp,
} from '../utils/formatters';
import {
  ParsedContactEntry,
  parsePastedContacts,
  parseSpreadsheetRows,
} from '../utils/contactImportParser';
import { openWhatsAppConversation } from '../utils/whatsappLauncher';
import { generateSecretSantaMatches } from '../utils/matchingAlgorithm';
import {
  exportExchangeParticipantsToSpreadsheet,
  exportExchangeResultsToExcel,
  exportExchangeResultsToPDF,
} from '../utils/exportUtils';
import {
  createDirectoryParticipant,
  getHistoricalBlockedEdges,
  getParticipantGroupIds,
  saveExchangeWithDetails,
  setExchangeAssignmentsLock,
  syncExchangeAssignmentMessages,
  updateAssignmentCommunication,
  updateDirectoryParticipant,
} from '../services/firestoreService';
import { Button } from './Button';
import { ParticipantCard } from './ParticipantCard';
import { IndexedPrefixCandidate, PrefixConsultationModal } from './PrefixConsultationModal';
import { RevealCard } from './RevealCard';
import { WhatsAppSerialPanel } from './WhatsAppSerialPanel';

interface ExchangeBuilderViewProps {
  directoryParticipants: DirectoryParticipant[];
  groups: ParticipantGroup[];
  allExchanges: ExchangeRecord[];
  settings: AppSettings;
  loadedExchange: ExchangeWithDetails | null;
  initialOpenWhatsApp?: boolean;
  privacyMode: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onSavingChange: (saving: boolean) => void;
  onCurrentExchangeChange: (exchange: ExchangeRecord | null) => void;
  onAlert: (message: string, title?: string) => void;
  onConfirm: (title: string, message: string, onConfirm: () => void) => void;
  onNotifySaved: (msg: string) => void;
}

export const ExchangeBuilderView: React.FC<ExchangeBuilderViewProps> = ({
  directoryParticipants,
  groups,
  allExchanges,
  settings,
  loadedExchange,
  initialOpenWhatsApp = false,
  privacyMode,
  onDirtyChange,
  onSavingChange,
  onCurrentExchangeChange,
  onAlert,
  onConfirm,
  onNotifySaved,
}) => {
  const defaultYear = getLimaCurrentYear();

  // Exchange configuration state
  const [exchangeId, setExchangeId] = useState<string>(() => generateSafeId('exch'));
  const [year, setYear] = useState<number>(defaultYear);
  const [title, setTitle] = useState<string>(`Intercambio de regalos ${defaultYear}`);
  const [titleCustomized, setTitleCustomized] = useState<boolean>(false);
  const [exchangeDate, setExchangeDate] = useState<string>(getDefaultExchangeDate(defaultYear));
  const [minimumBudgetInput, setMinimumBudgetInput] = useState<string>('');
  const [currency, setCurrency] = useState<Currency>(settings.defaultCurrency || 'S/');
  const [status, setStatus] = useState<ExchangeRecord['status']>('borrador');
  const [assignmentsLocked, setAssignmentsLocked] = useState<boolean>(false);
  const [messageTemplate, setMessageTemplate] = useState<string>(
    settings.defaultMessageTemplate || DEFAULT_WHATSAPP_TEMPLATE
  );

  // Restrictions (ALL OFF by default)
  const [restrictions, setRestrictions] = useState<ExchangeRestrictions>({
    avoidPreviousYears: 0,
    avoidReciprocal: false,
    excludedPairs: [],
  });
  const [excludePersonA, setExcludePersonA] = useState<string>('');
  const [excludePersonB, setExcludePersonB] = useState<string>('');

  // Selected participants & snapshots
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, ExchangeParticipantSnapshot>>({});
  const [directorySearch, setDirectorySearch] = useState<string>('');
  const [directoryFilter, setDirectoryFilter] = useState<'all' | 'selected' | 'unselected'>('all');
  const [directorySort, setDirectorySort] = useState<'firstName' | 'lastName'>('firstName');
  const [openSelectMenuId, setOpenSelectMenuId] = useState<string | null>(null);

  // Original UI workflow states preserved
  const [stage, setStage] = useState<AppStage>(AppStage.SETUP);
  const [showManualMatching, setShowManualMatching] = useState<boolean>(false);
  const [currentRevealIndex, setCurrentRevealIndex] = useState<number>(0);

  // Assignments & tracking
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<'all' | 'unassigned' | string>('all');
  const [setupTab, setSetupTab] = useState<'participantes' | 'config' | 'todo'>('participantes');
  const [showAdvancedRules, setShowAdvancedRules] = useState(false);
  const [resultsSearch, setResultsSearch] = useState('');
  const [assignments, setAssignments] = useState<ExchangeAssignment[]>([]);
  const [resultsTab, setResultsTab] = useState<'whatsapp' | 'cards'>('whatsapp');
  const [commFilter, setCommFilter] = useState<'all' | 'pendiente' | 'abierto' | 'confirmado'>('all');
  const [whatsappMode, setWhatsappMode] = useState<WhatsAppLaunchMode>('web_single_tab');
  const [selectedSerialAssignmentId, setSelectedSerialAssignmentId] = useState<string | null>(null);
  const [openAssignMenuId, setOpenAssignMenuId] = useState<string | null>(null);
  const serialPanelRef = useRef<HTMLDivElement>(null);

  // Modals
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickFirstName, setQuickFirstName] = useState('');
  const [quickLastName, setQuickLastName] = useState('');
  const [quickCountryCode, setQuickCountryCode] = useState(settings.defaultCountryCode || '+51');
  const [quickPhone, setQuickPhone] = useState('');

  const [editingPhoneSnapshot, setEditingPhoneSnapshot] = useState<ExchangeParticipantSnapshot | null>(null);
  const [editPhoneCountry, setEditPhoneCountry] = useState('+51');
  const [editPhoneValue, setEditPhoneValue] = useState('');

  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [pasteContent, setPasteContent] = useState('');
  const [pendingImportEntries, setPendingImportEntries] = useState<ParsedContactEntry[] | null>(null);
  const [importPrefixCandidates, setImportPrefixCandidates] = useState<IndexedPrefixCandidate[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [previewAssignment, setPreviewAssignment] = useState<ExchangeAssignment | null>(null);
  const [editingAssignmentMsg, setEditingAssignmentMsg] = useState<ExchangeAssignment | null>(null);
  const [customMsgDraft, setCustomMsgDraft] = useState('');
  const [copiedAssignmentId, setCopiedAssignmentId] = useState<string | null>(null);

  const [historyModalGiverId, setHistoryModalGiverId] = useState<string | null>(null);
  const [historicalLookup, setHistoricalLookup] = useState<
    Map<string, Array<{ year: number; title: string; receiverId: string; receiverName: string }>>
  >(new Map());

  const [busy, setBusy] = useState(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const hydratedExchangeKeyRef = useRef<string>('');
  const assignmentsRef = useRef<ExchangeAssignment[]>(assignments);
  const statusRef = useRef<ExchangeRecord['status']>(status);
  assignmentsRef.current = assignments;
  statusRef.current = status;

  // Hydrate when loadedExchange changes
  useEffect(() => {
    if (!loadedExchange) {
      if (hydratedExchangeKeyRef.current !== 'new') {
        hydratedExchangeKeyRef.current = 'new';
        const y = getLimaCurrentYear();
        setExchangeId(generateSafeId('exch'));
        setYear(y);
        setTitle(`Intercambio de regalos ${y}`);
        setTitleCustomized(false);
        setExchangeDate(getDefaultExchangeDate(y));
        setMinimumBudgetInput('');
        setCurrency(settings.defaultCurrency || 'S/');
        setStatus('borrador');
        setAssignmentsLocked(false);
        setMessageTemplate(settings.defaultMessageTemplate || DEFAULT_WHATSAPP_TEMPLATE);
        setRestrictions({ avoidPreviousYears: 0, avoidReciprocal: false, excludedPairs: [] });
        setSelectedIds([]);
        setSnapshots({});
        setAssignments([]);
        setStage(AppStage.SETUP);
        setCurrentRevealIndex(0);
        setResultsTab('whatsapp');
        onDirtyChange(false);
      }
      return;
    }

    const key = `${loadedExchange.exchange.id}_${loadedExchange.assignments.length}_${loadedExchange.exchange.minimumBudget}_${loadedExchange.exchange.currency}_${loadedExchange.exchange.exchangeDate}`;
    if (hydratedExchangeKeyRef.current === key) return;
    hydratedExchangeKeyRef.current = key;

    const ex = loadedExchange.exchange;
    setExchangeId(ex.id);
    setYear(ex.year);
    setTitle(ex.title);
    setTitleCustomized(ex.title !== `Intercambio de regalos ${ex.year}`);
    setExchangeDate(ex.exchangeDate);
    setMinimumBudgetInput(ex.minimumBudget > 0 ? String(ex.minimumBudget) : '');
    setCurrency(ex.currency);
    setStatus(ex.status);
    setAssignmentsLocked(ex.assignmentsLocked);
    const resolvedTemplate =
      ex.messageTemplate || settings.defaultMessageTemplate || DEFAULT_WHATSAPP_TEMPLATE;
    setMessageTemplate(resolvedTemplate);
    setRestrictions(
      ex.restrictions || { avoidPreviousYears: 0, avoidReciprocal: false, excludedPairs: [] }
    );

    const snapMap: Record<string, ExchangeParticipantSnapshot> = {};
    const ids: string[] = [];
    loadedExchange.participants.forEach((p) => {
      snapMap[p.id] = p;
      ids.push(p.id);
    });
    setSnapshots(snapMap);
    setSelectedIds(ids);

    const syncedOnLoad =
      loadedExchange.assignments.length > 0 && ex.minimumBudget > 0
        ? syncAssignmentsWithExchangeConfig({
            assignments: loadedExchange.assignments,
            participants: loadedExchange.participants,
            year: ex.year,
            exchangeDate: ex.exchangeDate,
            minimumBudget: ex.minimumBudget,
            currency: ex.currency,
            messageTemplate: resolvedTemplate,
          })
        : { assignments: loadedExchange.assignments, changed: false };

    assignmentsRef.current = syncedOnLoad.assignments;
    setAssignments(syncedOnLoad.assignments);
    setCurrentRevealIndex(0);

    // If Firestore had stale message text from an earlier budget/date edit, sync atomically
    if (syncedOnLoad.changed && ex.status !== 'finalizado') {
      const changedItems = syncedOnLoad.assignments.filter((syncedItem, idx) => {
        const orig = loadedExchange.assignments[idx];
        return (
          orig &&
          (orig.whatsappMessage !== syncedItem.whatsappMessage ||
            orig.giverName !== syncedItem.giverName ||
            orig.giverPhone !== syncedItem.giverPhone)
        );
      });
      if (changedItems.length > 0) {
        void syncExchangeAssignmentMessages({
          exchangeId: ex.id,
          assignments: changedItems.map((item) => ({
            id: item.id,
            giverName: item.giverName,
            giverPhone: item.giverPhone,
            whatsappMessage: item.whatsappMessage,
            isCustomMessage: item.isCustomMessage,
          })),
        }).catch((err) => {
          console.error('Error syncing outdated assignment messages:', err);
        });
      }
    }

    if (loadedExchange.assignments.length > 0 && ex.status !== 'borrador') {
      setStage(AppStage.REVEAL);
      setResultsTab(initialOpenWhatsApp || ex.status !== 'generado' ? 'whatsapp' : 'cards');
    } else {
      setStage(AppStage.SETUP);
    }
    onDirtyChange(false);
  }, [loadedExchange, initialOpenWhatsApp, settings.defaultCurrency, settings.defaultMessageTemplate, onDirtyChange]);

  // Load historical assignments for lookup & restriction feedback
  useEffect(() => {
    let cancelled = false;
    getHistoricalBlockedEdges(allExchanges, year, restrictions.avoidPreviousYears, exchangeId)
      .then((res) => {
        if (!cancelled) {
          setHistoricalLookup(res.historyByGiver);
        }
      })
      .catch((err) => {
        console.error('Error loading history lookup:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [allExchanges, year, restrictions.avoidPreviousYears, exchangeId]);

  const activeDirectory = useMemo(
    () =>
      directoryParticipants
        .filter((p) => p.active)
        .sort((a, b) => a.firstName.localeCompare(b.firstName, 'es')),
    [directoryParticipants]
  );

  const groupFilteredDirectory = useMemo(() => {
    return activeDirectory.filter((p) => {
      const pGroups = getParticipantGroupIds(p);
      if (selectedGroupFilter === 'unassigned') return pGroups.length === 0;
      if (selectedGroupFilter !== 'all') return pGroups.includes(selectedGroupFilter);
      return true;
    });
  }, [activeDirectory, selectedGroupFilter]);

  const filteredDirectory = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return groupFilteredDirectory
      .filter((p) => {
        if (directoryFilter === 'selected' && !selectedIds.includes(p.id)) return false;
        if (directoryFilter === 'unselected' && selectedIds.includes(p.id)) return false;
        if (!q) return true;
        const full = `${p.firstName} ${p.lastName}`.toLowerCase();
        return (
          full.includes(q) ||
          p.phoneNumber.toLowerCase().includes(q) ||
          formatDisplayPhone(p.phoneNumber, p.countryCode).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const valA = (directorySort === 'lastName' ? a.lastName || a.firstName : a.firstName).toLowerCase();
        const valB = (directorySort === 'lastName' ? b.lastName || b.firstName : b.firstName).toLowerCase();
        return valA.localeCompare(valB, 'es');
      });
  }, [groupFilteredDirectory, directorySearch, directoryFilter, directorySort, selectedIds]);

  useEffect(() => {
    if (!openAssignMenuId && !openSelectMenuId) return;
    const closeMenu = () => {
      setOpenAssignMenuId(null);
      setOpenSelectMenuId(null);
    };
    document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [openAssignMenuId, openSelectMenuId]);

  // Build selected Participant objects compatible with original ParticipantCard & algorithm
  const selectedSnapshotsList: ExchangeParticipantSnapshot[] = useMemo(() => {
    return selectedIds
      .map((id) => {
        if (snapshots[id]) return snapshots[id];
        const dirP = directoryParticipants.find((d) => d.id === id);
        if (!dirP) return null;
        return {
          id: dirP.id,
          firstName: dirP.firstName,
          lastName: dirP.lastName,
          phoneNumber: dirP.phoneNumber,
          countryCode: dirP.countryCode,
          forcedReceiverId: '',
          ownerUid: dirP.ownerUid,
        };
      })
      .filter((x): x is ExchangeParticipantSnapshot => x !== null);
  }, [selectedIds, snapshots, directoryParticipants]);

  const legacyParticipants: Participant[] = useMemo(() => {
    return selectedSnapshotsList.map((p) => ({
      id: p.id,
      name: `${p.firstName} ${p.lastName}`.trim(),
      phoneNumber: getFullE164Digits(p.phoneNumber, p.countryCode),
      forcedReceiverId: p.forcedReceiverId || undefined,
    }));
  }, [selectedSnapshotsList]);

  const markDirty = () => {
    onDirtyChange(true);
  };

  const parseBudgetValue = (raw: string): number => {
    const val = Number(raw.trim().replace(',', '.'));
    return Number.isFinite(val) ? val : 0;
  };

  // Keep non-custom WhatsApp messages synchronized whenever budget, currency, date, year, or participants change
  useEffect(() => {
    if (status === 'finalizado' || assignmentsRef.current.length === 0) return;
    const parsedBudget = parseBudgetValue(minimumBudgetInput);
    if (!minimumBudgetInput.trim() || parsedBudget <= 0) return;
    if (!isDateInYear(exchangeDate, year)) return;
    if (!messageTemplate.includes('[PRESUPUESTO]')) return;

    const synced = syncAssignmentsWithExchangeConfig({
      assignments: assignmentsRef.current,
      participants: selectedSnapshotsList,
      year,
      exchangeDate,
      minimumBudget: parsedBudget,
      currency,
      messageTemplate,
    });

    if (synced.changed) {
      const prevList = assignmentsRef.current;
      assignmentsRef.current = synced.assignments;
      setAssignments(synced.assignments);

      // If exchange is already saved/locked in Firestore, immediately sync repaired non-custom messages
      if (status !== 'borrador') {
        const changedItems = synced.assignments.filter((item, idx) => {
          const prev = prevList[idx];
          return (
            !item.isCustomMessage &&
            (!prev || prev.whatsappMessage !== item.whatsappMessage)
          );
        });
        if (changedItems.length > 0) {
          void syncExchangeAssignmentMessages({
            exchangeId,
            assignments: changedItems.map((item) => ({
              id: item.id,
              giverName: item.giverName,
              giverPhone: item.giverPhone,
              whatsappMessage: item.whatsappMessage,
              isCustomMessage: item.isCustomMessage,
            })),
          }).catch(() => {
            // fallback handled by banner / explicit save
          });
        }
      }
    }
  }, [
    year,
    exchangeDate,
    minimumBudgetInput,
    currency,
    messageTemplate,
    selectedSnapshotsList,
    assignmentsLocked,
    assignments.length,
    status,
    exchangeId,
  ]);

  // Auto-save draft safely when editing an existing draft (or after valid budget)
  useEffect(() => {
    if (status !== 'borrador' || selectedSnapshotsList.length === 0) return;
    const parsedBudget = Number(minimumBudgetInput.trim().replace(',', '.'));
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) return;
    if (!isDateInYear(exchangeDate, year)) return;

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = window.setTimeout(() => {
      persistExchangeToFirebase('borrador', assignmentsRef.current, false, true).catch(() => {
        // silent auto-save fallback; manual save still works
      });
    }, 3500);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, title, exchangeDate, minimumBudgetInput, currency, selectedIds, snapshots, restrictions, messageTemplate]);

  const handleYearChange = (newYearVal: string) => {
    const parsed = Number(newYearVal);
    if (!Number.isFinite(parsed)) return;
    const prevYear = year;
    setYear(parsed);
    if (!titleCustomized || title === `Intercambio de regalos ${prevYear}`) {
      setTitle(`Intercambio de regalos ${parsed}`);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(exchangeDate)) {
      const monthDay = exchangeDate.slice(4);
      setExchangeDate(`${parsed}${monthDay}`);
    } else {
      setExchangeDate(getDefaultExchangeDate(parsed));
    }
    markDirty();
  };

  const toggleSelectParticipant = (dirP: DirectoryParticipant) => {
    if (assignmentsLocked) {
      onAlert('Las asignaciones están bloqueadas. Desbloquea el intercambio para cambiar participantes.');
      return;
    }
    setSelectedIds((prev) => {
      if (prev.includes(dirP.id)) {
        return prev.filter((id) => id !== dirP.id);
      }
      setSnapshots((s) => ({
        ...s,
        [dirP.id]: s[dirP.id] || {
          id: dirP.id,
          firstName: dirP.firstName,
          lastName: dirP.lastName,
          phoneNumber: dirP.phoneNumber,
          countryCode: dirP.countryCode,
          forcedReceiverId: '',
          ownerUid: dirP.ownerUid,
        },
      }));
      return [...prev, dirP.id];
    });
    markDirty();
  };

  const handleSelectGroupForMix = (nextGroup: 'all' | 'unassigned' | string) => {
    setSelectedGroupFilter(nextGroup);
    if (assignmentsLocked) return;

    if (nextGroup === 'all') return;

    const matching = activeDirectory.filter((d) => {
      const dGroups = getParticipantGroupIds(d);
      return nextGroup === 'unassigned'
        ? dGroups.length === 0
        : dGroups.includes(nextGroup);
    });
    const newSnapMap = { ...snapshots };
    const ids = matching.map((d) => {
      if (!newSnapMap[d.id]) {
        newSnapMap[d.id] = {
          id: d.id,
          firstName: d.firstName,
          lastName: d.lastName,
          phoneNumber: d.phoneNumber,
          countryCode: d.countryCode,
          forcedReceiverId: '',
          ownerUid: d.ownerUid,
        };
      }
      return d.id;
    });
    setSnapshots(newSnapMap);
    setSelectedIds(ids);
    markDirty();

    if (!titleCustomized) {
      const grp = groups.find((g) => g.id === nextGroup);
      if (grp) {
        setTitle(`Intercambio ${grp.name} ${year}`);
      }
    }
  };

  const handleSelectAll = () => {
    if (assignmentsLocked) return;
    const newSnapMap = { ...snapshots };
    const ids = groupFilteredDirectory.map((d) => {
      if (!newSnapMap[d.id]) {
        newSnapMap[d.id] = {
          id: d.id,
          firstName: d.firstName,
          lastName: d.lastName,
          phoneNumber: d.phoneNumber,
          countryCode: d.countryCode,
          forcedReceiverId: '',
          ownerUid: d.ownerUid,
        };
      }
      return d.id;
    });
    setSnapshots(newSnapMap);
    setSelectedIds(ids);
    markDirty();
  };

  const handleDeselectAll = () => {
    if (assignmentsLocked) return;
    setSelectedIds([]);
    markDirty();
  };

  const handleUpdateLegacyParticipant = (
    id: string,
    field: keyof Participant,
    value: string
  ) => {
    if (assignmentsLocked) {
      onAlert('El intercambio está confirmado y bloqueado. Desbloquéalo para modificar datos o parejas.');
      return;
    }
    setSnapshots((prev) => {
      const current = prev[id];
      if (!current) return prev;
      if (field === 'name') {
        const parts = value.trim().split(/\s+/);
        return {
          ...prev,
          [id]: {
            ...current,
            firstName: parts[0] || value,
            lastName: parts.slice(1).join(' '),
          },
        };
      }
      if (field === 'phoneNumber') {
        const norm = normalizePhoneInput(value, current.countryCode || '+51');
        return {
          ...prev,
          [id]: {
            ...current,
            countryCode: norm.countryCode,
            phoneNumber: norm.phoneNumber,
          },
        };
      }
      if (field === 'forcedReceiverId') {
        return {
          ...prev,
          [id]: {
            ...current,
            forcedReceiverId: value,
          },
        };
      }
      return prev;
    });
    markDirty();
  };

  const handleRemoveSelected = (id: string) => {
    if (assignmentsLocked) {
      onAlert('El intercambio está bloqueado. Desbloquéalo para quitar participantes.');
      return;
    }
    if (selectedIds.length <= 2) {
      onAlert('Necesitas al menos 2 participantes para realizar el sorteo.');
      return;
    }
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    markDirty();
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickFirstName.trim()) {
      onAlert('El nombre es obligatorio.');
      return;
    }
    const norm = normalizePhoneInput(quickPhone, quickCountryCode);
    const explicitCodeInPhone = /^\s*(?:\+|\(\s*\+|00)/.test(quickPhone);
    const finalCode = normalizeCountryCode(
      explicitCodeInPhone ? norm.countryCode : quickCountryCode || norm.countryCode
    );
    if (norm.phoneNumber && !isValidPhoneNumber(norm.phoneNumber, finalCode)) {
      onAlert(
        finalCode === '+51'
          ? 'Para Perú (+51), ingresa un celular válido de 9 dígitos que empiece con 9.'
          : 'El número de celular debe tener entre 7 y 15 dígitos.'
      );
      return;
    }

    setBusy(true);
    try {
      const created = await createDirectoryParticipant({
        firstName: quickFirstName.trim(),
        lastName: quickLastName.trim(),
        countryCode: finalCode,
        phoneNumber: norm.phoneNumber,
        active: true,
        notes: '',
      });
      setSnapshots((prev) => ({
        ...prev,
        [created.id]: {
          id: created.id,
          firstName: created.firstName,
          lastName: created.lastName,
          phoneNumber: created.phoneNumber,
          countryCode: created.countryCode,
          forcedReceiverId: '',
          ownerUid: created.ownerUid,
        },
      }));
      setSelectedIds((prev) => [...prev, created.id]);
      setIsQuickAddOpen(false);
      setQuickFirstName('');
      setQuickLastName('');
      setQuickPhone('');
      markDirty();
      onNotifySaved('Participante agregado al directorio y seleccionado para el intercambio.');
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al agregar participante.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInlinePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPhoneSnapshot) return;
    const norm = normalizePhoneInput(editPhoneValue, editPhoneCountry);
    const explicitCodeInPhone = /^\s*(?:\+|\(\s*\+|00)/.test(editPhoneValue);
    const finalCode = normalizeCountryCode(
      explicitCodeInPhone ? norm.countryCode : editPhoneCountry || norm.countryCode
    );
    if (!norm.phoneNumber || !isValidPhoneNumber(norm.phoneNumber, finalCode)) {
      onAlert(
        finalCode === '+51'
          ? 'Para Perú (+51), ingresa un celular válido de 9 dígitos que empiece con 9.'
          : 'El número de celular debe tener entre 7 y 15 dígitos.'
      );
      return;
    }

    setBusy(true);
    try {
      // Update directory if participant exists there
      if (directoryParticipants.some((d) => d.id === editingPhoneSnapshot.id)) {
        await updateDirectoryParticipant(editingPhoneSnapshot.id, {
          countryCode: finalCode,
          phoneNumber: norm.phoneNumber,
        });
      }
      setSnapshots((prev) => ({
        ...prev,
        [editingPhoneSnapshot.id]: {
          ...prev[editingPhoneSnapshot.id],
          countryCode: finalCode,
          phoneNumber: norm.phoneNumber,
        },
      }));
      // Also update assignment phone if already generated
      setAssignments((prev) =>
        prev.map((a) =>
          a.giverId === editingPhoneSnapshot.id
            ? {
                ...a,
                giverPhone: formatDisplayPhone(norm.phoneNumber, finalCode),
              }
            : a
        )
      );
      setEditingPhoneSnapshot(null);
      markDirty();
      onNotifySaved('Celular actualizado.');
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al actualizar el celular.');
    } finally {
      setBusy(false);
    }
  };

  const saveImportedEntries = async (entries: ParsedContactEntry[], fromExcel = false) => {
    const valid = entries.filter((e) => e.firstName.trim() !== '');
    if (valid.length === 0) {
      onAlert('No se encontraron participantes válidos.');
      return;
    }

    setBusy(true);
    try {
      const addedIds: string[] = [];
      const newSnaps: Record<string, ExchangeParticipantSnapshot> = {};
      for (const entry of valid) {
        const created = await createDirectoryParticipant({
          firstName: entry.firstName.trim(),
          lastName: entry.lastName.trim(),
          countryCode: normalizeCountryCode(entry.countryCode || settings.defaultCountryCode || '+51'),
          phoneNumber: entry.phoneNumber.replace(/\D/g, ''),
          active: true,
          notes: entry.notes || '',
        });
        addedIds.push(created.id);
        newSnaps[created.id] = {
          id: created.id,
          firstName: created.firstName,
          lastName: created.lastName,
          phoneNumber: created.phoneNumber,
          countryCode: created.countryCode,
          forcedReceiverId: '',
          ownerUid: created.ownerUid,
        };
      }
      if (addedIds.length > 0) {
        setSnapshots((prev) => ({ ...prev, ...newSnaps }));
        setSelectedIds((prev) => Array.from(new Set([...prev, ...addedIds])));
        markDirty();
        if (fromExcel) {
          onAlert(`¡Éxito! Se cargaron ${addedIds.length} participantes.`, 'Carga Completa');
        } else {
          onNotifySaved(`Se agregaron ${addedIds.length} participantes.`);
        }
      }
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al importar lista.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportEntriesWithPrefixCheck = async (entries: ParsedContactEntry[], fromExcel = false) => {
    const valid = entries.filter((e) => e.firstName.trim() !== '');
    if (valid.length === 0) {
      onAlert('No se encontraron participantes válidos.');
      return;
    }

    const candidates: IndexedPrefixCandidate[] = valid
      .map((entry, originalIndex) => ({ originalIndex, entry }))
      .filter((item) => item.entry.needsPrefixConfirmation);

    if (candidates.length > 0) {
      setPendingImportEntries(valid);
      setImportPrefixCandidates(candidates);
      return;
    }

    await saveImportedEntries(valid, fromExcel);
  };

  const handleConfirmImportPrefixes = async (
    resolved: Array<{ originalIndex: number; countryCode: string; phoneNumber: string }>
  ) => {
    if (!pendingImportEntries) return;
    const byIndex = new Map(resolved.map((r) => [r.originalIndex, r]));
    const updated = pendingImportEntries.map((entry, idx) => {
      const match = byIndex.get(idx);
      if (!match) return entry;
      return {
        ...entry,
        countryCode: match.countryCode,
        phoneNumber: match.phoneNumber,
        needsPrefixConfirmation: false,
      };
    });
    setPendingImportEntries(null);
    setImportPrefixCandidates(null);
    await saveImportedEntries(updated, false);
  };

  // Preserve original Paste & Excel import directly inside Exchange Builder
  const handlePasteImport = async () => {
    if (!pasteContent.trim()) return;
    const parsed = parsePastedContacts(pasteContent, settings.defaultCountryCode || '+51');
    setIsPasteModalOpen(false);
    setPasteContent('');
    await handleImportEntriesWithPrefixCheck(parsed, false);
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await file.arrayBuffer();
      const { read, utils } = await import('xlsx');
      const workbook = read(data);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];
      const parsed = parseSpreadsheetRows(rows, settings.defaultCountryCode || '+51');
      await handleImportEntriesWithPrefixCheck(parsed, true);
    } catch (err) {
      console.error(err);
      onAlert('Error al leer el archivo Excel.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const validateExchangeConfig = (): number | null => {
    if (!year || year < 2000 || year > 2100) {
      onAlert('Ingresa un año válido entre 2000 y 2100.');
      return null;
    }
    if (!title.trim()) {
      onAlert('El nombre del intercambio es obligatorio.');
      return null;
    }
    if (!exchangeDate || !/^\d{4}-\d{2}-\d{2}$/.test(exchangeDate)) {
      onAlert('Selecciona la fecha del intercambio.');
      return null;
    }
    if (!isDateInYear(exchangeDate, year)) {
      onAlert(`La fecha del intercambio (${exchangeDate}) debe corresponder al año ${year}.`);
      return null;
    }
    const budgetNum = parseBudgetValue(minimumBudgetInput);
    if (!minimumBudgetInput.trim() || budgetNum <= 0) {
      onAlert('Ingresa un presupuesto mínimo por regalo mayor a cero.');
      return null;
    }
    return budgetNum;
  };

  const buildAssignmentsFromMatches = (
    matches: Match[],
    budgetNum: number,
    locked: boolean,
    previousAssignments: ExchangeAssignment[]
  ): ExchangeAssignment[] => {
    const prevByGiver = new Map(previousAssignments.map((a) => [a.giverId, a]));

    return matches.map((m) => {
      const giver = selectedSnapshotsList.find((p) => p.id === m.gifterId);
      const receiver = selectedSnapshotsList.find((p) => p.id === m.receiverId);
      const giverFull = giver ? `${giver.firstName} ${giver.lastName}`.trim() : 'Participante';
      const receiverFull = receiver ? `${receiver.firstName} ${receiver.lastName}`.trim() : 'Asignado';
      const giverPhoneDisplay = giver ? formatDisplayPhone(giver.phoneNumber, giver.countryCode) : '';
      const isManual = Boolean(giver?.forcedReceiverId && giver.forcedReceiverId === m.receiverId);

      const prev = prevByGiver.get(m.gifterId);
      const receiverChanged = Boolean(prev && prev.receiverId !== m.receiverId);
      const wasCommunicated = Boolean(
        prev && (prev.communicationStatus === 'abierto' || prev.communicationStatus === 'confirmado')
      );

      const autoMsg = buildWhatsAppMessage(messageTemplate, {
        year,
        participantFirstName: giver?.firstName || giverFull,
        assignedFullName: receiverFull,
        exchangeDate,
        minimumBudget: budgetNum,
        currency,
        participantPhone: giverPhoneDisplay,
      });

      return {
        id: prev?.id || generateSafeId('asg'),
        giverId: m.gifterId,
        giverName: giverFull,
        giverPhone: giverPhoneDisplay,
        receiverId: m.receiverId,
        receiverName: receiverFull,
        assignmentType: isManual ? 'manual' : 'automatico',
        isLocked: locked,
        whatsappMessage:
          prev && prev.isCustomMessage && !receiverChanged ? prev.whatsappMessage : autoMsg,
        isCustomMessage: Boolean(prev && prev.isCustomMessage && !receiverChanged),
        communicationStatus:
          receiverChanged && wasCommunicated
            ? 'pendiente'
            : prev && !receiverChanged
            ? prev.communicationStatus
            : 'pendiente',
        whatsappOpenedAt:
          receiverChanged && wasCommunicated ? null : prev?.whatsappOpenedAt ?? null,
        sentConfirmedAt:
          receiverChanged && wasCommunicated ? null : prev?.sentConfirmedAt ?? null,
        needsUpdateWarning: Boolean(receiverChanged && wasCommunicated),
        ownerUid: giver?.ownerUid || '',
      };
    });
  };

  // Run draw (preserving original logic & confirmation if replacing existing draw)
  const runPerformMatching = async () => {
    const budgetNum = validateExchangeConfig();
    if (budgetNum === null) return;

    if (selectedSnapshotsList.length < 2) {
      onAlert('Selecciona al menos 2 participantes para realizar el sorteo.');
      return;
    }

    if (assignmentsLocked) {
      onAlert('El intercambio está confirmado y bloqueado. Desbloquéalo antes de generar un nuevo sorteo.');
      return;
    }

    setStage(AppStage.PROCESSING);

    try {
      const { blockedEdges } = await getHistoricalBlockedEdges(
        allExchanges,
        year,
        restrictions.avoidPreviousYears,
        exchangeId
      );

      const result = generateSecretSantaMatches({
        participants: legacyParticipants,
        restrictions,
        historicalBlockedEdges: blockedEdges,
      });

      if (!result.success) {
        onAlert(result.error || 'No se pudo generar el sorteo.');
        setStage(AppStage.SETUP);
        return;
      }

      const generatedAssignments = buildAssignmentsFromMatches(
        result.matches,
        budgetNum,
        false,
        assignments
      );

      const nextStatus = status === 'borrador' ? 'generado' : status;
      assignmentsRef.current = generatedAssignments;
      setAssignments(generatedAssignments);
      setStatus(nextStatus);
      setCurrentRevealIndex(0);
      setResultsTab('cards');
      setStage(AppStage.REVEAL);
      markDirty();
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al generar el sorteo.');
      setStage(AppStage.SETUP);
    }
  };

  const handleGenerateDrawClick = () => {
    if (assignments.length > 0) {
      const communicatedCount = assignments.filter(
        (a) => a.communicationStatus === 'abierto' || a.communicationStatus === 'confirmado'
      ).length;
      const warnMsg =
        communicatedCount > 0
          ? `Ya se han comunicado ${communicatedCount} asignaciones por WhatsApp. Si vuelves a sortear, las personas afectadas serán marcadas como pendientes de actualización. ¿Deseas reemplazar el sorteo existente?`
          : 'Ya existe un sorteo generado para este intercambio. ¿Deseas reemplazarlo por uno nuevo?';
      onConfirm('¿Reemplazar sorteo existente?', warnMsg, () => {
        runPerformMatching();
      });
      return;
    }
    runPerformMatching();
  };

  const persistExchangeToFirebase = async (
    targetStatus: ExchangeRecord['status'],
    assignmentsToSave: ExchangeAssignment[],
    locked: boolean,
    silent = false
  ): Promise<boolean> => {
    const budgetNum = validateExchangeConfig();
    if (budgetNum === null) return false;

    if (selectedSnapshotsList.length < 2 && targetStatus !== 'borrador') {
      onAlert('Selecciona al menos 2 participantes antes de guardar.');
      return false;
    }

    if (targetStatus !== 'borrador' && assignmentsToSave.length === 0) {
      onAlert('Primero genera el sorteo antes de confirmar o guardar resultados.');
      return false;
    }

    const syncedToSave = syncAssignmentsWithExchangeConfig({
      assignments: assignmentsToSave,
      participants: selectedSnapshotsList,
      year,
      exchangeDate,
      minimumBudget: budgetNum,
      currency,
      messageTemplate,
      lockedOverride: locked,
    }).assignments;

    if (!silent) setBusy(true);
    onSavingChange(true);
    try {
      const savedId = await saveExchangeWithDetails({
        exchange: {
          id: exchangeId,
          year,
          title: title.trim(),
          exchangeDate,
          minimumBudget: budgetNum,
          currency,
          status: targetStatus,
          restrictions,
          messageTemplate,
          participantCount: selectedSnapshotsList.length,
          manualCount: syncedToSave.filter((a) => a.assignmentType === 'manual').length,
          autoCount: syncedToSave.filter((a) => a.assignmentType === 'automatico').length,
          confirmedCount: syncedToSave.filter((a) => a.communicationStatus === 'confirmado').length,
          assignmentsLocked: locked,
        },
        participants: selectedSnapshotsList.map((p) => ({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          phoneNumber: p.phoneNumber,
          countryCode: p.countryCode,
          forcedReceiverId: p.forcedReceiverId || '',
        })),
        assignments: syncedToSave,
        markConfirmedNow: targetStatus === 'confirmado',
      });

      assignmentsRef.current = syncedToSave;
      statusRef.current = targetStatus;
      setExchangeId(savedId);
      setStatus(targetStatus);
      setAssignmentsLocked(locked);
      setAssignments(syncedToSave);
      onDirtyChange(false);

      onCurrentExchangeChange({
        id: savedId,
        year,
        title: title.trim(),
        exchangeDate,
        minimumBudget: budgetNum,
        currency,
        status: targetStatus,
        restrictions,
        messageTemplate,
        participantCount: selectedSnapshotsList.length,
        manualCount: syncedToSave.filter((a) => a.assignmentType === 'manual').length,
        autoCount: syncedToSave.filter((a) => a.assignmentType === 'automatico').length,
        confirmedCount: syncedToSave.filter((a) => a.communicationStatus === 'confirmado').length,
        assignmentsLocked: locked,
        ownerUid: '',
        createdBy: '',
      });

      if (!silent) {
        onNotifySaved(
          targetStatus === 'confirmado'
            ? 'Intercambio confirmado, bloqueado y guardado en Firebase.'
            : 'Intercambio guardado correctamente en Firebase.'
        );
      }
      return true;
    } catch (err) {
      if (!silent) {
        onAlert(err instanceof Error ? err.message : 'Error al guardar en Firebase.');
      }
      return false;
    } finally {
      if (!silent) setBusy(false);
      onSavingChange(false);
    }
  };

  const confirmExchangeAndSave = async (): Promise<boolean> => {
    const budgetNum = validateExchangeConfig();
    if (budgetNum === null) return false;
    if (assignmentsRef.current.length === 0) {
      onAlert('Genera el sorteo antes de confirmar el intercambio.');
      return false;
    }

    const updatedAssignments = syncAssignmentsWithExchangeConfig({
      assignments: assignmentsRef.current,
      participants: selectedSnapshotsList,
      year,
      exchangeDate,
      minimumBudget: budgetNum,
      currency,
      messageTemplate,
      lockedOverride: true,
    }).assignments;

    return persistExchangeToFirebase('confirmado', updatedAssignments, true);
  };

  const handleConfirmExchange = () => {
    const budgetNum = validateExchangeConfig();
    if (budgetNum === null) return;
    if (assignments.length === 0) {
      onAlert('Genera el sorteo antes de confirmar el intercambio.');
      return;
    }

    onConfirm(
      '¿Confirmar intercambio?',
      'Al confirmar, se bloquearán las asignaciones para evitar cambios accidentales, se guardará en Firebase y se habilitarán los mensajes oficiales de WhatsApp.',
      async () => {
        const ok = await confirmExchangeAndSave();
        if (ok) {
          setResultsTab('whatsapp');
        }
      }
    );
  };

  const handleToggleLock = () => {
    if (assignmentsLocked) {
      const hasComm = assignments.some(
        (a) => a.communicationStatus === 'abierto' || a.communicationStatus === 'confirmado'
      );
      onConfirm(
        '¿Desbloquear asignaciones?',
        hasComm
          ? 'ADVERTENCIA: Ya existen mensajes abiertos o confirmados por WhatsApp. Si modificas las parejas después de desbloquear, deberás reenviar las asignaciones a las personas afectadas.'
          : 'Desbloquear las asignaciones te permitirá modificar parejas manualmente o volver a sortear.',
        async () => {
          setBusy(true);
          try {
            await setExchangeAssignmentsLock(
              exchangeId,
              assignments.map((a) => a.id),
              false
            );
            setAssignmentsLocked(false);
            setAssignments((prev) => prev.map((a) => ({ ...a, isLocked: false })));
            onNotifySaved('Asignaciones desbloqueadas por el administrador.');
          } catch (err) {
            onAlert(err instanceof Error ? err.message : 'Error al desbloquear.');
          } finally {
            setBusy(false);
          }
        }
      );
    } else {
      onConfirm(
        '¿Bloquear asignaciones?',
        'Se guardará la configuración actual y se bloquearán todas las parejas para proteger el intercambio contra cambios accidentales.',
        async () => {
          await persistExchangeToFirebase(status, assignmentsRef.current, true);
        }
      );
    }
  };

  // Manual swap between two assignments when unlocked
  const handleManualOverrideReceiver = (giverId: string, newReceiverId: string) => {
    if (assignmentsLocked) {
      onAlert('Desbloquea el intercambio para modificar una pareja.');
      return;
    }
    if (giverId === newReceiverId) {
      onAlert('Un participante no puede regalarse a sí mismo.');
      return;
    }
    const targetReceiver = selectedSnapshotsList.find((p) => p.id === newReceiverId);
    if (!targetReceiver) return;

    const currentAssign = assignments.find((a) => a.giverId === giverId);
    const otherAssign = assignments.find((a) => a.receiverId === newReceiverId && a.giverId !== giverId);
    if (!currentAssign || !otherAssign) return;

    // Swap receivers to preserve bijection (every giver gives 1, every receiver receives 1)
    if (otherAssign.giverId === currentAssign.receiverId) {
      // Valid swap check: ensures otherAssign doesn't self-gift
    }
    if (otherAssign.giverId === currentAssign.receiverId) {
      onAlert('Ese intercambio directo haría que el otro participante se regale a sí mismo. Elige otra persona.');
      return;
    }

    const doSwap = () => {
      const budgetNum = Number(minimumBudgetInput.trim().replace(',', '.')) || 1;
      setAssignments((prev) => {
        const updated = prev.map((a) => {
          if (a.giverId === giverId) {
            const newRecName = `${targetReceiver.firstName} ${targetReceiver.lastName}`.trim();
            const giverSnap = selectedSnapshotsList.find((p) => p.id === a.giverId);
            const wasComm = a.communicationStatus !== 'pendiente';
            return {
              ...a,
              receiverId: newReceiverId,
              receiverName: newRecName,
              assignmentType: 'manual',
              communicationStatus: wasComm ? 'pendiente' : a.communicationStatus,
              needsUpdateWarning: wasComm,
              isCustomMessage: false,
              whatsappMessage: buildWhatsAppMessage(messageTemplate, {
                year,
                participantFirstName: giverSnap?.firstName || a.giverName,
                assignedFullName: newRecName,
                exchangeDate,
                minimumBudget: budgetNum,
                currency,
                participantPhone: a.giverPhone,
              }),
            };
          }
          if (a.giverId === otherAssign.giverId) {
            const swappedSnap = selectedSnapshotsList.find((p) => p.id === currentAssign.receiverId);
            const swappedName = swappedSnap
              ? `${swappedSnap.firstName} ${swappedSnap.lastName}`.trim()
              : currentAssign.receiverName;
            const giverSnap = selectedSnapshotsList.find((p) => p.id === a.giverId);
            const wasComm = a.communicationStatus !== 'pendiente';
            return {
              ...a,
              receiverId: currentAssign.receiverId,
              receiverName: swappedName,
              communicationStatus: wasComm ? 'pendiente' : a.communicationStatus,
              needsUpdateWarning: wasComm,
              isCustomMessage: false,
              whatsappMessage: buildWhatsAppMessage(messageTemplate, {
                year,
                participantFirstName: giverSnap?.firstName || a.giverName,
                assignedFullName: swappedName,
                exchangeDate,
                minimumBudget: budgetNum,
                currency,
                participantPhone: a.giverPhone,
              }),
            };
          }
          return a;
        });
        assignmentsRef.current = updated;
        return updated;
      });
      markDirty();
    };

    const affectedCommunicated = [currentAssign, otherAssign].filter(
      (a) => a.communicationStatus === 'abierto' || a.communicationStatus === 'confirmado'
    );
    if (affectedCommunicated.length > 0) {
      const names = affectedCommunicated.map((a) => a.giverName).join(' y ');
      onConfirm(
        'Advertencia: Pareja ya comunicada',
        `${names} ya tenían un envío abierto o confirmado por WhatsApp. Si realizas este cambio, se marcarán como pendientes de actualización para reenviarles el nuevo mensaje. ¿Continuar?`,
        doSwap
      );
      return;
    }

    doSwap();
  };

  // WhatsApp Helpers & Actions
  const getPhoneForAssignment = (assignment: ExchangeAssignment) => {
    const giverSnap = selectedSnapshotsList.find((p) => p.id === assignment.giverId);
    return {
      phoneNumber: giverSnap?.phoneNumber || '',
      countryCode: giverSnap?.countryCode || '+51',
    };
  };

  const getAssignmentDataErrors = (assignment: ExchangeAssignment): string[] => {
    const { phoneNumber, countryCode } = getPhoneForAssignment(assignment);
    const budgetNum = parseBudgetValue(minimumBudgetInput);
    return validateAssignmentForWhatsApp(
      { year, exchangeDate, minimumBudget: budgetNum, status: 'confirmado', assignmentsLocked },
      assignment,
      phoneNumber,
      countryCode
    );
  };

  const resolveFreshMessage = (assignment: ExchangeAssignment): string => {
    const budgetNum = parseBudgetValue(minimumBudgetInput);
    if (
      assignment.isCustomMessage ||
      budgetNum <= 0 ||
      !isDateInYear(exchangeDate, year) ||
      !messageTemplate.includes('[PRESUPUESTO]')
    ) {
      return assignment.whatsappMessage;
    }
    const giver = selectedSnapshotsList.find((p) => p.id === assignment.giverId);
    const giverPhoneDisplay = giver
      ? formatDisplayPhone(giver.phoneNumber, giver.countryCode)
      : assignment.giverPhone;
    return buildWhatsAppMessage(messageTemplate, {
      year,
      participantFirstName: giver?.firstName || assignment.giverName,
      assignedFullName: assignment.receiverName,
      exchangeDate,
      minimumBudget: budgetNum,
      currency,
      participantPhone: giverPhoneDisplay,
    });
  };

  const handleForceSyncAllMessages = async () => {
    const budgetNum = validateExchangeConfig();
    if (budgetNum === null) return;
    const effectiveTemplate = messageTemplate.includes('[PRESUPUESTO]')
      ? messageTemplate
      : DEFAULT_WHATSAPP_TEMPLATE;
    if (effectiveTemplate !== messageTemplate) {
      setMessageTemplate(effectiveTemplate);
    }

    const updated = assignmentsRef.current.map((a) => {
      const giver = selectedSnapshotsList.find((p) => p.id === a.giverId);
      const giverFull = giver ? `${giver.firstName} ${giver.lastName}`.trim() : a.giverName;
      const giverPhoneDisplay = giver
        ? formatDisplayPhone(giver.phoneNumber, giver.countryCode)
        : a.giverPhone;
      return {
        ...a,
        giverName: giverFull,
        giverPhone: giverPhoneDisplay,
        isCustomMessage: false,
        whatsappMessage: buildWhatsAppMessage(effectiveTemplate, {
          year,
          participantFirstName: giver?.firstName || a.giverName,
          assignedFullName: a.receiverName,
          exchangeDate,
          minimumBudget: budgetNum,
          currency,
          participantPhone: giverPhoneDisplay,
        }),
      };
    });

    assignmentsRef.current = updated;
    setAssignments(updated);

    if (status !== 'borrador') {
      setBusy(true);
      try {
        if (!assignmentsLocked) {
          await persistExchangeToFirebase(status, updated, false, true);
        } else {
          await syncExchangeAssignmentMessages({
            exchangeId,
            exchangeTemplate: effectiveTemplate !== messageTemplate ? effectiveTemplate : undefined,
            minimumBudget: budgetNum,
            currency,
            assignments: updated.map((item) => ({
              id: item.id,
              giverName: item.giverName,
              giverPhone: item.giverPhone,
              whatsappMessage: item.whatsappMessage,
              isCustomMessage: false,
            })),
          });
        }
        onNotifySaved(
          `Mensajes actualizados con el presupuesto ${formatBudget(budgetNum, currency)}.`
        );
      } catch (err) {
        onAlert(err instanceof Error ? err.message : 'No se pudieron actualizar los mensajes en Firebase.');
      } finally {
        setBusy(false);
      }
    } else {
      markDirty();
      onNotifySaved(
        `Mensajes actualizados con el presupuesto ${formatBudget(budgetNum, currency)}.`
      );
    }
  };

  const recordWhatsAppOpened = async (assignmentId: string) => {
    const currentList = assignmentsRef.current;
    const target = currentList.find((a) => a.id === assignmentId);
    if (!target) return;

    const nextStatus: ExchangeAssignment['communicationStatus'] =
      target.communicationStatus === 'confirmado' ? 'confirmado' : 'abierto';

    const nextList = currentList.map((a) =>
      a.id === assignmentId
        ? {
            ...a,
            communicationStatus: nextStatus,
            whatsappOpenedAt: new Date(),
          }
        : a
    );
    assignmentsRef.current = nextList;
    setAssignments(nextList);

    const confirmedCountTotal = nextList.filter(
      (a) => a.communicationStatus === 'confirmado'
    ).length;
    const currentExStatus = statusRef.current;
    const nextExStatus =
      currentExStatus === 'confirmado' && confirmedCountTotal > 0 ? 'comunicado' : currentExStatus;

    await updateAssignmentCommunication({
      exchangeId,
      assignmentId,
      status: nextStatus,
      markOpenedNow: true,
      confirmedCountTotal,
      exchangeStatus: nextExStatus,
    });
  };

  const confirmAssignmentSentById = async (assignmentId: string, allowToggleBack = false) => {
    const currentList = assignmentsRef.current;
    const target = currentList.find((a) => a.id === assignmentId);
    if (!target) return;

    const nextStatus: ExchangeAssignment['communicationStatus'] =
      allowToggleBack && target.communicationStatus === 'confirmado'
        ? 'abierto'
        : 'confirmado';

    const nextList = currentList.map((a) =>
      a.id === assignmentId
        ? {
            ...a,
            communicationStatus: nextStatus,
            needsUpdateWarning: nextStatus === 'confirmado' ? false : a.needsUpdateWarning,
            sentConfirmedAt: nextStatus === 'confirmado' ? new Date() : a.sentConfirmedAt,
          }
        : a
    );
    assignmentsRef.current = nextList;
    setAssignments(nextList);

    const confirmedCountTotal = nextList.filter(
      (a) => a.communicationStatus === 'confirmado'
    ).length;
    const currentExStatus = statusRef.current;
    const nextExStatus: ExchangeRecord['status'] =
      confirmedCountTotal > 0 && currentExStatus === 'confirmado' ? 'comunicado' : currentExStatus;
    statusRef.current = nextExStatus;
    setStatus(nextExStatus);

    await updateAssignmentCommunication({
      exchangeId,
      assignmentId,
      status: nextStatus,
      markConfirmedNow: nextStatus === 'confirmado',
      needsUpdateWarning: nextStatus === 'confirmado' ? false : target.needsUpdateWarning,
      confirmedCountTotal,
      exchangeStatus: nextExStatus,
    });
  };

  const handleOpenWhatsApp = async (assignment: ExchangeAssignment) => {
    const { phoneNumber, countryCode } = getPhoneForAssignment(assignment);
    const freshMessage = resolveFreshMessage(assignment);
    const effectiveAssignment =
      freshMessage !== assignment.whatsappMessage
        ? { ...assignment, whatsappMessage: freshMessage }
        : assignment;

    if (freshMessage !== assignment.whatsappMessage) {
      const syncedList = assignmentsRef.current.map((a) =>
        a.id === assignment.id ? effectiveAssignment : a
      );
      assignmentsRef.current = syncedList;
      setAssignments(syncedList);
      if (status !== 'borrador') {
        void syncExchangeAssignmentMessages({
          exchangeId,
          assignments: [
            {
              id: effectiveAssignment.id,
              giverName: effectiveAssignment.giverName,
              giverPhone: effectiveAssignment.giverPhone,
              whatsappMessage: effectiveAssignment.whatsappMessage,
              isCustomMessage: effectiveAssignment.isCustomMessage,
            },
          ],
        }).catch(() => {
          // non-blocking
        });
      }
    }

    const dataErrors = getAssignmentDataErrors(effectiveAssignment);

    if (dataErrors.length > 0) {
      onAlert(dataErrors.join('\n'), 'Faltan datos para enviar por WhatsApp');
      return;
    }

    const openLink = async (targetAssign: ExchangeAssignment) => {
      if (whatsappMode === 'web_single_tab') {
        setResultsTab('whatsapp');
        setSelectedSerialAssignmentId(targetAssign.id);
        serialPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }

      const msgToSend = resolveFreshMessage(targetAssign);
      const res = openWhatsAppConversation({
        phoneNumber,
        countryCode,
        message: msgToSend,
        mode: whatsappMode,
      });

      if (res.blockedByBrowser) {
        onAlert(
          'El navegador bloqueó la pestaña de WhatsApp. Permite las ventanas emergentes para este sitio e intenta nuevamente.',
          'Ventana bloqueada'
        );
        return;
      }

      try {
        await recordWhatsAppOpened(targetAssign.id);
      } catch (err) {
        onAlert(err instanceof Error ? err.message : 'No se pudo registrar la apertura en Firebase.');
      }
    };

    if (!['confirmado', 'comunicado', 'finalizado'].includes(status)) {
      onConfirm(
        'Confirmar intercambio para enviar',
        `El sorteo aún está en estado "${status}". ¿Deseas confirmar y bloquear las asignaciones en Firebase ahora para habilitar WhatsApp y abrir el chat de ${assignment.giverName}?`,
        async () => {
          const ok = await confirmExchangeAndSave();
          if (!ok) return;
          const refreshed =
            assignmentsRef.current.find((a) => a.id === assignment.id) || effectiveAssignment;
          if (whatsappMode === 'web_single_tab') {
            setResultsTab('whatsapp');
            setSelectedSerialAssignmentId(refreshed.id);
            serialPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            return;
          }
          const res = openWhatsAppConversation({
            phoneNumber,
            countryCode,
            message: resolveFreshMessage(refreshed),
            mode: whatsappMode,
          });
          if (res.blockedByBrowser) {
            onNotifySaved(
              `Intercambio confirmado en Firebase. Haz clic nuevamente en "Enviar por WhatsApp" para abrir el chat de ${assignment.giverName}.`
            );
            return;
          }
          try {
            await recordWhatsAppOpened(refreshed.id);
          } catch {
            // non-blocking after confirmation
          }
        }
      );
      return;
    }

    if (effectiveAssignment.communicationStatus === 'confirmado') {
      onConfirm(
        'Mensaje ya confirmado',
        `El envío para ${effectiveAssignment.giverName} ya fue confirmado manualmente. ¿Deseas volver a abrir WhatsApp para reenviar el mensaje?`,
        () => openLink(effectiveAssignment)
      );
      return;
    }

    await openLink(effectiveAssignment);
  };

  const handleConfirmSent = async (assignment: ExchangeAssignment) => {
    try {
      const wasConfirmed = assignment.communicationStatus === 'confirmado';
      await confirmAssignmentSentById(assignment.id, true);
      onNotifySaved(
        wasConfirmed
          ? `Confirmación revertida para ${assignment.giverName}.`
          : `Envío confirmado para ${assignment.giverName}.`
      );
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al confirmar envío.');
    }
  };

  const handleCopyMessage = async (msg: string) => {
    try {
      await navigator.clipboard.writeText(msg);
      onNotifySaved('Mensaje copiado al portapapeles.');
    } catch {
      onAlert('No se pudo copiar automáticamente.');
    }
  };

  const handleCopyParticipantMessage = async (assignment: ExchangeAssignment) => {
    const freshMessage = resolveFreshMessage(assignment);
    try {
      await navigator.clipboard.writeText(freshMessage);
    } catch {
      onAlert('No se pudo copiar automáticamente al portapapeles.');
      return;
    }

    setCopiedAssignmentId(assignment.id);
    window.setTimeout(() => {
      setCopiedAssignmentId((prev) => (prev === assignment.id ? null : prev));
    }, 2000);

    if (
      ['confirmado', 'comunicado', 'finalizado'].includes(status) &&
      assignment.communicationStatus !== 'confirmado'
    ) {
      try {
        await confirmAssignmentSentById(assignment.id, false);
        onNotifySaved(`Mensaje de ${assignment.giverName} copiado y marcado como avisado.`);
      } catch (err) {
        onNotifySaved(`Mensaje de ${assignment.giverName} copiado al portapapeles.`);
        console.error(err);
      }
    } else {
      onNotifySaved(`Mensaje de ${assignment.giverName} copiado al portapapeles.`);
    }
  };

  const handleCopyAllSummary = async () => {
    const lines = assignments.map((a) => {
      const receiver = privacyMode ? '••••••' : a.receiverName;
      return `• ${a.giverName} → ${receiver} (${a.communicationStatus === 'confirmado' ? 'Avisado' : 'Pendiente'})`;
    });
    const text = `🎁 ${title} (${formatExchangeDateES(exchangeDate)})\n\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      onNotifySaved('Resumen completo copiado al portapapeles.');
    } catch {
      onAlert('No se pudo copiar automáticamente al portapapeles.');
    }
  };

  const handleSaveCustomMessage = async () => {
    if (!editingAssignmentMsg) return;
    const trimmed = customMsgDraft.trim();
    if (!trimmed) {
      onAlert('El mensaje no puede estar vacío.');
      return;
    }

    const nextList = assignmentsRef.current.map((a) =>
      a.id === editingAssignmentMsg.id
        ? { ...a, whatsappMessage: trimmed, isCustomMessage: true }
        : a
    );
    assignmentsRef.current = nextList;
    setAssignments(nextList);
    setEditingAssignmentMsg(null);

    if (status !== 'borrador' && status !== 'generado') {
      try {
        await updateAssignmentCommunication({
          exchangeId,
          assignmentId: editingAssignmentMsg.id,
          whatsappMessage: trimmed,
          isCustomMessage: true,
          confirmedCountTotal: nextList.filter((a) => a.communicationStatus === 'confirmado').length,
        });
        onNotifySaved('Mensaje individual actualizado en Firebase.');
      } catch (err) {
        onAlert(err instanceof Error ? err.message : 'Error al guardar mensaje.');
      }
    } else {
      markDirty();
    }
  };

  const handleRestoreAutoMessage = async (assignment: ExchangeAssignment) => {
    const giver = selectedSnapshotsList.find((p) => p.id === assignment.giverId);
    const budgetNum = Number(minimumBudgetInput.trim().replace(',', '.')) || 1;
    const autoMsg = buildWhatsAppMessage(messageTemplate, {
      year,
      participantFirstName: giver?.firstName || assignment.giverName,
      assignedFullName: assignment.receiverName,
      exchangeDate,
      minimumBudget: budgetNum,
      currency,
      participantPhone: assignment.giverPhone,
    });

    const nextList = assignmentsRef.current.map((a) =>
      a.id === assignment.id
        ? { ...a, whatsappMessage: autoMsg, isCustomMessage: false }
        : a
    );
    assignmentsRef.current = nextList;
    setAssignments(nextList);

    if (status !== 'borrador' && status !== 'generado') {
      try {
        await updateAssignmentCommunication({
          exchangeId,
          assignmentId: assignment.id,
          whatsappMessage: autoMsg,
          isCustomMessage: false,
          confirmedCountTotal: nextList.filter((a) => a.communicationStatus === 'confirmado').length,
        });
        onNotifySaved('Mensaje restaurado a la versión automática.');
      } catch (err) {
        onAlert(err instanceof Error ? err.message : 'Error al restaurar mensaje.');
      }
    }
  };

  const handleFinalizeExchange = () => {
    onConfirm(
      '¿Finalizar intercambio?',
      'Se marcará este intercambio como FINALIZADO en Firebase y quedará archivado en el historial.',
      () => persistExchangeToFirebase('finalizado', assignmentsRef.current, true)
    );
  };

  const handleResetDraw = () => {
    if (assignmentsLocked) {
      onAlert('El intercambio está bloqueado. Desbloquéalo si realmente necesitas volver a configurarlo.');
      return;
    }
    onConfirm(
      '¿Reiniciar Sorteo?',
      'Conservarás la lista de participantes para poder realizar cambios o hacer otro sorteo.',
      () => {
        assignmentsRef.current = [];
        setAssignments([]);
        setCurrentRevealIndex(0);
        setStage(AppStage.SETUP);
        markDirty();
      }
    );
  };

  const handleExportWithWarning = (type: 'xlsx' | 'pdf') => {
    const budgetNum = parseBudgetValue(minimumBudgetInput);
    const exObj: ExchangeRecord = {
      id: exchangeId,
      year,
      title: title.trim() || `Intercambio ${year}`,
      exchangeDate,
      minimumBudget: budgetNum,
      currency,
      status,
      restrictions,
      messageTemplate,
      participantCount: selectedSnapshotsList.length,
      manualCount: assignments.filter((a) => a.assignmentType === 'manual').length,
      autoCount: assignments.filter((a) => a.assignmentType === 'automatico').length,
      confirmedCount: assignments.filter((a) => a.communicationStatus === 'confirmado').length,
      assignmentsLocked,
      ownerUid: '',
      createdBy: '',
    };

    onConfirm(
      'Advertencia de confidencialidad',
      'Este archivo contiene todas las asignaciones secretas del intercambio. Guárdalo en un lugar privado para no revelar los resultados. ¿Deseas exportarlo?',
      () => {
        if (type === 'xlsx') {
          exportExchangeResultsToExcel(exObj, assignments);
        } else {
          exportExchangeResultsToPDF(exObj, assignments);
        }
      }
    );
  };

  // Exclusion helper
  const handleAddExcludedPair = () => {
    if (!excludePersonA || !excludePersonB || excludePersonA === excludePersonB) {
      onAlert('Selecciona dos participantes distintos para excluir.');
      return;
    }
    const key = makePairKey(excludePersonA, excludePersonB);
    if (restrictions.excludedPairs.includes(key)) {
      onAlert('Esa restricción de pareja ya está registrada.');
      return;
    }
    setRestrictions((prev) => ({
      ...prev,
      excludedPairs: [...prev.excludedPairs, key],
    }));
    setExcludePersonA('');
    setExcludePersonB('');
    markDirty();
  };

  // Communication tracking metrics
  const totalAssignments = assignments.length;
  const confirmedAssignments = assignments.filter((a) => a.communicationStatus === 'confirmado').length;
  const pendingAssignments = totalAssignments - confirmedAssignments;
  const commProgressPct =
    totalAssignments > 0 ? Math.round((confirmedAssignments / totalAssignments) * 100) : 0;

  const filteredAssignments = assignments.filter((a) => {
    if (commFilter !== 'all' && a.communicationStatus !== commFilter) return false;
    const q = resultsSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      a.giverName.toLowerCase().includes(q) ||
      a.receiverName.toLowerCase().includes(q) ||
      a.giverPhone.toLowerCase().includes(q)
    );
  });

  // Render PROCESSING stage (original spinner preserved)
  if (stage === AppStage.PROCESSING) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <div className="w-24 h-24 border-8 border-christmas-gold border-t-christmas-red rounded-full animate-spin mb-8"></div>
        <h2 className="text-3xl font-serif text-white font-bold mb-4 text-center">
          Consultando a los Elfos...
        </h2>
      </div>
    );
  }

  // Render REVEAL & WHATSAPP CENTER stage
  if (stage === AppStage.REVEAL && assignments.length > 0) {
    const activeAssign = assignments[currentRevealIndex] || assignments[0];
    const gifterLegacy = legacyParticipants.find((p) => p.id === activeAssign.giverId) || {
      id: activeAssign.giverId,
      name: activeAssign.giverName,
      phoneNumber: activeAssign.giverPhone.replace(/\D/g, ''),
    };
    const receiverLegacy = legacyParticipants.find((p) => p.id === activeAssign.receiverId) || {
      id: activeAssign.receiverId,
      name: activeAssign.receiverName,
      phoneNumber: '',
    };

    const hasNext = currentRevealIndex < assignments.length - 1;
    const hasPrev = currentRevealIndex > 0;

    return (
      <div className="w-full mx-auto space-y-6">
        {/* Top Action Bar */}
        <div className="bg-christmas-cream/95 rounded-3xl p-5 shadow-2xl border-4 border-christmas-gold flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl md:text-2xl font-bold text-christmas-green">
                  {title}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-christmas-gold text-christmas-green">
                  {status}
                </span>
                {assignmentsLocked && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100 text-christmas-red flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Bloqueado
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-600 mt-1">
                Año: <strong>{year}</strong> | Fecha:{' '}
                <strong>{formatExchangeDateES(exchangeDate)}</strong> | Presupuesto mínimo:{' '}
                <strong>{formatBudget(parseBudgetValue(minimumBudgetInput), currency)}</strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setStage(AppStage.SETUP)}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-white text-christmas-green border border-gray-300 hover:bg-gray-50"
              >
                ← Volver a configuración
              </button>
              {!assignmentsLocked && (
                <Button variant="danger" onClick={handleResetDraw} className="text-xs px-3 py-2">
                  ↺ Reiniciar Sorteo
                </Button>
              )}
              {status === 'generado' && (
                <Button variant="primary" onClick={handleConfirmExchange} disabled={busy} className="text-xs px-4 py-2">
                  ✓ Confirmar intercambio
                </Button>
              )}
              {['confirmado', 'comunicado', 'finalizado'].includes(status) && (
                <button
                  type="button"
                  onClick={handleToggleLock}
                  disabled={busy}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 flex items-center gap-1"
                >
                  {assignmentsLocked ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" /> Desbloquear asignaciones
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" /> Bloquear asignaciones
                    </>
                  )}
                </button>
              )}
              <Button
                variant="success"
                disabled={busy}
                onClick={() => persistExchangeToFirebase(status, assignments, assignmentsLocked)}
                className="text-xs px-4 py-2"
              >
                💾 Guardar intercambio en Firebase
              </Button>
              {['confirmado', 'comunicado'].includes(status) && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={handleFinalizeExchange}
                  className="text-xs px-3 py-2"
                >
                  🏁 Finalizar intercambio
                </Button>
              )}
            </div>
          </div>

          {/* Sub-tabs: WhatsApp Center vs Original Reveal Cards */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-200">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setResultsTab('whatsapp')}
                className={`px-4 py-2 rounded-xl text-xs font-bold ${
                  resultsTab === 'whatsapp'
                    ? 'bg-christmas-green text-white shadow'
                    : 'bg-white text-gray-700 border border-gray-300'
                }`}
              >
                💬 Revisión, WhatsApp y Seguimiento
              </button>
              <button
                type="button"
                onClick={() => setResultsTab('cards')}
                className={`px-4 py-2 rounded-xl text-xs font-bold ${
                  resultsTab === 'cards'
                    ? 'bg-christmas-red text-white shadow'
                    : 'bg-white text-gray-700 border border-gray-300'
                }`}
              >
                🎁 Tarjetas de Revelación
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleExportWithWarning('xlsx')}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-christmas-green border border-gray-300 hover:bg-gray-50 flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                type="button"
                onClick={() => handleExportWithWarning('pdf')}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-christmas-red border border-gray-300 hover:bg-gray-50 flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" /> PDF
              </button>
            </div>
          </div>
        </div>

        {/* Tab 1: Original RevealCard experience preserved */}
        {resultsTab === 'cards' && (
          <div className="flex flex-col items-center py-2">
            {!['confirmado', 'comunicado', 'finalizado'].includes(status) && (
              <div className="w-full max-w-2xl mb-4 bg-amber-50/95 border-2 border-christmas-gold rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 shadow">
                <span className="text-xs font-semibold text-amber-950">
                  El sorteo está pendiente de confirmación. Confírmalo para bloquear las parejas y habilitar los envíos por WhatsApp.
                </span>
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={handleConfirmExchange}
                  className="text-xs px-3 py-1.5"
                >
                  ✓ Confirmar intercambio
                </Button>
              </div>
            )}

            <div className="text-white font-bold text-xl drop-shadow-md bg-black/20 px-4 py-2 rounded-full mb-6">
              {currentRevealIndex + 1} / {assignments.length}
            </div>

            <RevealCard
              key={`${activeAssign.giverId}-${currentRevealIndex}`}
              gifter={gifterLegacy}
              receiver={receiverLegacy}
              aiMessage={resolveFreshMessage(activeAssign)}
              privacyMode={privacyMode}
              whatsappMode={whatsappMode}
              onSendWhatsAppOverride={() => handleOpenWhatsApp(activeAssign)}
            />

            <div className="mt-10 flex gap-6">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => setCurrentRevealIndex((prev) => prev - 1)}
                className={`p-4 rounded-full bg-white shadow-lg transition-all ${
                  !hasPrev ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-100 hover:scale-110'
                }`}
              >
                ⬅️
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setCurrentRevealIndex((prev) => prev + 1)}
                className={`p-4 rounded-full bg-christmas-gold shadow-lg transition-all ${
                  !hasNext ? 'opacity-50 cursor-not-allowed' : 'hover:bg-yellow-400 hover:scale-110'
                }`}
              >
                ➡️
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: WhatsApp Tracking & Assignment Review */}
        {resultsTab === 'whatsapp' && (
          <div className="space-y-4">
            {(() => {
              const currentBudgetNum = parseBudgetValue(minimumBudgetInput);
              const expectedBudgetText =
                currentBudgetNum > 0 ? formatBudget(currentBudgetNum, currency) : '';
              const outdatedCount = expectedBudgetText
                ? assignments.filter((a) => !a.whatsappMessage.includes(expectedBudgetText)).length
                : 0;
              const missingVar = !messageTemplate.includes('[PRESUPUESTO]');
              if (status === 'finalizado' || (outdatedCount === 0 && !missingVar)) {
                return null;
              }
              return (
                <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow">
                  <div className="flex items-start gap-2.5 text-xs md:text-sm text-amber-950">
                    <AlertTriangle className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
                    <div>
                      <strong>
                        {missingVar
                          ? 'La plantilla del intercambio no tiene la variable [PRESUPUESTO].'
                          : `${outdatedCount} mensaje(s) aún no muestran el presupuesto actual (${expectedBudgetText}).`}
                      </strong>
                      <div className="text-xs text-amber-800 mt-0.5">
                        Actualiza todos los mensajes ahora para que muestren exactamente{' '}
                        <strong>{expectedBudgetText || formatBudget(currentBudgetNum, currency)}</strong>{' '}
                        sin cambiar las parejas asignadas.
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() => void handleForceSyncAllMessages()}
                    className="text-xs px-4 py-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Actualizar mensajes a {expectedBudgetText}</span>
                  </Button>
                </div>
              );
            })()}

            {/* Assisted Serial Sending Panel (WhatsApp Web Laptop Optimized) */}
            <div ref={serialPanelRef}>
              <WhatsAppSerialPanel
                exchangeId={exchangeId}
                exchangeConfirmed={['confirmado', 'comunicado', 'finalizado'].includes(status)}
                assignments={assignments}
                whatsappMode={whatsappMode}
                onChangeWhatsappMode={setWhatsappMode}
                privacyMode={privacyMode}
                getValidationErrors={getAssignmentDataErrors}
                getPhoneForAssignment={getPhoneForAssignment}
                resolveMessage={resolveFreshMessage}
                selectedAssignmentId={selectedSerialAssignmentId}
                onClearSelectedAssignment={() => setSelectedSerialAssignmentId(null)}
                onMarkOpened={recordWhatsAppOpened}
                onConfirmSent={(id) => confirmAssignmentSentById(id, false)}
                onEditMessage={(a) => {
                  setEditingAssignmentMsg(a);
                  setCustomMsgDraft(resolveFreshMessage(a));
                }}
                onCopyMessage={(msg) => handleCopyMessage(msg)}
                onConfirmExchangeClick={!['confirmado', 'comunicado', 'finalizado'].includes(status) ? handleConfirmExchange : undefined}
                onNotifySaved={onNotifySaved}
                onAlert={onAlert}
              />
            </div>

            {/* Tracking Dashboard */}
            <div className="bg-christmas-cream/95 rounded-3xl p-5 shadow-xl border-4 border-christmas-gold">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                <div className="bg-white rounded-xl p-3 border border-gray-200">
                  <div className="text-[11px] font-bold uppercase text-gray-500">Total</div>
                  <div className="text-2xl font-bold text-gray-800">{totalAssignments}</div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-gray-200">
                  <div className="text-[11px] font-bold uppercase text-gray-500">Confirmados</div>
                  <div className="text-2xl font-bold text-green-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>{confirmedAssignments}</span>
                  </div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-gray-200">
                  <div className="text-[11px] font-bold uppercase text-gray-500">Pendientes</div>
                  <div className="text-2xl font-bold text-gray-700">{pendingAssignments}</div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-gray-200">
                  <div className="text-[11px] font-bold uppercase text-gray-500">Avance</div>
                  <div className="text-2xl font-bold text-christmas-green">{commProgressPct}%</div>
                </div>
              </div>

              <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden mb-3">
                <div
                  className="bg-green-600 h-3 rounded-full transition-all duration-300"
                  style={{ width: `${commProgressPct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                  <div className="relative min-w-[190px] flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={resultsSearch}
                      onChange={(e) => setResultsSearch(e.target.value)}
                      placeholder="Buscar participante..."
                      className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-gray-300 rounded-xl text-xs focus:border-christmas-green focus:outline-none"
                    />
                  </div>
                  {(
                    [
                      ['all', 'Todos'],
                      ['pendiente', 'Pendientes'],
                      ['confirmado', 'Avisados'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCommFilter(val)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                        commFilter === val
                          ? 'bg-christmas-green text-white border-christmas-green'
                          : 'bg-white text-gray-700 border-gray-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => void handleCopyAllSummary()}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 inline-flex items-center gap-1"
                    title="Copiar lista completa de parejas al portapapeles"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar resumen</span>
                  </button>
                </div>

                {!['confirmado', 'comunicado', 'finalizado'].includes(status) && (
                  <div className="text-xs text-amber-900 bg-amber-50 border border-amber-300 px-3 py-1.5 rounded-xl font-bold flex flex-wrap items-center gap-2">
                    <span>Confirma el intercambio para guardar quiénes ya fueron avisados.</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleConfirmExchange()}
                      className="px-2.5 py-1 rounded-lg bg-christmas-green text-white hover:bg-green-800 text-[11px]"
                    >
                      Confirmar ahora
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Individual Assignment Cards (Responsive Grid) */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredAssignments.map((a) => {
                const validationErrors = getAssignmentDataErrors(a);
                const isConfirmed = a.communicationStatus === 'confirmado';
                const isJustCopied = copiedAssignmentId === a.id;
                const menuOpen = openAssignMenuId === a.id;

                return (
                  <div
                    key={a.id}
                    className={`relative bg-christmas-cream/95 rounded-2xl p-4 shadow-md border-2 border-christmas-gold ${
                      menuOpen ? 'z-30' : 'z-0'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {/* Left: Giver -> Receiver */}
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm md:text-base font-bold text-gray-900">{a.giverName}</span>
                          <span className="text-xs text-gray-600">({a.giverPhone})</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              a.assignmentType === 'manual'
                                ? 'bg-red-100 text-christmas-red'
                                : 'bg-green-100 text-christmas-green'
                            }`}
                          >
                            {a.assignmentType === 'manual' ? 'Manual' : 'Automática'}
                          </span>
                          {isConfirmed ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-green-100 text-green-800 border-green-300 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Avisado</span>
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-gray-100 text-gray-700 border-gray-300">
                              Pendiente
                            </span>
                          )}
                          {a.needsUpdateWarning && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-600 text-white">
                              Pendiente de actualización
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs md:text-sm">
                          <span className="text-gray-600">Regala a:</span>
                          <span className="font-bold text-christmas-green bg-white px-2.5 py-0.5 rounded-lg border border-gray-200">
                            {privacyMode ? '•••••••• (Oculto)' : a.receiverName}
                          </span>

                          {!assignmentsLocked && (
                            <select
                              value={a.receiverId}
                              onChange={(e) => handleManualOverrideReceiver(a.giverId, e.target.value)}
                              className="text-xs bg-white border border-gray-300 rounded-lg px-2 py-1 focus:border-christmas-green focus:outline-none"
                              title="Cambiar asignación manualmente"
                            >
                              {selectedSnapshotsList
                                .filter((p) => p.id !== a.giverId)
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {privacyMode ? `Participante (${p.firstName.charAt(0)}.)` : `${p.firstName} ${p.lastName}`.trim()}
                                  </option>
                                ))}
                            </select>
                          )}

                          <span className="text-[11px] text-gray-500 ml-auto">
                            {isConfirmed
                              ? `Confirmado: ${formatTimestampLima(a.sentConfirmedAt)}`
                              : `Abierto: ${formatTimestampLima(a.whatsappOpenedAt)}`}
                          </span>
                        </div>

                        {validationErrors.length > 0 && (
                          <div className="text-xs text-christmas-red bg-red-50 border border-red-200 rounded-xl p-2 flex items-start gap-1.5">
                            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            <span>{validationErrors[0]}</span>
                          </div>
                        )}
                      </div>

                      {/* Right: Copy Message for WhatsApp + 3-dot Menu */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyParticipantMessage(a)}
                          title={`Copiar mensaje para pegar en WhatsApp de ${a.giverName}`}
                          aria-label={`Copiar mensaje para ${a.giverName}`}
                          className={`px-3 py-2 rounded-xl text-xs font-bold shadow flex items-center gap-1.5 cursor-pointer transition-colors ${
                            isJustCopied
                              ? 'bg-emerald-700 text-white'
                              : isConfirmed
                                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300'
                                : 'bg-[#25D366] hover:bg-[#1fb858] text-white'
                          }`}
                        >
                          {isJustCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          <span>{isJustCopied ? '¡Copiado!' : isConfirmed ? 'Copiar de nuevo' : 'Copiar mensaje'}</span>
                        </button>

                        <div className="relative" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setOpenAssignMenuId(menuOpen ? null : a.id)}
                            title="Opciones de mensaje"
                            aria-label={`Opciones para ${a.giverName}`}
                            className="p-2 rounded-xl bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {menuOpen && (
                            <div className="absolute right-0 top-10 w-52 bg-white rounded-xl shadow-xl border border-gray-200 py-1 z-40">
                              {['confirmado', 'comunicado', 'finalizado'].includes(status) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenAssignMenuId(null);
                                    void handleConfirmSent(a);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-bold text-green-800 hover:bg-green-50"
                                >
                                  {isConfirmed
                                    ? 'Revertir confirmación'
                                    : 'Confirmar envío manualmente'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenAssignMenuId(null);
                                  setPreviewAssignment(a);
                                }}
                                className="w-full text-left px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100"
                              >
                                Ver mensaje
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenAssignMenuId(null);
                                  setEditingAssignmentMsg(a);
                                  setCustomMsgDraft(resolveFreshMessage(a));
                                }}
                                className="w-full text-left px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100"
                              >
                                Editar mensaje
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenAssignMenuId(null);
                                  void handleCopyMessage(resolveFreshMessage(a));
                                }}
                                className="w-full text-left px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100"
                              >
                                Copiar mensaje
                              </button>
                              {a.isCustomMessage && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenAssignMenuId(null);
                                    void handleRestoreAutoMessage(a);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-50 border-t border-gray-100"
                                >
                                  Restaurar mensaje original
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Preview Message Modal */}
        {previewAssignment && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border-4 border-christmas-gold">
              <h3 className="text-lg font-bold text-christmas-green mb-2">
                Mensaje para {previewAssignment.giverName}
              </h3>
              {privacyMode ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 mb-4">
                  Modo Privacidad activado. Desactiva el Modo Privacidad en la barra superior para leer el nombre asignado dentro del mensaje.
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-sm text-gray-800 whitespace-pre-line mb-4 max-h-80 overflow-y-auto">
                  {resolveFreshMessage(previewAssignment)}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => handleCopyMessage(resolveFreshMessage(previewAssignment))}>
                  Copiar
                </Button>
                <Button variant="primary" onClick={() => setPreviewAssignment(null)}>
                  Cerrar
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Individual Message Modal */}
        {editingAssignmentMsg && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl border-4 border-christmas-gold">
              <h3 className="text-lg font-bold text-christmas-green mb-1">
                Editar mensaje individual ({editingAssignmentMsg.giverName})
              </h3>
              <p className="text-xs text-gray-500 mb-3">
                Este cambio afecta únicamente a este participante sin modificar la plantilla general.
              </p>
              <textarea
                rows={10}
                value={customMsgDraft}
                onChange={(e) => setCustomMsgDraft(e.target.value)}
                className="w-full border-2 border-gray-200 rounded-xl p-3 text-sm focus:border-christmas-green focus:outline-none mb-4"
              />
              <div className="flex justify-end gap-2">
                <Button variant="danger" onClick={() => setEditingAssignmentMsg(null)}>
                  Cancelar
                </Button>
                <Button variant="success" onClick={handleSaveCustomMessage}>
                  Guardar mensaje
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Render SETUP stage (Guided Steps: 1. Participantes & Grupo -> 2. Datos, Reglas & Sorteo)
  return (
    <div className="w-full mx-auto space-y-4">
      {/* Guided Step Bar */}
      <div className="bg-christmas-cream/95 rounded-2xl p-2.5 shadow-lg border-2 border-christmas-gold flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSetupTab('participantes')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              setupTab === 'participantes'
                ? 'bg-christmas-red text-white shadow'
                : 'bg-white text-christmas-green border border-gray-200 hover:bg-green-50'
            }`}
          >
            1. Grupo y Participantes ({selectedIds.length})
          </button>
          <button
            type="button"
            onClick={() => setSetupTab('config')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              setupTab === 'config'
                ? 'bg-christmas-red text-white shadow'
                : 'bg-white text-christmas-green border border-gray-200 hover:bg-green-50'
            }`}
          >
            2. Fecha, Presupuesto y Sorteo
          </button>
          <button
            type="button"
            onClick={() => setSetupTab('todo')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              setupTab === 'todo'
                ? 'bg-christmas-green text-white shadow'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            Ver todo
          </button>
        </div>

        <div className="flex items-center gap-2">
          {setupTab === 'participantes' && (
            <Button
              variant="success"
              onClick={() => setSetupTab('config')}
              className="text-xs px-3 py-1.5"
            >
              Continuar a Fecha y Sorteo →
            </Button>
          )}
          {setupTab === 'config' && (
            <button
              type="button"
              onClick={() => setSetupTab('participantes')}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
            >
              ← Volver a Participantes
            </button>
          )}
        </div>
      </div>

      {/* Section 4: General Configuration */}
      {setupTab !== 'participantes' && (
      <div className="bg-christmas-cream/95 backdrop-blur rounded-3xl p-5 md:p-6 shadow-2xl border-4 border-christmas-gold">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-2xl font-bold text-christmas-green">
              Configuración general del intercambio
            </h2>
            <p className="text-xs text-gray-600">
              Zona horaria: Lima, Perú ({formatExchangeDateES(exchangeDate)})
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-christmas-gold text-christmas-green">
              Estado: {status}
            </span>
            {assignmentsLocked && (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-christmas-red flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> Bloqueado
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Año *
            </label>
            <input
              type="number"
              min={2000}
              max={2100}
              value={year}
              disabled={assignmentsLocked}
              onChange={(e) => handleYearChange(e.target.value)}
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm font-bold focus:border-christmas-green focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Nombre del intercambio *
            </label>
            <input
              type="text"
              value={title}
              disabled={assignmentsLocked}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleCustomized(true);
                markDirty();
              }}
              placeholder={`Intercambio de regalos ${year}`}
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:border-christmas-green focus:outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Fecha del intercambio *
            </label>
            <input
              type="date"
              value={exchangeDate}
              disabled={assignmentsLocked}
              onChange={(e) => {
                setExchangeDate(e.target.value);
                markDirty();
              }}
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:border-christmas-green focus:outline-none"
            />
            <div className="text-[11px] text-gray-500 mt-1">
              WhatsApp: <strong>{formatExchangeDateES(exchangeDate)}</strong>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Presupuesto mínimo * & Moneda
            </label>
            <div className="flex gap-1.5">
              <select
                value={currency}
                disabled={assignmentsLocked}
                onChange={(e) => {
                  setCurrency(e.target.value as Currency);
                  markDirty();
                }}
                className="bg-white border border-gray-300 rounded-xl px-2 py-2 text-sm font-bold focus:border-christmas-green focus:outline-none"
              >
                <option value="S/">S/</option>
                <option value="US$">US$</option>
              </select>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={minimumBudgetInput}
                disabled={assignmentsLocked}
                onChange={(e) => {
                  setMinimumBudgetInput(e.target.value);
                  markDirty();
                }}
                placeholder="Ej. 100.00"
                className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm font-bold focus:border-christmas-green focus:outline-none"
              />
            </div>
            {parseBudgetValue(minimumBudgetInput) > 0 && (
              <div className="text-[11px] text-christmas-green mt-1 font-bold">
                {formatBudget(parseBudgetValue(minimumBudgetInput), currency)}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Section 5: Selection from Permanent Directory */}
      <div className="bg-christmas-cream/95 backdrop-blur rounded-3xl p-5 md:p-6 shadow-2xl border-4 border-christmas-gold">
        {setupTab !== 'config' && (
          <>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 mb-4">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl md:text-2xl font-bold text-christmas-green">
              Selección de participantes
            </h2>
            <span className="bg-christmas-red text-white px-3 py-1 rounded-full text-xs md:text-sm font-bold shadow">
              {selectedIds.length} seleccionados
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="primary"
              onClick={() => setIsQuickAddOpen(true)}
              disabled={assignmentsLocked}
              className="text-xs px-3 py-2"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar participante</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => setIsPasteModalOpen(true)}
              disabled={assignmentsLocked}
              className="text-xs px-3 py-2"
            >
              📋 Pegar
            </Button>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              ref={fileInputRef}
              onChange={handleExcelUpload}
            />
            <Button
              variant="success"
              onClick={() => fileInputRef.current?.click()}
              disabled={assignmentsLocked}
              className="text-xs px-3 py-2"
            >
              📊 Excel
            </Button>
          </div>
        </div>

        {/* Group Selector for Mix */}
        {groups.length > 0 && (
          <div className="mb-3 bg-white p-3 rounded-2xl border border-gray-200 space-y-1.5">
            <div className="text-[11px] font-bold uppercase text-gray-500">
              Filtrar y seleccionar por grupo (el sorteo se hará solo entre los elegidos):
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectGroupForMix('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  selectedGroupFilter === 'all'
                    ? 'bg-christmas-green text-white border-christmas-green shadow-sm'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                Todos ({activeDirectory.length})
              </button>
              {groups.map((g) => {
                const count = activeDirectory.filter((p) =>
                  getParticipantGroupIds(p).includes(g.id)
                ).length;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleSelectGroupForMix(g.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      selectedGroupFilter === g.id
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
                onClick={() => handleSelectGroupForMix('unassigned')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  selectedGroupFilter === 'unassigned'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                    : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                }`}
              >
                Sin grupo ({activeDirectory.filter((p) => getParticipantGroupIds(p).length === 0).length})
              </button>
            </div>
          </div>
        )}

        {/* Directory Search, Filters, Select All/None */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 mb-4 bg-white p-3 rounded-2xl border border-gray-200 items-center">
          <div className="relative lg:col-span-5">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={directorySearch}
              onChange={(e) => setDirectorySearch(e.target.value)}
              placeholder="Buscar participante activo..."
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-gray-300 rounded-xl text-xs md:text-sm focus:border-christmas-green focus:outline-none"
            />
          </div>

          <select
            value={directoryFilter}
            onChange={(e) =>
              setDirectoryFilter(e.target.value as 'all' | 'selected' | 'unselected')
            }
            className="lg:col-span-2 px-2.5 py-1.5 bg-white border border-gray-300 rounded-xl text-xs font-bold focus:border-christmas-green focus:outline-none"
          >
            <option value="all">Todos ({activeDirectory.length})</option>
            <option value="selected">Seleccionados ({selectedIds.length})</option>
            <option value="unselected">
              Sin seleccionar ({Math.max(0, activeDirectory.length - selectedIds.length)})
            </option>
          </select>

          <select
            value={directorySort}
            onChange={(e) => setDirectorySort(e.target.value as 'firstName' | 'lastName')}
            className="lg:col-span-2 px-2.5 py-1.5 bg-white border border-gray-300 rounded-xl text-xs font-bold focus:border-christmas-green focus:outline-none"
          >
            <option value="firstName">A–Z Nombre</option>
            <option value="lastName">A–Z Apellido</option>
          </select>

          <div className="lg:col-span-3 flex gap-1.5">
            <button
              type="button"
              onClick={handleSelectAll}
              disabled={assignmentsLocked}
              className="flex-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-white text-christmas-green border border-gray-300 hover:bg-green-50"
            >
              Todos
            </button>
            <button
              type="button"
              onClick={handleDeselectAll}
              disabled={assignmentsLocked}
              className="flex-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
            >
              Ninguno
            </button>
          </div>
        </div>

        {activeDirectory.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center border border-gray-200 text-sm text-gray-600 mb-6">
            No hay participantes activos en el directorio. Usa "+ Agregar participante" o ve al Directorio de participantes.
          </div>
        ) : filteredDirectory.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center border border-gray-200 text-sm text-gray-500 mb-6">
            No se encontraron participantes con los filtros aplicados.
          </div>
        ) : (
          <div className="mb-6">
            <div className="max-h-[55vh] min-h-[280px] overflow-y-auto pr-1.5 pb-16 space-y-1.5">
              {filteredDirectory.map((dirP) => {
                const checked = selectedIds.includes(dirP.id);
                const snap = snapshots[dirP.id];
                const phone = snap ? snap.phoneNumber : dirP.phoneNumber;
                const cCode = snap ? snap.countryCode : dirP.countryCode;
                const fullName = `${dirP.firstName} ${dirP.lastName}`.trim();
                const displayPhone = formatDisplayPhone(phone, cCode);
                const phoneValid = isValidPhoneNumber(phone, cCode);
                const initials = `${dirP.firstName.trim().charAt(0)}${dirP.lastName.trim().charAt(0)}`.trim().toUpperCase() || fullName.slice(0, 2).toUpperCase();
                const menuOpen = openSelectMenuId === dirP.id;

                return (
                  <div
                    key={dirP.id}
                    onClick={() => {
                      if (!assignmentsLocked) toggleSelectParticipant(dirP);
                    }}
                    className={`relative rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 transition-all ${
                      !assignmentsLocked ? 'cursor-pointer select-none' : ''
                    } ${menuOpen ? 'z-30' : 'z-0'} ${
                      checked
                        ? 'bg-green-50 border-christmas-green ring-1 ring-christmas-green/30 shadow-sm'
                        : 'bg-white border-gray-200 hover:border-christmas-green/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={assignmentsLocked}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!assignmentsLocked) toggleSelectParticipant(dirP);
                        }}
                        aria-label={checked ? `Desmarcar a ${fullName}` : `Seleccionar a ${fullName}`}
                        className={`w-4 h-4 rounded flex items-center justify-center border flex-shrink-0 transition-colors ${
                          checked
                            ? 'bg-christmas-green border-christmas-green text-white'
                            : 'bg-white border-gray-400 text-transparent hover:border-christmas-green'
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </button>

                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0 ${
                          checked ? 'bg-christmas-green' : 'bg-christmas-red'
                        }`}
                      >
                        {initials}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:gap-2">
                        <span className="font-bold text-xs md:text-sm text-gray-900 truncate">
                          {fullName}
                        </span>
                        <span className="text-xs text-gray-600 flex items-center gap-1 flex-shrink-0">
                          <span>{displayPhone}</span>
                          {!phoneValid && (
                            <span title="Celular inválido o faltante" className="text-christmas-red">
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <span
                        className={`hidden sm:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          dirP.active ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${dirP.active ? 'bg-green-600' : 'bg-gray-500'}`} />
                        <span>{dirP.active ? 'Activo' : 'Inactivo'}</span>
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!phoneValid) {
                            onAlert(
                              `El participante ${fullName} no tiene un número de celular válido.`,
                              'Celular inválido'
                            );
                            return;
                          }
                          void navigator.clipboard.writeText(displayPhone).then(() => {
                            onNotifySaved(`Celular de ${fullName} (${displayPhone}) copiado.`);
                          });
                        }}
                        title={
                          phoneValid
                            ? `Copiar celular de ${fullName}`
                            : 'Celular inválido o faltante'
                        }
                        aria-label={`Copiar celular de ${fullName}`}
                        className={`p-1.5 rounded-lg transition-colors ${
                          phoneValid
                            ? 'bg-gray-100 hover:bg-emerald-600 hover:text-white text-gray-600'
                            : 'bg-gray-200 text-gray-400 hover:bg-gray-300'
                        }`}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setOpenSelectMenuId(menuOpen ? null : dirP.id)}
                          title="Opciones"
                          aria-label={`Opciones para ${fullName}`}
                          className="p-1.5 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {menuOpen && (
                          <div className="absolute right-0 top-8 w-44 bg-white rounded-xl shadow-xl border border-gray-200 py-1 z-40">
                            <button
                              type="button"
                              disabled={assignmentsLocked}
                              onClick={() => {
                                setOpenSelectMenuId(null);
                                toggleSelectParticipant(dirP);
                              }}
                              className="w-full text-left px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40"
                            >
                              {checked ? 'Desmarcar' : 'Seleccionar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenSelectMenuId(null);
                                const targetSnap: ExchangeParticipantSnapshot = snap || {
                                  id: dirP.id,
                                  firstName: dirP.firstName,
                                  lastName: dirP.lastName,
                                  phoneNumber: dirP.phoneNumber,
                                  countryCode: dirP.countryCode,
                                  forcedReceiverId: '',
                                  ownerUid: dirP.ownerUid,
                                };
                                setEditingPhoneSnapshot(targetSnap);
                                setEditPhoneCountry(targetSnap.countryCode || '+51');
                                setEditPhoneValue(targetSnap.phoneNumber);
                              }}
                              className="w-full text-left px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100"
                            >
                              Editar celular
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenSelectMenuId(null);
                                setHistoryModalGiverId(dirP.id);
                              }}
                              className="w-full text-left px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100"
                            >
                              Historial de regalos
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-2 pt-2 border-t border-gray-200 text-xs font-bold text-gray-600 flex flex-wrap items-center justify-between gap-2">
              <span>Mostrando {filteredDirectory.length} de {activeDirectory.length} participantes activos</span>
              <div className="flex items-center gap-3">
                <span>{selectedIds.length} seleccionados</span>
                {setupTab === 'participantes' && (
                  <Button
                    variant="success"
                    onClick={() => setSetupTab('config')}
                    className="text-xs px-3 py-1.5"
                  >
                    Continuar a Fecha y Sorteo →
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
          </>
        )}

        {setupTab !== 'participantes' && (
          <>
        {/* Section 10: Optional Historical & Exclusion Restrictions (Collapsible) */}
        <div className="bg-white rounded-2xl p-4 border border-gray-200 mb-6 space-y-3">
          <button
            type="button"
            onClick={() => setShowAdvancedRules((v) => !v)}
            className="w-full flex items-center justify-between text-left"
          >
            <h3 className="text-sm font-bold text-christmas-green flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              <span>Restricciones históricas y exclusiones (opcionales)</span>
            </h3>
            <span className="text-xs font-bold text-christmas-red">
              {showAdvancedRules ? 'Ocultar ▲' : 'Configurar ▼'}
            </span>
          </button>

          {showAdvancedRules && (
            <div className="space-y-3 pt-2 border-t border-gray-200">

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-gray-600 block mb-1">
                Evitar repetir asignaciones anteriores
              </label>
              <select
                value={restrictions.avoidPreviousYears}
                disabled={assignmentsLocked}
                onChange={(e) => {
                  setRestrictions((prev) => ({
                    ...prev,
                    avoidPreviousYears: Number(e.target.value) as 0 | 1 | 2 | 3,
                  }));
                  markDirty();
                }}
                className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold"
              >
                <option value={0}>Desactivado (comportamiento original)</option>
                <option value={1}>Evitar repetir del año anterior (1 año)</option>
                <option value={2}>Evitar repetir de los últimos 2 años</option>
                <option value={3}>Evitar repetir de los últimos 3 años</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 bg-gray-50 p-3 rounded-xl border border-gray-200 cursor-pointer">
              <input
                type="checkbox"
                checked={restrictions.avoidReciprocal}
                disabled={assignmentsLocked}
                onChange={(e) => {
                  setRestrictions((prev) => ({
                    ...prev,
                    avoidReciprocal: e.target.checked,
                  }));
                  markDirty();
                }}
                className="w-4 h-4 accent-christmas-green"
              />
              <span>Evitar asignaciones recíprocas (si A regala a B, B no regala a A)</span>
            </label>
          </div>

          {/* Excluded Pairs */}
          {selectedSnapshotsList.length >= 2 && (
            <div className="pt-2 border-t border-gray-100 space-y-2">
              <div className="text-xs font-bold text-gray-600">
                Parejas que no pueden ser asignadas entre sí
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <select
                  value={excludePersonA}
                  disabled={assignmentsLocked}
                  onChange={(e) => setExcludePersonA(e.target.value)}
                  className="bg-gray-50 border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs"
                >
                  <option value="">Persona 1...</option>
                  {selectedSnapshotsList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.firstName} {p.lastName}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-gray-500">↔</span>
                <select
                  value={excludePersonB}
                  disabled={assignmentsLocked}
                  onChange={(e) => setExcludePersonB(e.target.value)}
                  className="bg-gray-50 border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs"
                >
                  <option value="">Persona 2...</option>
                  {selectedSnapshotsList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.firstName} {p.lastName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={assignmentsLocked}
                  onClick={handleAddExcludedPair}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-christmas-green text-white hover:bg-green-800"
                >
                  + Agregar exclusión
                </button>
              </div>

              {restrictions.excludedPairs.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {restrictions.excludedPairs.map((pairKey) => {
                    const [idA, idB] = pairKey.split('::');
                    const pA = selectedSnapshotsList.find((p) => p.id === idA) || directoryParticipants.find((p) => p.id === idA);
                    const pB = selectedSnapshotsList.find((p) => p.id === idB) || directoryParticipants.find((p) => p.id === idB);
                    const label = `${pA ? pA.firstName : idA} ↔ ${pB ? pB.firstName : idB}`;
                    return (
                      <span
                        key={pairKey}
                        className="px-2.5 py-1 rounded-full text-xs font-bold bg-red-50 text-christmas-red border border-red-200 flex items-center gap-1.5"
                      >
                        <span>{label}</span>
                        {!assignmentsLocked && (
                          <button
                            type="button"
                            onClick={() => {
                              setRestrictions((prev) => ({
                                ...prev,
                                excludedPairs: prev.excludedPairs.filter((k) => k !== pairKey),
                              }));
                              markDirty();
                            }}
                            className="font-bold hover:text-black"
                          >
                            ×
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}
            </div>
          )}
        </div>

        {/* Manual Match Toggle (Preserved from original App.tsx!) */}
        <div className="mb-4 flex items-center justify-between bg-white p-3 rounded-xl border border-gray-200">
          <div className="flex items-center gap-2">
            <div
              className={`w-10 h-6 rounded-full p-1 cursor-pointer transition-colors ${
                showManualMatching ? 'bg-christmas-green' : 'bg-gray-300'
              }`}
              onClick={() => setShowManualMatching(!showManualMatching)}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                  showManualMatching ? 'translate-x-4' : ''
                }`}
              ></div>
            </div>
            <span className="text-sm font-bold text-gray-700">
              Configuración Manual de Parejas
            </span>
          </div>
          {showManualMatching && (
            <span className="text-xs text-christmas-red font-bold animate-pulse">
              Modo Avanzado Activo
            </span>
          )}
        </div>

        {/* Selected Participants List using original ParticipantCard */}
        {legacyParticipants.length > 0 && (
          <div className="space-y-4 mb-6 max-h-[50vh] overflow-y-auto pr-2">
            {legacyParticipants.map((p, index) => (
              <ParticipantCard
                key={p.id}
                participant={p}
                allParticipants={legacyParticipants}
                showManualInputs={showManualMatching}
                index={index}
                onUpdate={handleUpdateLegacyParticipant}
                onRemove={handleRemoveSelected}
              />
            ))}
          </div>
        )}

        {/* Required Action Buttons (without duplicates) */}
        <div className="flex flex-wrap gap-3 pt-4 border-t border-gray-200">
          <Button
            variant="primary"
            onClick={handleGenerateDrawClick}
            disabled={busy || assignmentsLocked}
            className="flex-1 min-w-[180px]"
          >
            🎄 Generar sorteo
          </Button>

          <Button
            variant="secondary"
            onClick={() => setShowManualMatching((v) => !v)}
            className="text-sm"
          >
            🎯 Configurar parejas manualmente
          </Button>

          {assignments.length > 0 && (
            <Button
              variant="success"
              onClick={async () => {
                const budgetNum = validateExchangeConfig();
                if (budgetNum === null) return;
                const synced = syncAssignmentsWithExchangeConfig({
                  assignments: assignmentsRef.current,
                  participants: selectedSnapshotsList,
                  year,
                  exchangeDate,
                  minimumBudget: budgetNum,
                  currency,
                  messageTemplate,
                });
                if (synced.changed) {
                  assignmentsRef.current = synced.assignments;
                  setAssignments(synced.assignments);
                }
                if (status !== 'borrador' && synced.changed) {
                  await persistExchangeToFirebase(status, synced.assignments, assignmentsLocked, true);
                }
                setResultsTab('whatsapp');
                setStage(AppStage.REVEAL);
              }}
              className="text-sm"
            >
              👀 Revisar resultados
            </Button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => persistExchangeToFirebase('borrador', assignments, false)}
            className="px-4 py-3 rounded-xl font-bold text-sm bg-white text-christmas-green border border-christmas-green hover:bg-green-50"
          >
            📝 Guardar borrador
          </button>

          {assignments.length > 0 && status === 'generado' && (
            <Button variant="primary" disabled={busy} onClick={handleConfirmExchange} className="text-sm">
              <Check className="w-4 h-4" />
              <span>Confirmar intercambio</span>
            </Button>
          )}

          <Button
            variant="success"
            disabled={busy}
            onClick={() =>
              persistExchangeToFirebase(status, assignments, assignmentsLocked)
            }
            className="text-sm"
          >
            💾 Guardar intercambio en Firebase
          </Button>
        </div>
          </>
        )}
      </div>

      {/* Quick Add Participant Modal */}
      {isQuickAddOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <form
            onSubmit={handleQuickAddSubmit}
            className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border-4 border-christmas-gold space-y-3"
          >
            <h3 className="text-xl font-bold text-christmas-green">
              Agregar nuevo participante
            </h3>
            <p className="text-xs text-gray-500">
              Se guardará en el directorio permanente y quedará seleccionado para este intercambio.
            </p>
            <input
              type="text"
              required
              value={quickFirstName}
              onChange={(e) => setQuickFirstName(e.target.value)}
              placeholder="Nombres *"
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={quickLastName}
              onChange={(e) => setQuickLastName(e.target.value)}
              placeholder="Apellidos"
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={quickCountryCode}
                onChange={(e) => setQuickCountryCode(e.target.value)}
                placeholder="+51"
                className="border border-gray-300 rounded-xl px-3 py-2 text-sm"
              />
              <input
                type="tel"
                value={quickPhone}
                onChange={(e) => setQuickPhone(e.target.value)}
                placeholder="Celular (9 dígitos)"
                className="col-span-2 border border-gray-300 rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="danger" onClick={() => setIsQuickAddOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="success" disabled={busy}>
                Agregar
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Edit Phone Modal */}
      {editingPhoneSnapshot && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveInlinePhone}
            className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl border-4 border-christmas-gold space-y-3"
          >
            <h3 className="text-lg font-bold text-christmas-green">
              Editar celular de {editingPhoneSnapshot.firstName}
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={editPhoneCountry}
                onChange={(e) => setEditPhoneCountry(e.target.value)}
                className="border border-gray-300 rounded-xl px-3 py-2 text-sm"
              />
              <input
                type="tel"
                value={editPhoneValue}
                onChange={(e) => setEditPhoneValue(e.target.value)}
                placeholder="987654321"
                className="col-span-2 border border-gray-300 rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="danger"
                onClick={() => setEditingPhoneSnapshot(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="success" disabled={busy}>
                Guardar
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Paste Modal */}
      {isPasteModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl border-4 border-christmas-gold">
            <h3 className="text-xl font-bold text-christmas-green mb-2">Pegar Lista</h3>
            <p className="text-xs text-gray-500 mb-3">
              Un participante por línea (separado por espacios, comas o tabulaciones). Si el celular incluye <strong>+51</strong>, se colocará en el campo celular; si tiene otro prefijo o no es +51, te consultaremos únicamente en esos casos.
            </p>
            <textarea
              className="w-full h-44 border-2 border-gray-200 rounded-xl p-3 text-sm mb-4 resize-none"
              placeholder={'Juan Pérez +51 987654321\nMaría, Fernández, 912345678'}
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
            />
            <div className="flex gap-2 justify-end">
              <Button
                variant="danger"
                onClick={() => {
                  setIsPasteModalOpen(false);
                  setPasteContent('');
                }}
              >
                Cancelar
              </Button>
              <Button variant="success" disabled={busy} onClick={handlePasteImport}>
                Cargar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Prefix Consultation Modal (only when non-+51 prefixes exist) */}
      {importPrefixCandidates && importPrefixCandidates.length > 0 && (
        <PrefixConsultationModal
          items={importPrefixCandidates}
          onCancel={() => {
            setImportPrefixCandidates(null);
            setPendingImportEntries(null);
          }}
          onConfirm={handleConfirmImportPrefixes}
        />
      )}

      {/* Participant Historical Lookup Modal */}
      {historyModalGiverId && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border-4 border-christmas-gold">
            <h3 className="text-lg font-bold text-christmas-green mb-2">
              Historial de personas asignadas
            </h3>
            {(() => {
              const person = directoryParticipants.find((d) => d.id === historyModalGiverId);
              const list = historicalLookup.get(historyModalGiverId) || [];
              return (
                <>
                  <p className="text-xs text-gray-600 mb-3">
                    Participante: <strong>{person ? `${person.firstName} ${person.lastName}` : historyModalGiverId}</strong>
                  </p>
                  {list.length === 0 ? (
                    <div className="p-4 rounded-xl bg-gray-50 text-xs text-gray-500 mb-4">
                      Sin asignaciones registradas en intercambios confirmados anteriores.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto mb-4">
                      {list
                        .sort((a, b) => b.year - a.year)
                        .map((item, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs flex justify-between"
                          >
                            <span>
                              <strong>{item.year}</strong> — {item.title}
                            </span>
                            <span className="font-bold text-christmas-green">
                              {privacyMode ? '••••••' : item.receiverName}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </>
              );
            })()}
            <Button variant="primary" fullWidth onClick={() => setHistoryModalGiverId(null)}>
              Cerrar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
