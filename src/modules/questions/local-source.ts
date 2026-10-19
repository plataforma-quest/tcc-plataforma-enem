import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Reads an official ENEM.dev public/ checkout through the same adapter and media validators.
export function localSourceRequest(directory: string): typeof fetch {
  const root = path.resolve(directory);
  return async input => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    let relative: string;
    if (url.origin === 'https://api.enem.dev') {
      const question = /^\/v1\/exams\/(\d{4})\/questions\/(\d+)$/.exec(url.pathname);
      const exam = /^\/v1\/exams\/(\d{4})$/.exec(url.pathname);
      if (url.pathname === '/v1/exams') relative = 'exams.json';
      else if (question) {
        const language = url.searchParams.get('language');
        if (language && !['ingles', 'espanhol'].includes(language)) throw new Error('Idioma inválido.');
        relative = `${question[1]}/questions/${question[2]}${language ? `-${language}` : ''}/details.json`;
      } else if (exam) relative = `${exam[1]}/details.json`;
      else throw new Error('Rota de fonte local inválida.');
    } else if (url.origin === 'https://enem.dev' && /^\/\d{4}\/questions\//.test(url.pathname)) {
      relative = decodeURIComponent(url.pathname.slice(1));
    } else throw new Error('Fonte local inválida.');
    const filename = path.resolve(root, relative);
    if (!filename.startsWith(root + path.sep)) throw new Error('Caminho fora da fonte local.');
    const types: Record<string, string> = { '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
    try {
      const bytes = await readFile(filename);
      // Some official .png/.latex files actually contain BMP/GIF bytes.
      const signatureType = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png'
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg'
        : /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6)) ? 'image/gif'
        : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
        : bytes.toString('ascii', 0, 2) === 'BM' ? 'image/bmp' : undefined;
      return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': signatureType || types[path.extname(filename).toLowerCase()] || 'application/octet-stream' } });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response('', { status: 404 });
      throw error;
    }
  };
}
