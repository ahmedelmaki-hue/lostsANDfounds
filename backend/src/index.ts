import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { ZodError } from 'zod';
import { env } from './config.js';
import { HttpError } from './lib/errors.js';
import { aiEnabled, aiModel } from './ai/claude.js';
import { recoverPendingJobs, startRecoveryTimer, sweepOpenReports } from './matching/queue.js';
import { reportsRouter } from './routes/reports.js';
import { searchRouter } from './routes/search.js';
import { conversationsRouter } from './routes/conversations.js';
import { claimsRouter } from './routes/claims.js';
import { meRouter } from './routes/me.js';
import { adminRouter } from './routes/admin.js';
import { staffRouter } from './routes/staff.js';
import { hooksRouter } from './routes/hooks.js';
import { pushStatus } from './services/notify.js';

const cfg = env();
const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(morgan('dev'));
app.use(
  cors({
    // Tolerate a pasted trailing slash ("https://x.onrender.com/"): browsers send the origin without it.
    origin: cfg.CORS_ORIGINS.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
    credentials: false,
  }),
);

// The SMS hook needs the raw body for signature verification, so mount it before express.json().
app.use(hooksRouter);
app.use(express.json({ limit: '256kb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, ai: aiEnabled() ? aiModel() : 'disabled', push: pushStatus(), time: new Date().toISOString() });
});

app.use(reportsRouter);
app.use(searchRouter);
app.use(conversationsRouter);
app.use(claimsRouter);
app.use(meRouter);
app.use(staffRouter);
app.use(adminRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Express 5 forwards rejected promises from async handlers here.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Validation failed', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(cfg.PORT, () => {
  console.log(`Lost & Found API listening on http://localhost:${cfg.PORT}`);
  console.log(`AI: ${aiEnabled() ? aiModel() : 'disabled (set ANTHROPIC_API_KEY)'} | auto-approve: ${cfg.AUTO_APPROVE_REPORTS}`);
  void recoverPendingJobs().then(sweepOpenReports);
  startRecoveryTimer();
});
