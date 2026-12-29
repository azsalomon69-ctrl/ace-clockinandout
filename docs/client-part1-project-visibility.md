# Client portal Part 1 — assigned project visibility

Scope: client project visibility and authorization only. No employee notification, time-zone, History-status or multi-employee-report changes are included.

## Behavior

The API now reads current `client_project_access` grants for the authenticated account directly. Project lists do not depend on the output of a potentially outdated `client_projects` database function or a global directory. The API discards foreign/revoked grant rows, deduplicates projects and returns only explicit project fields and permission levels.

Attendance searches, employee-directory searches and CSV/Excel/PDF exports resolve an explicit authorized project-ID list before calling their existing database reporting functions. Forged/unassigned selections return 403. Accounts with no grants receive empty results without querying an unrestricted report. Each request checks fresh grants; there is no permission cache or fallback to all projects if verification fails. Access-storage errors return a safe 503.

Client planner lists include only their own View & plan projects. Board and existing guarded planner operations check client scope before proceeding; database permission checks remain intact. Admin project listings and employee manager behavior are preserved.

Saved selections for revoked projects are pruned across the client's saved page preferences. The picker ignores unknown checkbox IDs and explicitly says **All assigned projects**. Escape/Done focus return is retained and expanded-state/group labels added.

## UI conventions

The project picker reuses ACE's installed native adaptation of the shadcn Base Button/Nova and neutral theme. All/Done actions now use the central button variants. The existing HTML details/search/checkbox interaction is retained; no competing component system or React migration was introduced. This is not a newly installed React Popover component.

Official documentation and actual source inspected for the picker conventions:

- https://ui.shadcn.com/docs/components/base/popover
- https://raw.githubusercontent.com/shadcn-ui/ui/main/apps/v4/registry/bases/base/ui/popover.tsx

## Files

- `backend/server/client-project-scope.js`: authoritative grant lookup and ID validation.
- `backend/server/client-access.js`: scoped project lists, searches and exports.
- `backend/server/shift-planning.js`: client planner list/board guards.
- `frontend/js/client-dashboard.js`, `client-interactions.js`: stale selection handling and picker semantics.
- `frontend/client-dashboard.html`, `client-history.html`, `client-employees.html`: assigned-project labels, existing button styles and ARIA attributes.
- `backend/tests/client-project-scope.test.js`, `client-access.test.js`, `shift-planning.test.js`: two-client isolation and existing permission fixtures.

## Validation and limitations

439 regression tests passed, including six new scope tests. Existing client/planner/preferences checks also passed in the focused run. The frontend build, JavaScript parsing and whitespace checks passed. No new database migration or dependency is required.

The isolation tests use synthetic clients/grants, not real signed-in staging client accounts. The original reported leak was not reproduced against a live client account. This change enforces actual stored grants; if an administrator has granted a client every project, that client will still correctly see those assigned projects. No assignment was revoked or changed automatically.

Release scope: staging only, with explicit user authorization to commit, push and deploy Part 1. No database migration, assignment changes or private credential-file reads are required. Main and production remain outside scope. Live signed-in client verification follows publication; the two-client automated tests use fixtures.

## Manual checks after publishing

1. Sign into staging as client A. Open Today's attendance, History and Employees; open the Projects picker. Verify only A's assigned projects appear.
2. In a separate private window, sign in as client B with different grants. Verify B's project list differs correctly.
3. For a client with View-only access, verify the project does not appear in Plan shifts. Open an unassigned planner link and verify access is denied without data being shown.
4. Apply an authorized project in History and export CSV, Excel and PDF. Verify the same authorized scope throughout.
5. With controlled test accounts, revoke A's project using the existing admin access screen. Refresh/focus A's window; verify old attendance is cleared and a stale export is rejected.
6. Test a client with no assignments: empty/no-access state, no global projects.

Use only designated staging accounts for assignment-change tests. Do not change production or main.
