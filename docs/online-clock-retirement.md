# Staging online-only clock actions

The user requested removal of the queued/offline timing-integrity workflow after moving the staging backend to Cloudflare.

## Changes

- Employee Clock In and Clock Out now use the existing authenticated online endpoints exclusively. No anchor, local tap timestamp or approval/review submission is generated.
- Deleted `frontend/js/employee-clock-queue.js` and removed its dashboard script reference, initialization, IndexedDB/outbox syncing, receipt polling and all takeover branches.
- Removed employee review/decision notices, pending clock-out locks, dismiss controls, queue-specific activity locks and unused reconnect/preview styles.
- Removed the admin Clock sync review shortcut. Historical sync labels on existing attendance are retained for accurate history and exports.
- Disable `ACE_QUEUED_CLOCK_ENABLED` on the Cloudflare staging backend as the second rollout step. The existing Cloudflare deployment workspace holds that configuration; this frontend-only release does not publish unrelated backend or Akio work.
- Existing archived review routes/SQL remain dormant behind the feature gate; no tables, receipts, reviews, attendance or browser-stored old taps were erased or automatically accepted.

Authentication, current session ownership, role checks, project assignments, server time, duplicate-open-entry prevention, overlap constraints and ordinary network errors are preserved. A disconnected or unconfirmed request does not claim a locally saved clock action. Employees need an online successful server response; old review state cannot block a new frontend clock action.

## Verification

Replaced obsolete queue-only tests with online handler tests covering server endpoints, confirmed state, failures, offline actions and disabled duplicate submissions. The full existing/new regression suite passed: **453 tests, 0 failures**. The frontend build, syntax and whitespace checks passed. Main's working tree remained clean. No private settings file was read.

## Publishing and checking

This release contains the frontend cleanup and regression coverage only, based on the current remote staging branch. The older unpublished Akio commit and Cloudflare compatibility tooling are deliberately excluded. Deployment status is verified separately during rollout.

Publish the updated staging frontend before applying the disabled-queue backend configuration; ask existing staging users to reload their old tabs. Do not delete saved browser taps or historical reviews as part of rollout. Review any previously unresolved attendance separately rather than silently changing its timestamps or approving it.

After publishing, test Clock In (Network path `/v1/time-entries/clock-in`, 201), refresh persistence, Clock Out (`/v1/time-entries/{id}/clock-out`, successful 2xx), and the recorded duration. No `/clock-sync` or `/anchor` requests or approval prompts should appear. Main and production are outside this change.
