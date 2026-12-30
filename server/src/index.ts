import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { initDatabase } from './db.js';
import { authRouter } from './routes/auth.js';
import { dashboardRouter } from './routes/dashboard.js';
import { meetingsRouter } from './routes/meetings.js';
import { documentsRouter } from './routes/documents.js';
import { usersRouter } from './routes/users.js';
import { publicSiteRouter, websiteAdminRouter } from './routes/website.js';
import { recordingsRouter } from './routes/recordings.js';
import { chatRouter } from './routes/chat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const HOST = '0.0.0.0';

// Trust Render's reverse proxy for secure session cookies
app.set('trust proxy', 1);

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.status(200).json({ ok: true });
});

app.use('/api/auth', authRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/meetings', meetingsRouter);
app.use('/api/meetings', recordingsRouter);
app.use('/api/documents', documentsRouter);
app.use('/api/users', usersRouter);
app.use('/api/public', publicSiteRouter);
app.use('/api/website', websiteAdminRouter);
app.use('/api/chat', chatRouter);

// Unmatched /api routes return JSON 404 instead of SPA HTML
app.all('/api/{*splat}', (req, res) => {
  res.status(404).json({ error: `API-ändpunkten hittades inte: ${req.method} ${req.originalUrl}` });
});

// Serve built frontend from dist/ (supports both ./dist and ../client/dist) with SPA fallback
const distCandidates = [
  path.resolve(__dirname, '../../dist'),
  path.resolve(__dirname, '../../client/dist'),
];
const clientDist = distCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (clientDist) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Central 500 error logger for Render Logs
app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(`[500 Server Error] ${req.method} ${req.originalUrl}:`, err.stack || err);
  if (res.headersSent) return;
  res.status(500).json({ error: err.message || 'Ett oväntat serverfel uppstod.' });
});

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]', err);
});

async function startServer(): Promise<void> {
  try {
    await initDatabase();
    app.listen(PORT, HOST, () => {
      console.log(`VIVF Digitalt Styrelserum körs på http://${HOST}:${PORT}`);
    });
  } catch (err) {
    console.error('[Fatal Startup Error] Kunde inte starta VIVF-servern:', err);
    process.exit(1);
  }
}

void startServer();
