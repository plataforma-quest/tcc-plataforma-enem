import type { RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { HttpError } from '../lib/http';

// Per-process limit for the single-instance MVP. Bounded storage, no raw emails.
export function rateLimit(max: number, windowMs: number, byEmail = false): RequestHandler {
  const buckets = new Map<string, { count: number; reset: number }>();
  return (req, res, next) => {
    const now = performance.now();
    // Fixed windows expire in insertion order. Stop at the first live bucket.
    for (const [key, bucket] of buckets) {
      if (bucket.reset > now) break;
      buckets.delete(key);
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const keys = [req.ip || 'unknown'];
    if (byEmail && email) keys.push(`email:${createHash('sha256').update(email).digest('hex')}`);
    for (const key of keys) {
      if (!buckets.has(key) && buckets.size >= 10000) {
        next(new HttpError(429, 'rate_limited', 'Muitas requisições. Tente mais tarde.')); return;
      }
      const bucket = buckets.get(key) || { count: 0, reset: now + windowMs };
      bucket.count++; buckets.set(key, bucket);
      if (bucket.count > max) {
        res.setHeader('Retry-After', Math.ceil((bucket.reset - now) / 1000));
        next(new HttpError(429, 'rate_limited', 'Muitas tentativas. Aguarde e tente novamente.')); return;
      }
    }
    next();
  };
}
