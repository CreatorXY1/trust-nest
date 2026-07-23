'use strict';

function createJobRegistry({ accountDeletionJob, archiveCleanupJob, escrowReleaseJob, intervals }) {
    const timers = new Set();

    async function runStartup() {
        await accountDeletionJob();
        await archiveCleanupJob();
        await escrowReleaseJob();
    }

    function start() {
        if (timers.size) return;
        timers.add(setInterval(accountDeletionJob, intervals.accountDeletion));
        timers.add(setInterval(archiveCleanupJob, intervals.archiveCleanup));
        timers.add(setInterval(escrowReleaseJob, intervals.escrowRelease));
    }

    function stop() {
        for (const timer of timers) clearInterval(timer);
        timers.clear();
    }

    return { runStartup, start, stop };
}

module.exports = { createJobRegistry };
