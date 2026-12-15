# Rick Chat removal report

Rick Chat has been removed from the staging application. No replacement assistant, orb, new UI or dependencies were introduced.

## Modified files

- README.md
- backend/server/index.js
- backend/tests/help-inquiries.test.js
- backend/tests/profile-lifecycle.test.js
- backend/tests/project-activities.test.js
- backend/tests/time-entry-detail-actions.test.js
- frontend/chatbot-inquiry.html
- frontend/css/app-02-shell-and-dashboards.css
- frontend/css/app-08-palette-and-employee-clock.css
- frontend/css/app-09-workspace-and-final-refinements.css
- frontend/js/admin-sections.js
- frontend/js/button-controls.js
- frontend/js/script.js

## Added files

- backend/tests/retired-chat-removal.test.js — guards against returning launcher, chat, asset and submission references; verifies shared search still works.
- docs/rick-chat-removal.md — this report.

## Deleted files

- backend/tests/rick-animation.test.js
- frontend/assets/audio/rick/come-on.mp3
- frontend/assets/audio/rick/dont-mess.mp3
- frontend/assets/audio/rick/fast-help.mp3
- frontend/assets/audio/rick/genius.mp3
- frontend/assets/audio/rick/got-a-question.mp3
- frontend/assets/audio/rick/hello.mp3
- frontend/assets/audio/rick/judging.mp3
- frontend/assets/audio/rick/looking-at.mp3
- frontend/assets/audio/rick/make-it-easy.mp3
- frontend/assets/audio/rick/need-help.mp3
- frontend/assets/audio/rick/over-there.mp3
- frontend/assets/audio/rick/welcome-back.mp3
- frontend/assets/images/ace-help-rick-attention-v1.png
- frontend/assets/images/ace-help-rick-idle.svg
- frontend/assets/images/ace-help-rick-sprites-v2.png
- frontend/assets/images/ace-help-rick.png

## Removed integrations and behavior

- Floating launcher, chat dialog, composer, messages, typing indicators and controls.
- Curated answer catalog, aliases, conversational matcher and follow-up state.
- Global-search chat answer results and callbacks that opened Rick. Shared navigation, real-record search, quick actions and fuzzy search suggestions remain.
- Drag/keyboard movement, saved-position/voice state logic, hover speech, sprite layers, walking and portal animations, timers, animation frames and related listeners.
- Rick-specific shared-button classification and all chat CSS.
- POST /v1/help-requests, its exclusive rate limiter, database-insert handler and optional inquiry-notification email path.
- Obsolete Rick animation and conversation tests. Historical inquiry permission tests were retained; four stale export/menu test fixtures were updated to their existing interfaces without changing those application features.

## Retained functionality

- GET /v1/help-requests and the existing inbox page, renamed Help inquiry archive, retain head-administrator-only access to historical inquiries.
- Existing help_inquiries data and schema/migrations were not deleted or changed. No database operations were run.
- Shared authentication, invitation/email transport, learning center, tours, navigation, search, modals, icons and permissions remain.
- No dependency was removed: the renderer dependency is still used by startup mini-game and onboarding device scenes.

## Verification

- Complete existing suite: 426 passed, 0 failed, 0 skipped.
- JavaScript syntax checks passed.
- Frontend build passed using a local verification API URL; production environment configuration was not changed.
- Final frontend/server/scripts scan found no launcher, chat mount, panel, chat-specific style, asset reference or submission-limiter references.
- Rick artwork and audio no longer exist in source assets.
- No active Rick feature remains. Only removal regression checks, this report and preserved historical inquiry records remain. Old browser preferences, if previously stored, are inert because their reader/writer code is gone.

## Manual check after staging deployment

1. Open Admin Dashboard, Users and Time entries. Confirm there is no floating character or chat launcher.
2. Open Employee Dashboard and Client attendance/history. Confirm no launcher or orphaned panel appears.
3. Use the workspace search to open a page and find a time entry; confirm navigation still works.
4. As head administrator, open Administration → Help inquiry archive. Existing inquiries should remain readable, with no new submission UI.

Changes are limited to staging; main and the untracked Supabase sample files are untouched.
