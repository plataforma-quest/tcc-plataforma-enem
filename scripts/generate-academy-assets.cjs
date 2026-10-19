// Repository-native vector art. Re-run from any directory to regenerate the tracked assets.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../public/assets');
const symbols = {
  livro: '<path d="M80 62Q61 47 42 58v44q19-11 38 4 19-15 38-4V58Q99 47 80 62Z"/><path d="M80 62v44M49 67q13-6 24 3m-24 8q13-6 24 3m14-11q11-9 24-3m-24 14q11-9 24-3"/>',
  pena: '<path d="m53 111 48-58q18-4 12 16L64 109ZM62 101l27-42m-16 35 26-7M82 83l22-4"/><path d="M45 117h45"/>',
  lente: '<circle cx="73" cy="73" r="25"/><circle cx="73" cy="73" r="17"/><path d="m91 92 23 23m-20-27 24 24M62 69l8 8 16-17"/>',
  engrenagem: '<path d="m73 49 14 0 3 10 9 5 10-2 7 12-7 8v10l7 8-7 12-11-2-9 5-3 10H73l-3-10-9-5-10 2-7-12 7-8V82l-7-8 7-12 10 2 9-5Z"/><circle cx="80" cy="87" r="17"/><circle cx="80" cy="87" r="7" class="energy"/>',
  caderno: '<rect x="52" y="47" width="60" height="72" rx="5"/><path d="M63 47v72m8-53h28M71 78h28M71 90h20M48 61h12m-12 17h12m-12 17h12m-12 15h12"/><circle cx="98" cy="106" r="5" class="energy"/>',
  estrela: '<path d="m80 44 11 25 28 3-21 18 6 28-24-14-24 14 6-28-21-18 28-3Z"/><path d="m80 58 6 17 18 2-14 11 4 18-14-9-14 9 4-18-14-11 18-2Z"/><circle cx="80" cy="83" r="6" class="energy"/>',
  globo: '<circle cx="80" cy="76" r="29"/><ellipse cx="80" cy="76" rx="13" ry="29"/><path d="M51 76h58m-53-14h48m-48 28h48M80 105v14m-20 0h40M46 55q-20 53 37 56"/>',
  frasco: '<path d="M68 46h24m-20 0v28l-23 36q-5 9 7 9h48q12 0 7-9L88 74V46M62 94h36"/><circle cx="78" cy="102" r="4" class="energy"/><circle cx="90" cy="109" r="3" class="energy"/><path d="m70 59 7 0m-7 8h7"/>',
  compasso: '<circle cx="80" cy="53" r="7"/><path d="m77 60-25 58m31-58 25 58M61 94q19 14 38 0M80 46V36m-37 84h74"/><circle cx="80" cy="92" r="5" class="energy"/>',
};
const defs = '<defs><linearGradient id="metal" x2="1" y2="1"><stop stop-color="#f5d58d"/><stop offset=".4" stop-color="#c5884e"/><stop offset=".7" stop-color="#805032"/><stop offset="1" stop-color="#f1ca7a"/></linearGradient><radialGradient id="core"><stop stop-color="#e2fcff"/><stop offset=".5" stop-color="#76deed"/><stop offset="1" stop-color="#217f9c"/></radialGradient></defs>';
function svg(title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" role="img" aria-labelledby="title"><title id="title">${title}</title>${defs}<g fill="none" stroke="url(#metal)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${body}</g><style>.energy{fill:url(#core);stroke:#9ce8ed;stroke-width:2}</style></svg>\n`;
}
const ranks = [
  ['aprendiz', 'Aprendiz', 'livro'], ['iniciado', 'Iniciado', 'pena'], ['estudioso', 'Estudioso', 'livro'],
  ['pesquisador', 'Pesquisador', 'lente'], ['inventor', 'Inventor', 'engrenagem'], ['especialista', 'Especialista', 'compasso'],
  ['mestre', 'Mestre da Academia', 'livro'], ['luminar', 'Luminar', 'estrela'],
];
fs.mkdirSync(path.join(root, 'patents'), { recursive: true });
fs.mkdirSync(path.join(root, 'medals'), { recursive: true });
ranks.forEach(([code, title, symbol], level) => {
  let body = '<path fill="#152c35" d="m80 12 51 22v51q0 36-51 62-51-26-51-62V34Z"/>';
  body += '<path d="m80 22 41 18v44q0 29-41 52-41-23-41-52V40Z"/>';
  if (level >= 2) body += '<path d="M20 54 11 65l10 9-9 11 14 8M140 54l9 11-10 9 9 11-14 8"/>';
  if (level >= 4) body += '<path d="m39 121-16 10 18-2-2 12 18-12m64-8 16 10-18-2 2 12-18-12"/><circle cx="80" cy="35" r="6" class="energy"/>';
  if (level >= 6) body += '<path d="M56 28 50 9l19 11 11-16 11 16 19-11-6 19"/><circle cx="80" cy="124" r="5" class="energy"/>';
  if (level === 7) for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    body += `<path d="M${80 + 61 * Math.cos(angle)} ${80 + 61 * Math.sin(angle)}l${10 * Math.cos(angle)} ${10 * Math.sin(angle)}"/>`;
  }
  body += symbols[symbol];
  if (level === 0 || level === 1) body += '<circle cx="112" cy="111" r="9"/><path d="M112 98v5m0 16v5m-13-13h5m16 0h5"/>';
  if (level === 6) body += '<circle cx="80" cy="80" r="7" class="energy"/>';
  fs.writeFileSync(path.join(root, `patents/${code}.svg`), svg(`Patente: ${title}`, body));
});
const medals = [
  ['first','Primeira Engrenagem','engrenagem','m80 17 54 31v64l-54 31-54-31V48Z'],
  ['answers','Caderno de Campo','caderno','M29 25h102v110H29Z'],
  ['precision','Método e Precisão','lente','M80 14a66 66 0 1 0 0 132 66 66 0 1 0 0-132Z'],
  ['perfect','Obra-Prima','estrela','m80 13 62 67-62 67-62-67Z'],
  ['continuity','Pesquisa Continuada','pena','m80 13 61 118H19Z'],
  ['linguagens','Domínio das Linguagens','livro','M30 24h100v80l-50 42-50-42Z'],
  ['humanas','Visão Humanista','globo','m52 16 56 0 36 36v56l-36 36H52l-36-36V52Z'],
  ['natureza','Método Científico','frasco','m80 15 61 44-24 74H43L19 59Z'],
  ['matematica','Precisão Matemática','compasso','M40 17h80l24 63-24 63H40L16 80Z'],
];
medals.forEach(([code, title, symbol, outline]) => {
  const body = `<path d="${outline}" fill="#172e36"/><circle cx="80" cy="80" r="46" stroke-width="1"/>${symbols[symbol]}<path d="M57 34h46m-46 92h46"/>`;
  fs.writeFileSync(path.join(root, `medals/piltover_${code}.svg`), svg(`Distinção: ${title}`, body));
});
fs.writeFileSync(path.join(root, 'academy-banner.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 240"><defs><linearGradient id="b"><stop stop-color="#142d38"/><stop offset="1" stop-color="#305263"/></linearGradient></defs><path fill="url(#b)" d="M0 0h1200v240H0z"/><g fill="none" stroke="#b88450" opacity=".5"><circle cx="1010" cy="110" r="115" stroke-width="5"/><circle cx="1010" cy="110" r="88" stroke-width="2"/><path d="M1010 0v220M900 110h220M0 210h1200M40 185v-70h30v70m15 0v-95h25v95m15 0v-80h35v80m15 0v-115h24v115m15 0v-65h30v65" stroke-width="4"/></g><circle cx="1010" cy="110" r="27" fill="#78d9e8" opacity=".7"/></svg>\n');
console.log('Created 8 patents, 9 medals and the academy banner.');
