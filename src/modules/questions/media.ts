import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { QuestionContent } from './model';

const types: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp' };
const imageMarkdown = /!\[[^\]]*\]\((https:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/g;
const maxBytes = 5 * 1024 * 1024;

export async function archiveMedia(content: QuestionContent, directory: string, request: typeof fetch = fetch): Promise<QuestionContent> {
  const copy: QuestionContent = structuredClone(content);
  const urls = new Set<string>([...copy.files, ...copy.alternatives.flatMap(a => a.file ? [a.file] : [])]);
  for (const text of [copy.context, copy.introduction, ...copy.alternatives.map(a => a.text)]) {
    for (const match of (text || '').matchAll(imageMarkdown)) urls.add(match[1]);
    // Reject image syntax we cannot preserve safely rather than storing external dependencies.
    const remaining = (text || '').replace(imageMarkdown, '');
    if (/!\[|<img\b|<svg\b/i.test(remaining)) throw new Error('Unsupported image markup');
  }
  if (urls.size > 12) throw new Error('Too many media files');
  await mkdir(directory, { recursive: true });
  const replacements = new Map<string, string>();
  for (const raw of urls) {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.hostname !== 'enem.dev' || url.port || url.username || url.password || !/^\/\d{4}\/questions\//.test(url.pathname)) {
      throw new Error('Untrusted media source');
    }
    const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    const extension = types[(response.headers.get('content-type') || '').split(';')[0]];
    if (!response.ok || !extension || !response.body) throw new Error('Unavailable media');
    const reader = response.body.getReader();
    const chunks: Buffer[] = []; let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) throw new Error('Oversized media');
        chunks.push(Buffer.from(value));
      }
    } finally { await reader.cancel(); }
    const bytes = Buffer.concat(chunks);
    const valid = extension === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      : extension === 'jpg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : extension === 'webp' ? bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
      : extension === 'bmp' ? bytes.length >= 26 && bytes.toString('ascii', 0, 2) === 'BM'
      : /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6));
    if (!valid) throw new Error('Invalid image signature');
    const filename = `${createHash('sha256').update(bytes).digest('hex')}.${extension}`;
    const destination = path.join(directory, filename);
    try { await readFile(destination); } catch {
      const temporary = path.join(directory, `${randomUUID()}.tmp`);
      try { await writeFile(temporary, bytes, { flag: 'wx' }); await rename(temporary, destination); }
      finally { await unlink(temporary).catch(() => undefined); }
    }
    replacements.set(raw, `/media/${filename}`);
  }
  const replace = (text: string | null) => {
    let result = text?.replace(imageMarkdown, (_match, source: string) => `![](${source})`) ?? null;
    for (const [source, local] of replacements) result = result?.split(source).join(local) ?? null;
    return result;
  };
  copy.context = replace(copy.context); copy.introduction = replace(copy.introduction);
  copy.files = copy.files.map(f => replacements.get(f)!);
  copy.alternatives = copy.alternatives.map(a => ({ ...a, text: replace(a.text), file: a.file ? replacements.get(a.file)! : null }));
  return copy;
}
