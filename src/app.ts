import express from 'express';
import cors from 'cors';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import type { AppConfig } from './config';
import { asyncRoute, errorHandler, HttpError } from './lib/http';
import { authMiddleware, authRoutes, originProtection, requireCsrf } from './modules/auth';
import { saveProfilePhoto } from './modules/profile-photo';
import { questionRoutes } from './modules/questions/routes';
import { classificationRoutes } from './modules/questions/classification-routes';
import { simuladoRoutes } from './modules/simulados';
import { performanceRoutes } from './modules/performance';
import { rateLimit } from './middlewares/rate-limit';
import { gamificationRoutes } from './modules/gamification';
import { studySessionRoutes } from './modules/study-sessions';
import { engagementRoutes } from './modules/engagement';
import { learningRoutes } from './modules/learning';
import { socialRoutes } from './modules/social';
import { rankingRoutes } from './modules/ranking';

export function createApp(db: PrismaClient, config: AppConfig, options: { now?: () => Date } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // No blanket trust proxy: forged forwarding headers cannot bypass IP limits.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (config.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use(cors({ origin: config.origin, credentials: true, allowedHeaders: ['Content-Type', 'X-CSRF-Token'] }));
  app.get('/health', asyncRoute(async (_req, res) => {
    try { await db.$queryRaw`SELECT 1`; res.json({ status: 'ok', database: 'connected' }); }
    catch { res.status(500).json({ status: 'error', database: 'disconnected' }); }
  }));
  app.use('/api/v1', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); },
    rateLimit(300, 60000), originProtection(config), authMiddleware(db));
  app.put('/api/v1/users/me/photo', requireCsrf, rateLimit(20, 60000), express.json({ limit: '3mb' }), saveProfilePhoto(db));
  app.use('/api/v1', express.json({ limit: '16kb' }));
  app.use('/api/v1', authRoutes(db, config), questionRoutes(db), classificationRoutes(db), performanceRoutes(db, options.now), rankingRoutes(db, options.now), gamificationRoutes(db), simuladoRoutes(db), studySessionRoutes(db, options.now), engagementRoutes(db, options.now), learningRoutes(db, options.now), socialRoutes(db));
  app.use('/media', express.static(config.mediaDir, { dotfiles: 'deny', immutable: true, maxAge: '1y', index: false }));
  app.get('/vendor/markdown-it.js', (_req, res) => { res.sendFile(path.join(path.dirname(require.resolve('markdown-it')), 'browser/markdown-it.umd.min.js')); });
  app.use(express.static(path.resolve(__dirname, '../public'), { dotfiles: 'deny', index: 'index.html' }));
  app.use((_req, _res, next) => next(new HttpError(404, 'not_found', 'Rota não encontrada.')));
  app.use(errorHandler);
  return app;
}
