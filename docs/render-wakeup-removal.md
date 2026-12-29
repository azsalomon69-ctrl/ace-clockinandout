# Staging Render wake-up cleanup

Follow-up: the user subsequently requested retirement of the offline/integrity clock workflow as well. See [online-only clock cleanup](online-clock-retirement.md); statements below about keeping the offline queue describe the earlier wake-up-only change.

Removed from the staging frontend source:

- Full-page service wake-up overlay, progress animation and its fade-out handlers.
- Five-minute startup readiness/retry loop and speculative warm-up requests on public/employee startup.
- Waiting-screen Whack-a-Mole UI, event listeners, timers, dynamic scene import, game scene/audio/credits assets and build entry.
- Exclusive overlay/game styles, mobile overrides and button-control exceptions.
- Schedule error wording that suggested the backend was waking up.

Startup now directly loads the required authentication configuration and workspace data. Existing ordinary skeletons, Google sign-in pending/disabled state, request timeouts, manual retry errors, token refresh, authorization, cached shift privacy and offline clock receipts remain. Infrastructure health checks and Render frontend hosting/fallback documentation remain intentionally intact. The shared auth configuration-check utility still exists; startup does not use it for speculative requests or readiness polling.

Changed source: `frontend/js/script.js`, `supabase-auth.js`, `schedule-flex.js`, `button-controls.js`; `frontend/css/app-08-palette-and-employee-clock.css`, `app-09-workspace-and-final-refinements.css`; `scripts/build-frontend.js`.

Deleted exclusive assets: `frontend/assets/whack-a-mole/scene.js`, `miss.ogg`, `whack04.mp3`, `CREDITS.txt`. Three.js remains because the landing-page device scene uses it.

Tests: replaced obsolete `backend/tests/startup-warmup.test.js` with `startup-flow.test.js`; updated `employee-cold-boot.test.js` and the source boundary in `project-assignment-refresh.test.js`.

Verification: the full regression run contained 463 tests, with 461 passing and two failing because a test fixture used the deleted retry helper as its extraction boundary. After updating that fixture, all 31 affected startup/authentication/session/project tests passed, including both previously failing tests. Frontend build against the Cloudflare staging API passed; modified JavaScript syntax and `git diff --check` passed. A source scan found no remaining wake-up/game references in frontend or build scripts.

No private settings file was read. Main and production are outside this release. Publish this frontend cleanup only to `staging/clock-queue`, then verify the live Render staging page.

After publishing to staging, verify: signed-out landing/login show no wake-up overlay; Google login goes directly to its ordinary pending state; employee/admin/client pages use normal skeletons; a genuine failed request offers retry without a waiting game; clock-in/out and sign-out continue working. The backend address should remain the Cloudflare staging API.
