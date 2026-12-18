import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from './errors.js';
import { errorText } from './errorText.js';
import { parseLang } from '../services/notificationText.js';

/** The answer to a failed request. The app asks in Arabic and then gets every message in Arabic, also one it does not know itself. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const lang = parseLang(req.headers['accept-language']);
  const say = (message: string) => errorText(message, lang);
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: say(i.message) }));
    // A rule of the validator itself (a length, a type) has no Arabic: the general message says enough.
    res.status(400).json({ error: say('Validation failed'), details: lang === 'ar' ? details.filter((d) => /[\u0600-\u06ff]/.test(d.message)) : details });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: say(err.message), details: err.details });
    return;
  }
  console.error(err);
  res.status(500).json({ error: say('Internal server error') });
}
