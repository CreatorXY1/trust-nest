'use strict';

/**
 * Local disposable-database rehearsal only. Never use for a hosted release.
 */

const candidate = require('./release-manifest-v9-dispute-workflow-candidate.cjs');

module.exports = {
  RELEASE_ID: 'trustnest-dispute-workflow-local-rehearsal-20261018',
  ARTIFACTS: candidate.ARTIFACTS
    .filter((entry) => entry.version >= 2026101801 && entry.version <= 2026101803)
    .map((entry, index) => ({ ...entry, order: index + 1 })),
  EXTRA_CHECKS: [],
  MUTATIONS: [],
};
