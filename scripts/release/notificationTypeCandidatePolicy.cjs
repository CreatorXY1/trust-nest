'use strict';

const NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS = Object.freeze([
    {
        id: 'notification-type-release-runtime-gates-preserved',
        description: 'Exactly the canonical runtime gates and the observed DELIVERY_COMPLETION OPEN v4 state are preserved during this notification constraint migration',
        sql: `SELECT (
          ARRAY(SELECT gate_id FROM delivery_runtime_gates ORDER BY gate_id)
            = ARRAY[
              'CAPABILITY_MANAGEMENT',
              'DELIVERY_COMPLETION',
              'EVIDENCE_RETENTION',
              'EXTERNAL_PROVIDER_AUTHENTICATION',
              'MULTI_SELLER_DELIVERY'
            ]::text[]
          AND NOT EXISTS (
            SELECT 1 FROM delivery_runtime_gates
            WHERE (gate_id = 'DELIVERY_COMPLETION' AND (state <> 'OPEN' OR version <> 4))
               OR (gate_id <> 'DELIVERY_COMPLETION' AND (state <> 'CLOSED' OR version <> 1))
          )
        ) AS ok`,
    },
]);

const NOTIFICATION_TYPE_CANDIDATE_GATE_STATES = Object.freeze([
    { gate_id: 'CAPABILITY_MANAGEMENT', state: 'CLOSED', version: 1 },
    { gate_id: 'DELIVERY_COMPLETION', state: 'OPEN', version: 4 },
    { gate_id: 'EVIDENCE_RETENTION', state: 'CLOSED', version: 1 },
    { gate_id: 'EXTERNAL_PROVIDER_AUTHENTICATION', state: 'CLOSED', version: 1 },
    { gate_id: 'MULTI_SELLER_DELIVERY', state: 'CLOSED', version: 1 },
]);

function isNotificationTypeCandidateGateStateSafe(gates) {
    if (!Array.isArray(gates) || gates.length !== NOTIFICATION_TYPE_CANDIDATE_GATE_STATES.length) return false;
    const ordered = [...gates].sort((a, b) => String(a?.gate_id).localeCompare(String(b?.gate_id)));
    return ordered.every((gate, index) => {
        const expected = NOTIFICATION_TYPE_CANDIDATE_GATE_STATES[index];
        return gate?.gate_id === expected.gate_id
            && gate?.state === expected.state
            && String(gate?.version) === String(expected.version);
    });
}

module.exports = {
    NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS,
    NOTIFICATION_TYPE_CANDIDATE_GATE_STATES,
    isNotificationTypeCandidateGateStateSafe,
};
