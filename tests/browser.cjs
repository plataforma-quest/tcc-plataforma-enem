const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { PrismaClient } = require('@prisma/client');
const { once } = require('node:events');
const { randomUUID, createHash } = require('node:crypto');
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createApp } = require('../dist/app');
const { classificationHash } = require('../dist/modules/questions/classification');

async function main() {
  const url = require('./database-url.cjs')();
  assert.ok(new URL(url).pathname.endsWith('_test'));
  const widths = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [1280, 390];
  assert.ok(widths.length <= 2 && widths.every(w => Number.isInteger(w) && w >= 320 && w <= 2560), 'Informe até duas larguras de 320 a 2560.');
  const db = new PrismaClient({ datasources: { db: { url } } });
  const mediaDir = await mkdtemp(path.join(tmpdir(), 'noesis-simple-'));
  const users = [], questions = [], suffix = randomUUID();
  const config = { databaseUrl: url, production: false, origin: '', port: 3333, sessionDays: 7, mediaDir };
  const server = require('node:http').createServer().listen(0, '127.0.0.1'); await once(server, 'listening');
  config.origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+1kAAAAASUVORK5CYII=', 'base64');
    const filename = createHash('sha256').update(image).digest('hex') + '.png';
    await writeFile(path.join(mediaDir, filename), image);
    for (const year of [2099,2098]) for (let index = 0; index < 3; index++) {
      const content = { title: `ENEM ${year} · Questão ${index + 1}`, context: `**Texto de estudo**. CO<sub>2</sub> e 10^{-8}. Dispon&iacute;vel. <script>window.hacked=true</script> ![](/media/${filename})`, introduction: 'Escolha uma alternativa.', files: [`/media/${filename}`],
        alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: `Alternativa ${letter}`, file: null })) };
      const q = await db.question.create({ data: { statement: content.context, options: content.alternatives, content, correctKey: 'B',
        area: 'MATEMATICA', year, provider: 'enem-dev', language: 'none', externalIndex: index + 1, externalKey: `simple:${suffix}:${year}:${index}`, isAvailable: true } });
      questions.push(q.id);
      if (index < 2) await db.questionClassification.create({ data: { questionId: q.id, topicIds: ['matematica.porcentagem'],
        status: index === 0 ? 'AUTOMATIC' : 'PENDING', contentHash: classificationHash(q), evidence: { needsReview: true, reasons: [] } } });
    }
    browser = await chromium.launch({ headless: true });
    for (const width of widths) {
      server.removeAllListeners('request'); server.on('request', createApp(db, config));
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
      const page = await context.newPage(), errors = [], external = [], leaks = [], extraFeatures = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', request => {
        if (!request.url().startsWith(config.origin)) external.push(request.url());
        if (/\/(engagement|study-sessions|social|achievements|daily-question)(\?|\/|$)/.test(new URL(request.url()).pathname)) extraFeatures.push(request.url());
      });
      page.on('response', async response => {
        if (/\/api\/v1\/(questions|attempts)/.test(response.url()) && !/\/(result|finish|answer)$/.test(response.url()) && response.ok()) {
          const text = await response.text().catch(() => ''); if (/"correctKey"|"isCorrect"/.test(text)) leaks.push(response.url());
        }
      });
      async function capture(name) {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name}: ${width}px sem overflow`);
        await mkdir(path.resolve('storage/previews'), { recursive: true });
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: path.resolve(`storage/previews/simple-${name}-${width}.png`), fullPage: true, animations: 'disabled' });
      }
      async function go(view) { await page.locator(`#main-nav [data-view=${view}]`).click(); await page.locator('#' + view).waitFor({ state: 'visible' }); }
      async function applyCatalog() { await page.locator('#browse').click(); await page.locator('#question-list .question').waitFor(); }
      const email = `simple-${width}-${suffix}@example.com`;
      await page.goto(config.origin); await page.locator('#auth').waitFor({ state: 'visible' });
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      await page.locator('#theme-toggle').click(); await page.reload(); await page.locator('#auth').waitFor({ state: 'visible' });
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      assert.ok((await page.locator('.auth-intro h1').innerText()).replace(/\s+/g, ' ').includes('passo de'), 'O título mantém espaço ao recolher a quebra no celular');
      await capture('auth');
      await page.locator('[data-auth=register]').click();
      await page.locator('#register-form input[name=name]').fill('Estudante Noesis');
      await page.locator('#register-form input[name=email]').fill(email);
      await page.locator('#register-form input[name=password]').fill('senha-segura-browser');
      await page.locator('#register-form button').click();
      await page.locator('#question-list .question').waitFor();
      users.push((await db.user.findUniqueOrThrow({ where: { email } })).id);
      assert.ok(page.url().endsWith('#/questoes'), 'Login leva diretamente às questões');
      assert.equal(await page.locator('#main-nav a').count(), 4);
      assert.equal(await page.locator('#focus,#journey,#community,#dashboard').count(), 0, 'Módulos legados continuam fora da interface');
      assert.equal(await page.locator('#review-nav').isVisible(), false);
      await page.evaluate(() => document.fonts.ready);
      assert.ok((await page.evaluate(() => getComputedStyle(document.body).fontFamily)).includes('Space Grotesk'));
      await capture('questions');
      await page.locator('#catalog-filters-panel>summary').click();
      await page.locator('#catalog-areas label').filter({ has: page.locator('input[value=MATEMATICA]') }).click();
      assert.equal(await page.locator('#catalog-subject,#catalog-topics-field').count(), 0, 'Filtros de disciplina e conteúdo foram removidos');
      assert.equal(await page.locator('#catalog-year').count(), 1, 'Edição continua disponível');
      assert.equal(await page.locator('#catalog-language').count(), 1, 'Idioma continua disponível');
      await capture('questions-filters');
      await applyCatalog();
      await page.waitForFunction(() => document.getElementById('question-position').textContent === 'Questão 1 de 3');
      assert.ok((await page.locator('#catalog-selection').innerText()).includes('ENEM'), 'Resumo mantém a edição');
      assert.equal(await page.locator('#question-list .content-tags').count(), 0, 'Questão mostra apenas a área');
      assert.ok((await page.locator('#question-list .question > p.muted').first().innerText()).includes('Matemática'));
      assert.equal(await page.locator('#question-list sub').innerText(), '2');
      assert.equal(await page.locator('#question-list sup').innerText(), '-8');
      assert.equal(await page.locator('#question-list script').count(), 0);
      assert.equal(await page.evaluate(() => window.hacked), undefined);
      await page.locator('#question-list input[value=A]').check();
      await page.locator('.study-submit').click();
      await page.getByText('Resposta correta: B', { exact: true }).waitFor();
      assert.equal(await page.locator('.difficulty-form').count(), 0, 'A correção não abre outra tarefa');
      await capture('correction');
      await page.locator('#catalog-filters-panel>summary').click();
      await applyCatalog();
      await page.waitForFunction(() => !document.querySelector('#question-list .study-feedback'));
      await page.waitForFunction(() => document.getElementById('question-position').textContent === 'Questão 1 de 3');
      await page.locator('#question-list input[value=B]').check(); await page.locator('.study-submit').click();
      await page.getByText('Você acertou!', { exact: true }).waitFor();
      await go('history'); await page.waitForFunction(() => document.getElementById('progress-xp').textContent === '3 XP acumulados');
      assert.equal(await page.locator('#progress-streak').innerText(), '1');
      await page.waitForFunction(() => document.querySelectorAll('#stats .metric').length === 3);
      await capture('progress');
      await page.locator('#theme-toggle').click(); await capture('progress-dark'); await page.locator('#theme-toggle').click();
      await go('ranking');
      await page.getByRole('button', { name: 'Participar dos rankings', exact: true }).waitFor();
      assert.equal(await page.locator('#ranking-own').isVisible(), false);
      let releaseParticipation, markParticipationStarted, participationRequests = 0;
      const participationStarted = new Promise(resolve => { markParticipationStarted = resolve; });
      await page.route('**/api/v1/users/me/ranking', async route => {
        if (route.request().method() !== 'PUT') { await route.continue(); return; }
        participationRequests++;
        await new Promise(release => { releaseParticipation = release; markParticipationStarted(); });
        await route.continue();
      });
      await page.locator('#ranking-participation').click();
      await participationStarted;
      await page.locator('#ranking-week').click();
      await page.waitForFunction(() => document.getElementById('ranking-status').textContent !== 'Carregando ranking…');
      assert.equal(await page.locator('#ranking-participation').isDisabled(), true, 'Trocar período não libera consentimento durante escrita');
      await page.locator('#ranking-participation').dispatchEvent('click');
      await page.locator('#ranking-all').click();
      await page.waitForFunction(() => document.getElementById('ranking-status').textContent !== 'Carregando ranking…');
      assert.equal(await page.locator('#ranking-participation').isDisabled(), true);
      releaseParticipation();
      await page.getByRole('button', { name: 'Sair do ranking', exact: true }).waitFor();
      await page.waitForFunction(() => !document.getElementById('ranking-participation').disabled);
      await page.unroute('**/api/v1/users/me/ranking');
      assert.equal(participationRequests, 1, 'Consentimento tem no máximo uma escrita em andamento');
      await page.locator('#ranking-own').waitFor({ state: 'visible' });
      assert.ok((await page.locator('#ranking-own').innerText()).includes('3 XP no total'));
      assert.equal(await page.locator('#ranking-rows .ranking-is-me').count(), 1);
      await capture('ranking');
      await page.locator('#ranking-week').click();
      await page.waitForFunction(() => document.getElementById('ranking-own').textContent.includes('3 XP nesta semana'));
      assert.equal(await page.locator('#ranking-week').getAttribute('aria-pressed'), 'true');
      await page.locator('#theme-toggle').click(); await capture('ranking-week-dark'); await page.locator('#theme-toggle').click();
      await page.reload(); await page.getByRole('button', { name: 'Sair do ranking', exact: true }).waitFor();
      await page.locator('#ranking-participation').click();
      await page.getByRole('button', { name: 'Participar dos rankings', exact: true }).waitFor();
      assert.equal(await page.locator('#ranking-own').isVisible(), false);
      assert.equal(await page.locator('#ranking-rows .ranking-is-me').count(), 0);
      await page.route('**/api/v1/ranking?*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Indisponível' } }) }));
      await page.locator('#ranking-refresh').click(); await page.locator('#ranking-retry').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#ranking-results').isVisible(), false);
      await page.unroute('**/api/v1/ranking?*'); await page.locator('#ranking-retry').click();
      await page.getByRole('button', { name: 'Participar dos rankings', exact: true }).waitFor();
      assert.equal(await page.locator('#ranking-retry').isVisible(), false);
      const rankingPeers = [];
      for (let i = 0; i < 11; i++) {
        const peer = await db.user.create({ data: { name: i === 0 ? 'NomeExtremamenteLongoSemEspacos'.repeat(4) : `Estudante de teste ${i + 1}`, email: `${randomUUID()}@example.com`, passwordHash: 'unused',
          socialProfile: { create: { handle: 'browser_' + randomUUID().replace(/-/g, '').slice(0, 16), visibility: 'PUBLIC', shareXp: true } } } });
        users.push(peer.id); rankingPeers.push(peer.id);
      }
      await page.locator('#ranking-refresh').click();
      await page.locator('#ranking-pagination').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#ranking-rows tr').count(), 10);
      await capture('ranking-many');
      await page.locator('#ranking-next').click();
      await page.waitForFunction(() => document.getElementById('ranking-page').textContent.startsWith('Página 2'));
      assert.equal(await page.locator('#ranking-rows tr').count(), 1);
      await db.user.deleteMany({ where: { id: { in: rankingPeers } } });
      await page.locator('#ranking-refresh').click();
      await page.waitForFunction(() => !document.getElementById('ranking-status').textContent.includes('Carregando'));
      assert.equal(await page.locator('#ranking-results').isVisible(), false);
      assert.ok((await page.locator('#ranking-status').innerText()).includes('Ainda não há participantes'));
      await capture('ranking-empty');
      await go('questions'); await page.locator('#review-errors').click();
      await page.getByText('Nenhum erro pendente para revisar. Continue praticando!', { exact: true }).waitFor();
      await go('simulados'); await page.locator('#simulado-list .empty-state').waitFor(); await capture('simulados-empty');
      await page.locator('#simulados a[href="#/estudar"]').click(); await page.locator('#study').waitFor({ state: 'visible' });
      assert.equal(await page.locator('[data-wizard],.wizard-steps').count(), 0);
      assert.equal(await page.locator('#subject,#topics,#topics-field,#content-field').count(), 0, 'Simulado filtra somente por área');
      assert.equal(await page.locator('#year,#language').count(), 2, 'Edição e idioma continuam no simulado');
      await page.locator('#study-mode').selectOption('day1');
      await page.waitForFunction(() => document.getElementById('availability').classList.contains('unavailable'));
      assert.equal(await page.locator('#create-simulado').isDisabled(), true, 'Cobertura insuficiente bloqueia prova completa');
      await page.locator('#study-mode').selectOption('area');
      await page.locator('#question-count').fill('2'); await page.locator('#duration').fill('20');
      await page.waitForFunction(() => document.getElementById('create-simulado').dataset.ready === 'true');
      await page.locator('#simulado-form .more-filters>summary').click();
      await capture('new-exam');
      await page.locator('#create-simulado').click(); await page.locator('#attempt-items .question').waitFor();
      await page.locator('#attempt-items button[data-letter=A]').click();
      await page.locator('#attempt-items input[value=B]').check();
      await page.waitForFunction(() => document.getElementById('save-status').textContent === 'Resposta B salva.');
      await page.reload(); await page.locator('#attempt-items input[value=B]').waitFor();
      assert.equal(await page.locator('#attempt-items input[value=B]').isChecked(), true);
      assert.equal(await page.locator('#attempt-items button[data-letter=A]').getAttribute('aria-pressed'), 'true');
      await page.locator('#attempt .exam-map-panel>summary').click();
      assert.equal(await page.locator('#attempt-map button').count(), 2);
      await capture('attempt');
      await page.locator('#next-attempt').click(); await page.locator('#attempt-items input[value=A]').check();
      await page.waitForFunction(() => !document.getElementById('finish').disabled);
      page.once('dialog', dialog => dialog.accept()); await page.locator('#finish').click();
      await page.locator('#result-items .question').waitFor();
      assert.ok((await page.locator('#result-summary').innerText()).includes('50.0%'));
      await capture('result');
      await go('simulados'); await page.locator('#simulado-list button').first().waitFor();
      assert.equal(await page.locator('#simulado-list button').first().innerText(), 'Ver resultado'); await capture('simulados');
      await page.locator('#account-link').click(); await page.locator('#profile').waitFor({ state: 'visible' });
      await page.locator('#profile-name').fill('<img src=x onerror=alert(1)>'); await page.locator('#profile-form button').click();
      await page.getByText('Nome atualizado.', { exact: true }).waitFor();
      await go('ranking'); await page.getByRole('button', { name: 'Participar dos rankings', exact: true }).waitFor();
      await page.locator('#ranking-participation').click(); await page.locator('#ranking-own').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#ranking-rows .ranking-is-me .ranking-name').innerText(), '<img src=x onerror=alert(1)>');
      assert.equal(await page.locator('#ranking-rows img').count(), 0, 'Nomes do ranking são texto, não HTML');
      await page.locator('#ranking-participation').click(); await page.getByRole('button', { name: 'Participar dos rankings', exact: true }).waitFor();
      await page.locator('#account-link').click(); await page.locator('#profile').waitFor({ state: 'visible' });
      const noticeVisible = await page.locator('#notice').isVisible();
      if (noticeVisible) await page.locator('#notice .notice-dismiss').click(); assert.equal(await page.locator('#notice').isVisible(), false);
      await capture('account');
      await page.locator('#logout').click(); await page.locator('#auth').waitFor({ state: 'visible' });
      await page.locator('#login-form input[name=email]').fill(email); await page.locator('#login-form input[name=password]').fill('senha-segura-browser');
      await page.locator('#login-form button').click(); await page.locator('#questions').waitFor({ state: 'visible' });
      await page.locator('#account-link').click(); await page.locator('#profile').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#profile-name').inputValue(), '<img src=x onerror=alert(1)>');
      await page.goto(config.origin + '/#/jornada'); await page.locator('#questions').waitFor({ state: 'visible' });
      assert.ok(page.url().endsWith('#/questoes'), 'Link antigo volta para o estudo');
      // Administrative curation remains separate from the student's four sections.
      await db.user.update({ where: { email }, data: { role: 'ADMIN' } });
      await page.reload(); await page.locator('#questions').waitFor({ state: 'visible' });
      await page.locator('#account-link').click(); await page.locator('#review-nav').click();
      await page.locator('#review-form').waitFor({ state: 'visible' });
      await page.locator('#review-topics input[value="matematica.porcentagem"]').uncheck();
      await page.locator('#review-topics input[value="matematica.regra-de-tres"]').check();
      await page.locator('#review-approve').click();
      await page.waitForFunction(() => document.getElementById('notice').textContent.includes('Classificação aprovada'));
      assert.deepEqual(errors, []); assert.deepEqual(external, []); assert.deepEqual(leaks, []);
      assert.deepEqual(extraFeatures, [], 'A experiência enxuta não carrega módulos extras');
      console.log(`PASS simple browser ${width}px: questões, XP, progresso, ranking geral/semanal, consentimento, paginação, erros, simulado, autosave, conta e curadoria.`);
      await context.close();
      // Keep the next viewport's review fixture pending, independently of this approval.
      await db.questionClassification.updateMany({ where: { questionId: { in: questions }, status: 'APPROVED' }, data: { status: 'PENDING', topicIds: ['matematica.porcentagem'], reviewedById: null, reviewedAt: null } });
    }
  } finally {
    if (browser) await browser.close(); server.close(); await once(server, 'close');
    const sims = (await db.simulado.findMany({ where: { userId: { in: users } }, select: { id: true } })).map(s => s.id);
    await db.simuladoAnswer.deleteMany({ where: { simuladoId: { in: sims } } });
    await db.simuladoAttempt.deleteMany({ where: { simuladoId: { in: sims } } });
    await db.simuladoItem.deleteMany({ where: { simuladoId: { in: sims } } });
    await db.simulado.deleteMany({ where: { id: { in: sims } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.question.deleteMany({ where: { id: { in: questions } } });
    await db.$disconnect(); await rm(mediaDir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
