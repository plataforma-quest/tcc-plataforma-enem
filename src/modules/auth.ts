import { Router, type Request, type RequestHandler, type Response } from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { PrismaClient, Session, User } from '@prisma/client';
import { z } from 'zod';
import type { AppConfig } from '../config';
import { asyncRoute, HttpError } from '../lib/http';
import { emailSchema, nameSchema, passwordSchema } from '../lib/validation';
import { rateLimit } from '../middlewares/rate-limit';

const COOKIE = 'enem_session';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const dummyHash = bcrypt.hashSync('not-a-real-account-password', 12);
const sessionUser = { id: true, name: true, email: true, role: true, createdAt: true } as const;
type SessionUser = Pick<User, keyof typeof sessionUser>;
type Auth = { session: Pick<Session, 'id' | 'csrfToken' | 'expiresAt'>; user: SessionUser };

export function publicUser(user: SessionUser) {
  return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt, canReviewQuestions: user.role === 'ADMIN' };
}

function cookieToken(req: Request): string | undefined {
  const values = (req.headers.cookie || '').split(';').map(s => s.trim())
    .filter(s => s.startsWith(`${COOKIE}=`)).map(s => s.slice(COOKIE.length + 1));
  return values.length === 1 && /^[a-f0-9]{64}$/.test(values[0]) ? values[0] : undefined;
}

export function authMiddleware(db: PrismaClient): RequestHandler {
  return asyncRoute(async (req, res, next) => {
    const token = cookieToken(req);
    if (token) {
      const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) }, select: {
        id: true, csrfToken: true, expiresAt: true, user: { select: sessionUser },
      } });
      if (session && session.expiresAt.getTime() > Date.now()) {
        res.locals.auth = { session, user: session.user } satisfies Auth;
      }
    }
    next();
  });
}

export function authenticated(res: Response): Auth {
  const auth: Auth | undefined = res.locals.auth;
  if (!auth) throw new HttpError(401, 'unauthorized', 'Faça login para continuar.');
  return auth;
}

export const requireAuth: RequestHandler = (_req, res, next) => {
  try { authenticated(res); next(); } catch (error) { next(error); }
};

export const requireCsrf: RequestHandler = (req, res, next) => {
  try {
    const { session } = authenticated(res);
    const supplied = req.get('X-CSRF-Token') || '';
    if (!/^[a-f0-9]{64}$/.test(supplied) || !timingSafeEqual(Buffer.from(supplied), Buffer.from(session.csrfToken))) {
      throw new HttpError(403, 'invalid_csrf', 'Token CSRF inválido. Atualize a sessão.');
    }
    next();
  } catch (error) { next(error); }
};

export function originProtection(config: AppConfig): RequestHandler {
  return (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('Origin');
      if ((origin && origin !== config.origin) || req.get('Sec-Fetch-Site') === 'cross-site') {
        next(new HttpError(403, 'invalid_origin', 'Origem não autorizada.')); return;
      }
      if (!req.is('application/json')) {
        next(new HttpError(415, 'unsupported_media_type', 'Use Content-Type: application/json.')); return;
      }
    }
    next();
  };
}

export function authRoutes(db: PrismaClient, config: AppConfig): Router {
  const router = Router();
  const cookieOptions = { httpOnly: true, secure: config.production, sameSite: 'lax' as const, path: '/' };
  async function createSession(user: User, res: Response) {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + config.sessionDays * 86400000);
    const session = await db.session.create({ data: {
      userId: user.id, tokenHash: hashToken(token), csrfToken: randomBytes(32).toString('hex'), expiresAt,
    } });
    await db.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } });
    res.cookie(COOKIE, token, { ...cookieOptions, expires: expiresAt });
    return { user: publicUser(user), csrfToken: session.csrfToken, expiresAt };
  }

  router.post('/auth/register', rateLimit(5, 600000), asyncRoute(async (req, res) => {
    const input = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema }).strict().parse(req.body);
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await db.user.create({ data: { name: input.name, email: input.email, passwordHash } });
    res.status(201).json(await createSession(user, res));
  }));
  router.post('/auth/login', rateLimit(10, 600000, true), asyncRoute(async (req, res) => {
    const input = z.object({ email: emailSchema, password: passwordSchema }).strict().parse(req.body);
    const user = await db.user.findUnique({ where: { email: input.email } });
    const valid = await bcrypt.compare(input.password, user?.passwordHash || dummyHash);
    if (!user || !valid) throw new HttpError(401, 'invalid_credentials', 'E-mail ou senha inválidos.');
    // Revoke the current browser session when rotating the login cookie.
    const previous: Auth | undefined = res.locals.auth;
    if (previous) await db.session.deleteMany({ where: { id: previous.session.id } });
    res.json(await createSession(user, res));
  }));
  router.get('/auth/session', requireAuth, asyncRoute((_req, res) => {
    const { user, session } = authenticated(res);
    res.json({ user: publicUser(user), csrfToken: session.csrfToken, expiresAt: session.expiresAt });
  }));
  router.post('/auth/logout', requireCsrf, asyncRoute(async (_req, res) => {
    await db.session.deleteMany({ where: { id: authenticated(res).session.id } });
    res.clearCookie(COOKIE, cookieOptions); res.status(204).end();
  }));
  router.get('/users/me', requireAuth, asyncRoute((_req, res) => { res.json(publicUser(authenticated(res).user)); }));
  router.patch('/users/me', requireCsrf, asyncRoute(async (req, res) => {
    const input = z.object({ name: nameSchema }).strict().parse(req.body);
    const user = await db.user.update({ where: { id: authenticated(res).user.id }, data: input });
    res.json(publicUser(user));
  }));
  return router;
}
