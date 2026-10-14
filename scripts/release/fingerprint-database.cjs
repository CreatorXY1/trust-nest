'use strict';

/**
 * Store Hub Stage 6 - S6-03 before/after data fingerprint (control R2).
 *
 * Usage:
 *   node scripts/release/fingerprint-database.cjs capture --out <file> [--allow-local] [--manifest <path>]
 *   node scripts/release/fingerprint-database.cjs compare --before <file> --after <file> [--allow-unchanged-mutation-candidates] [--out <report.md>]
 *
 * Read-only: capture runs inside BEGIN READ ONLY. Output contains only object names,
 * row counts, content/schema hashes, ledger rows, gate states, candidate counts and
 * check outcomes - never row values or credentials.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config();
const { Pool } = require('pg');
const { loadManifest, resolveReleaseTarget, runNamedChecks, queryWithSavepoint } = require('../../backend/src/database/releaseControls.cjs');

function fail(message) {
    console.error(`REFUSED: ${message}`);
    process.exit(2);
}

function parseArgs(argv) {
    const options = { command: argv[0] ?? null };
    for (let index = 1; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === '--allow-local') options.allowLocal = true;
        else if (arg === '--out') options.out = argv[++index];
        else if (arg === '--before') options.before = argv[++index];
        else if (arg === '--after') options.after = argv[++index];
        else if (arg === '--manifest') options.manifest = argv[++index];
        else if (arg === '--allow-unchanged-mutation-candidates') options.allowUnchangedMutationCandidates = true;
        else fail(`unknown argument ${arg}`);
    }
    return options;
}

function sha256File(filePath) {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function capture(options) {
    if (!options.out) fail('capture requires --out <file>.');
    let target;
    try {
        target = resolveReleaseTarget(process.env, { allowLocal: options.allowLocal });
    } catch (error) {
        fail(error.message);
    }
    const manifest = loadManifest(options.manifest ?? undefined);
    const pool = new Pool({ connectionString: target.raw, ssl: target.isNeon ? { rejectUnauthorized: true } : undefined, max: 2, connectionTimeoutMillis: 20000 });
    const client = await pool.connect();
    const snapshot = {
        version: 3,
        captured_at: new Date().toISOString(),
        target: { host: target.host, database: target.database },
        manifest_release_id: manifest.RELEASE_ID,
        manifest_sha256: sha256File(manifest.manifestPath),
        tables: {},
        schema: { tables: {}, columns: {}, constraints: {}, indexes: {}, triggers: {}, functions: {} },
        ledgers: {},
        runtime_gates: null,
        declared_mutations: [],
        checks: [],
    };
    try {
        await client.query('BEGIN READ ONLY');
        const tables = await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`);
        for (const row of tables.rows) {
            const name = row.table_name;
            const fingerprint = await queryWithSavepoint(client, `SELECT count(*)::bigint AS row_count, encode(sha256(convert_to(COALESCE(string_agg(row_hash, '' ORDER BY row_hash), ''), 'UTF8')), 'hex') AS content_digest FROM (SELECT encode(sha256(convert_to(row_to_json(t)::text, 'UTF8')), 'hex') AS row_hash FROM public."${name}" t) AS row_fingerprints`);
            snapshot.tables[name] = { row_count: Number(fingerprint.rows[0].row_count), content_digest: fingerprint.rows[0].content_digest };
            snapshot.schema.tables[name] = crypto.createHash('sha256').update(name).digest('hex');
        }
        const schemaQueries = [
            ['columns', `SELECT table_name, column_name, ordinal_position, data_type, udt_name, is_nullable, column_default, is_identity, identity_generation, is_generated, generation_expression, collation_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`, (row) => `${row.table_name}.${row.column_name}`],
            ['constraints', `SELECT table_rel.relname AS table_name, con.conname AS object_name, con.contype::text AS object_type, pg_get_constraintdef(con.oid, true) AS definition, con.convalidated AS validated, con.condeferrable AS deferrable, con.condeferred AS initially_deferred FROM pg_constraint con JOIN pg_class table_rel ON table_rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = table_rel.relnamespace WHERE ns.nspname = 'public' ORDER BY table_rel.relname, con.conname`, (row) => `${row.table_name}.${row.object_name}`],
            ['indexes', `SELECT table_rel.relname AS table_name, index_rel.relname AS object_name, pg_get_indexdef(index_rel.oid) AS definition, idx.indisvalid AS valid, idx.indisready AS ready FROM pg_index idx JOIN pg_class table_rel ON table_rel.oid = idx.indrelid JOIN pg_class index_rel ON index_rel.oid = idx.indexrelid JOIN pg_namespace ns ON ns.oid = table_rel.relnamespace WHERE ns.nspname = 'public' ORDER BY table_rel.relname, index_rel.relname`, (row) => `${row.table_name}.${row.object_name}`],
            ['triggers', `SELECT rel.relname AS table_name, trg.tgname AS object_name, pg_get_triggerdef(trg.oid, true) AS definition, trg.tgenabled AS enabled FROM pg_trigger trg JOIN pg_class rel ON rel.oid = trg.tgrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND NOT trg.tgisinternal ORDER BY rel.relname, trg.tgname`, (row) => `${row.table_name}.${row.object_name}`],
            ['functions', `SELECT proc.proname AS object_name, pg_get_function_identity_arguments(proc.oid) AS identity_arguments, pg_get_functiondef(proc.oid) AS definition FROM pg_proc proc JOIN pg_namespace ns ON ns.oid = proc.pronamespace WHERE ns.nspname = 'public' AND proc.prokind IN ('f', 'p', 'w') ORDER BY proc.proname, pg_get_function_identity_arguments(proc.oid)`, (row) => `${row.object_name}(${row.identity_arguments})`],
        ];
        for (const [category, sql, getKey] of schemaQueries) {
            const result = await queryWithSavepoint(client, sql);
            for (const row of result.rows) {
                const key = getKey(row);
                snapshot.schema[category][key] = crypto.createHash('sha256').update(JSON.stringify(row)).digest('hex');
            }
        }
        for (const item of [['release', 'release_migration_history'], ['delivery', 'delivery_migration_history']]) {
            const [key, table] = item;
            try {
                const rows = table === 'release_migration_history'
                    ? await queryWithSavepoint(client, `SELECT version, migration_name, mode, applied_at FROM ${table} ORDER BY version`)
                    : await queryWithSavepoint(client, `SELECT version, migration_name, applied_at FROM ${table} ORDER BY version`);
                snapshot.ledgers[key] = { rows: rows.rows };
            } catch (error) {
                snapshot.ledgers[key] = { error: String(error?.message ?? error).slice(0, 200) };
            }
        }
        try {
            snapshot.runtime_gates = (await queryWithSavepoint(client, 'SELECT gate_id, state FROM delivery_runtime_gates ORDER BY gate_id')).rows;
        } catch (error) {
            snapshot.runtime_gates = { error: String(error?.message ?? error).slice(0, 200) };
        }
        for (const mutation of manifest.MUTATIONS) {
            try {
                const result = await queryWithSavepoint(client, mutation.sql);
                snapshot.declared_mutations.push({ id: mutation.id, description: mutation.description, value: Number(Object.values(result.rows[0] ?? {})[0]) });
            } catch (error) {
                snapshot.declared_mutations.push({ id: mutation.id, description: mutation.description, error: String(error?.message ?? error).slice(0, 200) });
            }
        }
        snapshot.checks = await runNamedChecks(client, [...manifest.ARTIFACTS.flatMap((entry) => entry.checks), ...manifest.EXTRA_CHECKS]);
        await client.query('ROLLBACK');
    } finally {
        client.release();
        await pool.end();
    }
    fs.writeFileSync(path.resolve(options.out), `${JSON.stringify(snapshot, null, 2)}\n`);
    const releaseRows = snapshot.ledgers.release?.rows?.length ?? 'n/a';
    const deliveryRows = snapshot.ledgers.delivery?.rows?.length ?? 'n/a';
    console.log(`[Fingerprint] captured ${Object.keys(snapshot.tables).length} tables; ledger rows release=${releaseRows} delivery=${deliveryRows}; failed checks=${snapshot.checks.filter((check) => !check.ok).length} -> ${options.out}`);
}

function loadSnapshot(file) {
    try {
        return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
    } catch (error) {
        fail(`cannot read snapshot ${file}: ${error.message}`);
        return null;
    }
}

function compare(options) {
    if (!options.before || !options.after) fail('compare requires --before <file> --after <file>.');
    const before = loadSnapshot(options.before);
    const after = loadSnapshot(options.after);
    if (before.version !== 3 || after.version !== 3) fail('compare requires version 3 snapshots with SHA-256 row fingerprints and complete catalog inventories.');
    const lines = [];
    const controlFailures = [];
    lines.push('# Database fingerprint comparison', '');
    lines.push(`- Before: ${options.before} (captured ${before.captured_at})`);
    lines.push(`- After: ${options.after} (captured ${after.captured_at})`);
    lines.push(`- Manifest: ${before.manifest_release_id} (sha ${String(before.manifest_sha256).slice(0, 16)}...) vs ${after.manifest_release_id} (sha ${String(after.manifest_sha256).slice(0, 16)}...)`);
    if (before.manifest_sha256 !== after.manifest_sha256) controlFailures.push('manifest checksum differs');
    if (before.target?.host !== after.target?.host || before.target?.database !== after.target?.database) controlFailures.push('snapshot targets differ');
    lines.push(before.manifest_sha256 === after.manifest_sha256 ? '- Manifest checksum: MATCH' : '- Manifest checksum: MISMATCH - stop and investigate');
    lines.push(before.target?.host === after.target?.host && before.target?.database === after.target?.database ? '- Target: MATCH' : '- Target: MISMATCH - stop and investigate', '');
    const beforeTables = new Set(Object.keys(before.tables));
    const afterTables = new Set(Object.keys(after.tables));
    const added = [...afterTables].filter((name) => !beforeTables.has(name));
    const removed = [...beforeTables].filter((name) => !afterTables.has(name));
    const changed = [];
    let unchanged = 0;
    for (const name of [...beforeTables].filter((value) => afterTables.has(value))) {
        const previous = before.tables[name];
        const current = after.tables[name];
        if (previous.row_count !== current.row_count || previous.content_digest !== current.content_digest) {
            changed.push({ name, previous, current });
        } else {
            unchanged += 1;
        }
    }
    lines.push('## Table fingerprints', '');
    lines.push(`- Added tables (${added.length}): ${added.length ? added.join(', ') : 'none'}`);
    lines.push(`- Removed tables (${removed.length}): ${removed.length ? removed.join(', ') : 'none'}`);
    lines.push(`- Unchanged: ${unchanged}`);
    lines.push(`- Changed: ${changed.length}`, '');
    if (changed.length) {
        lines.push('| Table | Rows before -> after | Content digest before -> after |');
        lines.push('|---|---|---|');
        for (const item of changed) {
            lines.push(`| ${item.name} | ${item.previous.row_count} -> ${item.current.row_count} | ${String(item.previous.content_digest).slice(0, 12)}... -> ${String(item.current.content_digest).slice(0, 12)}... |`);
        }
        lines.push('');
    }
    lines.push('## Schema inventory', '');
    for (const category of ['tables', 'columns', 'constraints', 'indexes', 'triggers', 'functions']) {
        const previous = before.schema?.[category];
        const current = after.schema?.[category];
        if (!previous || !current || typeof previous !== 'object' || typeof current !== 'object') {
            controlFailures.push(`schema inventory category ${category} is missing`);
            lines.push(`- ${category}: missing inventory - stop and investigate`);
            continue;
        }
        const previousKeys = new Set(Object.keys(previous));
        const currentKeys = new Set(Object.keys(current));
        const addedKeys = [...currentKeys].filter((key) => !previousKeys.has(key)).sort();
        const removedKeys = [...previousKeys].filter((key) => !currentKeys.has(key)).sort();
        const changedKeys = [...previousKeys].filter((key) => currentKeys.has(key) && previous[key] !== current[key]).sort();
        lines.push(`- ${category}: added=${addedKeys.length} removed=${removedKeys.length} changed=${changedKeys.length}`);
        for (const key of addedKeys) lines.push(`  - added: ${key}`);
        for (const key of removedKeys) lines.push(`  - removed: ${key}`);
        for (const key of changedKeys) lines.push(`  - definition changed: ${key}`);
    }
    lines.push('## Ledgers', '');
    for (const key of ['release', 'delivery']) {
        const previous = before.ledgers[key] ?? {};
        const current = after.ledgers[key] ?? {};
        if (current.error || !Array.isArray(current.rows)) controlFailures.push(`${key} ledger is unreadable after release`);
        const previousRows = previous.rows ?? [];
        const currentRows = current.rows ?? [];
        const previousVersions = new Set(previousRows.map((row) => String(row.version)));
        const currentVersions = new Set(currentRows.map((row) => String(row.version)));
        const addedRows = currentRows.filter((row) => !previousVersions.has(String(row.version)));
        const removedRows = previousRows.filter((row) => !currentVersions.has(String(row.version)));
        lines.push(`- ${key}: before=${previous.error ? `error(${previous.error})` : previousRows.length} after=${current.error ? `error(${current.error})` : currentRows.length} added=[${addedRows.map((row) => `${row.version}:${row.mode ?? 'LEDGERED'}`).join(', ') || '-'}] removed=[${removedRows.map((row) => row.version).join(', ') || '-'}]`);
    }
    lines.push('', '## Runtime gates', '');
    const beforeGates = Array.isArray(before.runtime_gates) ? before.runtime_gates : [];
    const afterGates = Array.isArray(after.runtime_gates) ? after.runtime_gates : [];
    lines.push(`- Before: ${beforeGates.map((gate) => `${gate.gate_id}=${gate.state}`).join(', ') || 'unreadable'}`);
    lines.push(`- After: ${afterGates.map((gate) => `${gate.gate_id}=${gate.state}`).join(', ') || 'unreadable'}`);
    const expectedGateIds = ['CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'MULTI_SELLER_DELIVERY', 'EXTERNAL_PROVIDER_AUTHENTICATION', 'EVIDENCE_RETENTION'];
    if (afterGates.length !== expectedGateIds.length || new Set(afterGates.map((gate) => gate.gate_id)).size !== expectedGateIds.length || afterGates.some((gate) => gate.state !== 'CLOSED' || !expectedGateIds.includes(gate.gate_id))) {
        controlFailures.push('runtime gates are missing, unexpected, unreadable, or not all CLOSED after release');
    }
    lines.push('', '## Declared mutations (candidate counts)', '');
    lines.push('| Mutation | Before | After |');
    lines.push('|---|---|---|');
    const beforeMutations = new Map((before.declared_mutations ?? []).map((item) => [item.id, item]));
    const formatValue = (value) => (value === undefined ? 'n/a' : value.error ? `error(${value.error})` : value.value);
    for (const item of after.declared_mutations ?? []) {
        const previous = beforeMutations.get(item.id);
        const sameCount = previous && !previous.error && !item.error
            && typeof previous.value === 'number' && typeof item.value === 'number'
            && previous.value === item.value;
        const annotation = options.allowUnchangedMutationCandidates && sameCount && item.value !== 0
            ? ' (unchanged pre-existing count)'
            : '';
        lines.push(`| ${item.id} | ${formatValue(previous)} | ${formatValue(item)}${annotation} |`);
        if (options.allowUnchangedMutationCandidates) {
            if (!previous || previous.error || item.error || typeof previous.value !== 'number' || typeof item.value !== 'number') {
                controlFailures.push(`declared mutation ${item.id} is missing or unreadable in a snapshot`);
            } else if (!sameCount) {
                controlFailures.push(`declared mutation ${item.id} changed between snapshots (${previous.value} -> ${item.value})`);
            }
        } else if (item.error || typeof item.value !== 'number' || item.value !== 0) {
            controlFailures.push(`declared mutation ${item.id} has an error or non-zero after-count`);
        }
    }
    const beforeMutationIds = new Set((before.declared_mutations ?? []).map((item) => item.id));
    const afterMutationIds = new Set((after.declared_mutations ?? []).map((item) => item.id));
    if (beforeMutationIds.size !== afterMutationIds.size || [...beforeMutationIds].some((id) => !afterMutationIds.has(id))) controlFailures.push('declared mutation inventory differs between snapshots');
    lines.push('', '## Check outcome changes', '');
    const beforeChecks = new Map((before.checks ?? []).map((check) => [check.id, check]));
    const afterChecks = new Map((after.checks ?? []).map((check) => [check.id, check]));
    if (beforeChecks.size !== afterChecks.size || [...beforeChecks.keys()].some((id) => !afterChecks.has(id))) controlFailures.push('named check inventory differs between snapshots');
    const allCheckIds = new Set([...beforeChecks.keys(), ...afterChecks.keys()]);
    const changedChecks = [...allCheckIds].filter((id) => beforeChecks.get(id)?.ok !== afterChecks.get(id)?.ok || !beforeChecks.has(id) || !afterChecks.has(id));
    if (changedChecks.length === 0) {
        lines.push('- None.');
    } else {
        for (const id of changedChecks) {
            const previous = beforeChecks.get(id);
            const current = afterChecks.get(id);
            lines.push(`- ${id}: ${previous ? (previous.ok ? 'ok' : 'FAIL') : 'new'} -> ${current ? (current.ok ? 'ok' : 'FAIL') : 'missing'}`);
        }
    }
    for (const [id, check] of afterChecks) if (!check.ok) controlFailures.push(`post-release check ${id} failed${check.error ? `: ${check.error}` : ''}`);
    lines.push('', 'Unexplained differences are stop conditions (S6-03 R2/R3). Expected differences must be', 'attributed to the release expected-diff declaration before sign-off.');
    if (controlFailures.length) {
        lines.push('', '## Control failures', '', ...controlFailures.map((failure) => `- ${failure}`));
    }
    lines.push('', controlFailures.length ? '**Comparison control result: FAIL.**' : '**Comparison control result: REVIEW REQUIRED.**');
    const report = `${lines.join('\n')}\n`;
    if (options.out) {
        fs.writeFileSync(path.resolve(options.out), report);
        console.log(`[Fingerprint] comparison written to ${options.out}`);
    } else {
        console.log(report);
    }
    if (controlFailures.length) process.exitCode = 1;
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    if (options.command === 'capture') await capture(options);
    else if (options.command === 'compare') compare(options);
    else fail('usage: fingerprint-database.cjs capture|compare [options]');
}

main().catch((error) => {
    console.error(`[Fingerprint] ${String(error?.message ?? error)}`);
    process.exitCode = 1;
});
