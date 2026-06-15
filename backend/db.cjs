const { Pool } = require('pg');

const dbSSL = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;
const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());

const db = new Pool(
    hasDatabaseUrl
        ? {
            connectionString: process.env.DATABASE_URL,
            ssl: dbSSL,
        }
        : {
            host: process.env.PGHOST ?? process.env.DB_HOST ?? 'localhost',
            port: parseInt(process.env.PGPORT ?? process.env.DB_PORT ?? '5432', 10),
            user: process.env.PGUSER ?? process.env.DB_USER ?? 'postgres',
            password: process.env.PGPASSWORD ?? process.env.DB_PASSWORD ?? '',
            database: process.env.PGDATABASE ?? process.env.DB_NAME ?? 'trust_nest',
            ssl: dbSSL,
        }
);

module.exports = { db };
