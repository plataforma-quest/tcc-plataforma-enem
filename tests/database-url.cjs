require('dotenv').config();
module.exports = function testDatabaseUrl() {
  let connection = process.env.TEST_DATABASE_URL;
  if (!connection && process.env.NODE_ENV !== 'production' && process.env.DATABASE_URL) {
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `${url.pathname}_test`;
    connection = url.href;
  }
  if (!connection || !new URL(connection).pathname.endsWith('_test')) {
    throw new Error('Configure um banco separado cujo nome termina em _test. Veja docs/testes.md.');
  }
  return connection;
};
