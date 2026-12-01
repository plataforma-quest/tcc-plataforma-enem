const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../public/assets');
// The N uses the same outline as the application logo.
const mark = '<path fill="#fff" d="M9 30V10h5l12 14V10h5v20h-5L14 16v14z"/>';
const blue = '#2f4cff';
const medals = {
  first: 'M19 36l8 8 19-22',
  answers: 'M20 25h24v20H20z M25 31h14m-14 6h11',
  precision: 'M32 20a15 15 0 1 0 15 15m-15-8a8 8 0 1 0 8 8m-8 0 15-15',
  perfect: 'm32 18 5 11 12 2-9 9 2 12-10-6-11 6 2-12-8-9 12-2z',
  continuity: 'M17 43h9v-9h10v-9h11',
  linguagens: 'M17 24q9-3 15 3 7-6 15-3v20q-9-3-15 3-7-6-15-3z M32 27v20',
  humanas: 'M17 29l15-10 15 10z M20 46h24m-21-5V32m9 9V32m9 9V32',
  natureza: 'M26 19h12m-10 0v13l-9 14h26l-9-14V19m-12 20h16',
  matematica: 'M17 46l28-26v26z M37 46v-7h8',
};
const ranks = ['aprendiz', 'iniciado', 'estudioso', 'pesquisador', 'inventor', 'especialista', 'mestre', 'luminar'];

function write(folder, name, body) {
  fs.mkdirSync(path.join(root, folder), { recursive: true });
  fs.writeFileSync(path.join(root, folder, `${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 76">${body}</svg>\n`);
}

for (const [code, glyph] of Object.entries(medals)) {
  write('medals', `piltover_${code}`,
    `<path d="M17 49h30l2 23-17-9-17 9z" fill="${blue}"/>` +
    `<path d="m32 4 24 14v29L32 61 8 47V18z" fill="#eef0ff" stroke="${blue}" stroke-width="3"/>` +
    `<path d="${glyph}" fill="none" stroke="#2039d6" stroke-linejoin="round" stroke-linecap="round" stroke-width="3"/>` +
    `<g transform="translate(26 50) scale(.3)"><rect width="40" height="40" fill="${blue}"/>${mark}</g>`);
}
for (const [index, code] of ranks.entries()) {
  const ticks = ranks.map((_, i) => `<rect x="${12 + i * 5}" y="52" width="3" height="6" fill="${i <= index ? '#fff' : '#798aff'}"/>`).join('');
  write('patents', code, `<path d="M5 6h54v49L32 71 5 55z" fill="#17191c" stroke="#a6b2ff" stroke-width="2"/>` +
    `<rect x="12" y="11" width="40" height="36" rx="4" fill="${blue}"/><g transform="translate(12 9)">${mark}</g>${ticks}`);
}
