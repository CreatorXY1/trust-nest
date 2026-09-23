# Job 2.8 — Governed Case Dockets & RFIs Implementation Report

**Date:** 2026-09-21  
**Status:** Implemented; local disposable verification complete  
**Scope:** TrustNest Admin Desktop and backend collaboration layer only

## Delivered

- Added the `cases` module and six canonical permissions to the existing Governed Model A policy.
- Added idempotent schema/migration support for `case_access_grants`, `case_rfis`, and `case_rfi_attachments`, including foreign-key restrictions, lifecycle checks, partial indexes, and audit-compatible fields.
- Added repository, service, controller, and route modules for the four qualified case types and the frozen 18-route inventory.
- Enforced docket ownership, contextual read-only grants (maximum 14 days, revocable, one active grant per recipient/case), platform oversight read-only behavior, RFI participant separation, lifecycle transitions, and transactional audit events.
- Enforced private attachment handling: PDF/PNG/JPEG/WEBP allowlist, magic-byte validation, 10 MB per-file limit, five-file RFI limit, endpoint-derived request/response phase, cleanup on persistence failure, and no storage key/signed URL in DTOs.
- Added 18 typed Electron IPC channels, main-process authenticated API methods, Zod request validation, preload exposure, and a permission-aware `CollaborationView`.
- Updated the canonical project and technical architecture documentation.

## Protected boundaries

- The renderer receives no bearer token, storage key, signed URL, arbitrary HTTP capability, or client-selected attachment phase.
- Backend authorization remains authoritative; case IDs, teams, permissions, and selectors supplied by the client are requests only.
- The Python/Tkinter Admin application was not modified.
- No hosted database, storage bucket, email provider, Redis instance, or production record was used.

## Evidence

See [`Job_2.8.2_Case_Docket_and_RFI_Verification_Report.md`](Job_2.8.2_Case_Docket_and_RFI_Verification_Report.md) for commands, assertion results, and validation boundaries.
