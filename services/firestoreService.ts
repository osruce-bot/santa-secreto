import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  AppSettings,
  CommunicationStatus,
  Currency,
  DirectoryParticipant,
  ExchangeAssignment,
  ExchangeParticipantSnapshot,
  ExchangeRecord,
  ExchangeWithDetails,
  ParticipantGroup,
  UserProfile,
} from '../types';
import {
  DEFAULT_WHATSAPP_TEMPLATE,
  LIMA_TIMEZONE,
  generateSafeId,
} from '../utils/formatters';

export const ROOT_ADMIN_EMAIL = 'osruce@gmail.com';
export const CREDENTIAL_ADMIN_EMAIL = 'orusso@santasecreto.app';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function clampStr(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function isRootAdminEmail(email?: string | null): boolean {
  const lower = (email || '').toLowerCase();
  return lower === ROOT_ADMIN_EMAIL || lower === CREDENTIAL_ADMIN_EMAIL;
}

function isUserSessionValid(user: typeof auth.currentUser): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified || (user.email || '').toLowerCase() === CREDENTIAL_ADMIN_EMAIL);
}

function requireUser() {
  const user = auth.currentUser;
  if (!isUserSessionValid(user)) {
    throw new Error('Debes iniciar sesión con un usuario autorizado.');
  }
  return user!;
}

// ---------- Authorization ----------

export async function checkUserAuthorized(uid: string, email: string | null): Promise<boolean> {
  if (isRootAdminEmail(email)) return true;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return false;
    const data = snap.data() as UserProfile;
    return data.role === 'admin' && data.active === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncOwnUserProfile(): Promise<void> {
  const user = auth.currentUser;
  if (!isUserSessionValid(user) || !user?.email) return;
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        email: clampStr(user.email, 160),
        displayName: clampStr(user.displayName || user.email, 160),
        updatedAt: serverTimestamp(),
      });
    } else if (isRootAdminEmail(user.email)) {
      await setDoc(ref, {
        uid: clampStr(user.uid, 128),
        email: clampStr(user.email, 160),
        displayName: clampStr(user.displayName || 'Administrador', 160),
        role: 'admin',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAuthorizedUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const user = auth.currentUser;
  if (!user || !isRootAdminEmail(user.email)) {
    onData([]);
    return () => {};
  }
  const path = 'users';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserProfile);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveAuthorizedUser(input: {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'blocked';
  active: boolean;
}): Promise<void> {
  const user = requireUser();
  if (!isRootAdminEmail(user.email)) {
    throw new Error('Solo el administrador principal puede gestionar usuarios autorizados.');
  }
  const cleanUid = clampStr(input.uid, 128);
  const path = `users/${cleanUid}`;
  try {
    const ref = doc(db, 'users', cleanUid);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        email: clampStr(input.email, 160),
        displayName: clampStr(input.displayName, 160),
        role: input.role,
        active: input.active,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: cleanUid,
        email: clampStr(input.email, 160),
        displayName: clampStr(input.displayName, 160),
        role: input.role,
        active: input.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAuthorizedUser(uid: string): Promise<void> {
  const user = requireUser();
  if (!isRootAdminEmail(user.email)) {
    throw new Error('Solo el administrador principal puede eliminar usuarios.');
  }
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Participant Groups ----------

export function subscribeParticipantGroups(
  onData: (list: ParticipantGroup[]) => void,
  onError?: (err: Error) => void
): () => void {
  const user = auth.currentUser;
  if (!isUserSessionValid(user)) {
    onData([]);
    return () => {};
  }
  const path = 'participantGroups';
  const q = isRootAdminEmail(user!.email)
    ? query(collection(db, path))
    : query(collection(db, path), where('ownerUid', '==', user.uid));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as ParticipantGroup)
        .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createParticipantGroup(name: string): Promise<ParticipantGroup> {
  const user = requireUser();
  const cleanName = clampStr(name, 80);
  if (!cleanName) {
    throw new Error('El nombre del grupo no puede estar vacío.');
  }
  const id = generateSafeId('grp');
  const path = `participantGroups/${id}`;
  const payload = {
    id,
    name: cleanName,
    ownerUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'participantGroups', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateParticipantGroup(id: string, name: string): Promise<void> {
  requireUser();
  const cleanName = clampStr(name, 80);
  if (!cleanName) {
    throw new Error('El nombre del grupo no puede estar vacío.');
  }
  const path = `participantGroups/${id}`;
  try {
    await updateDoc(doc(db, 'participantGroups', id), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function getParticipantGroupIds(p: Pick<DirectoryParticipant, 'groupId' | 'groupIds'>): string[] {
  if (Array.isArray(p.groupIds)) {
    return Array.from(new Set(p.groupIds.map((id) => id.trim()).filter(Boolean)));
  }
  const single = (p.groupId || '').trim();
  return single ? [single] : [];
}

export async function deleteParticipantGroup(
  id: string,
  members: Array<Pick<DirectoryParticipant, 'id' | 'groupId' | 'groupIds'>>
): Promise<void> {
  requireUser();
  const path = `participantGroups/${id}`;
  try {
    const chunkSize = 350;
    for (let i = 0; i < members.length; i += chunkSize) {
      const chunk = members.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const m of chunk) {
        const nextGroupIds = getParticipantGroupIds(m).filter((gid) => gid !== id);
        batch.update(doc(db, 'participants', m.id), {
          groupId: nextGroupIds[0] || '',
          groupIds: nextGroupIds,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'participantGroups', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Participants Directory ----------

export function subscribeDirectoryParticipants(
  onData: (list: DirectoryParticipant[]) => void,
  onError?: (err: Error) => void
): () => void {
  const user = auth.currentUser;
  if (!isUserSessionValid(user)) {
    onData([]);
    return () => {};
  }
  const path = 'participants';
  const q = isRootAdminEmail(user!.email)
    ? query(collection(db, path))
    : query(collection(db, path), where('ownerUid', '==', user.uid));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as DirectoryParticipant);
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createDirectoryParticipant(input: {
  id?: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  countryCode: string;
  active?: boolean;
  notes?: string;
  groupId?: string;
  groupIds?: string[];
}): Promise<DirectoryParticipant> {
  const user = requireUser();
  const id = clampStr(input.id || generateSafeId('part'), 128);
  const path = `participants/${id}`;
  const cleanGroupIds = Array.isArray(input.groupIds)
    ? Array.from(new Set(input.groupIds.map((g) => clampStr(g, 128)).filter(Boolean))).slice(0, 50)
    : input.groupId
      ? [clampStr(input.groupId, 128)].filter(Boolean)
      : [];
  const payload = {
    id,
    firstName: clampStr(input.firstName, 100) || 'Participante',
    lastName: clampStr(input.lastName, 100),
    phoneNumber: clampStr(input.phoneNumber, 30),
    countryCode: clampStr(input.countryCode || '+51', 8) || '+51',
    active: input.active ?? true,
    notes: clampStr(input.notes, 500),
    groupId: cleanGroupIds[0] || '',
    groupIds: cleanGroupIds,
    ownerUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'participants', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDirectoryParticipant(
  id: string,
  updates: Partial<
    Pick<
      DirectoryParticipant,
      'firstName' | 'lastName' | 'phoneNumber' | 'countryCode' | 'active' | 'notes' | 'groupId' | 'groupIds'
    >
  >
): Promise<void> {
  requireUser();
  const path = `participants/${id}`;
  const cleanUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.firstName !== undefined) cleanUpdates.firstName = clampStr(updates.firstName, 100) || 'Participante';
  if (updates.lastName !== undefined) cleanUpdates.lastName = clampStr(updates.lastName, 100);
  if (updates.phoneNumber !== undefined) cleanUpdates.phoneNumber = clampStr(updates.phoneNumber, 30);
  if (updates.countryCode !== undefined) cleanUpdates.countryCode = clampStr(updates.countryCode, 8) || '+51';
  if (updates.active !== undefined) cleanUpdates.active = Boolean(updates.active);
  if (updates.notes !== undefined) cleanUpdates.notes = clampStr(updates.notes, 500);
  if (updates.groupIds !== undefined) {
    const cleanGroupIds = Array.from(
      new Set(updates.groupIds.map((g) => clampStr(g, 128)).filter(Boolean))
    ).slice(0, 50);
    cleanUpdates.groupIds = cleanGroupIds;
    cleanUpdates.groupId = cleanGroupIds[0] || '';
  } else if (updates.groupId !== undefined) {
    const single = clampStr(updates.groupId, 128);
    cleanUpdates.groupId = single;
    cleanUpdates.groupIds = single ? [single] : [];
  }

  try {
    await updateDoc(doc(db, 'participants', id), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDirectoryParticipant(id: string): Promise<void> {
  requireUser();
  const path = `participants/${id}`;
  try {
    await deleteDoc(doc(db, 'participants', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bulkCreateDirectoryParticipants(
  items: Array<{
    firstName: string;
    lastName: string;
    phoneNumber: string;
    countryCode: string;
    notes?: string;
    active?: boolean;
    groupId?: string;
  }>
): Promise<number> {
  const user = requireUser();
  if (items.length === 0) return 0;

  const path = 'participants';
  try {
    const chunkSize = 350;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const id = generateSafeId('part');
        batch.set(doc(db, 'participants', id), {
          id,
          firstName: clampStr(item.firstName, 100) || 'Participante',
          lastName: clampStr(item.lastName, 100),
          phoneNumber: clampStr(item.phoneNumber, 30),
          countryCode: clampStr(item.countryCode || '+51', 8) || '+51',
          active: item.active ?? true,
          notes: clampStr(item.notes, 500),
          groupId: clampStr(item.groupId, 128),
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- Exchanges & Subcollections ----------

export function subscribeExchanges(
  onData: (exchanges: ExchangeRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const user = auth.currentUser;
  if (!isUserSessionValid(user)) {
    onData([]);
    return () => {};
  }
  const path = 'exchanges';
  const q = isRootAdminEmail(user!.email)
    ? query(collection(db, path), orderBy('updatedAt', 'desc'))
    : query(collection(db, path), where('ownerUid', '==', user.uid));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ExchangeRecord);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function getExchangeDetails(exchangeId: string): Promise<ExchangeWithDetails | null> {
  const user = requireUser();
  const exPath = `exchanges/${exchangeId}`;
  try {
    const exSnap = await getDoc(doc(db, 'exchanges', exchangeId));
    if (!exSnap.exists()) return null;
    const exchange = exSnap.data() as ExchangeRecord;

    const partColPath = `exchanges/${exchangeId}/participants`;
    const partQ = isRootAdminEmail(user.email)
      ? collection(db, 'exchanges', exchangeId, 'participants')
      : query(collection(db, 'exchanges', exchangeId, 'participants'), where('ownerUid', '==', user.uid));
    const partSnap = await getDocs(partQ);
    const participants = partSnap.docs.map((d) => d.data() as ExchangeParticipantSnapshot);

    const assignQ = isRootAdminEmail(user.email)
      ? collection(db, 'exchanges', exchangeId, 'assignments')
      : query(collection(db, 'exchanges', exchangeId, 'assignments'), where('ownerUid', '==', user.uid));
    const assignSnap = await getDocs(assignQ);
    const assignments = assignSnap.docs.map((d) => d.data() as ExchangeAssignment);

    void partColPath;
    return { exchange, participants, assignments };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, exPath);
  }
}

export async function saveExchangeWithDetails(params: {
  exchange: Omit<ExchangeRecord, 'ownerUid' | 'createdBy' | 'createdAt' | 'updatedAt'> & {
    ownerUid?: string;
    createdBy?: string;
    createdAt?: unknown;
  };
  participants: Array<Omit<ExchangeParticipantSnapshot, 'ownerUid' | 'snapshotAt'>>;
  assignments: Array<Omit<ExchangeAssignment, 'ownerUid' | 'updatedAt'>>;
  markConfirmedNow?: boolean;
}): Promise<string> {
  const user = requireUser();
  const exchangeId = clampStr(params.exchange.id || generateSafeId('exch'), 128);
  const exPath = `exchanges/${exchangeId}`;

  try {
    const exRef = doc(db, 'exchanges', exchangeId);
    const existingEx = await getDoc(exRef);

    const confirmedCount = params.assignments.filter(
      (a) => a.communicationStatus === 'confirmado'
    ).length;
    const manualCount = params.assignments.filter((a) => a.assignmentType === 'manual').length;
    const autoCount = params.assignments.filter((a) => a.assignmentType === 'automatico').length;

    const cleanRestrictions = {
      avoidPreviousYears: params.exchange.restrictions.avoidPreviousYears,
      avoidReciprocal: Boolean(params.exchange.restrictions.avoidReciprocal),
      excludedPairs: params.exchange.restrictions.excludedPairs.slice(0, 100),
    };

    if (existingEx.exists()) {
      const existingData = existingEx.data() as ExchangeRecord;
      const updatePayload: Record<string, unknown> = {
        year: Math.trunc(params.exchange.year),
        title: clampStr(params.exchange.title, 160) || `Intercambio de regalos ${params.exchange.year}`,
        exchangeDate: clampStr(params.exchange.exchangeDate, 10),
        minimumBudget: Number(params.exchange.minimumBudget),
        currency: params.exchange.currency,
        status: params.exchange.status,
        restrictions: cleanRestrictions,
        messageTemplate: clampStr(params.exchange.messageTemplate, 2000) || DEFAULT_WHATSAPP_TEMPLATE,
        participantCount: params.participants.length,
        manualCount,
        autoCount,
        confirmedCount,
        assignmentsLocked: Boolean(params.exchange.assignmentsLocked),
        updatedAt: serverTimestamp(),
      };
      if (params.markConfirmedNow && !existingData.confirmedAt) {
        updatePayload.confirmedAt = serverTimestamp();
      }
      await updateDoc(exRef, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        id: exchangeId,
        year: Math.trunc(params.exchange.year),
        title: clampStr(params.exchange.title, 160) || `Intercambio de regalos ${params.exchange.year}`,
        exchangeDate: clampStr(params.exchange.exchangeDate, 10),
        minimumBudget: Number(params.exchange.minimumBudget),
        currency: params.exchange.currency,
        status: params.exchange.status,
        restrictions: cleanRestrictions,
        messageTemplate: clampStr(params.exchange.messageTemplate, 2000) || DEFAULT_WHATSAPP_TEMPLATE,
        participantCount: params.participants.length,
        manualCount,
        autoCount,
        confirmedCount,
        assignmentsLocked: Boolean(params.exchange.assignmentsLocked),
        ownerUid: user.uid,
        createdBy: clampStr(user.email || user.uid, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.markConfirmedNow) {
        createPayload.confirmedAt = serverTimestamp();
      }
      await setDoc(exRef, createPayload);
    }

    // Read existing subcollections to remove stale docs
    const partQ = isRootAdminEmail(user.email)
      ? collection(db, 'exchanges', exchangeId, 'participants')
      : query(collection(db, 'exchanges', exchangeId, 'participants'), where('ownerUid', '==', user.uid));
    const assignQ = isRootAdminEmail(user.email)
      ? collection(db, 'exchanges', exchangeId, 'assignments')
      : query(collection(db, 'exchanges', exchangeId, 'assignments'), where('ownerUid', '==', user.uid));

    const [existingPartSnap, existingAssignSnap] = await Promise.all([
      getDocs(partQ),
      getDocs(assignQ),
    ]);

    const newPartIds = new Set(params.participants.map((p) => clampStr(p.id, 128)));
    const newAssignIds = new Set(params.assignments.map((a) => clampStr(a.id, 128)));

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    existingPartSnap.docs.forEach((d) => {
      if (!newPartIds.has(d.id)) {
        ops.push((b) => b.delete(d.ref));
      }
    });

    existingAssignSnap.docs.forEach((d) => {
      if (!newAssignIds.has(d.id)) {
        ops.push((b) => b.delete(d.ref));
      }
    });

    const existingPartMap = new Map(existingPartSnap.docs.map((d) => [d.id, d.data()]));
    for (const p of params.participants) {
      const pid = clampStr(p.id, 128);
      const ref = doc(db, 'exchanges', exchangeId, 'participants', pid);
      const prev = existingPartMap.get(pid);
      if (prev) {
        ops.push((b) =>
          b.update(ref, {
            firstName: clampStr(p.firstName, 100) || 'Participante',
            lastName: clampStr(p.lastName, 100),
            phoneNumber: clampStr(p.phoneNumber, 30),
            countryCode: clampStr(p.countryCode || '+51', 8) || '+51',
            forcedReceiverId: clampStr(p.forcedReceiverId, 128),
            snapshotAt: serverTimestamp(),
          })
        );
      } else {
        ops.push((b) =>
          b.set(ref, {
            id: pid,
            firstName: clampStr(p.firstName, 100) || 'Participante',
            lastName: clampStr(p.lastName, 100),
            phoneNumber: clampStr(p.phoneNumber, 30),
            countryCode: clampStr(p.countryCode || '+51', 8) || '+51',
            forcedReceiverId: clampStr(p.forcedReceiverId, 128),
            ownerUid: user.uid,
            snapshotAt: serverTimestamp(),
          })
        );
      }
    }

    const existingAssignMap = new Map(existingAssignSnap.docs.map((d) => [d.id, d.data()]));
    for (const a of params.assignments) {
      const aid = clampStr(a.id, 128);
      const ref = doc(db, 'exchanges', exchangeId, 'assignments', aid);
      const prev = existingAssignMap.get(aid) as ExchangeAssignment | undefined;
      const baseFields = {
        giverId: clampStr(a.giverId, 128),
        giverName: clampStr(a.giverName, 200),
        giverPhone: clampStr(a.giverPhone, 35),
        receiverId: clampStr(a.receiverId, 128),
        receiverName: clampStr(a.receiverName, 200),
        assignmentType: a.assignmentType,
        isLocked: Boolean(a.isLocked),
        whatsappMessage: clampStr(a.whatsappMessage, 2500),
        isCustomMessage: Boolean(a.isCustomMessage),
        communicationStatus: a.communicationStatus,
        whatsappOpenedAt: a.whatsappOpenedAt ?? null,
        sentConfirmedAt: a.sentConfirmedAt ?? null,
        needsUpdateWarning: Boolean(a.needsUpdateWarning),
        updatedAt: serverTimestamp(),
      };

      if (prev) {
        // If assignment is currently locked in DB and we are changing receiver, unlock first in a separate batch or set isLocked false
        ops.push((b) => b.update(ref, baseFields));
      } else {
        ops.push((b) =>
          b.set(ref, {
            id: aid,
            ...baseFields,
            ownerUid: user.uid,
          })
        );
      }
    }

    // Commit in chunks of 300
    for (let i = 0; i < ops.length; i += 300) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 300)) {
        op(batch);
      }
      await batch.commit();
    }

    return exchangeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, exPath);
  }
}

export async function updateAssignmentCommunication(params: {
  exchangeId: string;
  assignmentId: string;
  status?: CommunicationStatus;
  markOpenedNow?: boolean;
  markConfirmedNow?: boolean;
  whatsappMessage?: string;
  isCustomMessage?: boolean;
  needsUpdateWarning?: boolean;
  confirmedCountTotal: number;
  exchangeStatus?: ExchangeRecord['status'];
}): Promise<void> {
  requireUser();
  const path = `exchanges/${params.exchangeId}/assignments/${params.assignmentId}`;
  try {
    const assignRef = doc(db, 'exchanges', params.exchangeId, 'assignments', params.assignmentId);
    const updates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (params.status !== undefined) updates.communicationStatus = params.status;
    if (params.markOpenedNow) updates.whatsappOpenedAt = serverTimestamp();
    if (params.markConfirmedNow) updates.sentConfirmedAt = serverTimestamp();
    if (params.whatsappMessage !== undefined) updates.whatsappMessage = clampStr(params.whatsappMessage, 2500);
    if (params.isCustomMessage !== undefined) updates.isCustomMessage = params.isCustomMessage;
    if (params.needsUpdateWarning !== undefined) updates.needsUpdateWarning = params.needsUpdateWarning;

    await updateDoc(assignRef, updates);

    const exRef = doc(db, 'exchanges', params.exchangeId);
    const exUpdates: Record<string, unknown> = {
      confirmedCount: params.confirmedCountTotal,
      updatedAt: serverTimestamp(),
    };
    if (params.exchangeStatus !== undefined) {
      exUpdates.status = params.exchangeStatus;
    }
    await updateDoc(exRef, exUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncExchangeAssignmentMessages(params: {
  exchangeId: string;
  assignments: Array<{
    id: string;
    giverName: string;
    giverPhone: string;
    whatsappMessage: string;
    isCustomMessage: boolean;
  }>;
  exchangeTemplate?: string;
  minimumBudget?: number;
  currency?: Currency;
}): Promise<void> {
  requireUser();
  if (
    params.assignments.length === 0 &&
    !params.exchangeTemplate &&
    !params.minimumBudget
  ) {
    return;
  }
  const path = `exchanges/${params.exchangeId}`;
  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    if (params.exchangeTemplate || (params.minimumBudget && params.minimumBudget > 0)) {
      const exPatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (params.exchangeTemplate) {
        exPatch.messageTemplate =
          clampStr(params.exchangeTemplate, 2000) || DEFAULT_WHATSAPP_TEMPLATE;
      }
      if (params.minimumBudget && params.minimumBudget > 0) {
        exPatch.minimumBudget = Number(params.minimumBudget);
      }
      if (params.currency) {
        exPatch.currency = params.currency;
      }
      ops.push((b) => b.update(doc(db, 'exchanges', params.exchangeId), exPatch));
    }
    for (const a of params.assignments) {
      ops.push((b) =>
        b.update(doc(db, 'exchanges', params.exchangeId, 'assignments', a.id), {
          giverName: clampStr(a.giverName, 200),
          giverPhone: clampStr(a.giverPhone, 35),
          whatsappMessage: clampStr(a.whatsappMessage, 2500),
          isCustomMessage: Boolean(a.isCustomMessage),
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (let i = 0; i < ops.length; i += 300) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 300)) {
        op(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setExchangeAssignmentsLock(
  exchangeId: string,
  assignmentIds: string[],
  locked: boolean
): Promise<void> {
  requireUser();
  const path = `exchanges/${exchangeId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'exchanges', exchangeId), {
      assignmentsLocked: locked,
      updatedAt: serverTimestamp(),
    });
    for (const aid of assignmentIds) {
      batch.update(doc(db, 'exchanges', exchangeId, 'assignments', aid), {
        isLocked: locked,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExchangeAndDetails(exchangeId: string): Promise<void> {
  const user = requireUser();
  const path = `exchanges/${exchangeId}`;
  try {
    const partQ = isRootAdminEmail(user.email)
      ? collection(db, 'exchanges', exchangeId, 'participants')
      : query(collection(db, 'exchanges', exchangeId, 'participants'), where('ownerUid', '==', user.uid));
    const assignQ = isRootAdminEmail(user.email)
      ? collection(db, 'exchanges', exchangeId, 'assignments')
      : query(collection(db, 'exchanges', exchangeId, 'assignments'), where('ownerUid', '==', user.uid));

    const [pSnap, aSnap] = await Promise.all([getDocs(partQ), getDocs(assignQ)]);
    const allRefs = [...pSnap.docs.map((d) => d.ref), ...aSnap.docs.map((d) => d.ref)];

    for (let i = 0; i < allRefs.length; i += 300) {
      const batch = writeBatch(db);
      allRefs.slice(i, i + 300).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    await deleteDoc(doc(db, 'exchanges', exchangeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getHistoricalBlockedEdges(
  exchanges: ExchangeRecord[],
  targetYear: number,
  yearsBack: 0 | 1 | 2 | 3,
  excludeExchangeId?: string
): Promise<{
  blockedEdges: Set<string>;
  historyByGiver: Map<string, Array<{ year: number; title: string; receiverId: string; receiverName: string }>>;
}> {
  const blockedEdges = new Set<string>();
  const historyByGiver = new Map<
    string,
    Array<{ year: number; title: string; receiverId: string; receiverName: string }>
  >();

  const relevantExchanges = exchanges.filter(
    (ex) =>
      ex.id !== excludeExchangeId &&
      ['confirmado', 'comunicado', 'finalizado'].includes(ex.status) &&
      ex.year < targetYear
  );

  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return { blockedEdges, historyByGiver };
  }

  for (const ex of relevantExchanges) {
    try {
      const assignQ = isRootAdminEmail(user.email)
        ? collection(db, 'exchanges', ex.id, 'assignments')
        : query(collection(db, 'exchanges', ex.id, 'assignments'), where('ownerUid', '==', user.uid));
      const snap = await getDocs(assignQ);
      snap.docs.forEach((d) => {
        const a = d.data() as ExchangeAssignment;
        const list = historyByGiver.get(a.giverId) || [];
        list.push({
          year: ex.year,
          title: ex.title,
          receiverId: a.receiverId,
          receiverName: a.receiverName,
        });
        historyByGiver.set(a.giverId, list);

        if (yearsBack > 0 && ex.year >= targetYear - yearsBack) {
          blockedEdges.add(`${a.giverId}->${a.receiverId}`);
        }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `exchanges/${ex.id}/assignments`);
    }
  }

  return { blockedEdges, historyByGiver };
}

// ---------- Settings ----------

export function subscribeSettings(
  onData: (settings: AppSettings) => void,
  onError?: (err: Error) => void
): () => void {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return () => {};
  }
  const settingId = isRootAdminEmail(user.email) ? 'global' : `user_${user.uid}`;
  const path = `settings/${settingId}`;

  return onSnapshot(
    doc(db, 'settings', settingId),
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as AppSettings);
      } else {
        onData({
          id: settingId,
          defaultCountryCode: '+51',
          defaultCurrency: 'S/',
          defaultMessageTemplate: DEFAULT_WHATSAPP_TEMPLATE,
          privacyModeDefault: false,
          timezone: LIMA_TIMEZONE,
          ownerUid: user.uid,
        });
      }
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveSettings(
  updates: Omit<AppSettings, 'id' | 'ownerUid' | 'updatedAt'>
): Promise<void> {
  const user = requireUser();
  const settingId = isRootAdminEmail(user.email) ? 'global' : `user_${user.uid}`;
  const path = `settings/${settingId}`;
  try {
    const ref = doc(db, 'settings', settingId);
    const snap = await getDoc(ref);
    const clean = {
      defaultCountryCode: clampStr(updates.defaultCountryCode || '+51', 8) || '+51',
      defaultCurrency: updates.defaultCurrency,
      defaultMessageTemplate: clampStr(updates.defaultMessageTemplate, 2000) || DEFAULT_WHATSAPP_TEMPLATE,
      privacyModeDefault: Boolean(updates.privacyModeDefault),
      timezone: clampStr(updates.timezone || LIMA_TIMEZONE, 60) || LIMA_TIMEZONE,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, clean);
    } else {
      await setDoc(ref, {
        id: settingId,
        ...clean,
        ownerUid: user.uid,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function exportFullBackupData(
  participants: DirectoryParticipant[],
  exchanges: ExchangeRecord[],
  settings: AppSettings | null
) {
  const detailedExchanges: ExchangeWithDetails[] = [];
  for (const ex of exchanges) {
    const details = await getExchangeDetails(ex.id);
    if (details) {
      detailedExchanges.push(details);
    }
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    participants,
    exchanges: detailedExchanges,
    settings,
  };
}

export async function restoreFullBackupData(payload: {
  participants: DirectoryParticipant[];
  exchanges: ExchangeWithDetails[];
  settings?: AppSettings | null;
}): Promise<{ participantsRestored: number; exchangesRestored: number }> {
  const user = requireUser();
  let participantsRestored = 0;
  let exchangesRestored = 0;

  // 1. Restore directory participants safely
  for (const p of payload.participants) {
    const id = clampStr(p.id || generateSafeId('part'), 128);
    const ref = doc(db, 'participants', id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        firstName: clampStr(p.firstName, 100) || 'Participante',
        lastName: clampStr(p.lastName, 100),
        phoneNumber: clampStr(p.phoneNumber, 30),
        countryCode: clampStr(p.countryCode || '+51', 8) || '+51',
        active: Boolean(p.active),
        notes: clampStr(p.notes, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        firstName: clampStr(p.firstName, 100) || 'Participante',
        lastName: clampStr(p.lastName, 100),
        phoneNumber: clampStr(p.phoneNumber, 30),
        countryCode: clampStr(p.countryCode || '+51', 8) || '+51',
        active: Boolean(p.active),
        notes: clampStr(p.notes, 500),
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    participantsRestored++;
  }

  // 2. Restore exchanges safely
  for (const exItem of payload.exchanges) {
    await saveExchangeWithDetails({
      exchange: {
        ...exItem.exchange,
        assignmentsLocked: Boolean(exItem.exchange.assignmentsLocked),
      },
      participants: exItem.participants.map((p) => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        phoneNumber: p.phoneNumber,
        countryCode: p.countryCode,
        forcedReceiverId: p.forcedReceiverId || '',
      })),
      assignments: exItem.assignments.map((a) => ({
        id: a.id,
        giverId: a.giverId,
        giverName: a.giverName,
        giverPhone: a.giverPhone,
        receiverId: a.receiverId,
        receiverName: a.receiverName,
        assignmentType: a.assignmentType,
        isLocked: Boolean(a.isLocked),
        whatsappMessage: a.whatsappMessage,
        isCustomMessage: Boolean(a.isCustomMessage),
        communicationStatus: a.communicationStatus,
        whatsappOpenedAt: null,
        sentConfirmedAt: null,
        needsUpdateWarning: Boolean(a.needsUpdateWarning),
      })),
    });
    exchangesRestored++;
  }

  // 3. Restore settings if present
  if (payload.settings) {
    await saveSettings({
      defaultCountryCode: payload.settings.defaultCountryCode || '+51',
      defaultCurrency: payload.settings.defaultCurrency || 'S/',
      defaultMessageTemplate: payload.settings.defaultMessageTemplate || DEFAULT_WHATSAPP_TEMPLATE,
      privacyModeDefault: Boolean(payload.settings.privacyModeDefault),
      timezone: payload.settings.timezone || LIMA_TIMEZONE,
    });
  }

  return { participantsRestored, exchangesRestored };
}
