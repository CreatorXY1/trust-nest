'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');

const defaultTestDatabaseUrl = 'postgresql://trustnest_test:trustnest_test@localhost:15432/trustnest_test';
const configuredTestDatabaseUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const testDatabaseUrl = configuredTestDatabaseUrl.replace(
    /^(postgres(?:ql)?:\/\/[^/]+@(?:localhost|127\.0\.0\.1|\[::1\]):)55432(\/trustnest[_-]test(?:\?.*)?)$/i,
    '$115432$2'
);
const vitestPath = path.resolve(__dirname, '..', 'node_modules', 'vitest', 'vitest.mjs');
const environment = {
    ...process.env,
    TEST_DATABASE_URL: testDatabaseUrl || defaultTestDatabaseUrl,
};

const testProcess = spawn(process.execPath, [vitestPath, '--run'], {
    cwd: path.resolve(__dirname, '..'),
    env: environment,
    stdio: 'inherit',
});

testProcess.on('error', (error) => {
    console.error(`Unable to start Vitest: ${error.message}`);
    process.exitCode = 1;
});

testProcess.on('exit', (code, signal) => {
    if (signal) {
        process.kill(process.pid, signal);
        return;
    }
    process.exitCode = code ?? 1;
});