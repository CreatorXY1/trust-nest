# Debug Session: password-reset-missing-key
- **Status**: [OPEN]
- **Issue**: Forgot-password requests fail at runtime with `this.resetUserKey is not a function` instead of generating and storing a reset token.
- **Debug Server**: http://127.0.0.1:7777/event
- **Log File**: .dbg/trae-debug-log-password-reset-missing-key.ndjson

## Reproduction Steps
1. Start the backend with password reset enabled.
2. Submit `POST /api/auth/forgot-password` from the forgot-password page or an API client.
3. Observe the backend log: `[ForgotPassword] this.resetUserKey is not a function`.

## Hypotheses & Verification
| ID | Hypothesis | Likelihood | Effort | Evidence |
|----|------------|------------|--------|----------|
| A | `AuthService` is constructed without `resetUserKey` in the runtime route wiring. | High | Low | Confirmed |
| B | `resetUserKey` exists in some construction paths but is overwritten with a non-function value before use. | Medium | Low | Rejected |
| C | The forgot-password code calls `this.resetUserKey(...)` from a code path that is reached before dependency initialization is complete. | Medium | Medium | Rejected |
| D | A recent refactor changed the helper name/signature, but one controller/route still passes the old dependency set. | High | Low | Confirmed |
| E | The failing runtime is using a different service bootstrap path than the tests, so tests pass while production wiring is incomplete. | High | Medium | Confirmed |

## Log Evidence
- `pre-fix` route wiring log: `.dbg/trae-debug-log-password-reset-missing-key.ndjson` line 1 shows `resetUserKey`, `resetTokenKey`, `resetUsedKey`, and `hashResetToken` are all functions before `new AuthService(...)`.
- `pre-fix` forgot-password log: `.dbg/trae-debug-log-password-reset-missing-key.ndjson` line 2 shows the live `AuthService` instance has `hashResetToken`, `resetTokenKey`, `resetUserKey`, and `resetUsedKey` as `undefined` at method entry.
- Reproduction harness returns the same runtime failure as production logs: `[ForgotPassword] this.resetUserKey is not a function`.
- `post-fix` route wiring log: the same dependency bundle is present before `new AuthService(...)`, and the fixed route now forwards it into the constructor.
- `post-fix` forgot-password log: the live `AuthService` instance now has `hashResetToken`, `resetTokenKey`, `resetUserKey`, and `resetUsedKey` as functions at method entry.
- `post-fix` reproduction harness returns HTTP 200, generates a reset token, and stores `pwdreset:token:*` and `pwdreset:user:*` Redis keys.

## Verification Conclusion
- Root cause confirmed: `backend/src/routes/auth.routes.cjs` destructures the reset-helper dependencies from `deps` but does not pass them into `new AuthService({...})`. Tests instantiate `AuthService` directly with those functions, so they did not catch the missing live wiring.
- Minimal fix applied: `backend/src/routes/auth.routes.cjs` now forwards the missing reset/email/auth helper dependencies into `AuthService`, and post-fix evidence shows the forgot-password route completes successfully instead of throwing `this.resetUserKey is not a function`.
