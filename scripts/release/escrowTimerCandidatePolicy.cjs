'use strict';

const TIMER_CANDIDATE_EXTRA_CHECKS = Object.freeze([
    {
        id: 'timer-release-runtime-gates-safe',
        description: 'Exactly the five canonical Delivery runtime gates exist; only DELIVERY_COMPLETION may be OPEN during this additive escrow timer migration',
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
            WHERE state NOT IN ('CLOSED', 'OPEN')
               OR (gate_id <> 'DELIVERY_COMPLETION' AND state <> 'CLOSED')
          )
        ) AS ok`,
    },
]);

const TIMER_CANONICAL_GATE_IDS = Object.freeze([
    'CAPABILITY_MANAGEMENT',
    'DELIVERY_COMPLETION',
    'EVIDENCE_RETENTION',
    'EXTERNAL_PROVIDER_AUTHENTICATION',
    'MULTI_SELLER_DELIVERY',
]);

function isTimerCandidateGateStateSafe(gates) {
    if (!Array.isArray(gates) || gates.length !== TIMER_CANONICAL_GATE_IDS.length) return false;
    const ordered = [...gates].sort((a, b) => String(a?.gate_id).localeCompare(String(b?.gate_id)));
    if (ordered.some((gate, index) => gate?.gate_id !== TIMER_CANONICAL_GATE_IDS[index])) return false;
    return ordered.every((gate) => ['CLOSED', 'OPEN'].includes(gate.state)
        && (gate.gate_id === 'DELIVERY_COMPLETION' || gate.state === 'CLOSED'));
}

module.exports = { TIMER_CANDIDATE_EXTRA_CHECKS, TIMER_CANONICAL_GATE_IDS, isTimerCandidateGateStateSafe };
