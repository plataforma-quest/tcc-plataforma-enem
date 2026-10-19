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
        if (/\/(engagement|study-sessions|social|achievements|daily-question|ranking)(\?|\/|$)/.test(new URL(request.url()).pathname)) extraFeatures.push(request.url());
      });
      page.on('response', async response => {
        if (/\/api\/v1\/(questions|attempts)/.test(response.url()) && !/\/(result|finish|answer)$/.test(response.url()) && response.ok()) {
          const text = await response.text().catch(() => ''); if (/"correctKey"|"isCorrect"/.test(text)) leaks.push(response.url());
        }
      });
      async function capture(name) {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name}: ${width}px sem overflow`);
        await mkdir(path.resolve('.impeccable/review'), { recursive: true });
        await mkdir(path.resolve('storage/previews'), { recursive: true });
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: path.resolve(`.impeccable/review/simple-${name}-${width}.png`), fullPage: true, animations: 'disabled' });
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
      assert.equal(await page.locator('#main-nav a').count(), 3);
      assert.equal(await page.locator('#focus,#journey,#community,#ranking,#dashboard').count(), 0, 'Telas extras foram removidas');
      assert.equal(await page.locator('#review-nav').isVisible(), false);
      await page.evaluate(() => document.fonts.ready);
      assert.ok((await page.evaluate(() => getComputedStyle(document.body).fontFamily)).includes('Space Grotesk'));
      await capture('questions');
      await page.locator('#catalog-filters-panel>summary').click();
      await page.locator('#catalog-areas label').filter({ has: page.locator('input[value=MATEMATICA]') }).click();
      await page.locator('#catalog-subject').selectOption('matematica');
      await page.locator('#catalog-topics-field summary').click();
      await page.locator('#catalog-topic-search').fill('porcentagem');
      await page.locator('#catalog-topics input[value="matematica.porcentagem"]').check();
      await applyCatalog();
      await page.waitForFunction(() => document.getElementById('question-position').textContent === 'Questão 1 de 1');
      assert.ok((await page.locator('#question-list').innerText()).includes('Conteúdo classificado automaticamente'));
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
      await page.locator('#catalog-subject').selectOption(''); await applyCatalog();
      await page.waitForFunction(() => document.getElementById('question-position').textContent === 'Questão 1 de 3');
      await page.locator('#question-list input[value=B]').check(); await page.locator('.study-submit').click();
      await page.getByText('Você acertou!', { exact: true }).waitFor();
      await go('history'); await page.waitForFunction(() => document.getElementById('progress-xp').textContent === '3 XP acumulados');
      assert.equal(await page.locator('#progress-streak').innerText(), '1');
      await page.waitForFunction(() => document.querySelectorAll('#stats .metric').length === 3);
      await capture('progress');
      await page.locator('#theme-toggle').click(); await capture('progress-dark'); await page.locator('#theme-toggle').click();
      await go('questions'); await page.locator('#review-errors').click();
      await page.getByText('Nenhum erro pendente para revisar. Continue praticando!', { exact: true }).waitFor();
      await go('simulados'); await page.locator('#simulado-list .empty-state').waitFor(); await capture('simulados-empty');
      await page.locator('#simulados a[href="#/estudar"]').click(); await page.locator('#study').waitFor({ state: 'visible' });
      assert.equal(await page.locator('[data-wizard],.wizard-steps').count(), 0);
      await page.locator('#study-mode').selectOption('day1');
      await page.waitForFunction(() => document.getElementById('availability').classList.contains('unavailable'));
      assert.equal(await page.locator('#create-simulado').isDisabled(), true, 'Cobertura insuficiente bloqueia prova completa');
      await page.locator('#study-mode').selectOption('area');
      await page.locator('#question-count').fill('2'); await page.locator('#duration').fill('20');
      await page.waitForFunction(() => document.getElementById('create-simulado').dataset.ready === 'true');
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
      await page.locator('#notice .notice-dismiss').click(); assert.equal(await page.locator('#notice').isVisible(), false);
      await capture('account');
      await page.locator('#logout').click(); await page.locator('#auth').waitFor({ state: 'visible' });
      await page.locator('#login-form input[name=email]').fill(email); await page.locator('#login-form input[name=password]').fill('senha-segura-browser');
      await page.locator('#login-form button').click(); await page.locator('#questions').waitFor({ state: 'visible' });
      await page.locator('#account-link').click(); await page.locator('#profile').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#profile-name').inputValue(), '<img src=x onerror=alert(1)>');
      await page.goto(config.origin + '/#/jornada'); await page.locator('#questions').waitFor({ state: 'visible' });
      assert.ok(page.url().endsWith('#/questoes'), 'Link antigo volta para o estudo');
      // Administrative curation remains separate from the student's three sections.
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
      console.log(`PASS simple browser ${width}px: acesso direto, filtros, respostas/XP, sequência, simulado em uma tela, autosave/recarga, correção, conta e curadoria.`);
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
