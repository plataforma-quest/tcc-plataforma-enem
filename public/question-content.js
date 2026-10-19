'use strict';
(() => {
  function normalizeText(value) {
    return String(value || '')
      // Some source alternatives contain both TeX and a duplicated clipboard
      // exponent. Remove it only when the two representations agree exactly.
      .replace(/([A-Za-z0-9]+)\^\{\s*([+−-]?\s*\d+)\s*\}([^\s.,;]*[\u200b\ufeff][^\s.,;]*)/g, (all, base, exponent, tail) => {
        const exp = exponent.replace(/\s/g, '').replace(/−/g, '-');
        const duplicate = tail.replace(/[\u200b\ufeff]/g, '').replace(/−/g, '-');
        return duplicate === exp || duplicate === base + exp ? `${base}^{${exp}}` : all;
      })
      .replace(/(\d+)[\u200b\ufeff]+([−-]\d+)[\u200b\ufeff]*/g, (_, base, exp) => `${base}^{${exp.replace(/−/g, '-')}}`)
      .replace(/[\u200b\ufeff]/g, '');
  }
  function render(container, value) {
    const md = window.markdownit({ html: true, linkify: false, typographer: false, breaks: false });
    const doc = container.ownerDocument, stack = [container];
    const parent = () => stack[stack.length - 1];
    const tags = new Set(['p','strong','em','s','sub','sup','blockquote','ul','ol','li','table','thead','tbody','tr','th','td','pre','code','h1','h2','h3','h4','h5','h6']);
    function text(value) {
      const pattern = /([_^])\{([^{}\n]{1,80})\}/g; let previous = 0;
      for (const match of value.matchAll(pattern)) {
        parent().append(doc.createTextNode(value.slice(previous, match.index)));
        const el = doc.createElement(match[1] === '^' ? 'sup' : 'sub'); el.textContent = match[2]; parent().append(el); previous = match.index + match[0].length;
      }
      parent().append(doc.createTextNode(value.slice(previous)));
    }
    function open(tag) { const el = doc.createElement(tag); parent().append(el); stack.push(el); return el; }
    function close(tag) { if (stack.length > 1 && parent().tagName.toLowerCase() === tag) stack.pop(); }
    function html(raw) {
      // Interpret only harmless formatting tags. Attributes are never copied.
      // Other HTML stays literal, including scripts and event handlers.
      const regex = /<\/?(?:sub|sup|strong|em|b|i|p|br)(?:\s[^<>]*?)?\s*\/?>/gi; let previous = 0;
      for (const match of raw.matchAll(regex)) {
        inline(raw.slice(previous, match.index));
        const tag = /^<\/?(\w+)/.exec(match[0])[1].toLowerCase(), mapped = { b: 'strong', i: 'em' }[tag] || tag;
        if (tag === 'br') parent().append(doc.createElement('br'));
        else if (match[0].startsWith('</')) close(mapped); else open(mapped);
        previous = match.index + match[0].length;
      }
      // Parse entities and emphasis but never recurse through unknown HTML.
      const tokens = md.parseInline(raw.slice(previous), {});
      for (const token of tokens[0]?.children || []) if (token.type === 'html_inline') text(token.content); else walk([token]);
    }
    function inline(value) { walk(md.parseInline(value, {})[0]?.children || []); }
    function walk(tokens) {
      for (const token of tokens) {
        if (token.type === 'inline') { walk(token.children || []); continue; }
        if (token.type === 'text') { text(token.content); continue; }
        if (token.type === 'html_inline' || token.type === 'html_block') { html(token.content); continue; }
        if (token.type === 'image') {
          const src = token.attrGet('src');
          if (/^\/media\/[a-f0-9]{64}\.(png|jpg|webp|gif|bmp)$/.test(src || '')) {
            const img = doc.createElement('img'); img.src = src; img.alt = token.content || 'Figura da questão'; img.loading = 'lazy';
            img.addEventListener('error', () => { img.alt = 'Figura indisponível. Informe o ano e o número da questão.'; }); parent().append(img);
          } else text(token.content || '[Figura não disponível]');
          continue;
        }
        if (token.type === 'link_open') {
          const link = open('a'), href = token.attrGet('href') || '';
          if (/^https?:\/\//i.test(href)) { link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
          continue;
        }
        if (token.type === 'link_close') { close('a'); continue; }
        if (token.type === 'softbreak') { parent().append(doc.createTextNode('\n')); continue; }
        if (token.type === 'hardbreak') { parent().append(doc.createElement('br')); continue; }
        if (token.type === 'hr') { parent().append(doc.createElement('hr')); continue; }
        if (token.type === 'code_inline' || token.type === 'fence' || token.type === 'code_block') {
          const el = doc.createElement(token.type === 'code_inline' ? 'code' : 'pre'); el.textContent = token.content; parent().append(el); continue;
        }
        if (token.nesting === 1 && tags.has(token.tag)) { open(token.tag); continue; }
        if (token.nesting === -1 && tags.has(token.tag)) { close(token.tag); continue; }
        if (token.content) text(token.content);
      }
    }
    container.classList.add('question-rich-text');
    walk(md.parse(normalizeText(value), {}));
  }
  const api = { normalizeText, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.NoesisContent = api;
})();
