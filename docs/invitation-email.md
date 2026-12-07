# Invitation email refresh

Admin, employee and client invitations now share a neutral ACE Clock email layout with role-specific content. The current monochrome mark is rendered as an email-safe PNG on a white tile, so it remains visible in light and dark mail surfaces. The artwork comes from the existing approved logo component; no new logo was generated.

The pure renderer is backend/server/invitation-email.js. The API passes its existing configured frontend origin to it. The Gmail API / SMTP transports, sender configuration, invitation activation, authentication and permissions are unchanged. Both HTML and plain-text parts include the correct Google account and configured /login URL. Subjects remain ASCII; the existing MIME/header encoding stays in place. Dynamic content is escaped and template tokens are expanded once.

The previous email used Inter, the old ACE logo and clock artwork, teal/navy styling, incomplete export wording and a blanket claim that clients could not plan shifts. The new copy explains optional welcome setup and the permanent Learning Center. Client planning is described as conditional on administrator-granted access, with PDF/CSV/Excel exports scoped to available records.

Geist is used where the email client supports web fonts; Arial/Helvetica are dependable fallbacks. Inline essential styles, table layout and an Outlook VML CTA fallback remain. The email does not depend on remote images to explain sign-in or access. Existing asset URLs remain available for already-delivered emails.

Verification: invitation template/escaping/header tests, full backend suite, JavaScript syntax check, frontend build and 12 browser previews covering three roles, light/dark and 320px/640px. The preview runner also checks its inline-style fallback with embedded CSS removed. Browser previews are not a claim of testing every real Gmail/Outlook client. No real email was sent during verification.

Repeat previews with the existing optional Playwright tooling:

    node scripts/ui-tests/invitation-email.mjs

PLAYWRIGHT_MODULE can point to the installed Playwright module, and UI_ARTIFACTS selects the preview output directory. Otherwise previews go to the OS temporary directory. New invitations use the refreshed template after deployment; previously delivered messages do not change.
