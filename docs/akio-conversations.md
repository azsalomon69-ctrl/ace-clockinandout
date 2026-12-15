# Akio Part 3 — conversations

Frontend and API code only is deployed by Git. Migration 0068 is NOT applied automatically.

## Manual staging database setup

1. Confirm you are in the staging Supabase project, not production.
2. Open SQL Editor and paste the full contents of supabase/migrations/0068_akio_conversations.sql.
3. Review and run it once. It creates only Akio tables, indexes, timestamp trigger and the message-writing function. Existing attendance, authentication and inquiry data are not modified.
4. RLS is explicitly enabled; anon/authenticated table and writer access is revoked. Do not add broad browser policies to work around a setup error.
5. Wait for the staging API/frontend deployment, then reload the site. Until migration setup completes, Akio displays a storage-not-ready error with Retry history.

No new environment variables or provider credentials are required.

## API

All paths are under /v1/akio/conversations. Existing authentication and active-account middleware are required. A per-account limiter allows 60 requests per minute.

- POST / — create with optional UUID id (retry key) and title (1–120 characters).
- GET /?page=1&archived=false — list the verified owner's conversations, 25 per page plus nextPage.
- GET /:id — owned conversation and first 50 messages, ordered by numeric position, plus nextAfter.
- PATCH /:id — rename title or set archived true/false. No hard-delete endpoint.
- GET /:id/messages?after=0 — next ordered message page.
- POST /:id/messages — content (1–4,000 characters) and UUID clientMessageId. Only user messages can be written through this endpoint.

Ownership always comes from req.profile.id. Browser user/owner IDs, message roles, raw audio and arbitrary metadata are rejected. Unauthorized and nonexistent IDs both return Conversation not found.

The database writer locks the owned conversation row, allocates a message position and inserts atomically. Repeating the same clientMessageId and content returns the existing message; changed content with that key fails. Assistant is a reserved database role for a later server-generated response, not an allowed browser write.

## Browser checks

1. Sign into staging and open Akio.
2. Select New, type a message and click Send. Confirm the label says You / Saved message and that no assistant reply is fabricated.
3. Close/reopen or refresh the page. Reopen the saved conversation and confirm the same history.
4. Edit the conversation title and click Save title.
5. Click Archive; enable Show archived conversations; select the conversation and click Restore.
6. Sign out and use a different staging account. The prior account's messages and drafts must not appear. Repeat for admin, employee and client roles.
7. For longer histories, use More for conversations and Load more messages for history. Sending is disabled until all selected-conversation messages have been loaded, preserving visible ordering.

## Privacy and retained data

There is no invented retention period, scheduled purge or permanent deletion flow. Archive hides records from the active list; it does not delete them. Retention and permanent-deletion behavior require a separate decision.

Message content is not added to application logs, audit descriptions, localStorage or URLs. Drafts and loaded history live only in the mounted account's memory. Account changes abort requests, destroy the UI and clear the history store. The request transport also checks expectedUserId before using a refreshed session.

Future text and transcribed voice turns share these conversations and positions. No AI provider, generated replies, microphone capture, speech recognition, Fish Audio or audio storage is implemented.

## Implementation note

frontend/js/akio-history.js is an additional module separating async storage/request state from the existing animation state. It is packaged before akio.js in the shared frontend bundle. akio-state.js remains the independent visual-state machine. CSS changes are scoped to Akio's new history controls.

## Verification

448 automated tests passed. Migration 0068 was validated against a disposable localhost-only PostgreSQL 18 instance, including service-role execution, deny-all browser access, owner checks, retries, concurrency, order allocation and archived-conversation protection. The instance was stopped and removed. Staging/production databases were not contacted. Manual browser testing has not been claimed.
