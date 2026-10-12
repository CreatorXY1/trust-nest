# F-01 Decision 3 Status Consistency Corrections

**Repository:** `CreatorXY1/trust-nest`  
**Target:** `docs/F-01_AUTHORIZATION_LIFECYCLE_AND_CONTAINMENT_DECISION_RECORD.md`  
**Authority:** Decision 3's high-level policy direction was approved with conditions on 2026-10-10. The overall package remains incomplete; Decisions 4–5 and Decision 8's formal implementation authorization remain separate gates.

These are the exact text replacements needed to correct the four stale/incomplete Decision 3 references. Do not change historical change-log entries that accurately describe the status on their historical dates. Do not change `Overall policy-package decision date` from `PENDING`.

## 1. Document Control — add the approval date

Insert immediately after the `Decision 2 approval date` row:

```markdown
| Decision 3 approval date                   | 2026-10-10                                                        |
```

## 2. §8 — replace the Level 2 introduction

Replace the paragraph beginning `**Level 2 — Detailed policies and implementation rules remain pending:**` with:

```markdown
**Level 2 — Detailed policies and implementation rules remain pending:** The following detailed requirements must not be presented as finally approved merely because high-level policy directions have been conditionally approved under Decisions 1–3. To the extent they have not been expressly approved, detailed requirements remain pending, including the unresolved details under Decision 2 (§4.3.1), the detailed requirements left pending under Decision 3 (§5.3), the remaining policy questions under Decisions 4–5, and implementation choices requiring their own bounded authorization:
```

Replace the last bullet in that Level 2 list with:

```markdown
* Other detailed policy choices belonging to Decision 3’s pending §5.3 requirements, the remaining policy questions under Decisions 4–5, the pending details of Decision 2, or later bounded implementation authorization.
```

Keep the later paragraph describing §§8.1–8.3. Its statement that unresolved details remain pending is still correct.

## 3. §16.1 — replace the decision-policy-status portion of the authority-matrix row

In the table row `Approve authorization and lifecycle policy`, replace the stale sentence beginning `Decision 1 and Decision 2 are each` and ending `overall F-01 decision package remains incomplete.` with:

```markdown
Decisions 1 and 2 are each `APPROVED WITH CHANGES / CONDITIONS`, and Decision 3’s high-level policy direction is `APPROVED WITH CHANGES / CONDITIONS` dated 2026-10-10. Decision 2’s unresolved detailed requirements in §4.3.1, Decision 3’s unresolved detailed requirements in §5.3, Decisions 4–5, and unresolved detailed technical/audit policy requirements in §8 remain `PENDING`. Decisions 6–8 retain their distinct recorded statuses and authorization boundaries. The overall F-01 decision package remains incomplete.
```

Keep the rest of the table row unchanged.

## 4. §16.5 — complete the approval cross-references

Replace:

```markdown
Decision 1 approval is documented in §§3.3 and 13 and Decision 2 approval in §§4.2–4.3 and 13; together they do not approve the complete F-01 policy package or any separate authorization, and Decision 2's remaining detailed matters (§4.3.1) are unresolved.
```

with:

```markdown
Decision 1 approval is documented in §§3.3 and 13, Decision 2 approval in §§4.2–4.3 and 13, and Decision 3 approval in §§5.2–5.3 and 13. Each approval is limited to its recorded high-level scope and conditions; collectively, they do not approve the complete F-01 policy package or any separate authorization. Decision 2’s remaining detailed matters (§4.3.1) and Decision 3’s remaining detailed matters (§5.3) remain pending.
```

## Scope boundary

The conflict register's current Decision 3 tracking and gate summaries already reflect the 2026-10-10 conditional approval and pending detailed scope; leave that file unchanged unless a local revision comparison finds a different status. The F-01 assessment and conflict register describe the repository's current source behavior accurately until the source patch is applied and verified. Do not claim a source fix, test PASS, deployment change, or F-01 closure before the code is applied and evidence is recorded.
