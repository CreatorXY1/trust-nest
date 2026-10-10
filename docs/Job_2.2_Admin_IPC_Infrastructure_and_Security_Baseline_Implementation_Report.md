# Job 2.2 — Admin Electron IPC Infrastructure & Security Baseline

## Implementation Report — Retrospective Reconstruction

> ### ⚠️ PROVENANCE NOTICE — THIS IS NOT A CONTEMPORANEOUS ARTIFACT
>
> No Job 2.2 document was ever authored. There is no Job 2.2 plan, implementation report, or
> closure record anywhere in this repository, and none exists in Git history.
> This report was **reconstructed on 2026-09-28** from surviving code, tests, and
> job-attributed source comments.
>
> It is a **documentation back-fill**, not original project evidence. It must not be cited as
> proof that Job 2.2 passed verification, nor used to reopen, amend, or re-scope Job 2.2.
> Every factual claim below is either mechanically verifiable in the working tree, or
> explicitly labelled as inference.

---

## 1. Document Control

| Field | Value |
|---|---|
| **Job** | 2.2 — Admin Electron IPC Infrastructure & Security Baseline |
| **Job title** | *Reconstructed.* No original title exists; the subject is derived from the surviving `Job 2.2` source banners (§3.1, §3.6). |
| **Workstream** | TrustNest Administrative System Migration — Electron desktop client (`admin_electron/`) |
| **Formal status** | **Not recorded.** No closure verdict, date, or verification gate was ever written for Job 2.2. |
| **Inferred state** | Superseded and preserved. The code carries it intact, and the Job 2.4 suite calls itself "backward-compatible with Job 2.2". |
| **Reconstruction date** | 2026-09-28 |
| **Reconstruction basis** | Working tree at commit `a84ae45` |
| **Contemporaneous artifact** | **None** |
| **Confidence** | High for the implementation surface (direct code evidence). Low for scheduling, ownership, and sequence. |

---

## 2. Why Job 2.2 Has No Written Record

### 2.1 The filename convention did not exist yet

The `Job_2.X_<subject>.md` naming convention was introduced at **Job 2.6** (2026-09-16).
Before that point, jobs were recorded *only* as code banners. Job 2.2 predates the convention,
so its record was never transferred into document form.

### 2.2 Job 2.2 falls outside the formally declared migration scope

`Admin_Migration_Fresh_Completion_Verification_Report.md` §H records the authoritative scope
statement:

> "Formal project record defines migration scope as Jobs 2.4 through 2.8 […]"

`ADMIN_MIGRATION_PROJECT_RECORD.md` §2 likewise opens its timeline directly at Job 2.4, with no
Job 2.2 or 2.3 entries. The reconstruction concludes that **Jobs 2.2 and 2.3 are pre-scope
groundwork absorbed into the Job 2.4 build** — which is why their only surviving identity lives
inside Job 2.4's files. *(Inference, not a recorded statement.)*

### 2.3 Evidence classification used in this report

| Class | Meaning | Used for |
|---|---|---|
| **A — Verified** | Directly readable in the working tree; re-confirmable by any reader | §3, §4 |
| **B — Attributed** | Asserted by a job-attributed source comment, not independently re-confirmable | §3.1, §3.6, §5 |
| **C — Inferred** | Reconstruction reasoning; may be wrong | §1, §2.2, §7 |
| **D — Unavailable** | Never recorded; unrecoverable | Scheduling, owner, verification verdict |

---

## 3. Implementation Surface

### 3.1 IPC channel registry — 4 infrastructure channels

`admin_electron/shared/ipc-contracts.ts:5-10`, under the banner
`// Job 2.2 — Infrastructure channels (preserved)`:

| Constant | Channel string | Purpose |
|---|---|---|
| `SYSTEM_INFO` | `admin:system-info` | App / Electron / Node / platform / arch versions |
| `SESSION_STATUS` | `admin:session-status` | `storageReady` + `hasStoredSession` (legacy) |
| `PING_BACKEND` | `admin:ping-backend` | Backend reachability probe with latency measurement |
| `OPEN_EXTERNAL` | `admin:open-external` | Allowlist-gated external URL launch |

`SESSION_STATUS` carries the inline annotation `// Legacy alias kept for existing tests`. It
survives today and is marked `@deprecated` on the preload surface
(`admin_electron/preload/index.ts:90-91`).

### 3.2 Zod request schemas

`admin_electron/shared/ipc-contracts.ts:95-105`, under the banner `// Job 2.2 (preserved)`:

- `SystemInfoRequestSchema` — `z.object({}).optional()`
- `SessionStatusRequestSchema` — `z.object({}).optional()`
- `PingBackendRequestSchema` — `z.object({}).optional()`
- `OpenExternalRequestSchema` — `z.object({ url: z.string().min(1, 'URL cannot be empty') })`

This established the pattern that every IPC payload is schema-validated in the **main** process
before use — a rule every later job inherited.

### 3.3 Renderer-safe response types

`admin_electron/shared/ipc-contracts.ts:404-432`, under the banner
`// ── Job 2.2 Response Types (preserved) ──`:

- `SystemInfo` — `{ appVersion, electronVersion, nodeVersion, platform, arch }`
- `SessionStatus` — `{ storageReady: boolean, hasStoredSession: boolean }`, annotated
  *"Legacy session status (preserved for existing Job 2.2 tests). For full auth state use
  `admin:get-session` instead."*
- `PingBackendResult` — `{ ok, status, latencyMs, timestamp }`
- `OpenExternalResult` — `{ success: boolean }`

Also part of this baseline: the `ErrorCode` union (`ipc-contracts.ts:436+`) and its sanitized
error envelope, which is what keeps raw backend errors away from the renderer.

### 3.4 Main-process handlers — 4 registered

`admin_electron/main/ipcHandlers.ts:141-203`, under the banner
`// ── Job 2.2 Handlers (preserved exactly) ──`:

| # | Channel | Behaviour | Location |
|---|---|---|---|
| 1 | `admin:system-info` | Returns `SystemInfo` from `app.getVersion()` and `process.versions` | `:143-160` |
| 2 | `admin:session-status` | Returns `secureStore.isReady()` + `secureStore.hasStoredSession()` | `:162-176` |
| 3 | `admin:ping-backend` | Delegates to `apiClient.ping()` | `:178-189` |
| 4 | `admin:open-external` | Zod-validates, then calls `openExternalSafe(url)` | `:191-203` |

Every handler returns `IpcResult<T>` — `{ success: true, data }` or `{ success: false, error }` —
and every `catch` funnels through `sanitizeError(err)`. **No handler throws across the IPC
boundary**, so no raw exception text can leak into the renderer.

### 3.5 Preload exposure — 4 typed methods

`admin_electron/preload/index.ts:88-93, 177-182`. A single
`contextBridge.exposeInMainWorld('adminApi', …)` surface exposes `getSystemInfo`,
`getSessionStatus`, `pingBackend`, and `openExternal`.

The bridge uses one private helper, `invokeChannel<T>()` (`:169-175`), which unwraps the
`IpcResult` envelope and re-throws failures as an `AppError` carrying only the sanitized
`code` + `message`. **The renderer therefore never touches `ipcRenderer` directly and never
sees a raw transport error.**

---

### 3.6 Security baseline (`admin_electron/main/security.ts`, `window.ts`)

**BrowserWindow isolation** — `getSecureWebPreferences()` (`security.ts:128-138`), asserted by
`tests/security.test.ts:28-38`:

| Preference | Value |
|---|---|
| `contextIsolation` | `true` |
| `nodeIntegration` | `false` |
| `sandbox` | `true` |
| `webSecurity` | `true` |
| `allowRunningInsecureContent` | `false` |
| `navigateOnDragDrop` | `false` |

**Navigation and popup containment** — `configureWindowSecurity()` (`security.ts:66-101`):
`will-navigate` is blocked unless the target origin matches the authorised origin (with a
`file://`-to-`file://` allowance for packaged builds); `setWindowOpenHandler` returns
`{ action: 'deny' }` for **all** child windows; the legacy `new-window` event is additionally
`preventDefault()`-ed as belt-and-braces.

**External URL allowlist** — `security.ts:8-10, 21-61`. `ALLOWED_EXTERNAL_HOSTS = new Set(['trustnest.com'])`,
enforced by `isAllowedExternalUrl()`, which requires (a) an exact host match — no subdomains and
no wildcards, (b) `https:` only, and (c) no `username`/`password` embedded in the URL. Rejection
raises `AppError('FORBIDDEN_URL', …)`.

**CSP baseline** — `security.ts:15-16`, annotated `// Exact CSP Baseline per Job 2.2 Correction 2`:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self';
```

Applied session-wide by `configureSessionSecurity()` (`security.ts:112-123`) alongside
`X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY`. A separate
`DEV_CSP_HEADER_VALUE` (`:106-107`) relaxes the policy for the Vite dev server only
(`unsafe-inline`/`unsafe-eval` plus `ws://localhost:5174` for HMR).

**Window construction** — `window.ts:11-58`: 1200×780 (minimum 1100×680), `show: false` until
`ready-to-show`, `autoHideMenuBar: true`, and in packaged builds a `devtools-opened` handler that
immediately closes DevTools. The authorised renderer origin is `http://localhost:5174` in
development and `file://` in production.

**Log hygiene** — `maskSensitive()` in `admin_electron/main/apiClient.ts` redacts JWTs,
`Authorization: Bearer` values, and `password`/`secret`/`access_code` fields; asserted by
`tests/safeLogging.test.ts` (5 tests). *Job attribution is not recorded; it is included here
because it belongs to the same baseline hardening.*

### 3.7 The two recorded corrections (Class B)

`security.ts` explicitly names two corrective passes, the only surviving trace of a review cycle
inside Job 2.2:

- **Correction 1** (`:4-7`) — "Minimal allowlist strictly maintained in Main Process. Wildcards,
  arbitrary subdomains, and broad domains (like github.com) are prohibited."
  Regression-tested by `security.test.ts:48-51`, which asserts `https://github.com` is rejected.
- **Correction 2** (`:12-14`) — the exact CSP string quoted above.

That these are *numbered* corrections proves the original Job 2.2 output was reviewed and amended
before being frozen. **What the first-pass implementation did, and who issued the review, is not
recorded anywhere.**

---

## 4. Test Coverage Map

| Suite | Assertions | Size |
|---|---|---|
| `tests/security.test.ts` | Isolation flags; allowlist accept/reject matrix (broad domains, subdomains, non-HTTPS, credentials-in-URL); window policy wiring | 5.6 KB |
| `tests/ipc.test.ts` | Channel allowlist completeness; Zod rejection of malformed payloads | 6.7 KB |
| `tests/preloadExposure.test.ts` | Exact `window.adminApi` key set; no untyped surface; Job 2.2 methods callable | 4.8 KB |
| `tests/safeLogging.test.ts` | JWT / Bearer / password / secret / access-code masking; benign logs unmodified | 1.9 KB |
| `tests/apiClient.test.ts` | Ping behaviour and latency accounting | 6.1 KB |

`tests/renderer.test.tsx:12-13` records the supersession in-comment: *"The Job 2.2 tests for the
static header/ping UI are superseded by this state-machine-based test suite."* — confirming that
Job 2.2 also shipped a throwaway renderer UI that no longer exists.

---

## 5. Preservation Contract

Job 2.2's channels were not merely retained — they were **actively protected** through four
subsequent jobs, and each left written evidence of the fact:

| Location | Statement |
|---|---|
| `ipcHandlers.ts:141` | `// ── Job 2.2 Handlers (preserved exactly) ──` |
| `ipc-contracts.ts:6` | `// Job 2.2 — Infrastructure channels (preserved)` |
| `ipc-contracts.ts:97` | `// Job 2.2 (preserved)` |
| `ipc-contracts.ts:404` | `// ── Job 2.2 Response Types (preserved) ──` |
| `auth.test.ts:125` | `describe('IPC Channels — Allowlist (backward-compatible with Job 2.2)')` |
| `preloadExposure.test.ts:33, 86` | `// Job 2.2 (preserved)` … `// Job 2.2 methods remain typed` |
| `renderer.test.tsx:12` | Job 2.2 UI tests recorded as *superseded*, not deleted |

The word **"exactly"** in `ipcHandlers.ts:141` is the strongest available signal that Job 2.2 was
considered finished at the time it was frozen.

---

## 6. Downstream Dependents

- **Job 2.4** reused Job 2.2's channel allowlist as the base for the authentication channels and
  kept `admin:session-status` alive purely so Job 2.2's tests would not regress.
- **Every later job** (Job 2.4 → Wave-2) inherited the `IpcResult` envelope, the Zod-in-main-process
  rule, `sanitizeError`, and the `contextBridge`-only renderer boundary as unexamined baseline.
- `Admin_Migration_Fresh_Completion_Verification_Report.md` **EVID-17** ("Context Isolation &
  Sandbox") and **EVID-18** ("Zero Raw Token in Renderer") verify Job 2.2's controls as part of the
  final migration acceptance evidence — i.e. Job 2.2's output was independently re-verified on
  2026-09-28, even though Job 2.2 itself was never verified on paper.

---

## 7. Evidence Gaps

| # | Gap | Impact |
|---|---|---|
| G-01 | **No date.** Job 2.2 is undated. | Cannot be placed on the timeline. The earliest commit touching `admin_electron/` is `e52ec00` (2026-09-11). |
| G-02 | **No closure verdict.** Nothing states Job 2.2 passed. | Status must remain "not recorded". |
| G-03 | **No owner or assignee.** | Accountability cannot be attributed. |
| G-04 | **The correction cycle is opaque.** Only the *result* of Corrections 1–2 survives. | The pre-correction implementation and the reviewer are unknown. |
| G-05 | **No stated relationship to Jobs 2.1 or 2.3.** | Sequencing of the 2.1–2.3 infrastructure block is unknown. |
| G-06 | **The original renderer UI is gone.** | Only the fact of its supersession is recorded. |

---

## 8. How To Re-Verify This Report

```bash
# Channel registry, schemas, response types
grep -n "Job 2.2" admin_electron/shared/ipc-contracts.ts

# Handler block
grep -n "Job 2.2" admin_electron/main/ipcHandlers.ts

# Security baseline
grep -n "Correction 1\|Correction 2\|CSP_HEADER_VALUE\|ALLOWED_EXTERNAL_HOSTS" \
  admin_electron/main/security.ts

# Full suite
npm run admin:electron:test
```

Expected: all 4 channels registered, both corrections present in `security.ts`, and the Admin
Electron suite (19 files / 220 tests per `Admin_Migration_Fresh_Completion_Verification_Report.md`
§H) passing.

---

## 9. Related Documents

| Document | Relationship |
|---|---|
| `docs/Job_2.3_Server_Authoritative_Session_Validation_Implementation_Report.md` | Immediate successor (reconstruction) |
| `docs/Job_2.4_Admin_Authentication_Session_Engine_Implementation_Report.md` | Consuming job; preserved Job 2.2 verbatim |
| `Admin_Migration_Fresh_Completion_Verification_Report.md` §H, EVID-17, EVID-18 | Independent re-verification of this baseline |
| `ADMIN_MIGRATION_PROJECT_RECORD.md` §2 | Timeline that omits Job 2.2 entirely |

---

*End of Job 2.2 retrospective reconstruction. Reconstructed 2026-09-28. Not an original artifact.*
