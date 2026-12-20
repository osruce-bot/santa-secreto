import { GoogleGenAI, Type } from '@google/genai';

const PRIMARY_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODEL = 'gemini-2.0-flash';

export interface PairInput {
  gifterName: string;
  receiverName: string;
}

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY no está configurada en el servidor. Configúrala en .env.local o en las variables de entorno de Vercel.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({ apiKey });
}

export function sanitizeParticipantName(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw Object.assign(new Error(`${label} debe ser texto válido.`), { statusCode: 400 });
  }
  const cleaned = value.replace(/[\r\n\t]+/g, ' ').trim();
  if (!cleaned) {
    throw Object.assign(new Error(`${label} no puede estar vacío.`), { statusCode: 400 });
  }
  if (cleaned.length > 120) {
    throw Object.assign(new Error(`${label} excede el límite de 120 caracteres.`), {
      statusCode: 400,
    });
  }
  return cleaned;
}

function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { status?: number; statusCode?: number; message?: string };
  return (
    errObj.status === 429 ||
    errObj.statusCode === 429 ||
    Boolean(errObj.message?.includes('RESOURCE_EXHAUSTED'))
  );
}

function isDailyQuotaExhausted(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const msg = (error as { message?: string }).message || '';
  return msg.includes('GenerateRequestsPerDay') || msg.includes('per day limit exceeded');
}

export function extractUpstreamError(error: unknown): { status: number; message: string } {
  if (error && typeof error === 'object') {
    const errObj = error as { statusCode?: number; status?: number; message?: string };
    const status = errObj.statusCode || errObj.status || 500;
    const rawMessage = errObj.message || 'Error al comunicarse con la API de Gemini.';

    if (status === 400 && rawMessage.includes('API_KEY_INVALID')) {
      return {
        status: 400,
        message: 'La clave de API de Gemini no es válida. Verifica GEMINI_API_KEY en tu entorno.',
      };
    }
    if (status === 403 || rawMessage.includes('PERMISSION_DENIED')) {
      return {
        status: 403,
        message: 'Permiso denegado por la API de Gemini. Verifica GEMINI_API_KEY en tu entorno.',
      };
    }
    if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
      return {
        status: 429,
        message:
          'Se alcanzó el límite de solicitudes de Gemini. Espera un momento o usa una clave con mayor cuota.',
      };
    }
    if (status === 404 || rawMessage.includes('NOT_FOUND')) {
      return {
        status: 404,
        message: 'El modelo de Gemini solicitado no está disponible.',
      };
    }

    return {
      status: status >= 400 && status < 600 ? status : 500,
      message: rawMessage,
    };
  }

  return {
    status: 500,
    message: 'Error inesperado al generar el mensaje con Gemini.',
  };
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (isDailyQuotaExhausted(error)) {
        throw error;
      }
      const errObj = error as { status?: number };
      const status = errObj?.status;
      const isRateLimit = isRateLimitError(error);
      const isRetryable =
        isRateLimit || status === 503 || status === 500 || status === undefined;
      if (!isRetryable || attempt === maxRetries) {
        throw error;
      }
      const baseDelay = isRateLimit ? 1500 : 500;
      const jitter = Math.floor(Math.random() * 400);
      const delayMs = baseDelay * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function callModelWithFallback<T>(fn: (model: string) => Promise<T>): Promise<T> {
  try {
    return await generateWithRetry(() => fn(PRIMARY_MODEL));
  } catch (error) {
    if (isRateLimitError(error)) {
      return await generateWithRetry(() => fn(FALLBACK_MODEL));
    }
    throw error;
  }
}

export async function generateMessagesBatch(
  ai: GoogleGenAI,
  pairs: PairInput[]
): Promise<string[]> {
  const indexedPairs = pairs.map((pair, idx) => ({
    index: idx,
    gifterName: pair.gifterName,
    receiverName: pair.receiverName,
  }));

  const response = await callModelWithFallback((model) =>
    ai.models.generateContent({
      model,
      contents: `Redacta un mensaje de texto personalizado para WhatsApp para cada pareja de un intercambio de regalos.

Instrucciones Específicas para CADA mensaje:
1. Tono: Directo, elegante, cálido y claro. Varía ligeramente la redacción entre mensajes manteniendo la brevedad.
2. PROHIBIDO USAR EMOJIS. No incluyas ningún icono gráfico ni emoji.
3. Dirígete a quien regala (gifterName).
4. Indica claramente que le toca regalar a quien recibe (receiverName).
5. IMPORTANTE: El nombre de quien recibe DEBE estar escrito exactamente entre asteriscos para que WhatsApp lo ponga en negrita (ejemplo: *Juan*).

Formato esperado aproximado para cada mensaje:
"Hola <gifterName>, en el intercambio de regalos te tocó: *<receiverName>*. Prepárate para el evento."

Parejas (devuelve exactamente ${indexedPairs.length} elementos con su mismo index):
${JSON.stringify(indexedPairs)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              index: {
                type: Type.INTEGER,
                description: 'Índice de la pareja correspondiente en el arreglo de entrada.',
              },
              message: {
                type: Type.STRING,
                description:
                  'Mensaje de WhatsApp sin emojis y con el nombre del destinatario entre asteriscos.',
              },
            },
            required: ['index', 'message'],
          },
        },
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw Object.assign(new Error('Gemini devolvió una respuesta vacía.'), { statusCode: 502 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw Object.assign(new Error('No se pudo interpretar la respuesta estructurada de Gemini.'), {
      statusCode: 502,
    });
  }

  if (!Array.isArray(parsed)) {
    throw Object.assign(new Error('La respuesta de Gemini no tiene el formato de lista esperado.'), {
      statusCode: 502,
    });
  }

  const messageMap = new Map<number, string>();
  for (const item of parsed) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as { index?: unknown }).index === 'number' &&
      typeof (item as { message?: unknown }).message === 'string'
    ) {
      const idx = (item as { index: number }).index;
      const msg = (item as { message: string }).message.trim();
      if (msg) {
        messageMap.set(idx, msg);
      }
    }
  }

  const results: string[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const msg = messageMap.get(i);
    if (!msg) {
      throw Object.assign(
        new Error('Gemini no generó todos los mensajes solicitados. Intenta de nuevo.'),
        { statusCode: 502 }
      );
    }
    results.push(msg);
  }

  return results;
}
