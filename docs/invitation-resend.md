# Part 3 — Resend invitation email

## What changed

Administrators can open People → Users → Invitations → View → Resend email. The current role-specific email is sent to the address already stored on that invitation. The request cannot override its recipient or role.

The action does not create invitations, activate accounts, remove bans, change roles or project permissions, or extend expiration. Pending invitations must be unexpired. Accepted invitations require an existing active account with the same role. Expired/revoked invitations, archived/permanently removed accounts, or changed roles are rejected. Re-invite through the normal flow if access must be granted or repaired.

Only pending invitations show Cancel invitation. The resend dialog shows Sending, success, or the actual delivery issue. It disables duplicate clicks and keeps the dialog open. A recorded send attempt is required before contacting the mail service; no mail is automatically retried.

## Repeat-send limits

- One resend attempt per invitation per minute, shared across administrators on the current API process.
- Ten resend attempts per administrator per 15 minutes, in addition to the normal API rate limit.
- Failed mail attempts also consume the cooldown. The endpoint returns 429 and Retry-After when throttled.
- These use the existing in-memory rate-limit infrastructure. Counters reset on API restart and are not a distributed lock across multiple API instances. A shared store would be needed if the deployment scales to multiple instances.

## Test on staging

1. Sign in as admin. Open People → Users → Invitations.
2. Find your own test email with a Pending invitation, or an Accepted invitation whose account is still active with the same role. Select View.
3. Click Resend email once. Expect Sending followed by a sent confirmation, or a specific delivery issue. Check the inbox and spam folder for the current ACE email.
4. Confirm the button pauses for one minute. Reopening the details and trying again immediately should show a wait message rather than send another email.
5. After one minute, try again if needed. No invitation, role, expiry, account status, or project access should have changed.
6. Check Audit log for RESEND_INVITATION_EMAIL (a request/attempt record, not proof of inbox delivery).
7. Check an expired invitation: it should offer no resend action. Create a new invitation if access is intended.

Automated tests use fake mail delivery and do not send real email. They cover admin authorization, saved recipients, all roles, changed/archived accounts, failed mail/audit, concurrent requests, cooldowns, UI feedback, and mobile/desktop light/dark source and built interfaces under CSP.
