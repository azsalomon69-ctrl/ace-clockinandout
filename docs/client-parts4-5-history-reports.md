# Client Parts 4–5: History vocabulary and combined employee reports

## Release state

Part 3 was committed as `5d1bab7bc5deb60fe781ebe4f112672f8b6521b7` and deployed to the staging frontend and Worker. The user applied staging migration 0071 and reported all readiness checks true. Main and production are excluded.

The user applied migration 0072 in staging and supplied all five successful readiness and permission checks, then authorized committing, pushing and deploying Parts 4–5 to staging only. No attendance/account data has been deleted or migrated.

## Part 4

History's filters and badges no longer present On time, Waiting, Finished today, Unscheduled or Not arrived. The remaining Late, No-show, Scheduled and On shift choices remain available. Existing completed entries display Completed; open entries display On shift; an unstarted planned entry can display Scheduled. Original status codes, timestamps, activities, durations and records remain intact. The existing Today view retains its wider vocabulary.

The History row, employee detail dialog and exported display use the same shared presentation mapping. Removed stored filter preferences are cleared so an invisible old filter cannot hide results.

## Part 5

The History Employees field supports up to 100 selected people, with search, checkboxes, selected names/count, individual removal, clearing, paginated choices and Done. Native checkboxes provide keyboard selection. Escape and Done close the picker and return focus. No modifier keys or onboarding tutorial are required.

Search uses a separate server-paginated authorized report directory. It includes historical staff in assigned projects, not just currently active members. The ordinary Employees page continues using its existing current-member directory. Selections remain when searching or paging. Project changes reset incompatible selections visibly. Saved preferences contain account-scoped IDs, not copied employee identities or report data.

Done closes the chooser; Apply commits the report filters. Unapplied edits disable main exports. CSV, Excel and PDF use the same applied employee IDs, project grants, dates, timezone, status and view. Filtering happens in PostgreSQL before totals, sorting and pagination. UUID arrays are validated/deduplicated and never interpreted as the caller's identity. An individual employee dialog explicitly replaces the combined selection with that person only.

Exports recheck grants. Duplicate export requests are blocked. A transient export failure keeps displayed results; access failures clear inaccessible results. Existing 10,000-row export limits remain explicit. No totals are inferred from the visible page and no second history store is introduced.

## Staging database prerequisite

Review and run `supabase/migrations/0072_client_multi_employee_reports.sql` in staging Supabase only, after 0071. It adds `client_attendance_v6` and `client_report_employee_directory`, preserving the previous functions. Both new RPCs are restricted to `service_role`; the application supplies the authenticated actor and fresh allowed project IDs. Its five `client_multi_employee_setup` checks should all return true.

The migration uses guarded copies of the existing deployed definitions and runs in a transaction. It does not create tables or copy identities, alter assignments, send invitations or modify attendance. The user confirmed successful staging database execution. Automated tests use fixtures and migration-contract checks; signed-in browser acceptance remains a separate check.

## Files owned by these parts

- `frontend/js/client-report-status.js`: shared presentation mapping, also used by the backend export formatter.
- `frontend/js/client-employee-picker.js` and `frontend/css/client-employee-picker.css`: scoped native selection component using existing theme/control tokens.
- `frontend/js/client-dashboard.js`, `frontend/js/client-preferences.js`: report integration and account-scoped selections.
- The three client HTML entry points: component loading and History selector markup.
- `backend/server/client-access.js`: validation, scoped directory/report RPC routing and export presentation.
- Migration 0072 and focused client reporting/control tests.
- `docs/client-ux-research-and-standards.md`: the separate research deliverables, source links, component guide and prioritized audit checklist.

No framework or dependency changes are required. This native integration does not claim that React shadcn primitives were installed into these pages. Typography, themes and shared button/control styling remain owned by the existing design system.

## Exact acceptance clicks after these parts are deployed

1. Sign in as a client and click **History**. Open **Status**. Verify the five removed choices are absent; Late, No-show, Scheduled and On shift remain. A previously visible completed shift must still be present with identical hours.
2. Select an assigned project and a period containing records for two test employees. Click **Employees**, search for the first person and tick their checkbox. Search for the second and tick theirs. Both names must remain selected.
3. Click **Done**. Confirm the field shows **2 employees selected** and the names are visible below it. Results must not change yet, and exports should be disabled until **Apply changes**.
4. Click **Apply changes**. Verify only those two people's records appear. Change **View** to **Employee totals** and compare the combined worked time with their individual records. Totals must cover the complete filtered result, not only page one.
5. Export **CSV**, **Excel** and **PDF**. Check both employees, the date/timezone scope, statuses and the same worked totals. Excel and PDF identify the employee scope.
6. Open one employee's detail dialog. It must show only that person's history despite the main report having two people selected.
7. Reopen Employees, remove one selected name, then Apply. Search or page through choices and confirm the other selection remains. Use **All employees (clear selection)** then Apply to restore the authorized cohort.
8. Tab to Employees, press Enter, use Tab/Space on checkboxes, then press Escape. Focus must return to the field. Repeat in light/dark themes and at narrower widths; the popup must have an opaque surface and remain within the viewport.
9. Switch to another client account with different project grants. Their search/results must never expose the first client's unauthorized project data. Revoke a grant in a controlled staging test and confirm stale reports cannot be exported.

These signed-in browser checks require staged accounts and deployment. They are not claimed as completed by fixture tests.
