'use strict';

/**
 * UNAPPROVED Store Hub seller-catalog recovery candidate.
 *
 * Carries the already-reviewed global fee-policy and audit-actor repair
 * migrations, corrects the inherited policy check to the intentionally
 * configured 3.00 percent rate, and pins the audit migration to its current
 * tracked checksum. This manifest does not authorize a hosted write.
 */

const base = require('./release-manifest-v7-store-hub-audit-actor-fk-candidate.cjs');
const feePolicyArtifact = '20261015_platform_escrow_fee_policy.sql';
const auditActorArtifact = '20261016_store_hub_audit_actor_user_fk.sql';

const ARTIFACTS = base.ARTIFACTS.map((artifact) => {
  if (artifact.file === auditActorArtifact) {
    return {
      ...artifact,
      checksum: 'f7f98dbaa19408670249955e66ee43c26ba90da9c126c63cdb86c17e67f5dd2e',
    };
  }

  if (artifact.file === feePolicyArtifact) {
    return {
      ...artifact,
      checks: artifact.checks.map((check) => check.id === `${artifact.order}:initial-global-rate`
        ? {
          ...check,
          description: 'global fee policy contains exactly one intended 3.00 percent rate',
          sql: `SELECT (SELECT COUNT(*) FROM platform_escrow_fee_policy) = 1 AND EXISTS (
  SELECT 1 FROM platform_escrow_fee_policy WHERE id = 1 AND fee_percent = 3.00
) AS ok`,
        }
        : check),
    };
  }

  return artifact;
});

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-seller-catalog-repair-candidate-20261020',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
