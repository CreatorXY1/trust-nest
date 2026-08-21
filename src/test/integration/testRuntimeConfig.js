import dotenv from 'dotenv';

dotenv.config();

const databaseUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const jwtSecret = String(process.env.TEST_JWT_SECRET ?? '').trim();

if (!databaseUrl) {
  throw new Error('TEST_DATABASE_URL is required for live integration tests; refusing to use DATABASE_URL.');
}

if (!jwtSecret) {
  throw new Error('TEST_JWT_SECRET is required for live integration tests; use a synthetic value shared with the test server.');
}

const parsedDatabaseUrl = new URL(databaseUrl);
const databaseName = decodeURIComponent(parsedDatabaseUrl.pathname.replace(/^\//, ''));
if (!['localhost', '127.0.0.1', '::1', 'postgres'].includes(parsedDatabaseUrl.hostname)
  || !/trustnest[_-]test$/i.test(databaseName)) {
  throw new Error('Live integration tests require a local disposable trustnest_test database.');
}

export const TEST_DATABASE_URL = databaseUrl;
export const TEST_JWT_SECRET = jwtSecret;
export const TEST_HTTP_BASE_URL = String(
  process.env.TEST_HTTP_BASE_URL ?? process.env.API_BASE ?? 'http://127.0.0.1:4010'
).replace(/\/$/, '');
