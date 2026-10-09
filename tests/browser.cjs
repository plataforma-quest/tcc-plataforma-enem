const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { PrismaClient } = require('@prisma/client');
const { once } = require('node:events');
const { randomUUID, createHash } = require('node:crypto');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createApp } = require('../dist/app');

async function main() {
  const url = require('./database-url.cjs')();
  assert.ok(url && new URL(url).pathname.endsWith('_test'), 'Defina TEST_DATABASE_URL para um banco *_test migrado.');
  const db = new PrismaClient({ datasources: { db: { url } } });
  const mediaDir = await mkdtemp(path.join(tmpdir(), 'enem-browser-media-'));
  const suffix = randomUUID(); const users = [], questions = [];
  const config = { databaseUrl: url, production: false, origin: 'http://127.0.0.1', port: 3333, sessionDays: 7, mediaDir };
  const server = require('node:http').createServer().listen(0, '127.0.0.1'); await once(server, 'listening');
  config.origin = `http://127.0.0.1:${server.address().port}`;
  server.on('request', createApp(db, config));
  let browser;
  try {
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+1kAAAAASUVORK5CYII=', 'base64');
    const filename = `${createHash('sha256').update(image).digest('hex')}.png`;
    await writeFile(path.join(mediaDir, filename), image);
    for (let i = 0; i < 3; i++) {
      const content = { title: `Questão browser ${i}`, context: `Texto de estudo <script>window.hacked=true</script> ![](/media/${filename})`, introduction: 'Escolha uma alternativa.', files: [`/media/${filename}`],
        alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: `Alternativa ${letter}`, file: null })) };
      const q = await db.question.create({ data: { statement: content.context, options: content.alternatives, content, correctKey: 'B',
        area: 'MATEMATICA', year: 2099, provider: 'enem-dev', language: 'none', externalIndex: i + 1, externalKey: `browser:${suffix}:${i}`, isAvailable: true } });
      questions.push(q.id);
    }
    browser = await chromium.launch({ headless: true });
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport }); const page = await context.newPage();
      const errors = [], leaks = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', async response => {
        const url = response.url();
        if (/\/api\/v1\/(questions|attempts)/.test(url) && !/\/(finish|result)$/.test(url) && response.ok()) {
          const text = await response.text().catch(() => ''); if (/"correctKey"|"isCorrect"|"correctAlternative"/.test(text)) leaks.push(url);
        }
      });
      const email = `browser-${viewport.width}-${suffix}@example.com`;
      await page.goto(config.origin);
      await page.locator('#register-form input[name=name]').fill('Aluno de teste');
      await page.locator('#register-form input[name=email]').fill(email);
      await page.locator('#register-form input[name=password]').fill('senha-browser-segura');
      await page.locator('#register-form button').click();
      await page.locator('#workspace').waitFor({ state: 'visible' });
      users.push((await db.user.findUniqueOrThrow({ where: { email } })).id);
      await page.locator('button[data-view=study]').click();
      await page.locator('#year option[value="2099"]').waitFor({ state: 'attached' });
      await page.locator('#year').selectOption('2099');
      await page.locator('#browse').click(); await page.locator('#question-list .question').first().waitFor();
      assert.equal(await page.evaluate(() => window.hacked), undefined);
      await page.locator('#simulado-form input[name=questionCount]').fill('2');
      await page.locator('#create-simulado').click();
      await page.locator('#attempt-items .question').first().waitFor();
      const firstItem = page.locator('#attempt-items .question').nth(0);
      await firstItem.locator('input[value=B]').check();
      await page.waitForFunction(() => document.getElementById('notice').textContent.includes('resposta B salva'));
      await page.reload();
      await page.locator('#attempt-items input[value=B]').first().waitFor();
      assert.equal(await page.locator('#attempt-items input[value=B]').first().isChecked(), true);
      await page.locator('#attempt-items .question').nth(1).locator('input[value=B]').check();
      await page.waitForFunction(() => !document.getElementById('finish').disabled);
      assert.ok(await page.locator('#attempt-items img').first().evaluate(img => img.complete && img.naturalWidth > 0));
      page.once('dialog', dialog => dialog.accept());
      await page.locator('#finish').click();
      await page.locator('#result').waitFor({ state: 'visible' });
      assert.ok((await page.locator('#result-summary').innerText()).includes('100.0%'));
      assert.ok((await page.locator('#result-summary').innerText()).includes('6'));
      await page.locator('button[data-view=history]').click(); await page.locator('#history-list button').first().waitFor();
      await page.locator('#history-list button').first().click(); await page.locator('#result').waitFor({ state: 'visible' });
      await page.locator('button[data-view=dashboard]').click();
      await page.waitForFunction(() => document.getElementById('stats').textContent.includes('6'));
      await page.locator('button[data-view=profile]').click();
      await page.locator('#profile-name').fill('<img src=x onerror=alert(1)>');
      await page.locator('#profile-form button').click();
      await page.waitForFunction(() => document.getElementById('user-name').textContent.includes('<img'));
      assert.equal(await page.locator('#user-name img').count(), 0);
      await page.locator('button[data-view=ranking]').click(); await page.locator('#ranking-list p').first().waitFor();
      assert.ok((await page.locator('#ranking-list').innerText()).includes('6 XP'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'No horizontal overflow');
      await page.locator('#logout').click(); await page.locator('#auth').waitFor({ state: 'visible' });
      await page.locator('#login-form input[name=email]').fill(email);
      await page.locator('#login-form input[name=password]').fill('senha-browser-segura');
      await page.locator('#login-form button').click(); await page.locator('#workspace').waitFor({ state: 'visible' });
      assert.deepEqual(errors, []); assert.deepEqual(leaks, []);
      console.log(`PASS browser ${viewport.width}px: cadastro, consulta, simulado, autosave, reload, mídia, correção, histórico, perfil, ranking, logout e login.`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close();
    server.close(); await once(server, 'close');
    const simulados = await db.simulado.findMany({ where: { userId: { in: users } }, select: { id: true } });
    const ids = simulados.map(s => s.id);
    await db.simuladoAnswer.deleteMany({ where: { simuladoId: { in: ids } } });
    await db.simuladoAttempt.deleteMany({ where: { simuladoId: { in: ids } } });
    await db.simuladoItem.deleteMany({ where: { simuladoId: { in: ids } } });
    await db.simulado.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.question.deleteMany({ where: { id: { in: questions } } });
    await db.$disconnect(); await rm(mediaDir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
