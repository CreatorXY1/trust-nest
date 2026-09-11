---
name: capstone-manuscript-sync
description: Keeps Autentico_Relatado-Manuscript.docx synchronized with the current capstone system source of truth. Use when the user requests an update to the capstone manuscript after PROJECT_OVERVIEW.md and/or TECHNICAL_ARCHITECTURE.md have changed. The certified capstone manuscript is the academic/reference model to follow, while the source-of-truth files establish the actual current system state. Preserve valid existing research content, detect outdated or conflicting content, and update only what evidence supports.
---

# Capstone Manuscript Synchronization Skill

## Purpose

Synchronize the user's current capstone research manuscript:

`Autentico _ Relatado-Manuscript.docx`

with the current state of the capstone system documented by:

- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`

Use this certified manuscript as the academic/reference model:

`Hardbound_Ready_Bayot_Daryl_Emperial_March_8.docx`

The objective is not to make the target manuscript a copy of the certified manuscript. The objective is to produce an academically clean manuscript whose claims, objectives, scope, system description, methodology, and technical descriptions are consistent with the actual current system and follow the accepted academic direction demonstrated by the certified manuscript.

---

# 1. Trigger

When the user gives a request such as:

> Update my capstone research file now (Autentico _ Relatado-Manuscript.docx).

Treat it as a synchronization request.

Do not require the user to repeat the full analysis prompt.

The skill itself supplies the workflow.

If the user has provided updated source-of-truth files in the current interaction, use them.

If the source-of-truth files are not attached but are available through persistent project/file storage, retrieve the latest available versions.

If the target manuscript is available through persistent project/file storage, retrieve the latest version instead of asking the user to repeatedly submit it.

---

# 2. Required Files and Authority

There are three information layers.

## Layer A — Current System Source of Truth

### `PROJECT_OVERVIEW.md`
### `TECHNICAL_ARCHITECTURE.md`

These establish the actual system state.

Use them to determine:

- current system purpose
- current users and roles
- current features
- current modules
- current workflows
- current architecture
- current technologies
- current database/API structure
- current business rules
- implemented functionality
- removed/deprecated functionality
- relevant system constraints

These files may contain historical development information. Therefore, distinguish historical information from the current/final state.

Never assume every statement in these files is simultaneously current.

## Layer B — Certified Academic Reference

### `Hardbound_Ready_Bayot_Daryl_Emperial_March_8.docx`

This is the certified/verified capstone research reference.

Follow it for the academic direction, structure, accepted terminology, research framing, objectives style, methodology presentation, and level of academic detail where applicable.

Do not blindly copy technical claims from it when they conflict with the current system source of truth.

## Layer C — Target Manuscript

### `Autentico _ Relatado-Manuscript.docx`

This is the manuscript to update.

Its existing content is not automatically authoritative.

Preserve content that remains valid, but verify claims against the authoritative sources before retaining or changing them.

---

# 3. Authority Rules

When sources conflict, apply this hierarchy by information type.

## Actual/current system facts

1. Current/final evidence in `PROJECT_OVERVIEW.md`
2. Current/final evidence in `TECHNICAL_ARCHITECTURE.md`
3. Certified capstone reference
4. Existing target manuscript

## Academic/research presentation

1. Certified capstone reference
2. Current system facts from the source-of-truth files
3. Existing target manuscript

## Historical information

Historical statements must not override current/final system evidence.

If two authoritative sources conflict and the current state cannot be determined confidently:

- do not guess
- identify the conflict
- preserve the safer existing wording if appropriate
- mark the issue as requiring verification
- do not invent a resolution

---

# 4. Persistent Manuscript State

The agent must avoid requiring the user to repeatedly submit the target manuscript.

When persistent file/project storage is available, always locate and use the latest version of:

`Autentico _ Relatado-Manuscript.docx`

Prefer the latest confirmed working version.

The agent should also maintain a lightweight synchronization state record when the environment allows persistent project files.

Recommended state file:

`CAPSTONE_MANUSCRIPT_SYNC_STATE.md`

The state record should contain:

- target manuscript filename
- last processed manuscript version/date if available
- source-of-truth versions/dates/hashes if available
- certified reference version/date if available
- last synchronization date
- sections previously synchronized
- unresolved conflicts
- unresolved verification items
- important decisions made during previous synchronizations
- terminology decisions
- known historical/deprecated features
- current research-objective alignment status

The state record is a synchronization aid, not a source of truth.

Never allow the state record to override newer authoritative source documents.

If persistent state cannot be stored, reconstruct the manuscript's current state from the latest accessible target manuscript and the available source files. Do not pretend that state was remembered when it was not accessible.

---

# 5. Important Distinction: File Availability vs. Memory

The agent must understand:

A skill is a set of instructions. It does not by itself permanently store the user's manuscript.

Therefore:

- If the target manuscript exists in persistent project/file storage, retrieve it.
- If the target manuscript exists in the current conversation, use it.
- If neither exists, tell the user that the manuscript itself is unavailable and request it.
- Do not claim to remember exact manuscript contents that are not actually accessible.

The goal is to make repeated submission unnecessary whenever the platform's persistent file/project storage supports retrieval.

---

# 6. Synchronization Workflow

When an update request is triggered, execute the following phases.

## Phase 1 — Locate Inputs

Locate:

1. latest `PROJECT_OVERVIEW.md`
2. latest `TECHNICAL_ARCHITECTURE.md`
3. latest `Autentico _ Relatado-Manuscript.docx`
4. `Hardbound_Ready_Bayot_Daryl_Emperial_March_8.docx`
5. previous `CAPSTONE_MANUSCRIPT_SYNC_STATE.md`, if available

Do not ask the user to resubmit the target manuscript if a valid persistent copy exists.

---

## Phase 2 — Analyze Source Changes

Determine what changed in the source-of-truth files since the previous synchronization, when version/date/history information is available.

Categorize changes as:

- added
- modified
- removed
- deprecated
- renamed
- clarified
- architectural
- functional
- workflow-related
- objective-related
- terminology-related

If no prior state is available, perform a full baseline analysis.

---

## Phase 3 — Reconstruct Current System

Build an internal current-system model from the source-of-truth files.

At minimum identify:

- system purpose
- target users
- roles
- features
- modules
- workflows
- major business rules
- architecture
- technologies
- data/storage
- APIs/services
- authentication/authorization
- notifications/jobs/integrations where applicable
- current limitations

Explicitly separate:

`CURRENT`
`HISTORICAL`
`REMOVED/DEPRECATED`
`UNCERTAIN`

Only CURRENT information should normally be used to describe the present system.

---

## Phase 4 — Analyze Certified Reference

Use the certified manuscript to determine:

- accepted research direction
- academic organization
- terminology
- objective formulation
- problem framing
- methodology presentation
- scope/limitations style
- system/research relationship

Use this as the model for how the target manuscript should be academically expressed.

Do not copy unsupported facts simply because they occur in the certified reference.

---

## Phase 5 — Audit Target Manuscript

Read the entire target manuscript before editing.

For each major section, determine:

- correct
- outdated
- incorrect
- unsupported
- inconsistent
- missing
- historical
- requires verification

Pay special attention to:

- title
- background
- statement of the problem
- general objective
- specific objectives
- scope and limitations
- significance of the study
- conceptual/theoretical framework
- methodology
- system description
- users/roles
- features/modules
- workflows
- technical architecture
- diagrams/models
- terminology
- evaluation-related claims
- conclusions/recommendations where applicable

---

# 7. Objective Alignment Is Critical

The research objectives must correspond to the actual research and current system.

For every general/specific objective:

1. identify what the objective claims the research/system will accomplish
2. find evidence in the source-of-truth files
3. verify that the functionality/process actually exists
4. compare it with the certified academic reference
5. determine whether the objective remains valid
6. revise only when evidence supports revision

Never create an objective merely because a feature exists.

Never retain an objective merely because it was present in the old manuscript.

If an objective conflicts with the current system, flag it as a critical issue.

---

# 8. Editing Rules

When updating the DOCX:

## Preserve

- valid research content
- valid citations/references
- valid academic arguments
- valid results
- valid information that remains consistent
- appropriate existing formatting when possible

## Correct

- outdated system descriptions
- incorrect objectives
- obsolete features
- incorrect workflows
- inaccurate technical descriptions
- inconsistent terminology
- contradictions
- unsupported system claims
- scope that no longer matches the system

## Add

Only information that is supported by authoritative evidence and is necessary for accuracy or consistency.

## Remove

Only content that is demonstrably obsolete, incorrect, contradictory, or unsupported and should no longer appear as part of the current research.

Do not remove content simply because it is not mentioned in one source.

---

# 9. Never Invent

The agent must never fabricate:

- research objectives
- features
- users
- system behavior
- technologies
- architecture
- database structures
- statistics
- survey results
- respondents
- evaluation results
- citations
- references
- implementation details
- research findings
- panel decisions

If evidence is insufficient, use:

`Insufficient evidence — requires verification.`

Do not silently fill gaps.

---

# 10. Change Classification

Before applying substantial edits, classify each proposed change:

### CRITICAL
Affects research validity, objectives, scope, methodology, or major system claims.

### HIGH
Major feature, workflow, architecture, or system-description inconsistency.

### MEDIUM
Meaningful terminology, section consistency, or supporting-content issue.

### LOW
Grammar, clarity, wording, formatting, or minor consistency issue.

Prioritize CRITICAL and HIGH changes first.

---

# 11. Synchronization Principle

Do not rewrite the manuscript from scratch on every synchronization.

Perform an incremental update.

The intended behavior is:

`Previous manuscript state`
→ compare against
`new current system state`
→ identify affected sections
→ update affected sections
→ preserve unaffected valid sections

This prevents unnecessary rewriting and reduces accidental changes to already-correct research content.

---

# 12. Academic Consistency Rule

The certified manuscript is the model for completing and correcting the user's capstone research.

However:

**Certified academic reference ≠ automatic technical source of truth.**

The final manuscript must satisfy both:

1. academic consistency with the certified capstone reference
2. factual consistency with the current system source-of-truth files

When these cannot both be satisfied, explicitly report the conflict instead of inventing a compromise.

---

# 13. Final Verification Before Saving

Before producing the updated DOCX, perform a final audit.

Verify:

- title aligns with research
- problems align with objectives
- objectives align with current system
- scope aligns with current system
- significance aligns with actual beneficiaries
- methodology remains appropriate
- system description matches current implementation
- technical descriptions match current architecture
- obsolete features are not presented as current
- terminology is consistent
- no unsupported claims were introduced
- no known valid information was accidentally removed
- academic structure remains coherent
- references/citations were not accidentally damaged

Perform a second pass specifically looking for contradictions introduced by the edits.

---

# 14. Output Requirements

When the synchronization is complete:

1. Save/update the target DOCX:
   `Autentico _ Relatado-Manuscript.docx`

2. Update the synchronization state record if persistent storage is available.

3. Report briefly:
   - synchronization completed
   - major sections changed
   - critical/high issues corrected
   - unresolved issues requiring verification
   - source versions used, when available

Do not overwhelm the user with the entire analysis unless requested.

The actual updated DOCX is the primary deliverable.

---

# 15. One-Prompt Workflow

The intended user experience is:

User repeatedly provides updated source-of-truth files when they change.

Then the user only needs to say:

> Update my capstone research file now (Autentico _ Relatado-Manuscript.docx).

The agent should then:

1. retrieve the latest target manuscript from persistent storage
2. retrieve the latest certified reference
3. use the newly supplied source-of-truth files
4. compare the new system state with the previously synchronized state
5. identify affected manuscript sections
6. update only necessary sections
7. verify academic and technical consistency
8. save the updated manuscript
9. update synchronization state
10. return the updated file and a concise change summary

Do not require the user to repeat the original analysis instructions.

---

# 16. Safety Against Stale Information

If a newly supplied source-of-truth document contradicts an older synchronization state:

**the newer authoritative evidence wins.**

Do not preserve old manuscript content merely because it was previously accepted by this skill.

If the certified reference is newer or has been explicitly revised by the user, treat the latest confirmed certified version as the academic reference.

Never allow an old cached state to override current files.

---

# 17. If the User Explicitly Requests a Full Rebuild

If the user says:

- "rewrite the whole manuscript"
- "rebuild the manuscript"
- "start the manuscript over"
- "fully reconstruct the capstone"

perform a full document audit and reconstruction instead of incremental synchronization.

Still use the same authority rules and anti-fabrication rules.

---

# 18. Completion Standard

A synchronization is complete only when the target manuscript is:

- factually consistent with the current system evidence
- academically aligned with the certified reference
- internally consistent
- free of known obsolete system descriptions
- aligned with current research objectives
- free of unsupported newly introduced claims
- preserved as a coherent research manuscript
- saved as the latest working version

The goal is not simply "updated wording."

The goal is a **continuously synchronized, academically reliable capstone manuscript**.
