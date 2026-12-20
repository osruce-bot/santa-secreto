export interface ChristmasMessagePair {
  gifterName: string;
  receiverName: string;
}

export const generateChristmasMessages = async (
  pairs: ChristmasMessagePair[]
): Promise<string[]> => {
  if (pairs.length === 0) return [];

  const response = await fetch('/api/christmas-messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ pairs }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string' && data.error
        ? data.error
        : 'No se pudieron generar los mensajes navideños con IA.'
    );
  }

  if (
    !Array.isArray(data?.messages) ||
    data.messages.length !== pairs.length ||
    data.messages.some((m: unknown) => typeof m !== 'string' || !m.trim())
  ) {
    throw new Error('La respuesta del servidor no incluyó todos los mensajes válidos.');
  }

  return data.messages.map((m: string) => m.trim());
};

export const generateChristmasMessage = async (
  gifterName: string,
  receiverName: string
): Promise<string> => {
  const response = await fetch('/api/christmas-message', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ gifterName, receiverName }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string' && data.error
        ? data.error
        : 'No se pudo generar el mensaje navideño con IA.'
    );
  }

  if (typeof data?.message !== 'string' || !data.message.trim()) {
    throw new Error('La respuesta del servidor no incluyó un mensaje válido.');
  }

  return data.message.trim();
};