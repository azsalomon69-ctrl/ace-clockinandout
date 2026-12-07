# ACE Learning rebuild

## Audit and retirement

ACE uses native HTML/CSS/JavaScript, a shared role shell, Express, Supabase authentication and profile-based authorization. The previous onboarding.js was a long, numbered employee/admin tour. onboarding-config.js contained long role-wide sequences, app.css owned its overlay rules, and the account menu restarted the whole tour. Clients had no learning path. Appearance already used ace_appearance_preferences with theme, fontSize and compact fields.

That engine and its content have been replaced, its CSS removed, and its fragment-based browser fixture/runner retired. The sole active implementation is ACEOnboarding + ACEWalkthrough. Account menus now open Learning Center, including client menus. Existing help answers link to the new experience. No library or dependency was added.

The old PATCH /v1/me/tutorial endpoint and profile_tutorial_progress records remain as compatibility data for older cached clients and to recognize prior onboarding. They do not launch a second UI. Old application action IDs were renamed without removing their actions.

## Components

- frontend/js/onboarding-config.js: short outcome-based role catalogs and real target selectors.
- frontend/js/onboarding-state.js: server state, serialized writes, per-account/per-role pending-write journal and retry.
- frontend/js/onboarding-walkthrough.js: modeless spotlight, target interaction recognition, bounded target lookup, placement, cleanup, pause/back/skip/completion and keyboard access.
- frontend/js/onboarding.js: welcome, real appearance settings, goals, guide selection, checklist, Learning Center and contextual explanations.
- frontend/css/onboarding.css: scoped surfaces using existing neutral theme tokens, Geist and centralized buttons. Includes phone/tablet, focus, top-layer dialogs and reduced-motion support.
- backend/server/onboarding.js: authenticated GET/PATCH /v1/me/onboarding, validation and progress persistence.

## Persistence and account safety

Protected Supabase auth app_metadata.ace_learning stores one record per authenticated identity. Its roles map separates ADMIN, USER and CLIENT progress; appearance is shared across that account's roles. This uses the existing backend service client and requires no schema migration. Other app_metadata, authorization roles and profile/business records are preserved. Request identity and role come from authentication; the body cannot select another account or change permissions.

Writes merge tutorial/checklist entries and serialize per account within the API process. Browser storage contains only pending writes under an account-and-role-specific key. The UI distinguishes saving, saved and not-synced states and provides retry. A fresh device reads backend state. Existing local appearance is retained until an account preference is available or the user chooses a setting.

Existing accounts before the release boundary (2026-12-07 UTC), accounts without a trustworthy creation date, and previously started/skipped/completed legacy users are not forced into welcome. Legacy role progress is checked without changing it. New accounts and existing accounts with a new accepted invitation receive optional welcome. Invitation IDs and decision timestamps prevent the same invitation from replaying setup; a later invitation can start a new welcome. Explicit completion/skip decisions remain respected. Closing or skipping welcome is saved. A content release does not reset completed learning.

Planning guides use the same client_projects permission RPC as the real planner. Missing/revoked features cannot grant access through a guide. All application permissions remain authoritative.

## Learning behavior

Setup has four short stages: welcome, appearance, goals and recommended guides. Users can leave immediately, choose multiple outcomes, select individual/all guides, or use ACE without starting one. Settings preview real light/dark/system themes, text size and compact mode and reuse existing settings persistence/apply behavior. Later settings changes also sync learning preferences.

Guides are short and use real controls. Observational steps require acknowledgement; action steps advance after a trusted user interaction. Guides never create accounts, clock in/out, edit entries or publish shifts. A completed learning task is not a claim that a business operation occurred. Opening an application dialog pauses the guide so it cannot cover a real confirmation or form. Missing or detached targets show an unavailable explanation and cannot falsely complete a task.

Cross-page starts save the resume point before navigation, with a bounded wait and pending-write journal for slow connections. Interrupted guides remain available as Resume in Learning Center; they do not force themselves open at every login. Completed guides can be replayed. The checklist has persistent completion, minimize/dismiss and reopen controls. Appearance changes are automatically recognized; other learning tasks are completed by their actual guide interactions/acknowledgements.

Contextual explanations are limited to completed-hour totals and attendance date/time semantics. They open on request, use native dismissible popovers and do not stack unrelated hints.

## Verification

Run the backend suite with node --test backend/tests/*.test.js using the shell's wildcard expansion. It includes learning state validation, account/role isolation, metadata preservation, concurrent update merging, planning permissions, offline journaling and legacy endpoint compatibility.

Repeatable browser checks use the same optional external Playwright setup as the existing UI tooling. Set PLAYWRIGHT_MODULE to that installed module; no application dependency is added. Run from the repository root:

    node scripts/ui-tests/learning.mjs
    node scripts/ui-tests/learning-behavior.mjs
    node scripts/ui-tests/learning-layouts.mjs

UI_ARTIFACTS optionally selects the screenshot/report directory; otherwise the OS temporary directory is used. Fixtures provide authentication and sample records; actual application HTML/CSS/JS run unchanged. These are fixture-based checks, not writes against real customer accounts.

Coverage includes all three roles, phone/desktop welcome-to-completion, 320px/834px light/dark layouts, keyboard focus containment, real themes/density/text sizing, system-theme changes, skip/no-repeat, cross-page input interaction, pause/resume/replay, missing targets, checklist dismissal/reopening and offline retry. Production-build smoke tests also exercised the emitted hashed assets.

## Site acceptance check

For an existing account, open the account menu and choose Learning Center. Try a short guide, perform the highlighted action, close it, refresh, and resume it. Use Welcome & setup to replay the introduction, or Personalize ACE to change theme or spacing. A signed-in user can also open their dashboard with ?setup=welcome. Show or dismiss Getting started, then reopen it from the center. A newly created active account receives the optional welcome flow. Check the same account in another browser to verify server-saved preferences and progress.
