'use strict';
const $ = id => document.getElementById(id);
const labels = { LINGUAGENS: 'Linguagens', HUMANAS: 'Ciências Humanas', NATUREZA: 'Ciências da Natureza', MATEMATICA: 'Matemática' };
let session = null, exams = [], currentAttempt = null, countdown = null;
let questionPage = 1, historyPage = 1, simuladoPage = 1, rankingPage = 1;
let saving = 0, finishing = false;
function element(tag, text, className) { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; }
function notice(text, error = false) { $('notice').textContent = text; $('notice').className = error ? 'error' : ''; $('notice').hidden = false; }
async function api(path, method = 'GET', body) {
  const headers = {};
  if (method !== 'GET') { headers['Content-Type'] = 'application/json'; if (session) headers['X-CSRF-Token'] = session.csrfToken; }
  const response = await fetch(`/api/v1${path}`, { method, headers, credentials: 'same-origin', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    if (response.status === 401 && session) { session = null; showSession(); }
    throw new Error(data?.error?.fields ? data.error.fields.map(f => `${f.field}: ${f.message}`).join('; ') : data?.error?.message || 'Falha na requisição.');
  }
  return data;
}
function run(handler) { return async event => { if (event) event.preventDefault(); try { await handler(event); } catch (error) { notice(error.message, true); } }; }
async function busy(button, handler) { button.disabled = true; try { return await handler(); } finally { button.disabled = false; } }
function showSession() {
  $('auth').hidden = Boolean(session); $('workspace').hidden = !session; $('session-bar').hidden = !session;
  $('user-name').textContent = session?.user.name || '';
  if (session) { $('profile-name').value = session.user.name; $('profile-email').textContent = session.user.email; }
  else { clearInterval(countdown); currentAttempt = null; history.replaceState(null, '', '/'); }
}
function showView(view) {
  document.querySelectorAll('.view').forEach(section => { section.hidden = section.id !== view; });
  document.querySelectorAll('nav button').forEach(button => {
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  if (view !== 'attempt') clearInterval(countdown);
}
function metric(container, value, label) { const node = element('div', undefined, 'metric'); node.append(element('strong', value), element('span', label)); container.append(node); }
function formattedDate(value) { return new Date(value).toLocaleString('pt-BR'); }
function percentage(value) { return `${value.toFixed(1)}%`; }
function mediaText(container, text) {
  const regex = /!\[[^\]]*\]\((\/media\/[a-f0-9]{64}\.(?:png|jpg|webp|gif))\)/g;
  let previous = 0;
  for (const match of (text || '').matchAll(regex)) {
    container.append(element('span', text.slice(previous, match.index), 'text'));
    const img = element('img'); img.src = match[1]; img.alt = 'Figura da questão'; img.loading = 'lazy';
    img.addEventListener('error', () => notice('Uma imagem local não foi encontrada. Confira o volume de mídias.', true));
    container.append(img); previous = match.index + match[0].length;
  }
  container.append(element('span', (text || '').slice(previous), 'text'));
}
function questionCard(item, mode = 'browse') {
  const content = item.content, card = element('article', undefined, 'card question');
  card.append(element('h3', `${item.position ? `${item.position}. ` : ''}${content.title}`), element('p', labels[item.area] || '', 'muted'));
  const context = element('div'); mediaText(context, content.context); card.append(context);
  const intro = element('div'); mediaText(intro, content.introduction); card.append(intro);
  // Also preserve images listed separately and not embedded in the Markdown.
  for (const file of content.files) if (!(content.context || '').includes(file) && !(content.introduction || '').includes(file)) mediaText(card, `![](${file})`);
  for (const option of content.alternatives) {
    const label = element(mode === 'attempt' ? 'label' : 'div', undefined, 'alternative');
    if (mode === 'attempt') {
      const radio = element('input'); radio.type = 'radio'; radio.name = `answer-${item.id}`; radio.value = option.letter; radio.checked = item.selectedKey === option.letter;
      radio.addEventListener('change', run(async () => {
        const controls = [...card.querySelectorAll('input,button')]; controls.forEach(c => { c.disabled = true; });
        const previous = item.selectedKey; saving++; $('finish').disabled = true;
        try { await api(`/attempts/${currentAttempt.id}/answers/${item.id}`, 'PUT', { selectedKey: option.letter }); item.selectedKey = option.letter; notice(`Questão ${item.position}: resposta ${option.letter} salva.`); }
        catch (error) { controls.filter(c => c.type === 'radio').forEach(c => { c.checked = c.value === previous; }); throw error; }
        finally { saving--; controls.forEach(c => { c.disabled = false; }); $('finish').disabled = saving > 0 || finishing; }
      })); label.append(radio);
    }
    label.append(element('strong', option.letter)); const text = element('div', undefined, 'text'); mediaText(text, option.text); if (option.file) mediaText(text, `![](${option.file})`); label.append(text);
    if (mode === 'result' && item.correctKey === option.letter) label.classList.add('correct');
    if (mode === 'result' && item.selectedKey === option.letter && item.correctKey !== option.letter) label.classList.add('wrong');
    card.append(label);
  }
  if (mode === 'attempt') {
    const clear = element('button', 'Limpar resposta', 'secondary'); clear.type = 'button';
    clear.addEventListener('click', run(async () => {
      const controls = [...card.querySelectorAll('input,button')]; controls.forEach(c => { c.disabled = true; }); saving++; $('finish').disabled = true;
      try { await api(`/attempts/${currentAttempt.id}/answers/${item.id}`, 'PUT', { selectedKey: null }); item.selectedKey = null; card.querySelectorAll('input').forEach(r => { r.checked = false; }); notice('Resposta removida.'); }
      finally { saving--; controls.forEach(c => { c.disabled = false; }); $('finish').disabled = saving > 0 || finishing; }
    })); card.append(clear);
  }
  if (mode === 'result') {
    card.append(element('p', `Sua resposta: ${item.selectedKey || 'não respondida'} • Gabarito: ${item.correctKey}`, 'muted'));
    if (item.explanation) card.append(element('p', item.explanation, 'text'));
  }
  return card;
}
async function dashboard() {
  const stats = await api('/users/me/stats'); $('stats').replaceChildren();
  metric($('stats'), stats.completedSimulados, 'Simulados concluídos'); metric($('stats'), stats.answeredCount, 'Questões respondidas');
  metric($('stats'), percentage(stats.accuracy), 'Acertos nas respondidas'); metric($('stats'), stats.xp, 'XP acumulado');
  $('evolution').replaceChildren(); $('area-stats').replaceChildren();
  if (!stats.evolution.length) $('evolution').append(element('p', 'Seu primeiro resultado aparecerá aqui.'));
  for (const item of stats.evolution) { const row = element('div'); row.append(element('p', `${formattedDate(item.finishedAt)} • ${percentage(item.percentage)}`)); const bar = element('progress'); bar.max = 100; bar.value = item.percentage; bar.setAttribute('aria-label', `Acertos: ${percentage(item.percentage)}`); row.append(bar); $('evolution').append(row); }
  for (const area of stats.areas) $('area-stats').append(element('p', `${labels[area.area]}: ${area.correct}/${area.answered} • ${percentage(area.accuracy)}`));
}
function updateFilters() {
  const exam = exams.find(e => e.year === Number($('year').value)); $('areas').replaceChildren(); $('language').replaceChildren();
  const languages = exam?.languages || [];
  for (const value of ['none', ...languages]) { const option = element('option', value === 'none' ? 'Sem questões de língua estrangeira' : value === 'ingles' ? 'Inglês' : 'Espanhol'); option.value = value; $('language').append(option); }
  for (const area of exam?.areas || []) { const label = element('label'), input = element('input'); input.type = 'checkbox'; input.name = 'areas'; input.value = area; input.checked = true; label.append(input, element('span', labels[area])); $('areas').append(label); }
  $('create-simulado').disabled = !exam; $('browse').disabled = !exam;
  $('catalog-notice').textContent = exam ? 'São utilizadas as questões válidas já importadas no catálogo local. A quantidade disponível depende dos filtros.' : 'Catálogo vazio. Execute npm run questions:import -- --year 2023 --limit 40 --language ingles no backend.';
}
async function loadExams() { const data = await api('/exams'); exams = data.exams; $('year').replaceChildren(); for (const exam of exams) { const option = element('option', exam.year); option.value = exam.year; $('year').append(option); } updateFilters(); }
function listRow(title, detail, action, handler) { const row = element('div', undefined, 'card row'); const text = element('div'); text.append(element('strong', title), element('div', detail, 'muted')); const button = element('button', action, 'secondary'); button.addEventListener('click', run(() => busy(button, handler))); row.append(text, button); return row; }
async function loadSimulados(append = false) {
  if (!append) { simuladoPage = 1; $('simulado-list').replaceChildren(); }
  const data = await api(`/simulados?page=${simuladoPage}&pageSize=10`);
  if (!data.total) $('simulado-list').append(element('p', 'Você ainda não criou simulados.'));
  for (const s of data.simulados) $('simulado-list').append(listRow(s.title, `${formattedDate(s.createdAt)} • ${s.durationMin} min`, s.attempt ? s.attempt.status === 'FINISHED' ? 'Ver resultado' : 'Continuar' : 'Iniciar', async () => {
    const attempt = s.attempt || await api(`/simulados/${s.id}/attempts`, 'POST', {}); await openAttempt(attempt.id);
  }));
  $('more-simulados').hidden = simuladoPage * 10 >= data.total;
}
async function openAttempt(id) {
  const attempt = await api(`/attempts/${id}`);
  history.replaceState(null, '', `/?attempt=${encodeURIComponent(id)}`);
  if (attempt.status === 'FINISHED') { await openResult(id); return; }
  currentAttempt = attempt; showView('attempt'); $('attempt-title').textContent = attempt.title; $('attempt-items').replaceChildren(...attempt.items.map(i => questionCard(i, 'attempt'))); $('finish').disabled = false;
  const tick = () => { const seconds = Math.max(0, Math.ceil((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)); $('timer').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} restantes`; if (!seconds) { clearInterval(countdown); run(() => finishAttempt(false))(); } };
  countdown = setInterval(tick, 1000); tick();
}
async function openResult(id) {
  const result = await api(`/attempts/${id}/result`); showView('result'); $('result-summary').replaceChildren();
  metric($('result-summary'), percentage(result.percentage), 'Acertos no simulado'); metric($('result-summary'), `${result.correctCount}/${result.totalQuestions}`, 'Questões corretas');
  metric($('result-summary'), result.unansweredCount, 'Não respondidas'); metric($('result-summary'), result.xpEarned, 'XP recebido');
  $('result-items').replaceChildren(...result.items.map(i => questionCard(i, 'result')));
}
async function finishAttempt(confirmFirst = true) {
  if (!currentAttempt || finishing) return;
  if (saving) { countdown = setInterval(() => { if (!saving) { clearInterval(countdown); run(() => finishAttempt(false))(); } }, 250); return; }
  if (confirmFirst && !confirm('Finalizar? As respostas não poderão mais ser alteradas.')) return;
  finishing = true; $('finish').disabled = true;
  try { await api(`/attempts/${currentAttempt.id}/finish`, 'POST', {}); await openResult(currentAttempt.id); notice('Simulado corrigido e histórico salvo.'); }
  finally { finishing = false; $('finish').disabled = saving > 0; }
}
async function loadHistory(append = false) {
  if (!append) { historyPage = 1; $('history-list').replaceChildren(); }
  const data = await api(`/users/me/history?page=${historyPage}&pageSize=10`);
  if (!data.total) $('history-list').append(element('p', 'Finalize um simulado para criar seu histórico.'));
  for (const a of data.attempts) $('history-list').append(listRow(a.title, `${formattedDate(a.finishedAt)} • ${percentage(a.percentage)} • ${a.xpEarned} XP`, 'Ver correção', () => openResult(a.id)));
  $('more-history').hidden = historyPage * 10 >= data.total;
}
async function loadRanking() {
  const data = await api(`/ranking?page=${rankingPage}&pageSize=10`); $('ranking-list').replaceChildren();
  for (const row of data.ranking) $('ranking-list').append(element('p', `${row.position}. ${row.name} — ${row.xp} XP`, 'card'));
  if (!data.ranking.length) $('ranking-list').append(element('p', 'Nenhum resultado nesta página.'));
  $('more-ranking').hidden = data.ranking.length < 10;
}
async function browse(append = false) {
  if (!append) { questionPage = 1; $('question-list').replaceChildren(); }
  const selected = [...$('areas').querySelectorAll('input:checked')].map(i => i.value);
  const params = new URLSearchParams({ year: $('year').value, language: $('language').value, page: String(questionPage), pageSize: '5' });
  if (selected.length === 1) params.set('area', selected[0]);
  const data = await api(`/questions?${params}`);
  if (!data.total) $('question-list').append(element('p', 'Nenhuma questão disponível para esses filtros.'));
  for (const q of data.questions) $('question-list').append(questionCard(q));
  $('more-questions').hidden = questionPage * 5 >= data.total;
  notice(`Consulta: ${data.total} questões. Selecione uma única área para filtrar; com várias, a consulta mostra todas as áreas.`);
}
async function afterLogin() { showSession(); await loadExams(); showView('dashboard'); await dashboard(); }
for (const [form, route] of [['login-form', 'login'], ['register-form', 'register']]) $(form).addEventListener('submit', run(event => busy(event.submitter, async () => {
  const input = Object.fromEntries(new FormData($(form))); session = await api(`/auth/${route}`, 'POST', input); $(form).reset(); await afterLogin(); notice('Bem-vindo! Sua sessão foi iniciada.');
})));
$('logout').addEventListener('click', run(() => busy($('logout'), async () => { await api('/auth/logout', 'POST', {}); session = null; showSession(); notice('Sessão encerrada.'); })));
$('profile-form').addEventListener('submit', run(event => busy(event.submitter, async () => { session.user = await api('/users/me', 'PATCH', { name: $('profile-name').value }); showSession(); notice('Perfil atualizado.'); })));
$('simulado-form').addEventListener('submit', run(event => busy(event.submitter, async () => {
  const values = Object.fromEntries(new FormData($('simulado-form')));
  const areas = [...$('areas').querySelectorAll('input:checked')].map(i => i.value);
  const simulado = await api('/simulados', 'POST', { title: values.title, year: Number(values.year), language: values.language,
    areas, questionCount: Number(values.questionCount), durationMin: Number(values.durationMin) });
  const attempt = await api(`/simulados/${simulado.id}/attempts`, 'POST', {}); await openAttempt(attempt.id); notice('Simulado iniciado. Bom estudo!');
})));
$('year').addEventListener('change', updateFilters);
$('browse').addEventListener('click', run(() => busy($('browse'), () => browse())));
$('more-questions').addEventListener('click', run(() => { questionPage++; return browse(true); }));
$('more-simulados').addEventListener('click', run(() => { simuladoPage++; return loadSimulados(true); }));
$('more-history').addEventListener('click', run(() => { historyPage++; return loadHistory(true); }));
$('more-ranking').addEventListener('click', run(() => { rankingPage++; return loadRanking(); }));
$('finish').addEventListener('click', run(() => finishAttempt()));
document.querySelectorAll('nav button').forEach(button => button.addEventListener('click', run(async () => {
  const view = button.dataset.view; showView(view); history.replaceState(null, '', '/');
  if (view === 'dashboard') await dashboard();
  if (view === 'study') { await loadExams(); await loadSimulados(); }
  if (view === 'history') await loadHistory();
  if (view === 'ranking') { rankingPage = 1; await loadRanking(); }
})));
(async () => {
  try { session = await api('/auth/session'); } catch { showSession(); return; }
  try { await afterLogin(); const id = new URLSearchParams(location.search).get('attempt'); if (id) await openAttempt(id); }
  catch (error) { notice(error.message, true); }
})();
