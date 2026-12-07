/* Outcome-based learning paths. Never invoke a write action for the user. */
window.ACELearningCatalog = (() => {
  const view = (target, title, body) => ({
    target: target,
    title: title,
    body: body
  });
  const act = (target, title, body, event = 'click') => ({
    target: target,
    title: title,
    body: body,
    event: event
  });
  const t = (id, title, outcome, page, steps, category = 'Daily work') => ({
    id: id,
    title: title,
    outcome: outcome,
    page: page,
    steps: steps,
    category: category,
    minutes: 1
  });
  const shared = [ t('preferences', 'Make ACE comfortable', 'Choose a theme and spacing that work for you.', '@preferences', [], 'Your workspace') ];
  const paths = {
    ADMIN: [ t('overview', 'Find your daily overview', 'Know where to check activity and open review items.', 'admin-dashboard.html', [ view('.dashboard-header-stats', 'Your daily snapshot', 'These numbers summarize recorded work. A running shift is separate from completed time.'), view('#analyticsTimeEntriesCard', 'Review completed time', 'Use this chart to see completed entries in the selected period.') ], 'Your workspace'), t('people', 'Find a team member', 'Use search to find the account you need.', 'users.html', [ act('#sectionSearch', 'Find someone', 'Type a name or email. This changes only your view.', 'input'), view('#sectionSearch', 'Your filtered directory', 'Review the matching accounts below. Open a name whenever you need account details.') ], 'Team management'), t('projects', 'Find a project', 'Locate a project or campaign before managing it.', 'projects.html', [ act('#sectionSearch', 'Search projects', 'Type part of a project name to narrow this list.', 'input'), view('#sectionSearch', 'Review the results', 'The list below contains matching projects. Saved assignments are unchanged.') ], 'Team management'), t('attendance', 'Find a time entry', 'Narrow the shift history without editing records.', 'admin-time-entries.html', [ act('#sectionSearch', 'Find a recorded shift', 'Type a person, project or note to filter the shift history.', 'input'), view('#sectionSearch', 'Review before taking action', 'Check the matching records below. View opens the full shift; corrections require their own confirmation.') ]), t('reports', 'Find exported reports', 'Know where saved exports can be found.', 'reports.html', [ view('main', 'Your saved reports', 'Exports saved from Time entries appear here. An empty view means there are no saved reports yet.') ]), t('audit', 'Find an audit event', 'Search administrative activity.', 'audit-logs.html', [ act('#sectionSearch', 'Search the audit log', 'Type a name or action to find matching events.', 'input'), view('#sectionSearch', 'Review the matching events', 'Open an event below for the available details. This log records actions; it does not change them.') ], 'Team management') ],
    USER: [ t('overview', 'Understand your shift', 'Know whether your clock is running before taking action.', 'user-dashboard.html', [ view('#employeeStatusPanel', 'Check your shift status', 'This card tells you whether you are clocked in. Starting or ending a shift is always your decision.'), view('#employeeWeekSummary', 'Review completed hours', 'This week counts finished shifts. A running shift appears after you clock out.') ], 'Your workspace'), t('history', 'Find your recorded hours', 'Apply filters to your time entries.', 'time-entries.html', [ act('#applyFiltersBtn', 'Find your previous work', 'Choose any useful filters, then select Apply. This never edits a shift.'), view('#timeEntriesList', 'Review your results', 'Open a result to see its notes and activities. Empty results mean no entries match your filters.') ]), t('remarks', 'Read administrator feedback', 'Know where feedback on your records appears.', 'remarks.html', [ view('#remarksPageList', 'Feedback on your work', 'Administrator remarks linked to your entries appear here. An empty list means no remarks are available.') ]) ],
    CLIENT: [ t('overview', 'Read today’s attendance', 'Understand the attendance visible to your account.', 'client-dashboard.html', [ view('#clientPageTitle', 'Your team’s attendance', 'This view contains employees from projects your administrator shared with you.'), act('#clientRefresh', 'Refresh the snapshot', 'Select Refresh to request the latest available attendance. It is a snapshot, not continuous tracking.') ], 'Your workspace'), t('history', 'Find attendance history', 'Apply filters to shared attendance records.', 'client-history.html', [ view('#clientFilters', 'Choose the records you need', 'Choose a date range, employee or project.'), act('#clientApplyFilters', 'Apply your selection', 'Select Apply to load the matching records. This changes your view only.') ]), t('employees', 'Find a shared employee', 'Find people in projects you can access.', 'client-employees.html', [ view('#clientPageTitle', 'Your shared employees', 'Search the directory below and open a name to view the attendance your account is allowed to see.') ]) ]
  };
  const planning = t('planning', 'Explore shift planning', 'Locate the planning board and understand drafts.', 'shift-planning.html', [ view('#planningProjectField', 'Choose a project', 'Only projects you can plan are available.'), view('#planningContent', 'Drafts come before publishing', 'Review the board. Creating a draft and publishing it are separate actions; this guide never creates or publishes shifts.') ], 'Team management');
  return {
    forAccount(role, permissions = {}) {
      return [ ...paths[role] || [], ...shared, ...permissions.planning ? [ planning ] : [] ];
    }
  };
})();
