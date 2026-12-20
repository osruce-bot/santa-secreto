export interface Participant {
  id: string;
  name: string;
  phoneNumber: string;
  forcedReceiverId?: string;
}

export interface Match {
  gifterId: string;
  receiverId: string;
  aiMessage?: string;
  isRevealed: boolean;
}

export enum AppStage {
  SETUP = 'SETUP',
  PROCESSING = 'PROCESSING',
  REVEAL = 'REVEAL'
}

export type Currency = 'S/' | 'US$';

export type ExchangeStatus =
  | 'borrador'
  | 'generado'
  | 'confirmado'
  | 'comunicado'
  | 'finalizado';

export type CommunicationStatus = 'pendiente' | 'abierto' | 'confirmado';

export type AssignmentType = 'manual' | 'automatico';

export type WhatsAppLaunchMode = 'web' | 'web_single_tab' | 'desktop' | 'mobile';

export type NavSection =
  | 'inicio'
  | 'nuevo'
  | 'directorio'
  | 'historial'
  | 'configuracion';

export interface ParticipantGroup {
  id: string;
  name: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DirectoryParticipant {
  id: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  countryCode: string;
  active: boolean;
  notes: string;
  groupId?: string;
  groupIds?: string[];
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExchangeRestrictions {
  avoidPreviousYears: 0 | 1 | 2 | 3;
  avoidReciprocal: boolean;
  excludedPairs: string[]; // normalized "idA::idB"
}

export interface ExchangeParticipantSnapshot {
  id: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  countryCode: string;
  forcedReceiverId: string;
  ownerUid: string;
  snapshotAt?: unknown;
}

export interface ExchangeAssignment {
  id: string;
  giverId: string;
  giverName: string;
  giverPhone: string;
  receiverId: string;
  receiverName: string;
  assignmentType: AssignmentType;
  isLocked: boolean;
  whatsappMessage: string;
  isCustomMessage: boolean;
  communicationStatus: CommunicationStatus;
  whatsappOpenedAt?: unknown;
  sentConfirmedAt?: unknown;
  needsUpdateWarning: boolean;
  ownerUid: string;
  updatedAt?: unknown;
}

export interface ExchangeRecord {
  id: string;
  year: number;
  title: string;
  exchangeDate: string; // YYYY-MM-DD
  minimumBudget: number;
  currency: Currency;
  status: ExchangeStatus;
  restrictions: ExchangeRestrictions;
  messageTemplate: string;
  participantCount: number;
  manualCount: number;
  autoCount: number;
  confirmedCount: number;
  assignmentsLocked: boolean;
  ownerUid: string;
  createdBy: string;
  confirmedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExchangeWithDetails {
  exchange: ExchangeRecord;
  participants: ExchangeParticipantSnapshot[];
  assignments: ExchangeAssignment[];
}

export interface AppSettings {
  id: string;
  defaultCountryCode: string;
  defaultCurrency: Currency;
  defaultMessageTemplate: string;
  privacyModeDefault: boolean;
  timezone: string;
  ownerUid: string;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'blocked';
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}