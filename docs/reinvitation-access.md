# Part 1 — Re-invited account access

The invitation API uses the existing service-only `ace_invite_with_audit` function from migration 0026. Auth ban removal, profile activation/role/department, invitation acceptance, and audit evidence commit in one database transaction. Email is attempted only afterward. If mail fails, account access remains restored and the response reports the delivery issue.

The existing head-administrator and last-active-administrator guards remain in effect. A permanently removed identity is not restored by this flow. Missing database support fails safely with 503 rather than reverting to separate writes.

## Checks performed

- Actual route-handler tests cover new and pending invitations, all three roles, archived Auth bans, transaction errors, administrator safeguards, and email failure.
- Transaction contract test checks route wiring and existing SQL transaction/security restrictions.
- Full backend suite, security regression script, JavaScript syntax and frontend build.
- Anonymous staging probe returned permission denied for the existing function; no real accounts or invitations were changed by this probe.
- Database contract verifier now includes a deliberately invalid invitation call that fails before writes.

## Manual staging test

1. Sign in as an administrator at https://aceclock-staging.onrender.com.
2. Open People > Users > Invite user.
3. Re-invite a test email that previously received `user_banned`. Choose its intended role, then submit once.
4. Open a private browser window and visit the staging login page. Continue with Google using exactly that invited address.
5. Expected: sign-in succeeds and the intended dashboard opens. No `user_banned` error. A previously completed welcome need not replay.
6. Confirm its role and Active status in Users. Check Audit log for the invitation action.

For an archive/re-invite regression, use a disposable employee/client account: sign it out, archive it as admin, then repeat steps 2–6. Do not archive your own or sole administrator account. Optionally repeat with a spare admin account while another active administrator remains.

For an already ACTIVE but banned account, simply re-invite it; another archive cycle or manual SQL is unnecessary. This fixes future invitations and reinvitations, without mass-unbanning existing accounts.

Real Google sign-in using an archived test account remains the user's end-to-end acceptance check; automated tests use isolated test data and do not send real invitation emails.
