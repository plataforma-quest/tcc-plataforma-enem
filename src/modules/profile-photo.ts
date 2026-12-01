import type { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../lib/http';
import { authenticated } from './auth';

export function saveProfilePhoto(db: PrismaClient) {
  return asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id;
    const { image } = z.object({ image: z.string().min(4).max(2796204) }).strict().parse(req.body);
    const bytes = Buffer.from(image, 'base64');
    const jpeg = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
    const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if ((!jpeg && !png) || bytes.length > 2 * 1024 * 1024) {
      throw new HttpError(400, 'invalid_photo', 'Escolha uma imagem JPEG ou PNG de até 2 MB.');
    }
    let photo: Uint8Array<ArrayBuffer>;
    try {
      photo = Uint8Array.from(await sharp(bytes, { limitInputPixels: 25_000_000 })
        .rotate().resize(320, 320, { fit: 'cover' }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer());
    } catch {
      throw new HttpError(400, 'invalid_photo', 'Não foi possível ler a imagem. Tente uma foto menor ou outro arquivo.');
    }
    const data = { photo, photoUpdatedAt: new Date() };
    await db.profileAppearance.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    res.json({ photoUpdatedAt: data.photoUpdatedAt });
  });
}
