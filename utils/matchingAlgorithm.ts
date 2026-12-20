import { ExchangeRestrictions, Match, Participant } from '../types';
import { makePairKey } from './formatters';

export interface MatchingOptions {
  participants: Participant[];
  restrictions?: ExchangeRestrictions;
  historicalBlockedEdges?: Set<string>; // "giverId->receiverId"
}

export interface MatchingResult {
  success: boolean;
  matches: Match[];
  error?: string;
}

/**
 * Ejecuta el algoritmo original de sorteo automático respetando las asignaciones manuales,
 * y aplica opcionalmente restricciones adicionales cuando el administrador las activa.
 * Cuando todas las nuevas restricciones están desactivadas, mantiene íntegramente el
 * comportamiento original del algoritmo.
 */
export function generateSecretSantaMatches({
  participants,
  restrictions,
  historicalBlockedEdges,
}: MatchingOptions): MatchingResult {
  const validParticipants = participants.filter((p) => p.name.trim() !== '');
  if (validParticipants.length < 2) {
    return { success: false, matches: [], error: 'Por favor ingresa al menos 2 nombres.' };
  }

  // 1. Validate Manual Constraints (Original validations preserved)
  const receiverCounts: Record<string, number> = {};
  let validationError: string | null = null;

  validParticipants.forEach((p) => {
    if (p.forcedReceiverId) {
      if (!validParticipants.find((v) => v.id === p.forcedReceiverId)) {
        validationError = `El participante ${p.name} tiene asignado un destinatario que ya no existe.`;
      }
      if (p.id === p.forcedReceiverId) {
        validationError = `${p.name} no puede regalarse a sí mismo.`;
      }
      receiverCounts[p.forcedReceiverId] = (receiverCounts[p.forcedReceiverId] || 0) + 1;
    }
  });

  if (validationError) {
    return { success: false, matches: [], error: validationError };
  }

  const overBooked = Object.keys(receiverCounts).filter((id) => receiverCounts[id] > 1);
  if (overBooked.length > 0) {
    const names = overBooked
      .map((id) => validParticipants.find((p) => p.id === id)?.name)
      .join(', ');
    return {
      success: false,
      matches: [],
      error: `Error: ${names} recibiría(n) más de un regalo en la configuración manual.`,
    };
  }

  const excludedSet = new Set(restrictions?.excludedPairs || []);
  const avoidReciprocal = Boolean(restrictions?.avoidReciprocal);
  const hasHistoricalBlocks = Boolean(
    restrictions && restrictions.avoidPreviousYears > 0 && historicalBlockedEdges && historicalBlockedEdges.size > 0
  );
  const hasExtraRestrictions =
    excludedSet.size > 0 || avoidReciprocal || hasHistoricalBlocks;

  // 2. Validate Manual Constraints against active optional restrictions (never silently override)
  if (hasExtraRestrictions) {
    const manualMap = new Map<string, string>();
    for (const p of validParticipants) {
      if (p.forcedReceiverId) {
        manualMap.set(p.id, p.forcedReceiverId);
      }
    }

    for (const p of validParticipants) {
      if (!p.forcedReceiverId) continue;
      const target = validParticipants.find((v) => v.id === p.forcedReceiverId);
      const pairKey = makePairKey(p.id, p.forcedReceiverId);
      if (excludedSet.has(pairKey)) {
        return {
          success: false,
          matches: [],
          error: `Conflicto con restricción: ${p.name} y ${target?.name || 'el destinatario'} tienen bloqueado asignarse entre sí. Resuelve el conflicto manualmente antes de continuar.`,
        };
      }
      if (hasHistoricalBlocks && historicalBlockedEdges?.has(`${p.id}->${p.forcedReceiverId}`)) {
        return {
          success: false,
          matches: [],
          error: `Conflicto histórico: ${p.name} ya regaló a ${target?.name || 'esta persona'} en los últimos ${restrictions?.avoidPreviousYears} año(s). Resuelve la asignación manual o ajusta la restricción.`,
        };
      }
      if (avoidReciprocal && manualMap.get(p.forcedReceiverId) === p.id) {
        return {
          success: false,
          matches: [],
          error: `Conflicto de reciprocidad: ${p.name} y ${target?.name || 'su pareja'} están asignados mutuamente de forma manual mientras la restricción de no reciprocidad está activa.`,
        };
      }
    }
  }

  // 3. Separate free givers & free receivers (Original logic preserved)
  const forcedGifterIds = new Set(
    validParticipants.filter((p) => p.forcedReceiverId).map((p) => p.id)
  );
  const takenReceiverIds = new Set(
    validParticipants.filter((p) => p.forcedReceiverId).map((p) => p.forcedReceiverId as string)
  );

  const freeGivers = validParticipants.filter((p) => !forcedGifterIds.has(p.id));
  const freeReceivers = validParticipants.filter((p) => !takenReceiverIds.has(p.id));

  if (freeGivers.length !== freeReceivers.length) {
    return {
      success: false,
      matches: [],
      error: 'Error matemático en las asignaciones manuales. Revisa quién regala a quién.',
    };
  }

  const forcedMatches: Match[] = [];
  const forcedEdgeMap = new Map<string, string>();
  validParticipants.forEach((p) => {
    if (p.forcedReceiverId) {
      forcedMatches.push({
        gifterId: p.id,
        receiverId: p.forcedReceiverId,
        isRevealed: false,
      });
      forcedEdgeMap.set(p.id, p.forcedReceiverId);
    }
  });

  const isEdgeAllowed = (
    giverId: string,
    receiverId: string,
    currentAssigned: Map<string, string>
  ): boolean => {
    if (giverId === receiverId) return false;
    if (!hasExtraRestrictions) return true;
    if (excludedSet.has(makePairKey(giverId, receiverId))) return false;
    if (hasHistoricalBlocks && historicalBlockedEdges?.has(`${giverId}->${receiverId}`)) {
      return false;
    }
    if (avoidReciprocal) {
      if (forcedEdgeMap.get(receiverId) === giverId) return false;
      if (currentAssigned.get(receiverId) === giverId) return false;
    }
    return true;
  };

  // 4. Original Monte Carlo Shuffle (500 attempts)
  for (let attempt = 0; attempt < 500; attempt++) {
    const shuffledReceivers = [...freeReceivers].sort(() => Math.random() - 0.5);
    let validRun = true;
    const tempMatches: Match[] = [];
    const currentAssigned = new Map<string, string>();

    for (let i = 0; i < freeGivers.length; i++) {
      const giverId = freeGivers[i].id;
      const receiverId = shuffledReceivers[i].id;
      if (!isEdgeAllowed(giverId, receiverId, currentAssigned)) {
        validRun = false;
        break;
      }
      currentAssigned.set(giverId, receiverId);
      tempMatches.push({
        gifterId: giverId,
        receiverId,
        isRevealed: false,
      });
    }

    if (validRun) {
      const finalMatches = [...forcedMatches, ...tempMatches].sort(() => Math.random() - 0.5);
      return { success: true, matches: finalMatches };
    }
  }

  // 5. Backtracking solver fallback ONLY when extra restrictions are enabled (finds valid solution if one exists)
  if (hasExtraRestrictions && freeGivers.length > 0) {
    const usedReceivers = new Set<string>();
    const assigned = new Map<string, string>();

    // Order givers by fewest available candidates first (MRV heuristic)
    const candidatesPerGiver = freeGivers.map((giver) => ({
      giver,
      candidates: freeReceivers.filter((r) => isEdgeAllowed(giver.id, r.id, assigned)),
    }));
    candidatesPerGiver.sort((a, b) => a.candidates.length - b.candidates.length);

    let steps = 0;
    const maxSteps = 50000;

    const solve = (idx: number): boolean => {
      if (steps++ > maxSteps) return false;
      if (idx === candidatesPerGiver.length) return true;

      const giver = candidatesPerGiver[idx].giver;
      const options = [...candidatesPerGiver[idx].candidates].sort(() => Math.random() - 0.5);

      for (const candidate of options) {
        if (usedReceivers.has(candidate.id)) continue;
        if (!isEdgeAllowed(giver.id, candidate.id, assigned)) continue;

        usedReceivers.add(candidate.id);
        assigned.set(giver.id, candidate.id);

        if (solve(idx + 1)) return true;

        usedReceivers.delete(candidate.id);
        assigned.delete(giver.id);
      }
      return false;
    };

    if (solve(0)) {
      const tempMatches: Match[] = freeGivers.map((g) => ({
        gifterId: g.id,
        receiverId: assigned.get(g.id) as string,
        isRevealed: false,
      }));
      const finalMatches = [...forcedMatches, ...tempMatches].sort(() => Math.random() - 0.5);
      return { success: true, matches: finalMatches };
    }

    return {
      success: false,
      matches: [],
      error:
        'Las restricciones históricas, exclusiones o asignaciones manuales activadas impiden encontrar una combinación válida sin repetir ni generar conflictos. Revisa o ajusta alguna restricción.',
    };
  }

  return {
    success: false,
    matches: [],
    error:
      'No se pudo encontrar una combinación válida con estas restricciones manuales. Intenta cambiar algunas asignaciones.',
  };
}
