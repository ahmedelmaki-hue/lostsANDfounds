import './lib/sentry.js'; // first: it must see the errors of everything below
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config.js';
import { errorText } from './lib/errorText.js';
import { errorHandler } from './lib/errorHandler.js';
import { parseLang } from './services/notificationText.js';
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
import { removeUnusedPhotos } from './services/photoCleanup.js';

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

app.use((req, res) => {
  res.status(404).json({ error: errorText('Not found', parseLang(req.headers['accept-language'])) });
});

// Express 5 forwards rejected promises from async handlers here.
app.use(errorHandler);

app.listen(cfg.PORT, () => {
  console.log(`Lost & Found API listening on http://localhost:${cfg.PORT}`);
  console.log(`AI: ${aiEnabled() ? aiModel() : 'disabled (set ANTHROPIC_API_KEY)'} | auto-approve: ${cfg.AUTO_APPROVE_REPORTS}`);
  void recoverPendingJobs().then(sweepOpenReports).then(() => removeUnusedPhotos());
  startRecoveryTimer();
});
