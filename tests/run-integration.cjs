const { spawnSync } = require('node:child_process');
let url;
try { url = require('./database-url.cjs')(); }
catch (error) { console.error(error.message); process.exit(1); }
const env = { ...process.env, TEST_DATABASE_URL: url, DATABASE_URL: url };
const migrate = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], { stdio: 'inherit', env });
if (migrate.status !== 0) process.exit(migrate.status ?? 1);
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', 'tests/integration.test.cjs', 'tests/migration.test.cjs', 'tests/gamification.test.cjs', 'tests/classification.test.cjs', 'tests/study-sessions.test.cjs', 'tests/engagement.test.cjs', 'tests/learning-social.test.cjs', 'tests/simple-progress.test.cjs', 'tests/ranking.test.cjs'], { stdio: 'inherit', env });
process.exit(result.status ?? 1);
