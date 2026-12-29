# Part 3: Location-based client time zones

## Behavior

The existing native controls and ACE's shadcn-style design foundation are retained. No React conversion, dependency installation, authentication change or attendance rewrite is involved.

- The client Time zone selector offers the browser's supported IANA locations, with Philippine time, Texas / US Central (`America/Chicago`), Israel and UTC pinned first. Most of Texas uses Central Time. Western Texas locations using Mountain Time should choose `America/Denver`.
- The selected zone controls client timestamps, Today, date presets, history date boundaries, attendance counts, employee history dialogs and planned-versus-actual reporting. Changing zones reloads authorized results because a local calendar day can include different records.
- Display and export timezone choices are saved per account on this device. Changing the display zone initially aligns the export zone; it can still be changed separately for an export of the same filtered records. Excel and PDF identify the date-filter zone separately from the timestamp zone.
- The planner and employee My shifts use location-based week/day boundaries. The editor converts local dates/times to UTC with the actual offset on that date. Human-readable shift times use AM/PM and an overnight “next day” label.
- Spring-forward times that do not exist are rejected before submission. For a repeated fall-back hour, the editor asks the user to choose the first or second occurrence. Recurrence and copying retain local wall-clock times across DST; a conflicting or ambiguous copy is rejected rather than guessed.
- Employee shift notification previews use the saved personal schedule timezone, with the location shown explicitly. Other administrator/employee attendance pages retain their existing organization reporting rules; this part does not change payroll, fixed-schedule or overtime policies.

All original UTC instants, attendance dates, duration seconds, project grants and conversation/account data are preserved. Actual elapsed hours can differ from wall-clock hours for shifts crossing a clock change. Existing business validation and authorization remain in force.

## Staging database prerequisite — not applied automatically

Review and run `supabase/migrations/0071_client_time_zones.sql` in **staging Supabase only before publishing this part**. Do not run it in production. The transaction creates timezone-aware copies of the existing deployed reporting/schedule functions and grants execution only to `service_role`. It keeps the existing RPCs unchanged and performs no attendance/account data migration.

The source functions must already exist: `client_attendance_v4`, `client_attendance_v2`, `planning_board` and `employee_shift_schedule`. The migration aborts if their expected definitions are missing. Its final `client_timezone_setup` result should have all six checks true.

JavaScript timezone behavior and API routing are tested locally. Actual PostgreSQL migration execution and signed-in staging acceptance remain pending until the migration is authorized/applied and this part is deployed. New timezone routes return an actionable failure if the database functions have not been installed; they do not silently fall back to Philippine calendar filtering.

## Click-by-click staging acceptance after deployment

1. Sign in as a client, click **History**, then change the heading's **Time zone** to **Texas / US Central Time — America/Chicago**.
2. Choose **Custom** in the date-range selector. Use a known date with attendance and click the existing filter/apply action. Compare a known UTC timestamp with Central Time: UTC 15:00 is 9:00 AM in winter; UTC 14:00 is 9:00 AM in summer. The page explicitly identifies `America/Chicago`.
3. Change to **Philippine time**, then back to Central Time. Entries near midnight may move to the adjacent local date; the selected record's worked duration must remain identical.
4. Select **Today**, **This week** and **This month**. Their dates must follow the selected location, not the computer's timezone or a fixed Philippine date. Check counts against the results for that local period.
5. Open an employee's history dialog. Confirm its shift/activity dates and local-date range match the selected zone.
6. Export the same filters as **CSV**, **Excel** and **PDF**, selecting Central Time in export options. Check local timestamps and UTC offsets. Worked seconds/totals must match the page; Excel's Report information and the PDF period text identify the filter zone.
7. Click **Plan shifts** (requires View & plan access), choose Central Time in **Time zone**, select a future day, then **Add shift**. Enter 10:00 PM to 7:00 AM. Save as a draft and check the next-day label. Do not publish test shifts unless intended.
8. For a future DST transition within the allowed planning horizon, try a skipped spring-forward time: saving should explain the invalid time. For a repeated fall-back time, choose **First occurrence** or **Second occurrence** under **If start time repeats** / **If end time repeats** and verify the corresponding one-hour difference. Existing shift-length/rest limits may still reject an otherwise valid test shift.
9. Change to another zone such as `Europe/London`, `Asia/Kathmandu` or `Australia/Sydney`. Reload and confirm the saved account preference. A different account should retain its own selection.

For tests outside the two-month planning horizon, use automated timezone fixtures rather than changing system dates, planning limits or real attendance.
