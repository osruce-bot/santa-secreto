import type { Request, Response } from 'express';
import {
  PairInput,
  extractUpstreamError,
  generateMessagesBatch,
  getAiClient,
  sanitizeParticipantName,
} from './_gemini.js';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const rawPairs = req.body?.pairs;
    if (!Array.isArray(rawPairs) || rawPairs.length === 0) {
      res.status(400).json({ error: 'pairs debe ser una lista no vacía.' });
      return;
    }
    if (rawPairs.length > 100) {
      res.status(400).json({ error: 'Se admite un máximo de 100 parejas por sorteo.' });
      return;
    }

    const sanitizedPairs: PairInput[] = rawPairs.map((pair, idx) => ({
      gifterName: sanitizeParticipantName(pair?.gifterName, `pairs[${idx}].gifterName`),
      receiverName: sanitizeParticipantName(pair?.receiverName, `pairs[${idx}].receiverName`),
    }));

    const ai = getAiClient();
    const chunkSize = 20;
    const allMessages: string[] = [];

    for (let start = 0; start < sanitizedPairs.length; start += chunkSize) {
      const chunk = sanitizedPairs.slice(start, start + chunkSize);
      const chunkMessages = await generateMessagesBatch(ai, chunk);
      allMessages.push(...chunkMessages);
    }

    res.status(200).json({ messages: allMessages });
  } catch (error) {
    const { status, message } = extractUpstreamError(error);
    console.error('Error in /api/christmas-messages:', status, message);
    res.status(status).json({ error: message });
  }
}
