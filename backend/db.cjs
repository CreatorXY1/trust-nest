const { Pool } = require('pg');

// Determine SSL settings. In production, default to rejecting unauthorized=false
// but also enable SSL when the DATABASE_URL explicitly requests it (e.g. ?sslmode=require)
let dbSSL = false;
if (process.env.NODE_ENV === 'production') {
    dbSSL = { rejectUnauthorized: false };
} else if (process.env.DATABASE_URL && /sslmode=(require|verify-full|verify-ca|prefer|disable)/i.test(process.env.DATABASE_URL)) {
    // If the connection string contains sslmode, let pg use SSL. We set rejectUnauthorized=false
    // so that managed DBs without client certs (like Neon) still work.
    dbSSL = { rejectUnauthorized: false };
}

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

db.on('error', (err) => {
    console.error('[DB] Unexpected pool error', err?.message || err);
});

// Wrap query to provide better diagnostics on SQL errors during startup
const originalQuery = db.query.bind(db);
db.query = async function (text, params) {
    try {
        return await originalQuery(text, params);
    } catch (err) {
        try {
            console.error('[DB] Query failed. SQL:', typeof text === 'string' ? text.trim().slice(0, 1000) : text, ' Params:', params);
        } catch (e) {
            // ignore
        }
        throw err;
    }
};

// Helpful early check (non-fatal here; server will also test later).
db.query('SELECT 1').catch((err) => {
    console.error('[DB] Initial connection check failed:', err?.message || err, err?.code || 'NO_CODE');
});

module.exports = { db };
