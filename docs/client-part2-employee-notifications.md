# Part 2: Employee shift notifications

## Scope

Employees continue using their own existing sign-in accounts. No accounts are created, invited or merged by this change. Existing published/changed/cancelled shift notification records remain authoritative; drafts do not generate employee notices. The existing administrator feedback feed is preserved.

The employee bell now previews up to five unread shift notices with a text label, project name and shift dates/times. Its badge includes the complete unread count, not just the previews. “View all shift updates” opens the employee’s personal My shifts screen, including for employees with manager access.

The small feed refreshes on page load, bell opening and returning to the visible tab. Tab/focus refreshes are coalesced and throttled to 15 seconds. This is not a background polling or push-notification service. Refresh errors preserve the last known unread state and provide a retry explanation. Opening the bell does not mark notices read.

## Security and storage

`GET /v1/me/shift-notifications` requires an authenticated active employee. Both the list and exact count filter by the server-authenticated profile ID and unread state. Caller-supplied employee IDs are ignored. Administrators and clients cannot use this employee endpoint. Responses are not cached.

The existing owner-scoped “Mark all read” operation and notification persistence are reused. No new migration, dependency, email delivery, browser notification permission, authentication flow or production changes are needed. Existing migrations 0049 and 0051 supply notification storage and shift-publication/change behavior.

Times remain explicitly labelled PH time in this part. Worldwide time-zone support is Part 3.

## Click-by-click acceptance test after staging deployment

1. Open staging in a normal browser window as an administrator and in a private window as a test employee. Use another employee account in a separate browser profile to check isolation.
2. As administrator, click **Work → Schedules**. Choose a project assigned to the test employee and a future week. Add a future shift for that employee and save the draft. The employee should receive no draft notice.
3. Click **Publish week** and confirm. In the employee window, click the top-right **bell**. Expect **Shift published**, the correct project and shift times, and an unread badge.
4. Click **View all shift updates**. It must open that employee’s personal **My shifts** screen. If the shift is in another week, use **View week** in its notification.
5. As administrator, open the same future published shift, change its hours or note and save. Return to the employee tab and click the bell. Expect **Shift changed**. Open My shifts to inspect previous/new times where applicable.
6. As administrator, cancel that future shift and confirm. Reopen the employee bell. Expect **Shift cancelled**; its saved notification must remain available.
7. In the employee’s My shifts notification section, click **Mark all read**. Its New labels and shift unread count should clear. Refresh the page; the saved notices remain read. Unread administrator feedback, if present, should keep its own badge count.
8. Open the bell as the other employee. None of the first employee’s notices should appear. Signing out and back in must retain each employee’s own history/read state.
9. Check the same bell in light and dark themes. Tab to the bell, press Enter, and use the links to My shifts. No new page layout or color system is introduced.

Live publication/cancellation and signed-in browser acceptance require controlled staging accounts; automated fixture tests do not create or change real shifts.
