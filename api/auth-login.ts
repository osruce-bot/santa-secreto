import crypto from 'node:crypto';
import type { Request, Response } from 'express';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const expectedUser = (process.env.APP_LOGIN_USER || 'orusso').trim();
  const expectedPass = process.env.APP_LOGIN_PASS || 'Zafiro641';

  if (safeEqual(username, expectedUser) && safeEqual(password, expectedPass)) {
    res.status(200).json({ ok: true });
    return;
  }

  res.status(401).json({ ok: false, error: 'Usuario o contraseña incorrectos.' });
}
