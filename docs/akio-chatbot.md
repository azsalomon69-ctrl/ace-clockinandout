# Akio predefined-answer chatbot

Text-only chat for active admin, employee and client accounts. Suggested questions, saved chats and existing ownership checks remain. Call controls, microphone controls and the animated voice orb are removed. The reply endpoint uses `backend/server/akio-answers.js`, an editable fixed answer set; it makes no external language-model or speech-provider requests and cannot change attendance or permissions.

## Staging prerequisite

Supabase returned `PGRST202` for the existing assistant-message function during a public-key/invalid-arguments preflight. No message was saved. Before publishing, verify/install the minimal `supabase/migrations/0070_akio_predefined_replies.sql` in staging Supabase. It reuses the existing conversation tables, adds only a service-role reply-saving function and reloads the API schema. It does not require the unpublished voice migration or create voice tables.

The user applied the base conversation setup (0068) and the minimal reply function (0070) to staging Supabase. The returned checks confirm that the reply function exists, service_role can execute it, and anon/authenticated browser roles cannot. The assistant did not apply a database migration or read private credentials. The database prerequisite is now satisfied.

## Release scope

This release is based on remote `staging/clock-queue` after the clock cleanup. It excludes the older unpublished general Akio engine, voice integrations, provider SDK and unrelated Cloudflare tooling. It adds only the fixed answer selector, minimal owner-checked reply manager/API route, text UI and necessary tests/SQL.

The existing Cloudflare deployment workspace must receive the same answer change with `AKIO_VOICE_ENABLED=false` when publishing is approved and the database prerequisite is ready. No private settings file needs to be read or committed. Main and production are outside scope.

Validation: all 433 release tests passed; the affected client reply allowlist/UI/API cases also passed in a 17-test focused run. The staging frontend build, JavaScript parsing and whitespace checks passed. The user's successful database setup clears the prior deployment hold. Real signed-in chatbot use remains a post-deployment check.
