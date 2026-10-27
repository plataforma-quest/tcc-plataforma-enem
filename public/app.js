'use strict';
const $ = id => document.getElementById(id);
const labels = { LINGUAGENS: 'Linguagens', HUMANAS: 'Ciências Humanas', NATUREZA: 'Ciências da Natureza', MATEMATICA: 'Matemática' };
let session = null, exams = [], currentAttempt = null, countdown = null;
let questionPage = 1, simuladoPage = 1;
let saving = 0, finishing = false;
let attemptIndex = 0, browseQuery = null, browseTotal = 0, browseVersion = 0;
let currentResult = null, resultIndex = 0;
let browseReview = false, reviewSolved = false;
let availabilityVersion = 0, availabilityTimer;
let navigationVersion = 0;
let progressVersion = 0;
let rankingPage = 1, rankingPeriod = 'all', rankingVersion = 0, rankingSettings = null;
let rankingChanging = false;
let taxonomy = [], reviewPage = 1, reviewTotal = 0, reviewQuestion = null, reviewVersion = 0;
const paths = { study: 'estudar', questions: 'questoes', simulados: 'simulados', history: 'historico', ranking: 'ranking', profile: 'perfil', attempt: 'prova', result: 'resultado', review: 'revisao' };
const pageNames = { study: 'Novo simulado', questions: 'Questões', simulados: 'Simulados', history: 'Meu progresso', ranking: 'Ranking', profile: 'Minha conta', attempt: 'Simulado em andamento', result: 'Resultado', review: 'Revisar conteúdos' };
function element(tag, text, className) { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; }
function notice(text, error = false) {
  const message = element('span', text), dismiss = element('button', undefined, 'notice-dismiss');
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '/assets/interface.svg#close'); icon.setAttribute('aria-hidden', 'true'); icon.append(use); dismiss.append(icon);
  dismiss.type = 'button'; dismiss.setAttribute('aria-label', 'Fechar mensagem');
  dismiss.addEventListener('click', () => { $('notice').hidden = true; });
  $('notice').replaceChildren(message, dismiss); $('notice').className = error ? 'error' : ''; $('notice').hidden = false;
}
async function api(path, method = 'GET', body, options = {}) {
  const headers = {};
  if (method !== 'GET') { headers['Content-Type'] = 'application/json'; if (session) headers['X-CSRF-Token'] = session.csrfToken; }
  const response = await fetch(`/api/v1${path}`, { ...options, method, headers, credentials: 'same-origin', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    if (response.status === 401 && session) { session = null; showSession(); }
    throw new Error(data?.error?.fields ? data.error.fields.map(f => `${f.field}: ${f.message}`).join('; ') : data?.error?.message || 'Falha na requisição.');
  }
  return data;
}
function run(handler) { return async event => { if (event) event.preventDefault(); try { await handler(event); } catch (error) { notice(error.message, true); } }; }
async function busy(button, handler) {
  const label = button.textContent; button.disabled = true; button.setAttribute('aria-busy', 'true'); button.textContent = 'Aguarde…';
  try { return await handler(); } finally { button.disabled = false; button.removeAttribute('aria-busy'); button.textContent = label; }
}
function showSession() {
  $('loading').hidden = true;
  $('auth').hidden = Boolean(session); $('workspace').hidden = !session;
  $('main-nav').hidden = !session; $('account-link').hidden = !session; document.body.classList.toggle('is-authenticated', Boolean(session));
  $('review-nav').hidden = !session?.user.canReviewQuestions;
  if (!session?.user.canReviewQuestions) { $('review').hidden = true; $('review-question').replaceChildren(); $('review-form').hidden = true; reviewQuestion = null; reviewVersion++; }
  if (session) { $('profile-name').value = session.user.name; $('profile-email').textContent = session.user.email; }
  else {
    rankingVersion++; rankingSettings = null; rankingPage = 1; rankingPeriod = 'all';
    $('ranking-rows').replaceChildren(); $('ranking-own').hidden = true; $('ranking-results').hidden = true;
    $('ranking-status').textContent = ''; $('ranking-pagination').hidden = true; $('ranking-retry').hidden = true;
    $('ranking-participation').disabled = true;
    clearInterval(countdown); progressVersion++; currentAttempt = null; currentResult = null; browseReview = false; browseQuery = null; browseVersion++;
    $('question-list').replaceChildren(); $('question-browser').hidden = true; $('study-streak').textContent = '';
    $('continue-study').hidden = true; $('profile-form').reset(); $('profile-email').textContent = '';
    for (const id of ['stats','area-stats','subject-stats','simulado-list','result-items','attempt-items']) $(id).replaceChildren();
    document.title = 'Noesis · Questões e simulados do ENEM';
  }
}
function showView(view, updateUrl = true, id) {
  document.querySelectorAll('.view').forEach(section => { section.hidden = section.id !== view; });
  document.querySelectorAll('nav [data-view]').forEach(button => {
    if (button.dataset.view === view || (button.dataset.view === 'simulados' && ['attempt','study','result'].includes(view))) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  document.title = `${pageNames[view]} · Noesis`;
  if (view === 'profile') $('account-link').setAttribute('aria-current', 'page'); else $('account-link').removeAttribute('aria-current');
  const hash = `#/${paths[view]}${id ? `/${encodeURIComponent(id)}` : ''}`;
  if (updateUrl && location.hash !== hash) history.pushState(null, '', '/' + hash);
  $('page-content').focus({ preventScroll: true });
  if (view !== 'attempt') clearInterval(countdown);
  window.scrollTo(0, 0);
}
function syncTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('theme-toggle').setAttribute('aria-label', dark ? 'Usar tema claro' : 'Usar tema escuro');
  $('theme-icon').querySelector('path').setAttribute('d', dark
    ? 'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'
    : 'M12 3a9 9 0 1 0 9 9A7 7 0 0 1 12 3Z');
  $('theme-toggle').setAttribute('aria-pressed', String(dark));
  document.querySelector('meta[name=theme-color]').content = dark ? '#17191c' : '#ffffff';
}
function authTab(tab) { $('login-form').hidden = tab !== 'login'; $('register-form').hidden = tab !== 'register'; document.querySelectorAll('[data-auth]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.auth === tab))); }
function metric(container, value, label) { const node = element('div', undefined, 'metric'); node.append(element('strong', value), element('span', label)); container.append(node); }
function formattedDate(value) { return new Date(value).toLocaleString('pt-BR'); }
function percentage(value) { return `${value.toFixed(1)}%`; }
function mediaText(container, text) { window.NoesisContent.render(container, text); }
function questionCard(item, mode = 'browse', onAnswered) {
  const content = item.content, card = element('article', undefined, 'card question');
  card.append(element('h3', `${item.position ? `${item.position}. ` : ''}${content.title}`), element('p', labels[item.area] || '', 'muted'));
  if (item.topics?.length) {
    const chips = element('div', undefined, 'content-tags');
    for (const id of item.topics) { const topic = taxonomy.flatMap(s => s.topics).find(t => t.id === id); if (topic) chips.append(element('span', topic.name)); }
    card.append(chips);
    if (item.classificationMethod === 'automatic') card.append(element('p', 'Conteúdo classificado automaticamente · sujeito a ajustes.', 'field-help'));
  }
  const context = element('div'); mediaText(context, content.context); card.append(context);
  const intro = element('div'); mediaText(intro, content.introduction); card.append(intro);
  // Also preserve images listed separately and not embedded in the Markdown.
  for (const file of content.files) if (!(content.context || '').includes(file) && !(content.introduction || '').includes(file)) mediaText(card, `![](${file})`);
  for (const option of content.alternatives) {
    const label = element('div', undefined, 'alternative'), choice = element(['attempt','study'].includes(mode) ? 'label' : 'div', undefined, 'option-content');
    if (mode === 'study') {
      const radio = element('input'); radio.type = 'radio'; radio.name = `study-answer-${item.id}`; radio.value = option.letter;
      radio.addEventListener('change', () => { card.querySelector('.study-submit').disabled = false; }); choice.append(radio);
    }
    if (mode === 'attempt') {
      const radio = element('input'); radio.type = 'radio'; radio.name = `answer-${item.id}`; radio.value = option.letter; radio.checked = item.selectedKey === option.letter;
      radio.addEventListener('change', run(async () => {
        const controls = [...card.querySelectorAll('input,button')]; controls.forEach(c => { c.disabled = true; });
        const previous = item.selectedKey; saving++; $('finish').disabled = true;
        try { await api(`/attempts/${currentAttempt.id}/answers/${item.id}`, 'PUT', { selectedKey: option.letter }); item.selectedKey = option.letter; $('save-status').textContent = `Resposta ${option.letter} salva.`; }
        catch (error) { controls.filter(c => c.type === 'radio').forEach(c => { c.checked = c.value === previous; }); throw error; }
        finally { saving--; controls.forEach(c => { c.disabled = false; }); $('finish').disabled = saving > 0 || finishing; updateAttemptMap(); }
      })); choice.append(radio);
    }
    choice.append(element('strong', option.letter)); const text = element('div'); mediaText(text, option.text); if (option.file && !(option.text || '').includes(option.file)) mediaText(text, `![](${option.file})`); choice.append(text); label.append(choice);
    if (mode === 'attempt') {
      const strike = element('button', 'Riscar', 'secondary strike-option'); strike.type = 'button'; strike.dataset.letter = option.letter;
      const key = `academy:excluded:${session.user.id}:${currentAttempt.id}:${item.id}`;
      let excluded = [];
      try { const stored = JSON.parse(localStorage.getItem(key) || '[]'); if (Array.isArray(stored)) excluded = stored.filter(letter => /^[A-E]$/.test(letter)); } catch { /* Storage is optional. */ }
      const update = () => { const active = excluded.includes(option.letter); label.classList.toggle('eliminated', active); strike.textContent = active ? 'Restaurar' : 'Riscar'; strike.setAttribute('aria-pressed', String(active)); strike.setAttribute('aria-label', `${active ? 'Restaurar' : 'Riscar'} alternativa ${option.letter}`); };
      strike.addEventListener('click', () => {
        // Read again: another alternative may have been changed since this card was rendered.
        try { const stored = JSON.parse(localStorage.getItem(key) || '[]'); if (Array.isArray(stored)) excluded = stored.filter(letter => /^[A-E]$/.test(letter)); } catch { /* Keep the in-memory choice. */ }
        excluded = excluded.includes(option.letter) ? excluded.filter(letter => letter !== option.letter) : [...excluded, option.letter];
        try { localStorage.setItem(key, JSON.stringify(excluded)); } catch { notice('Seu navegador não permitiu salvar os riscos. As respostas continuam sendo salvas normalmente.'); }
        update();
      }); update(); label.append(strike);
    }
    if (mode === 'result' && item.correctKey === option.letter) label.classList.add('correct');
    if (mode === 'result' && item.selectedKey === option.letter && item.correctKey !== option.letter) label.classList.add('wrong');
    card.append(label);
  }
  if (mode === 'attempt') {
    const clear = element('button', 'Limpar resposta', 'secondary'); clear.type = 'button';
    clear.addEventListener('click', run(async () => {
      const controls = [...card.querySelectorAll('input,button')]; controls.forEach(c => { c.disabled = true; }); saving++; $('finish').disabled = true;
      try { await api(`/attempts/${currentAttempt.id}/answers/${item.id}`, 'PUT', { selectedKey: null }); item.selectedKey = null; card.querySelectorAll('input').forEach(r => { r.checked = false; }); $('save-status').textContent = 'Resposta removida.'; }
      finally { saving--; controls.forEach(c => { c.disabled = false; }); $('finish').disabled = saving > 0 || finishing; updateAttemptMap(); }
    })); card.append(clear);
  }
  if (mode === 'result') {
    card.append(element('p', `Sua resposta: ${item.selectedKey || 'não respondida'} • Gabarito: ${item.correctKey}`, 'muted'));
    if (item.explanation) card.append(element('p', item.explanation, 'text'));
  }
  if (mode === 'study') window.NoesisLearning.attach(card, item, { api, notice, onAnswered: result => { reviewSolved = browseReview && result.isCorrect; void loadSimpleProgress().catch(() => {}); onAnswered?.(result); } });
  return card;
}
async function loadSimpleProgress() {
  const version = ++progressVersion, user = session?.user.id;
  const progress = await api('/users/me/progress');
  if (version !== progressVersion || session?.user.id !== user) return;
  $('study-streak').textContent = progress.streak.current ? `${progress.streak.current} ${progress.streak.current === 1 ? 'dia' : 'dias'} de estudo seguido${progress.streak.current === 1 ? '' : 's'}` : '';
  $('progress-level').textContent = progress.level.title;
  $('progress-xp').textContent = `${progress.xp} XP acumulados`;
  $('level-progress').value = progress.level.progressPercent;
  $('progress-next').textContent = progress.level.next ? `${progress.level.xpToNext} XP para ${progress.level.next.title}` : 'Você chegou ao último nível.';
  $('progress-streak').textContent = progress.streak.current;
  $('progress-streak-label').textContent = progress.streak.current === 1 ? 'dia seguido' : 'dias seguidos';
  $('progress-today').textContent = progress.streak.todayComplete ? 'Você já estudou hoje.' : 'Uma questão hoje já conta.';
}
async function loadContinuingStudy() {
  const user = session?.user.id, continuing = await api('/users/me/continue-study');
  if (session?.user.id !== user) return;
  $('continue-study').hidden = !continuing.attempt;
  if (continuing.attempt) $('continue-study-link').href = '#/prova/' + encodeURIComponent(continuing.attempt.id);
}
async function loadProgress() {
  const [stats, learning] = await Promise.all([api('/users/me/stats'), api('/users/me/learning-progress'), loadSimpleProgress()]); $('stats').replaceChildren();
  metric($('stats'), stats.completedSimulados, 'Simulados concluídos'); metric($('stats'), stats.answeredCount, 'Questões respondidas');
  metric($('stats'), percentage(stats.accuracy), 'Acertos nas respondidas');
  $('area-stats').replaceChildren();
  for (const area of stats.areas) {
    const row = element('div', undefined, 'area-performance'), heading = element('div', undefined, 'area-performance-heading');
    heading.append(element('strong', labels[area.area]), element('span', percentage(area.accuracy)));
    const bar = element('progress'); bar.max = 100; bar.value = area.accuracy; bar.setAttribute('aria-label', `${labels[area.area]}: ${percentage(area.accuracy)} de acertos`);
    row.append(heading, bar, element('span', `${area.correct} ${area.correct === 1 ? 'acerto' : 'acertos'} em ${area.answered} ${area.answered === 1 ? 'resposta' : 'respostas'}`, 'field-help')); $('area-stats').append(row);
  }
  if (!stats.areas.length) $('area-stats').append(element('p', 'Responda questões para acompanhar seu desempenho por área.', 'empty-state'));
  $('subject-stats').replaceChildren();
  for (const subject of learning.subjects) { const row = element('div', undefined, 'area-performance'); row.append(element('strong', subject.name), element('p', `${subject.correct} acertos em ${subject.answered} questões diferentes · ${percentage(subject.accuracy)}`, 'muted')); $('subject-stats').append(row); }
  if (!learning.subjects.length) $('subject-stats').append(element('p', 'Seu desempenho por disciplina aparecerá após responder questões.', 'muted'));
}
function filterMode(prefix = '') { return prefix ? 'areas' : $('study-mode').value.startsWith('day') ? 'day' : $('study-mode').value; }
function selectedYears(prefix = '') {
  const extras = prefix || $('multiple-years').checked ? [...$(prefix + 'extra-years').querySelectorAll('input:checked')].map(input => Number(input.value)) : [];
  return [Number($(prefix + 'year').value), ...extras].filter(Boolean).sort((a, b) => b - a);
}
function selectedDay(prefix = '') { return !prefix && filterMode() === 'day' ? Number($('study-mode').value.slice(-1)) : undefined; }
function selectedAreas(prefix = '') {
  const day = selectedDay(prefix);
  return day ? [...new Set(exams.filter(e => selectedYears(prefix).includes(e.year)).flatMap(e => e.presets.find(p => p.id === 'day' + day)?.areas || []))]
    : [...$(prefix + 'areas').querySelectorAll('input:checked')].flatMap(input => input.value === 'ALL' ? Object.keys(labels) : [input.value]);
}
function queryFilters(prefix = '') {
  const params = new URLSearchParams({ years: selectedYears(prefix).join(','), language: $(prefix + 'language').value || 'none' });
  if (selectedDay(prefix)) params.set('day', String(selectedDay(prefix))); else params.set('areas', selectedAreas(prefix).join(','));
  if ($(prefix + 'subject').value) params.set('subject', $(prefix + 'subject').value);
  if (selectedTopics(prefix).length) params.set('topics', selectedTopics(prefix).join(','));
  return params;
}
function selectedTopics(prefix = '') { return [...$(prefix + 'topics').querySelectorAll('input:checked')].map(input => input.value); }
function syncContentFilters(prefix = '') {
  const select = $(prefix + 'subject'), previous = select.value, checked = selectedTopics(prefix);
  const dayMode = filterMode(prefix) === 'day', allowed = taxonomy.filter(s => selectedAreas(prefix).includes(s.area));
  select.replaceChildren(); const all = element('option', 'Todas as disciplinas da área'); all.value = ''; select.append(all);
  for (const subject of allowed) { const option = element('option', subject.name); option.value = subject.id; select.append(option); }
  if (!dayMode && allowed.some(s => s.id === previous)) select.value = previous;
  $(prefix + 'content-field').hidden = dayMode;
  const subject = taxonomy.find(s => s.id === select.value);
  $(prefix + 'topics-field').hidden = !subject;
  $(prefix + 'topic-search').value = '';
  $(prefix + 'topics').replaceChildren();
  for (const topic of subject?.topics || []) {
    const label = element('label'), input = element('input'); input.type = 'checkbox'; input.value = topic.id; input.checked = checked.includes(topic.id);
    label.append(input, element('span', topic.name)); $(prefix + 'topics').append(label);
  }
}
function topicSearch(prefix = '') {
  const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const search = normalize($(prefix + 'topic-search').value);
  for (const label of $(prefix + 'topics').children) label.hidden = !normalize(label.textContent).includes(search);
}
function updateFilters(prefix = '') {
  const focusedArea = document.activeElement?.closest('#' + prefix + 'areas') ? document.activeElement.value : null;
  const previousAreas = [...$(prefix + 'areas').querySelectorAll('input:checked')].map(input => input.value);
  const extras = [...$(prefix + 'extra-years').querySelectorAll('input:checked')].map(input => Number(input.value));
  $(prefix + 'extra-years').replaceChildren();
  for (const exam of exams.filter(e => e.year !== Number($(prefix + 'year').value))) {
    const label = element('label'), input = element('input'); input.type = 'checkbox'; input.value = exam.year; input.checked = extras.includes(exam.year);
    label.append(input, element('span', exam.year)); $(prefix + 'extra-years').append(label);
  }
  const mode = filterMode(prefix), single = prefix || mode === 'area';
  let checked = previousAreas.length ? previousAreas : prefix ? ['ALL'] : ['MATEMATICA'];
  if (single && checked.length > 1) checked = [checked.includes('MATEMATICA') ? 'MATEMATICA' : checked[0]];
  $(prefix + 'areas').replaceChildren();
  for (const area of [...(prefix ? ['ALL'] : []), ...Object.keys(labels)]) {
    const label = element('label'), input = element('input'); input.type = single ? 'radio' : 'checkbox'; input.name = prefix + 'areas'; input.value = area; input.checked = checked.includes(area);
    label.append(input, element('span', area === 'ALL' ? 'Todas' : labels[area])); $(prefix + 'areas').append(label);
  }
  const previousLanguage = $(prefix + 'language').value, languages = [...new Set(exams.filter(e => selectedYears(prefix).includes(e.year)).flatMap(e => e.languages))];
  $(prefix + 'language').replaceChildren();
  for (const value of ['none', ...languages]) { const option = element('option', value === 'none' ? 'Sem língua estrangeira' : value === 'ingles' ? 'Inglês' : 'Espanhol'); option.value = value; $(prefix + 'language').append(option); }
  if (languages.includes(previousLanguage)) $(prefix + 'language').value = previousLanguage;
  if (!prefix) $('area-field').hidden = mode === 'day';
  syncContentFilters(prefix);
  if (focusedArea) [...$(prefix + 'areas').querySelectorAll('input')].find(input => input.value === focusedArea)?.focus({ preventScroll: true });
  if (prefix) { invalidateCatalog(); return; }
  $('area-legend').textContent = single ? 'Escolha uma área' : 'Quais áreas você quer combinar?';
  $('extra-years').hidden = !$('multiple-years').checked;
  const includesLanguages = selectedAreas().includes('LINGUAGENS') && languages.length > 0;
  $('language-field').hidden = !includesLanguages;
  if (!includesLanguages) $('language').value = 'none';
  else if ($('language').value === 'none') $('language').value = languages.includes('ingles') ? 'ingles' : languages[0];
  $('day-description').textContent = selectedAreas().map(a => labels[a]).join(' + ') + '. As áreas seguem o dia de aplicação de cada edição. A redação não está incluída.';
  $('day-description').hidden = mode !== 'day';
  $('catalog-notice').textContent = exams.length ? 'Questões reais do ENEM. Provas completas dependem da cobertura da edição escolhida. Você sempre pode fazer um treino menor.' : 'O catálogo ainda está vazio. Importe as questões para começar.';
  if (!$('study').hidden) updateAvailability();
}
function validStudy() {
  if (!selectedAreas().length || !selectedYears().length) { notice('Escolha pelo menos uma área e uma edição para continuar.', true); return false; }
  for (const id of ['question-count', 'duration']) {
    if (!$(id).checkValidity()) { $(id).reportValidity(); return false; }
  }
  return true;
}
function applyStudyMode() {
  const day = selectedDay(), exam = exams.find(e => e.year === Number($('year').value));
  $('question-count').value = day ? 90 : 10;
  $('duration').value = day ? exam?.presets.find(p => p.id === 'day' + day)?.durationMin || 330 : 30;
  $('order-mode').value = day ? 'official' : 'random';
  updateFilters();
}
function updateAvailability() {
  clearTimeout(availabilityTimer);
  const version = ++availabilityVersion, count = Number($('question-count').value), duration = Number($('duration').value);
  $('create-simulado').disabled = true; $('create-simulado').dataset.ready = 'false';
  $('availability').classList.remove('unavailable');
  if (!selectedAreas().length || !selectedYears().length) { $('availability').textContent = 'Escolha uma área e uma edição para conferir as questões.'; return Promise.resolve(); }
  $('availability').textContent = 'Conferindo as questões do seu treino…';
  const params = queryFilters(); params.set('questionCount', String(Number.isInteger(count) && count >= 1 && count <= 90 ? count : 1));
  return api('/questions/availability?' + params).then(data => {
    if (version !== availabilityVersion) return;
    const insufficient = data.total < count || (selectedDay() && data.quotas.some(q => !data.areas.some(a => a.area === q.area && a.count >= q.required)));
    const complete = selectedDay() && count === 90 && selectedYears().length === 1;
    const missingLanguage = complete && selectedAreas().includes('LINGUAGENS') && selectedYears().some(year => year >= 2010) && $('language').value === 'none';
    const valid = Number.isInteger(count) && Number.isInteger(duration) && count >= 1 && count <= 90 && duration >= 1 && duration <= 330 && !insufficient && !missingLanguage;
    $('availability').textContent = insufficient ? 'Ainda não há questões suficientes para esse treino. Reduza a quantidade ou combine outras edições. Disponíveis: ' + data.areas.map(a => labels[a.area] + ' (' + a.count + ')').join(', ') + '.'
      : missingLanguage ? 'Escolha inglês ou espanhol para fazer a prova completa com Linguagens.'
      : data.total + ' questões disponíveis para esta seleção. Seu treino terá ' + count + ' questões' + (selectedDay() ? ', distribuídas entre as áreas do dia.' : '.');
    $('availability').classList.toggle('unavailable', !valid);
    $('create-simulado').disabled = !valid; $('create-simulado').dataset.ready = String(valid);
  }).catch(error => { if (version === availabilityVersion) { $('availability').textContent = 'Não foi possível conferir as questões. Tente novamente ajustando o treino.'; $('availability').classList.add('unavailable'); notice(error.message, true); } });
}
function scheduleAvailability() {
  $('create-simulado').disabled = true; $('create-simulado').dataset.ready = 'false'; availabilityVersion++;
  clearTimeout(availabilityTimer); availabilityTimer = setTimeout(updateAvailability, 180);
}
function invalidateCatalog() {
  browseVersion++; browseQuery = null; $('question-browser').hidden = true;
  const ready = selectedAreas('catalog-').length > 0 && selectedYears('catalog-').length > 0;
  $('browse').disabled = !ready; $('catalog-filter-help').textContent = ready ? 'Aplique os filtros para ver as questões.' : 'Escolha uma área e uma edição.';
}
async function loadExams() {
  const [data, contents] = await Promise.all([api('/exams'), api('/questions/taxonomy')]); exams = data.exams; taxonomy = contents.subjects;
  for (const prefix of ['', 'catalog-']) {
    const previous = $(prefix + 'year').value; $(prefix + 'year').replaceChildren();
    for (const exam of exams) { const option = element('option', exam.year); option.value = exam.year; $(prefix + 'year').append(option); }
    if (exams.some(exam => String(exam.year) === previous)) $(prefix + 'year').value = previous;
    updateFilters(prefix);
  }
}
function listRow(title, detail, action, handler) { const row = element('div', undefined, 'card row'); const text = element('div'); text.append(element('strong', title), element('div', detail, 'muted')); const button = element('button', action, 'secondary'); button.addEventListener('click', run(() => busy(button, handler))); row.append(text, button); return row; }
async function loadSimulados(append = false) {
  if (!append) { simuladoPage = 1; $('simulado-list').replaceChildren(); }
  const data = await api(`/simulados?page=${simuladoPage}&pageSize=10`);
  if (!data.total) $('simulado-list').append(element('p', 'Você ainda não tem simulados. Use Novo simulado para começar.', 'empty-state'));
  for (const s of data.simulados) $('simulado-list').append(listRow(s.title, `${formattedDate(s.createdAt)} • ${s.durationMin} min`, s.attempt ? s.attempt.status === 'FINISHED' ? 'Ver resultado' : 'Continuar' : 'Iniciar', async () => {
    const attempt = s.attempt || await api(`/simulados/${s.id}/attempts`, 'POST', {}); await openAttempt(attempt.id);
  }));
  $('more-simulados').hidden = simuladoPage * 10 >= data.total;
}
async function openAttempt(id, token) {
  const attempt = await api(`/attempts/${id}`);
  if (token !== undefined && token !== navigationVersion) return;
  if (attempt.status === 'FINISHED') { await openResult(id, token); return; }
  currentAttempt = attempt; attemptIndex = 0; showView('attempt', true, id); $('attempt-title').textContent = attempt.title; renderAttemptQuestion(); $('finish').disabled = false;
  clearInterval(countdown);
  const tick = () => {
    const seconds = Math.max(0, Math.ceil((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000));
    const minutes = Math.ceil(seconds / 60);
    $('timer').textContent = `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}min restantes`;
    if (!seconds) { clearInterval(countdown); run(() => finishAttempt(false))(); }
  };
  countdown = setInterval(tick, 1000); tick();
}
function updateAttemptMap() {
  if (!currentAttempt) return;
  const items = currentAttempt.items, answered = items.filter(item => item.selectedKey !== null).length;
  $('attempt-progress').textContent = `${answered} de ${items.length} respondidas · ${items.length - answered} pendentes. No mapa, ✓ indica uma resposta salva.`;
  $('attempt-map').replaceChildren(...items.map((item, index) => {
    const button = element('button', `${index + 1}${item.selectedKey ? ' ✓' : ' ○'}`, `secondary${item.selectedKey ? ' answered' : ''}`); button.type = 'button';
    button.setAttribute('aria-label', `Questão ${index + 1}, ${item.selectedKey ? 'respondida' : 'pendente'}`);
    if (index === attemptIndex) button.setAttribute('aria-current', 'step');
    button.disabled = saving > 0 || finishing;
    button.addEventListener('click', () => { if (saving || finishing) return; attemptIndex = index; renderAttemptQuestion(true); }); return button;
  }));
  $('attempt-position').textContent = `Questão ${attemptIndex + 1} de ${items.length}`;
  $('previous-attempt').disabled = attemptIndex === 0 || saving > 0 || finishing;
  $('next-attempt').disabled = attemptIndex === items.length - 1 || saving > 0 || finishing;
}
function renderAttemptQuestion(focus = false) {
  $('attempt-items').replaceChildren(questionCard(currentAttempt.items[attemptIndex], 'attempt')); updateAttemptMap();
  if (focus) { const heading = $('attempt-items').querySelector('h3'); heading.tabIndex = -1; heading.focus({ preventScroll: true }); heading.scrollIntoView({ block: 'start' }); }
}
async function openResult(id, token) {
  const result = await api(`/attempts/${id}/result`); if (token !== undefined && token !== navigationVersion) return;
  showView('result', true, id); $('result-summary').replaceChildren();
  metric($('result-summary'), percentage(result.percentage), 'Acertos no simulado'); metric($('result-summary'), `${result.correctCount}/${result.totalQuestions}`, 'Questões corretas');
  metric($('result-summary'), result.unansweredCount, 'Não respondidas'); metric($('result-summary'), result.xpEarned, 'XP recebido');
  currentResult = result; resultIndex = 0; renderResultQuestion();
}
function renderResultQuestion() {
  $('result-items').replaceChildren(questionCard(currentResult.items[resultIndex], 'result'));
  $('result-map').replaceChildren(...currentResult.items.map((item, index) => {
    const state = item.selectedKey === null ? 'blank' : item.isCorrect ? 'correct' : 'wrong';
    const label = { blank: 'em branco', correct: 'correta', wrong: 'errada' }[state];
    const button = element('button', `${index + 1} ${{ blank: '—', correct: '✓', wrong: '×' }[state]}`, `secondary ${state}`); button.type = 'button'; button.setAttribute('aria-label', `Questão ${index + 1}, ${label}`);
    if (index === resultIndex) button.setAttribute('aria-current', 'step');
    button.addEventListener('click', () => { resultIndex = index; renderResultQuestion(); }); return button;
  }));
  $('result-position').textContent = `Questão ${resultIndex + 1} de ${currentResult.items.length}`;
  $('previous-result').disabled = resultIndex === 0; $('next-result').disabled = resultIndex === currentResult.items.length - 1;
}
async function finishAttempt(confirmFirst = true) {
  if (!currentAttempt || finishing) return;
  if (saving) { countdown = setInterval(() => { if (!saving) { clearInterval(countdown); run(() => finishAttempt(false))(); } }, 250); return; }
  if (confirmFirst && !confirm('Finalizar? As respostas não poderão mais ser alteradas.')) return;
  finishing = true; $('finish').disabled = true; const token = navigationVersion, id = currentAttempt.id;
  try { await api(`/attempts/${id}/finish`, 'POST', {}); await openResult(id, token); if (token === navigationVersion) notice('Simulado corrigido e histórico salvo.'); }
  finally { finishing = false; $('finish').disabled = saving > 0; }
}
async function browse(page = 1) {
  const version = ++browseVersion;
  const params = browseQuery ? new URLSearchParams(browseQuery) : queryFilters('catalog-'); params.set('pageSize', '1');
  params.set('page', String(page));
  const data = await api(browseReview ? `/users/me/review-questions?page=${page}&pageSize=1` : `/questions?${params}`);
  if (version !== browseVersion) return;
  questionPage = page; browseQuery = params.toString(); browseTotal = data.total; reviewSolved = false;
  $('question-browser').hidden = false;
  $('question-list').replaceChildren(...data.questions.map(q => questionCard(q, 'study')));
  if (!data.total) $('question-list').append(element('p', browseReview ? 'Nenhum erro pendente para revisar. Continue praticando!' : 'Nenhuma questão disponível para esses filtros. Experimente combinar edições ou ajustar a área.', 'empty-state'));
  $('question-position').textContent = data.total ? `Questão ${page} de ${data.total}` : 'Nenhuma questão';
  $('catalog-filter-help').textContent = `${data.total} questões encontradas.`;
  const areas = selectedAreas('catalog-');
  $('catalog-selection').textContent = [areas.length === 4 ? 'Todas as áreas' : areas.map(area => labels[area]).join(', '), $('catalog-subject').value ? $('catalog-subject').selectedOptions[0].textContent : '', 'ENEM ' + selectedYears('catalog-').join(', ')].filter(Boolean).join(' · ');
  $('review-errors').setAttribute('aria-pressed', String(browseReview)); $('practice-questions').setAttribute('aria-pressed', String(!browseReview));
  $('question-mode-label').textContent = browseReview ? 'Revisão de erros · sua última resposta ainda estava incorreta.' : 'Prática de questões';
  $('previous-question').disabled = page <= 1; $('next-question').disabled = page >= data.total;
}
async function route() {
  if (!session) return;
  const token = ++navigationVersion;
  rankingVersion++;
  const [slug, id] = location.hash.replace(/^#\/?/, '').split('/');
  let view = Object.keys(paths).find(key => paths[key] === slug) || 'questions';
  if (view === 'review' && !session.user.canReviewQuestions) view = 'questions';
  $('notice').hidden = true;
  if (view === 'attempt' && id) { await openAttempt(id, token); return; }
  if (view === 'result' && id) { await openResult(id, token); return; }
  if (view === 'attempt' || view === 'result') { showView('simulados'); await loadSimulados(); return; }
  showView(view);
  if (view === 'study') await updateAvailability();
  if (view === 'questions') {
    void loadSimpleProgress().catch(() => {});
    void loadContinuingStudy().catch(() => { $('continue-study').hidden = true; });
    if (!browseQuery && selectedAreas('catalog-').length && selectedYears('catalog-').length) await browse();
    if (!exams.length) { $('question-browser').hidden = false; $('question-list').replaceChildren(element('p', 'As questões aparecerão aqui quando o catálogo estiver disponível.', 'empty-state')); }
  }
  if (view === 'simulados') await loadSimulados();
  if (view === 'history') await loadProgress();
  if (view === 'ranking') { rankingPage = 1; await loadRanking(); }
  if (view === 'review') { reviewPage = 1; await loadReview(); }
}
function renderRankingConsent() {
  const button = $('ranking-participation');
  button.disabled = rankingChanging || !rankingSettings?.eligible;
  button.textContent = !rankingSettings?.eligible ? 'Exclusivo para estudantes' : rankingSettings.participating ? 'Sair do ranking' : 'Participar dos rankings';
  button.classList.toggle('secondary', Boolean(rankingSettings?.participating));
  $('ranking-consent-text').textContent = !rankingSettings?.eligible ? 'Você pode consultar a classificação. A participação é exclusiva para contas de estudante.' : rankingSettings.participating
    ? 'Você participa dos rankings geral e semanal. Pode sair quando quiser, sem perder seu progresso.'
    : 'Você está fora dos rankings. Ao participar, seu perfil fica público e compartilha seu nome, XP e nível.';
}
async function loadRanking() {
  const version = ++rankingVersion, navigation = navigationVersion;
  $('ranking-results').hidden = true; $('ranking-pagination').hidden = true; $('ranking-own').hidden = true; $('ranking-retry').hidden = true;
  $('ranking-status').textContent = 'Carregando ranking…'; $('ranking-results').setAttribute('aria-busy', 'true');
  $('ranking-participation').disabled = true; $('ranking-refresh').disabled = true;
  for (const period of ['all', 'week']) $('ranking-' + period).setAttribute('aria-pressed', String(period === rankingPeriod));
  try {
    const [settings, data] = await Promise.all([api('/users/me/ranking'), api(`/ranking?period=${rankingPeriod}&page=${rankingPage}&pageSize=10`)]);
    if (version !== rankingVersion || navigation !== navigationVersion || !session) return;
    rankingSettings = settings; renderRankingConsent();
    if (rankingPage > Math.max(1, Math.ceil(data.total / data.pageSize))) { rankingPage = Math.max(1, Math.ceil(data.total / data.pageSize)); await loadRanking(); return; }
    const number = value => value.toLocaleString('pt-BR');
    const date = day => new Date(day + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: data.timeZone });
    $('ranking-period').textContent = rankingPeriod === 'week' ? `Semana de ${date(data.weekStart)} a ${date(data.weekEnd)} · horário de Brasília` : 'XP acumulado desde o início · atualização ao abrir ou atualizar o ranking';
    $('ranking-caption').textContent = rankingPeriod === 'week' ? 'Classificação por XP ganho nesta semana' : 'Classificação geral por XP acumulado';
    $('ranking-rows').replaceChildren(...data.ranking.map(student => {
      const row = element('tr'); if (student.isMe) row.className = 'ranking-is-me';
      const position = element('td', `${number(student.position)}º`, 'ranking-position');
      const identity = element('th'); identity.scope = 'row';
      identity.append(element('span', student.name, 'ranking-name'));
      if (student.isMe) identity.append(element('span', 'Você', 'ranking-you'));
      identity.append(element('span', student.patent.title, 'ranking-level'));
      row.append(position, identity, element('td', number(student.xp), 'ranking-xp')); return row;
    }));
    $('ranking-results').hidden = !data.total;
    $('ranking-status').textContent = data.total ? `${number(data.total)} ${data.total === 1 ? 'estudante participando' : 'estudantes participando'}.` : 'Ainda não há participantes. Você pode ser a primeira pessoa a entrar; não é preciso ter XP para começar.';
    if (data.me) {
      $('ranking-own').textContent = `Sua posição: ${number(data.me.position)}º de ${number(data.total)} · ${number(data.me.xp)} XP ${rankingPeriod === 'week' ? 'nesta semana' : 'no total'}`;
      $('ranking-own').hidden = false;
    }
    $('ranking-pagination').hidden = data.total <= data.pageSize;
    $('ranking-page').textContent = `Página ${data.page} de ${Math.max(1, Math.ceil(data.total / data.pageSize))}`;
    $('ranking-previous').disabled = data.page <= 1; $('ranking-next').disabled = data.page * data.pageSize >= data.total;
  } catch (error) {
    if (version !== rankingVersion || navigation !== navigationVersion || !session) return;
    rankingSettings = null; $('ranking-consent-text').textContent = 'Não foi possível consultar sua participação. Tente novamente.';
    $('ranking-participation').textContent = 'Indisponível';
    $('ranking-status').textContent = 'Não foi possível carregar o ranking. Tente novamente.'; $('ranking-retry').hidden = false;
  } finally {
    if (version === rankingVersion && navigation === navigationVersion) { $('ranking-refresh').disabled = false; $('ranking-results').removeAttribute('aria-busy'); }
  }
}
async function loadReview() {
  const version = ++reviewVersion; reviewQuestion = null; $('review-form').hidden = true;
  $('review-previous').disabled = true; $('review-next').disabled = true; $('review-position').textContent = 'Carregando fila…';
  const params = new URLSearchParams({ page: String(reviewPage), pageSize: '1', status: $('review-status').value });
  if ($('review-area').value) params.set('area', $('review-area').value);
  const data = await api('/classification/questions?' + params);
  if (version !== reviewVersion || !session?.user.canReviewQuestions) return;
  reviewTotal = data.total;
  if (reviewPage > Math.max(1, reviewTotal)) { reviewPage = Math.max(1, reviewTotal); await loadReview(); return; }
  reviewQuestion = data.questions[0] || null;
  $('review-previous').disabled = reviewPage <= 1; $('review-next').disabled = reviewPage >= reviewTotal;
  $('review-position').textContent = reviewTotal ? `Questão ${reviewPage} de ${reviewTotal}` : 'Nenhuma questão nesta fila';
  $('review-question').replaceChildren(reviewQuestion ? questionCard(reviewQuestion) : element('p', 'Nenhuma questão para esses filtros.', 'empty-state'));
  if (!reviewQuestion) return;
  const classification = reviewQuestion.classification, selected = classification?.topicIds || [];
  const reasons = classification?.evidence?.reasons || [];
  $('review-evidence').textContent = reasons.length ? 'Indícios encontrados: ' + reasons.map(r => {
    const topic = taxonomy.flatMap(s => s.topics).find(t => t.id === r.topicId);
    return (topic?.name || r.topicId) + ' (' + r.matches.join(', ') + ')';
  }).join('; ') + '. Confira o enunciado antes de aprovar.' : 'Sem indícios automáticos. Leia a questão e classifique manualmente; imagens e gráficos precisam da sua análise.';
  if (classification?.status === 'AUTOMATIC') {
    $('review-evidence').textContent = 'Classificação semântica automática, já disponível nos filtros. ' +
      (classification.evidence?.needsReview ? 'Resultado ambíguo: priorize a conferência desta questão. ' : '') +
      'A comparação de textos não interpreta imagens e pode confundir contexto com conteúdo cobrado. ' + $('review-evidence').textContent;
  }
  $('review-topics').replaceChildren();
  for (const subject of taxonomy.filter(s => s.area === reviewQuestion.area)) {
    const group = element('fieldset', undefined, 'plain-fieldset'); group.append(element('legend', subject.name));
    const options = element('div', undefined, 'topic-options');
    for (const topic of subject.topics) {
      const label = element('label'), input = element('input'); input.type = 'checkbox'; input.value = topic.id; input.checked = selected.includes(topic.id);
      label.append(input, element('span', topic.name)); options.append(label);
    }
    group.append(options); $('review-topics').append(group);
  }
  $('review-form').hidden = false;
}
async function saveReview(status) {
  if (!reviewQuestion) return;
  const selected = [...$('review-topics').querySelectorAll('input:checked')].map(input => input.value);
  if (status === 'APPROVED' && (!selected.length || selected.length > 12)) { notice('Selecione de 1 a 12 conteúdos para aprovar.', true); return; }
  const version = reviewVersion, question = reviewQuestion, controls = [...$('review-form').querySelectorAll('button,input')];
  controls.forEach(node => { node.disabled = true; });
  try {
    await api('/classification/questions/' + question.id, 'PUT', { topicIds: status === 'REJECTED' ? [] : selected, status, revision: question.classification?.revision || 0 });
    if (version !== reviewVersion) return;
    notice(status === 'APPROVED' ? 'Classificação aprovada e disponível nos filtros.' : 'Questão mantida sem classificação publicada.');
    browseVersion++; browseQuery = null; $('question-browser').hidden = true;
    await loadReview();
  } finally { controls.forEach(node => { node.disabled = false; }); }
}
async function afterLogin() { showSession(); await loadExams(); await route(); }
for (const [form, endpoint] of [['login-form', 'login'], ['register-form', 'register']]) $(form).addEventListener('submit', run(event => busy(event.submitter, async () => {
  const input = Object.fromEntries(new FormData($(form))); session = await api('/auth/' + endpoint, 'POST', input); $(form).reset(); await afterLogin();
})));
$('logout').addEventListener('click', run(() => busy($('logout'), async () => {
  await api('/auth/logout', 'POST', {}); session = null; navigationVersion++; history.replaceState(null, '', '/'); authTab('login'); showSession(); notice('Você saiu da conta. Até o próximo treino!');
})));
$('profile-form').addEventListener('submit', run(event => busy(event.submitter, async () => { session.user = await api('/users/me', 'PATCH', { name: $('profile-name').value }); showSession(); notice('Nome atualizado.'); })));
$('ranking-participation').addEventListener('click', run(async () => {
  if (rankingChanging || !rankingSettings?.eligible) return;
  rankingChanging = true;
  try { await busy($('ranking-participation'), async () => {
  const participating = !rankingSettings.participating, navigation = navigationVersion;
  await api('/users/me/ranking', 'PUT', { participating });
  if (navigation !== navigationVersion || !session) return;
  rankingPage = 1; await loadRanking();
  if (navigation === navigationVersion && session) notice(participating ? 'Você entrou nos rankings geral e semanal.' : 'Você saiu dos rankings. Seu XP e progresso foram mantidos.');
  }); } finally { rankingChanging = false; if (rankingSettings && session) renderRankingConsent(); else $('ranking-participation').disabled = true; }
}));
for (const period of ['all', 'week']) $('ranking-' + period).addEventListener('click', run(async () => { rankingPeriod = period; rankingPage = 1; await loadRanking(); }));
for (const id of ['ranking-refresh', 'ranking-retry']) $(id).addEventListener('click', run(loadRanking));
for (const [id, delta] of [['ranking-previous', -1], ['ranking-next', 1]]) $(id).addEventListener('click', run(async () => {
  rankingPage = Math.max(1, rankingPage + delta); await loadRanking();
}));
$('simulado-form').addEventListener('submit', run(async event => {
  if (!validStudy() || $('create-simulado').dataset.ready !== 'true') return;
  const button = $('create-simulado'), values = Object.fromEntries(new FormData($('simulado-form'))), token = navigationVersion;
  const title = (String(values.title || '').trim() || (selectedDay() ? 'Dia ' + selectedDay() + ' do ENEM' : selectedAreas().map(area => labels[area]).join(' + ')) + ' · ' + selectedYears().join(', ')).slice(0, 120);
  button.disabled = true; button.textContent = 'Preparando seu simulado…';
  try {
    const simulado = await api('/simulados', 'POST', { title, years: selectedYears(), language: values.language,
      ...($('subject').value ? { subject: $('subject').value } : {}), ...(selectedTopics().length ? { topics: selectedTopics() } : {}),
      ...(selectedDay() ? { day: selectedDay() } : { areas: selectedAreas() }),
      questionCount: Number(values.questionCount), durationMin: Number(values.durationMin), preset: 'custom', orderMode: values.orderMode,
      completeExam: Boolean(selectedDay() && selectedYears().length === 1 && Number(values.questionCount) === 90) });
    const attempt = await api('/simulados/' + simulado.id + '/attempts', 'POST', {}); await openAttempt(attempt.id, token);
  } finally { button.disabled = button.dataset.ready !== 'true'; button.textContent = 'Iniciar simulado'; }
}));
$('year').addEventListener('change', () => updateFilters());
$('multiple-years').addEventListener('change', () => updateFilters());
$('extra-years').addEventListener('change', () => updateFilters());
for (const id of ['language', 'order-mode']) $(id).addEventListener('change', updateAvailability);
for (const id of ['question-count', 'duration']) $(id).addEventListener('input', scheduleAvailability);
$('areas').addEventListener('change', () => updateFilters());
$('study-mode').addEventListener('change', applyStudyMode);
for (const prefix of ['', 'catalog-']) {
  const changed = () => prefix ? invalidateCatalog() : updateAvailability();
  $(prefix + 'subject').addEventListener('change', () => { syncContentFilters(prefix); changed(); });
  $(prefix + 'topics').addEventListener('change', event => {
    if (selectedTopics(prefix).length > 12) { event.target.checked = false; notice('Selecione até 12 conteúdos por treino.', true); }
    changed();
  });
  $(prefix + 'topic-search').addEventListener('input', () => topicSearch(prefix));
}
$('review-filter-form').addEventListener('submit', run(async () => { reviewPage = 1; await loadReview(); }));
$('review-form').addEventListener('submit', run(() => saveReview('APPROVED')));
$('review-reject').addEventListener('click', run(() => saveReview('REJECTED')));
for (const [id, delta] of [['review-previous', -1], ['review-next', 1]]) $(id).addEventListener('click', run(async () => { reviewPage = Math.max(1, Math.min(reviewTotal, reviewPage + delta)); await loadReview(); }));
$('catalog-form').addEventListener('submit', run(event => busy(event.submitter, async () => { browseReview = false; browseQuery = null; await browse(); $('catalog-filters-panel').open = false; $('question-browser').scrollIntoView({ block: 'start', behavior: 'instant' }); })));
$('review-errors').addEventListener('click', run(async () => { browseVersion++; browseQuery = null; browseReview = true; await browse(); }));
$('practice-questions').addEventListener('click', run(async () => { browseVersion++; browseQuery = null; browseReview = false; await browse(); }));
for (const id of ['catalog-year', 'catalog-extra-years']) $(id).addEventListener('change', () => updateFilters('catalog-'));
for (const id of ['catalog-language', 'catalog-areas']) $(id).addEventListener('change', () => { syncContentFilters('catalog-'); invalidateCatalog(); });
for (const [id, delta] of [['previous-question', -1], ['next-question', 1]]) $(id).addEventListener('click', run(async () => {
  $('previous-question').disabled = true; $('next-question').disabled = true;
  try { await browse(Math.max(1, questionPage + (browseReview && reviewSolved && delta > 0 ? 0 : delta))); } finally { $('previous-question').disabled = questionPage <= 1; $('next-question').disabled = questionPage >= browseTotal; }
}));
for (const [id, delta] of [['previous-attempt', -1], ['next-attempt', 1]]) $(id).addEventListener('click', () => {
  if (saving || finishing) return; attemptIndex = Math.max(0, Math.min(currentAttempt.items.length - 1, attemptIndex + delta)); renderAttemptQuestion(true);
});
for (const [id, delta] of [['previous-result', -1], ['next-result', 1]]) $(id).addEventListener('click', () => { resultIndex += delta; renderResultQuestion(); });
$('more-simulados').addEventListener('click', run(() => { simuladoPage++; return loadSimulados(true); }));
$('finish').addEventListener('click', run(() => finishAttempt()));
document.querySelectorAll('[data-auth]').forEach(button => button.addEventListener('click', () => authTab(button.dataset.auth)));
$('theme-toggle').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('academy:theme', theme); } catch { /* Works for this session without storage. */ }
  syncTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', event => {
  try { if (['dark', 'light'].includes(localStorage.getItem('academy:theme'))) return; } catch { return; }
  document.documentElement.dataset.theme = event.matches ? 'dark' : 'light'; syncTheme();
});
window.addEventListener('hashchange', run(route));
syncTheme();
(async () => {
  try { session = await api('/auth/session'); } catch { showSession(); return; }
  try {
    const legacyId = new URLSearchParams(location.search).get('attempt');
    if (legacyId) history.replaceState(null, '', '/#/prova/' + encodeURIComponent(legacyId));
    await afterLogin();
  } catch (error) { notice(error.message, true); }
})();
