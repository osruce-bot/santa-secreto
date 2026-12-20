import type { Request, Response } from 'express';
import {
  callModelWithFallback,
  extractUpstreamError,
  getAiClient,
  sanitizeParticipantName,
} from './_gemini.js';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const gifterName = sanitizeParticipantName(req.body?.gifterName, 'gifterName');
    const receiverName = sanitizeParticipantName(req.body?.receiverName, 'receiverName');

    const ai = getAiClient();
    const response = await callModelWithFallback((model) =>
      ai.models.generateContent({
        model,
        contents: `Redacta un mensaje de texto para WhatsApp sobre un intercambio de regalos.

Instrucciones Específicas:
1. Tono: Directo, elegante y claro.
2. PROHIBIDO USAR EMOJIS. No incluyas ningún icono gráfico.
3. Dirígete a: ${gifterName}.
4. Indica claramente que le toca regalar a: ${receiverName}.
5. IMPORTANTE: El nombre "${receiverName}" DEBE estar escrito entre asteriscos para que WhatsApp lo ponga en negrita (ejemplo: *Juan*).

Formato esperado aproximado:
"Hola ${gifterName}, en el intercambio de regalos te tocó: *${receiverName}*. Prepárate para el evento."`,
      })
    );

    const message = response.text?.trim();
    if (!message) {
      res.status(502).json({ error: 'Gemini devolvió una respuesta vacía.' });
      return;
    }

    res.status(200).json({ message });
  } catch (error) {
    const { status, message } = extractUpstreamError(error);
    console.error('Error in /api/christmas-message:', status, message);
    res.status(status).json({ error: message });
  }
}
