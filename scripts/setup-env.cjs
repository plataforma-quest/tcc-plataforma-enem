const { randomBytes } = require('node:crypto');
const { writeFileSync, existsSync } = require('node:fs');
const path = require('node:path');
const filename = path.resolve(__dirname, '../.env');
if (existsSync(filename)) {
  console.log('.env já existe; nenhum valor foi alterado.');
} else {
  const password = randomBytes(32).toString('hex');
  writeFileSync(filename, `POSTGRES_PASSWORD=${password}\nDATABASE_URL="postgresql://enem:${password}@127.0.0.1:5432/enem_platform?schema=public"\nPORT=3333\nNODE_ENV=development\nAPP_ORIGIN="http://localhost:3333"\nSESSION_DAYS=7\nMEDIA_DIR="./storage/media"\n`, { flag: 'wx', mode: 0o600 });
  console.log('.env criado para o PostgreSQL do compose.yaml. Nenhuma credencial foi exibida.');
}
