// Akio <3: Project source maintained by Akio Zaki Salomon.
// Searches survive live redraws, but never a page reload or a browser session.
const adminPageFilters = new Map();
async function liveRequest(path, options = {}) {
  if (!window.ACEAuth) throw new Error('Authentication service is unavailable.');
  return window.ACEAuth.request(path, options);
}

// This is interface copy only. All records and counts are live Render/Supabase data.
const ADMIN_SECTION_CONFIG = {
  inquiries: { title: 'Help inquiry archive', description: 'Previously submitted help inquiries. New chat submissions are no longer available.', columns: ['Received', 'Sender', 'Email', 'Question', 'Reply'] },
  users: { title: 'Users', description: 'Assign roles and maintain employee records.', action: 'Invite user', actionIcon: 'user-plus', columns: ['Name', 'Email', 'Role', 'Projects', 'Department', 'Status', 'Action'] },
  invitations: { title: 'Pre-authorized access', description: 'Invite an employee or administrator before their first sign-in.', action: 'Invite user', actionIcon: 'user-plus', columns: ['Email', 'Authorized by', 'Created', 'Expires', 'Status', 'Action'] },
  departments: { title: 'Departments', description: 'Organize employees by department. Assignments remain optional.', action: 'Add department', actionIcon: 'building', columns: ['Department', 'Description', 'Created', 'Status', 'Action'] },
  projects: { title: 'Projects', description: 'Manage projects available for optional time-entry assignment.', action: 'Add project', actionIcon: 'folder', columns: ['Project', 'Description', 'Created', 'Status', 'Action'] },
  entries: { title: 'Time entries', description: 'Review shifts, recorded activities and employee feedback.', action: 'Export entries', actionIcon: 'download', columns: ['Employee', 'Project & activities', 'Clock in / out', 'Worked', 'Feedback', 'Actions'] },
  audit: { title: 'Audit log', description: 'Review the append-only record of important actions across the system.', columns: ['When', 'Actor', 'Action', 'Entity', 'Description', 'Record'] }
};
const esc = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
const date = value => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
const time = value => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)) : '—';
const humanizeEnum = value => String(value || '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, character => character.toUpperCase());
const auditAction = value => { const [action, ...suffix] = String(value || '').split(' '); return ({ CLOCK_IN: 'Clocked in', CLOCK_OUT: 'Clocked out' }[action] || humanizeEnum(action)) + (suffix.length ? ` ${suffix.join(' ')}` : ''); };
const duration = seconds => { const safe = Math.max(0, Number(seconds) || 0); return String(Math.floor(safe / 3600)).padStart(2, '0') + ':' + String(Math.floor((safe % 3600) / 60)).padStart(2, '0') + ':' + String(safe % 60).padStart(2, '0'); };
const icon = (name, className = 'ui-icon') => '<img class="' + className + '" src="assets/icons/' + name + '.svg" alt="" aria-hidden="true">';
const emptyTable = (title, message, colspan) => '<tr class="table-empty-row"><td colspan="' + colspan + '"><div class="empty-state empty-state-compact"><div class="empty-state-icon">' + icon('folder') + '</div><h3>' + esc(title) + '</h3><p>' + esc(message) + '</p></div></td></tr>';

function renderAttendanceLedgerRow(record,index,pending=false){
 const line='<span class="skeleton data-loading-line" aria-hidden="true"></span>';
 const stamp=value=>pending?line:value?'<strong>'+esc(formatAppTime(value))+'</strong><small>'+esc(formatAppDate(value))+'</small>':'';
 let photo='';try{const url=new URL(record.avatarUrl);if(['http:','https:'].includes(url.protocol))photo=url.href;}catch{}
 const name=pending?line:record.userRole==='USER'?'<a class="admin-employee-profile-link" href="employee-profile.html?user='+encodeURIComponent(record.userId)+'">'+esc(record.cells[0])+'</a>':'<strong>'+esc(record.cells[0])+'</strong>';
 const remarks=record.remarks||[],last=remarks.at(-1),role=record.userRole==='ADMIN'?'Administrator':record.userRole==='CLIENT'?'Client':'Employee';
 return '<tr'+(pending?' aria-hidden="true"':'')+' class="admin-collapsible-row attendance-row"><td class="attendance-person"><span class="attendance-person-identity"><span class="attendance-avatar">'+(pending?line:esc(record.cells[0].trim().slice(0,1).toUpperCase()))+(photo?'<img data-attendance-photo src="'+esc(photo)+'" alt="">':'')+'</span><span>'+name+'<small>'+(pending?line:role)+(record.syncedLate?' · Synced late':'')+'</small></span></span></td><td class="attendance-project"><span class="attendance-project-name">'+(pending?line:esc(record.cells[1]==='—'?'No project':record.cells[1]))+'</span>'+(window.ACEActivitySummary?.(record.activities)||'')+(window.ACEPlanningSummary?.({Planning:record.planning})||'')+'</td><td class="attendance-clock"><dl><div><dt>In</dt><dd>'+stamp(record.clockInAt)+'</dd></div><div><dt>Out</dt><dd>'+(pending?line:record.clockOutAt?stamp(record.clockOutAt):'<span class="attendance-running"><i></i>Clocked in</span>')+'</dd></div></dl></td><td class="attendance-worked"><strong>'+(pending?line:esc(record.cells[4]))+'</strong><small>'+(pending?line:record.clockOutAt?'Worked time':'Elapsed snapshot')+'</small>'+(record.cells[5]&&record.cells[5]!=='—'?'<span class="attendance-overtime">'+esc(record.cells[5])+' overtime approved</span>':'')+'</td><td class="attendance-feedback"><button class="attendance-feedback-button admin-entry-remarks-open" type="button" data-row="'+index+'">'+icon(remarks.length?'message-circle-more':'message-circle-plus')+(remarks.length?remarks.length+' remark'+(remarks.length===1?'':'s'):'Add remark')+'</button>'+(last?'<span class="attendance-feedback-preview" title="'+esc(last.text)+'">'+esc(last.text)+'</span><small>'+(last.seenAt?'Seen by employee':'Not seen yet')+'</small>':'')+'</td><td class="attendance-actions">'+(pending?'<button class="btn btn-outline btn-sm" type="button" disabled>Actions</button>':action(record.cells.at(-1),index,'entries',record))+'</td></tr>';
}

function renderActiveEntriesPanel(records = [], total = records.length, failed = false, pending = false) {
  let panel = document.getElementById('activeEntriesPanel');
  const table = document.querySelector('.admin-section-page .table-container');
  if (!table) return;
  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'activeEntriesPanel';
    panel.className = 'active-entries-panel';
    panel.tabIndex = -1;
    panel.setAttribute('aria-labelledby', 'activeEntriesTitle');
    table.insertAdjacentElement('beforebegin', panel);
    if (window.location.hash === '#activeEntriesPanel') {
      requestAnimationFrame(() => {
        panel.focus({ preventScroll: true });
        panel.scrollIntoView({ block: 'start' });
      });
    }
  }
  panel.hidden = failed; panel.setAttribute('aria-busy',String(pending)); if (failed) return;
  const wasOpen = panel.querySelector('details')?.open || window.location.hash === '#activeEntriesPanel';
  const employeeEntries = records.filter(record => record.userRole === 'USER');
  const adminEntries = records.length - employeeEntries.length;
  const entryCards = employeeEntries.map(record => '<article class="active-entry-card"><div class="active-entry-identity"><span class="active-entry-avatar" aria-hidden="true">' + esc(record.cells[0].trim().slice(0, 1).toUpperCase()) + (record.avatarUrl ? '<img src="' + esc(record.avatarUrl) + '" alt="" onerror="this.remove()">' : '') + '</span><div><strong>' + esc(record.cells[0]) + '</strong><span>' + (record.cells[1] === '—' ? 'No project assigned' : esc(record.cells[1])) + '</span></div></div><dl class="active-entry-meta"><div><dt>Clocked in</dt><dd>' + esc(time(record.clockInAt)) + '</dd></div><div><dt>Current time</dt><dd>' + esc(record.cells[4]) + '</dd></div></dl>' + (window.ACEActivitySummary?.(record.activities) || '')+(window.ACEPlanningSummary?.({Planning:record.planning}) || '') + '<div class="active-entry-actions"><button class="btn btn-sm btn-outline active-entry-remark" type="button" data-entry-id="' + esc(record.id) + '">' + icon('message-circle-more') + (record.remarks?.length ? 'Open remarks' : 'Add remark') + '</button><button class="btn btn-sm btn-danger active-entry-stop" type="button" data-entry-id="' + esc(record.id) + '">' + icon('log-out') + 'Stop clock</button></div></article>').join('');
  panel.innerHTML = '<details class="attendance-active-disclosure"'+(wasOpen?' open':'')+'><summary><span class="attendance-active-symbol">'+icon('timer')+'</span><span><strong id="activeEntriesTitle">Clocked-in employees</strong><small>Current snapshot · refresh for updates</small></span><span class="attendance-active-count">'+(pending?'<span class="skeleton attendance-metric-skeleton" aria-hidden="true"></span>':employeeEntries.length+(total>records.length?'+':'')+' active')+'</span>'+icon('chevron-down')+'</summary><div class="attendance-active-body"><div class="active-entries-list">'+(entryCards||'<div class="active-entries-empty">'+icon('check')+'<div><strong>No employees are clocked in</strong><span>Active shifts will appear after a refresh.</span></div></div>')+'</div>'+(adminEntries?'<p class="active-entries-note">'+adminEntries+' administrator shift'+(adminEntries===1?' is':'s are')+' active and can be managed from the administrator account.</p>':'')+(total>records.length?'<p class="active-entries-note">Showing the first '+records.length+' active entries. Use the Clocked in filter below to review all matching entries.</p>':'')+'</div></details>';
  panel.querySelectorAll('.active-entry-remark').forEach(button => button.addEventListener('click', () => {
    const record = employeeEntries.find(item => item.id === button.dataset.entryId);
    if (record) openEntryFeedback(record);
  }));
  panel.querySelectorAll('.active-entry-stop').forEach(button => button.addEventListener('click', async () => {
    const record = employeeEntries.find(item => item.id === button.dataset.entryId);
    if (!record || !await window.ACEUI.confirm({ title: 'Stop employee clock?', message: 'This ends ' + record.cells[0] + "'s active shift now. Confirm the employee has finished before continuing.", confirmLabel: 'Stop clock', danger: true })) return;
    button.disabled = true; button.textContent = 'Stopping…';
    try {
      await liveRequest('/v1/time-entries/' + record.id + '/admin-stop', { method: 'POST' });
      showToast(record.cells[0] + "'s clock has been stopped.", 'success');
      await renderAdminSection();
    } catch (error) {
      showToast(error.message || 'Could not stop this employee clock.', 'error');
      button.disabled = false; button.innerHTML = icon('log-out') + 'Stop clock';
    }
  }));
}

async function applyLiveData(key, view, pageState = null, filters = {}) {
  if (key === 'inquiries') {
    if (!AppState.currentUser?.IsHeadAdmin) throw new Error('Head administrator access required.');
    const params = new URLSearchParams({ page: pageState?.page || 1, pageSize: pageState?.size || 25 });
    if (filters.q) params.set('q', filters.q);
    const response = await liveRequest('/v1/help-requests?' + params);
    const items = response.items || response;
    view.total = response.total ?? items.length;
    view.records = items.map(item => ({ id: item.id, email: item.sender_email, cells: [time(item.created_at), item.sender_name || 'Unnamed user', item.sender_email, item.question, 'Reply by email'] }));
    view.stats = [[view.total, 'Inquiries']];
  } else if (key === 'users') {
    const params = new URLSearchParams();
    if (pageState) { params.set('page', pageState.page); params.set('pageSize', pageState.size); }
    if (filters.q) params.set('q', filters.q);
    if (filters.role) params.set('role', filters.role);
    if (filters.departmentId) params.set('departmentId', filters.departmentId);
    if (filters.projectId) params.set('projectId', filters.projectId);
    if (filters.projectId) params.set('projectId', filters.projectId);
    const [response, assignments, projects] = await Promise.all([
      liveRequest('/v1/users' + (params.size ? '?' + params.toString() : '')),
      liveRequest('/v1/user-projects'),
      liveRequest('/v1/projects')
    ]);
    const items = response.items || response; view.total = response.total ?? items.length;
    const projectNames = new Map(projects.map(project => [String(project.id), project.name]));
    const projectsByUser = new Map();
    assignments.forEach(assignment => {
      const names = projectsByUser.get(String(assignment.user_id)) || [];
      const projectName = projectNames.get(String(assignment.project_id));
      if (projectName) names.push(projectName);
      projectsByUser.set(String(assignment.user_id), names);
    });
    view.userProfiles = items; view.userAssignments = assignments; view.projectItems = projects;
    view.records = items.map(item => {
      const assignedProjects = projectsByUser.get(String(item.id)) || [];
      const projectLabel = item.role === 'USER' ? (assignedProjects.join(', ') || 'Unassigned') : '—';
      return { id: item.id, email: item.email, isHeadAdmin: Boolean(item.is_head_admin), avatarUrl: item.profile_picture_url || '', cells: [item.full_name || 'Unnamed user', item.email, item.role === 'CLIENT' ? 'Client' : item.role === 'ADMIN' ? 'Admin' : 'Employee', projectLabel, item.departments?.name || '—', item.status[0] + item.status.slice(1).toLowerCase(), item.status === 'PENDING' ? 'Review' : 'Manage'] };
    });
  } else if (key === 'invitations') {
    const params = new URLSearchParams(); if (pageState) { params.set('page', pageState.page); params.set('pageSize', pageState.size); } if (filters.q) params.set('q', filters.q);
    const response = await liveRequest('/v1/invitations' + (params.size ? '?' + params : '')); const items = response.items || response; view.total = response.total ?? items.length;
    view.records = items.map(item => ({ id: item.id, invitationStatus:item.status, expiresAt:item.expires_at, cells: [item.email, item.profiles?.full_name || item.profiles?.email || 'Administrator', date(item.invited_at), date(item.expires_at), item.status[0] + item.status.slice(1).toLowerCase(), 'View'] }));
    view.stats = [[items.filter(item => item.status === 'PENDING').length, 'Pending'], [items.filter(item => item.status === 'ACCEPTED').length, 'Accepted'], [items.filter(item => item.status === 'PENDING' && new Date(item.expires_at).toDateString() === new Date().toDateString()).length, 'Expires today']];
  } else if (key === 'departments' || key === 'projects') {
    const params = new URLSearchParams(); if (pageState) { params.set('page', pageState.page); params.set('pageSize', pageState.size); } if (filters.q) params.set('q', filters.q);
    const response = await liveRequest('/v1/' + key + (params.size ? '?' + params : '')); const items = response.items || response; view.total = response.total ?? items.length;
    view.records = items.map(item => ({ id: item.id, cells: [item.name, item.description || '—', date(item.created_at), item.is_active ? 'Active' : 'Inactive', 'Edit'] }));
    if (key === 'projects') view.stats = [[items.length, 'Total projects'], [items.filter(item => item.is_active).length, 'Active projects']];
  } else if (key === 'entries') {
    const params = new URLSearchParams();
    if (pageState) { params.set('page', pageState.page); params.set('pageSize', pageState.size); }
    if (filters.q) params.set('q', filters.q);
    if (filters.status) params.set('status', filters.status);
    if (filters.employee) params.set('employee', filters.employee);
    if (filters.project) params.set('project', filters.project);
    if (filters.remarks) params.set('remarks', filters.remarks);
    // Active entries are a separate, one-time snapshot for the admin review
    // panel. This intentionally does not add page polling or realtime listeners.
    const activeRequest = liveRequest('/v1/time-entries?status=ACTIVE&page=1&pageSize=100');
    const mainRequest = filters.q || filters.employee || filters.project
      ? liveRequest('/v1/time-entries/search', { method: 'POST', body: JSON.stringify(Object.fromEntries(params)) })
      : liveRequest('/v1/time-entries' + (params.size ? '?' + params.toString() : ''));
    const [activeResponse, response] = await Promise.all([activeRequest, mainRequest]);
    const items = response.items || response; view.total = response.total ?? items.length;
    const activeItems = activeResponse.items || activeResponse; view.activeTotal = activeResponse.total ?? activeItems.length;
    const entryIds = [...new Set([...items, ...activeItems].map(item => item.id))];
    const remarks = entryIds.length ? await liveRequest('/v1/admin-remarks?timeEntryIds=' + encodeURIComponent(entryIds.join(','))) : [];
    const remarksByEntry = new Map();
    remarks.forEach(remark => {
      const list = remarksByEntry.get(remark.time_entry_id) || [];
      list.push({
        id: remark.id,
        text: remark.remark,
        admin: remark.profiles?.full_name || remark.profiles?.email || 'Administrator',
        createdAt: remark.created_at,
        seenAt: remark.seen_at
      });
      remarksByEntry.set(remark.time_entry_id, list);
    });
    const now = Date.now();
    const liveWorkedSeconds = item => Math.max(0, Math.floor((now - new Date(item.clock_in_at).getTime()) / 1000));
    const total = items.reduce((sum, item) => sum + (item.duration_seconds || (!item.clock_out_at ? liveWorkedSeconds(item) : 0)), 0);
    const toEntryRecord = item => { const entryRemarks = remarksByEntry.get(item.id) || []; return { planning: item.planning_comparison || null, activities: item.activities || [], id: item.id, userId: item.user_id, userRole: item.profiles?.role, avatarUrl: item.profiles?.profile_picture_url || '', clockInAt: item.clock_in_at, clockOutAt: item.clock_out_at, syncedLate: item.queued_clock_synced_late, scheduledEndTime: item.scheduled_end_time, scheduleType: item.schedule_type, overtimeApprovedSeconds: item.overtime_approved_seconds || 0, overtimeApprovedAt: item.overtime_approved_at, remarks: entryRemarks, cells: [item.profiles?.full_name || item.profiles?.email || 'Unknown', item.projects?.name || '—', time(item.clock_in_at), time(item.clock_out_at), item.duration_seconds != null ? duration(item.duration_seconds) : item.clock_out_at ? duration(0) : duration(liveWorkedSeconds(item)), item.overtime_approved_seconds ? duration(item.overtime_approved_seconds) : '—', entryRemarks.length ? `${entryRemarks.length} remark${entryRemarks.length === 1 ? '' : 's'}` : '—', 'Add remark'] }; };
    view.records = items.map(toEntryRecord);
    view.activeRecords = activeItems.map(toEntryRecord);
    view.stats = [[duration(total), 'Worked · this page'], [view.activeTotal, 'Open entries · company'], [view.total, 'Matching entries']];
  } else if (key === 'audit') {
    const params = new URLSearchParams(); if (pageState) { params.set('page', pageState.page); params.set('pageSize', pageState.size); } if (filters.q) params.set('q', filters.q);
    const response = await liveRequest('/v1/audit-logs' + (params.size ? '?' + params : '')); const items = response.items || response; view.total = response.total ?? items.length;
    view.records = items.map(item => ({ id: item.id, auditEvent: item, cells: [time(item.created_at), item.details?.actor?.name || item.details?.actor?.email || item.profiles?.full_name || item.profiles?.email || 'System', auditAction(item.action), humanizeEnum(item.entity_type), item.display_description || item.description || '—', '#' + item.id] }));
    view.stats = [[items.length, 'Recorded events'], [items.filter(item => item.action === 'LOGIN').length, 'Sign-ins'], [items.filter(item => /REPORT/i.test(item.action)).length, 'Reports exported']];
  }
}

function status(value) {
  const normalized = String(value).toLowerCase();
  if (!['active', 'pending', 'accepted', 'running', 'completed', 'inactive', 'online', 'offline'].includes(normalized)) return esc(value);
  const type = ['active', 'accepted', 'completed', 'online'].includes(normalized) ? 'success' : ['inactive', 'offline'].includes(normalized) ? 'neutral' : 'warning';
  return '<span class="badge badge-' + type + '">' + esc(value) + '</span>';
}
function action(label, index, key, record) {
  if (key === 'inquiries') return '<a class="btn btn-sm btn-outline" href="mailto:' + esc(encodeURIComponent(record.email)) + '?subject=ACE%20Help%20inquiry">Reply by email</a>';
  if (key === 'audit') return '<button class="btn btn-sm btn-outline admin-audit-details-open"' + (index === 0 ? ' id="primaryAuditEvent"' : '') + ' type="button" data-row="' + index + '">' + icon('eye') + 'View event</button>';
  if (key === 'entries') {
    const canApprove = record.clockOutAt && record.scheduleType === 'FIXED' && record.scheduledEndTime && !record.overtimeApprovedAt;
    return '<div class="admin-entry-action-set"><button class="btn btn-sm btn-outline admin-entry-actions-toggle"' + (index === 0 ? ' id="primaryEntryActions"' : '') + ' type="button" aria-expanded="false" aria-haspopup="menu">Actions ' + icon('chevron-down') + '</button><div class="admin-entry-action-menu" role="menu" hidden>' +
      (canApprove ? '<button class="admin-approve-overtime" type="button" role="menuitem" data-row="' + index + '">' + icon('check') + 'Approve overtime</button>' : '') +
      '<button class="admin-entry-details-open" type="button" role="menuitem" data-row="' + index + '">' + icon('eye') + 'View details</button>' +
      '<button class="admin-edit-entry-time" type="button" role="menuitem" data-row="' + index + '">' + icon('square-pen') + 'Correct time</button><button class="admin-entry-remarks-open" type="button" role="menuitem" data-row="' + index + '">' + icon('message-circle-more') + (record.remarks?.length ? 'Open feedback' : 'Add remark') + '</button><button class="admin-delete-entry is-danger" type="button" role="menuitem" data-row="' + index + '">' + icon('trash') + 'Move to deleted</button></div><button class="btn btn-sm btn-outline admin-mobile-details-toggle" type="button" aria-expanded="false">Details</button></div>';
  }
  if (key === 'users') {
    const canViewEmployee = record?.cells?.[2] === 'Employee';
    const headTarget = record?.isHeadAdmin;
    const canManage = !headTarget || Boolean(typeof AppState !== 'undefined' && AppState.currentUser?.IsHeadAdmin);
    if (!canViewEmployee && !canManage) return '<span class="record-reference">Head administrator</span>';
    return '<div class="admin-user-action-set"><button class="btn btn-sm btn-outline admin-user-actions-toggle"' + (index === 0 ? ' id="primaryUserActions"' : '') + ' type="button" aria-expanded="false" aria-haspopup="menu">Actions ' + icon('chevron-down') + '</button><div class="admin-user-action-menu" role="menu" hidden>' +
      (canViewEmployee ? '<button class="admin-view-employee" type="button" role="menuitem" data-row="' + index + '">' + icon('eye') + 'View employee</button>' : '') +
      (canManage ? '<button class="admin-row-action" type="button" role="menuitem" data-row="' + index + '">' + icon('settings') + 'Manage account</button>' : '') +
      '</div><button class="btn btn-sm btn-outline admin-mobile-details-toggle" type="button" aria-expanded="false">Details</button></div>';
  }
  if (key === 'projects') return '<div class="table-actions"><button class="btn btn-sm btn-outline admin-project-details-open" type="button" data-row="' + index + '">' + icon('eye') + 'View</button><button class="btn btn-sm btn-danger admin-delete-section" type="button" data-row="' + index + '">' + icon('trash') + 'Delete</button></div>';
  if (key === 'departments') return '<div class="table-actions"><button class="btn btn-sm btn-outline admin-row-action" type="button" data-row="' + index + '">' + icon('square-pen') + 'Edit</button><button class="btn btn-sm btn-danger admin-delete-section" type="button" data-row="' + index + '">' + icon('trash') + 'Delete</button></div>';
  const iconName = /remove/i.test(label) ? 'trash' : /view|manage|review/i.test(label) ? 'eye' : /remark|edit/i.test(label) ? 'square-pen' : 'mail';
  const style = /remove/i.test(label) ? 'btn-danger' : 'btn-outline';
  return '<div class="table-actions"><button class="btn btn-sm ' + style + ' admin-row-action" type="button" data-row="' + index + '">' + icon(iconName) + esc(label) + '</button></div>';
}
function formField(label, type, placeholder, value, index) {
  const id = 'adminField' + index;
  if (type === 'textarea') return '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label><textarea class="form-textarea" id="' + id + '" placeholder="' + esc(placeholder) + '">' + esc(value === '—' ? '' : value) + '</textarea></div>';
  if (type === 'user-search') {
    const users = (typeof AppState === 'undefined' ? [] : AppState.users || []).filter(user => user.Status === 'ACTIVE' && user.Role === 'USER');
    const listId = id + 'Options';
    return '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label><div class="input-group"><input class="form-input" id="' + id + '" type="search" list="' + listId + '" placeholder="' + esc(placeholder) + '" autocomplete="off"><button class="btn btn-outline" id="' + id + 'Add" type="button">Add</button></div><datalist id="' + listId + '">' + users.map(user => '<option value="' + esc((user.FullName || user.Email) + ' — ' + user.Email) + '" data-user-id="' + esc(user.UserId) + '"></option>').join('') + '</datalist><input id="' + id + 'Selected" type="hidden" value=""><div id="' + id + 'SelectedList" aria-live="polite">No employees selected.</div></div>';
  }
  if (type === 'select') {
    const state = typeof AppState === 'undefined' ? null : AppState;
    const options = label === 'Role' ? [['USER','Employee'],['ADMIN','Admin'],['CLIENT','Client']].map(([role,label]) => '<option value="' + role + '"' + ((value === label || (!value && role === 'USER')) ? ' selected' : '') + '>' + label + '</option>').join('')
      : label === 'Department' ? '<option value="">No department</option>' + (state?.departments || []).map(item => '<option value="' + item.DepartmentId + '"' + (value === item.DepartmentName ? ' selected' : '') + '>' + esc(item.DepartmentName) + '</option>').join('')
      : label === 'Project assignment' ? '<option value="">No project change</option>' + (state?.projects || []).filter(item => item.IsActive).map(item => '<option value="' + item.ProjectId + '">' + esc(item.ProjectName) + '</option>').join('')
      : label.includes('Schedule') ? '<option value="">Leave schedule unchanged</option>'
      : '<option value="ACTIVE">Approve</option><option value="DENIED">Deny</option>';
    return '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label><select class="form-select" id="' + id + '">' + options + '</select></div>';
  }
  return '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label><input class="form-input" id="' + id + '" type="' + type + '" placeholder="' + esc(placeholder) + '" value="' + esc(value) + '" required></div>';
}

function openEntryFeedback(record, onSaved = renderAdminSection) {
  let node = document.getElementById('adminEntryFeedbackModal');
  if (!node) {
    node = document.createElement('div');
    node.id = 'adminEntryFeedbackModal';
    node.className = 'modal';
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    document.body.appendChild(node);
    node.addEventListener('click', event => { if (event.target === node) closeModal(node.id); });
  }
  const feedback = [...(record.remarks || [])].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const history = feedback.length
    ? feedback.map(remark => '<article class="entry-feedback-item"><header><strong>' + esc(remark.admin) + '</strong><time datetime="' + esc(remark.createdAt) + '">' + time(remark.createdAt) + '</time></header><p>' + esc(remark.text) + '</p><small class="admin-remark-read-status ' + (remark.seenAt ? 'is-seen' : 'is-unseen') + '">' + icon(remark.seenAt ? 'check' : 'circle-alert') + (remark.seenAt ? 'Seen by employee' : 'Not seen by employee yet') + '</small></article>').join('')
    : '<div class="empty-state empty-state-compact"><div class="empty-state-icon">' + icon('message-circle-more') + '</div><h3>No feedback yet</h3><p>Add the first comment for this time entry.</p></div>';
  node.innerHTML = '<div class="modal-content modal-lg"><div class="modal-header"><div><p class="admin-section-kicker">TIME ENTRY FEEDBACK</p><h3 class="modal-title">' + esc(record.cells[0]) + '</h3><p class="modal-description">' + esc(record.cells[1]) + ' · ' + esc(record.cells[2]) + '</p></div><button class="modal-close" type="button" aria-label="Close">' + icon('x') + '</button></div><div class="modal-body"><section class="entry-feedback-history" aria-label="Feedback history">' + history + '</section><form id="adminEntryFeedbackForm" class="entry-feedback-form"><div class="form-group"><label class="form-label" for="entryFeedbackText">Add a follow-up comment</label><textarea class="form-textarea" id="entryFeedbackText" maxlength="2000" required placeholder="Add clear feedback for the employee about this time entry"></textarea></div><div class="form-actions"><button class="btn btn-primary" type="submit">' + icon('message-circle-plus') + 'Post comment</button><button class="btn btn-outline admin-feedback-cancel" type="button">Cancel</button></div></form></div></div>';
  window.ACEAcknowledgeAdminRemarks?.(feedback.map(remark => remark.id));
  node.querySelector('.modal-close').addEventListener('click', () => closeModal(node.id));
  node.querySelector('.admin-feedback-cancel').addEventListener('click', () => closeModal(node.id));
  node.querySelector('#adminEntryFeedbackForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button[type="submit"]');
    const remark = node.querySelector('#entryFeedbackText').value.trim();
    if (!remark || button.disabled) return;
    button.disabled = true;
    button.textContent = 'Posting…';
    try {
      await liveRequest('/v1/time-entries/' + record.id + '/remarks', { method: 'POST', body: JSON.stringify({ remark }) });
      closeModal(node.id);
      showToast('Feedback posted. The employee will be notified.', 'success');
      await onSaved();
    } catch (error) {
      showToast(error.message || 'Could not post feedback.', 'error');
      button.disabled = false;
      button.innerHTML = icon('message-circle-plus') + 'Post comment';
    }
  });
  openModal(node.id);
}

function editEntryTime(record, onSaved = null) {
  const asLocalInput = value => {
    const date = new Date(value || Date.now());
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  };
  let node = document.getElementById('adminTimeCorrectionModal');
  if (!node) {
    node = document.createElement('div'); node.id = 'adminTimeCorrectionModal'; node.className = 'modal'; node.setAttribute('role', 'dialog'); node.setAttribute('aria-modal', 'true');
    document.body.appendChild(node);
    node.addEventListener('click', event => { if (event.target === node) closeModal(node.id); });
  }
  node.innerHTML = '<div class="modal-content"><div class="modal-header"><h3 class="modal-title">Correct employee time</h3><button class="modal-close" type="button" aria-label="Close">' + icon('x') + '</button></div><div class="modal-body"><p class="modal-description">Use this only to correct an employee’s recorded time, such as a missed clock-out caused by an outage.</p><div class="detail-summary"><strong>' + esc(record.cells[0]) + '</strong><p>' + esc(record.cells[1]) + '</p></div><form id="adminTimeCorrectionForm"><div class="form-group"><label class="form-label" for="correctClockIn">Clock in</label><input class="form-input" id="correctClockIn" type="datetime-local" value="' + asLocalInput(record.clockInAt) + '" required></div><div class="form-group"><label class="form-label" for="correctClockOut">Clock out</label><input class="form-input" id="correctClockOut" type="datetime-local" value="' + asLocalInput(record.clockOutAt) + '" required></div><div class="form-actions"><button class="btn btn-primary" type="submit">' + icon('check') + 'Save corrected time</button><button class="btn btn-outline admin-time-cancel" type="button">' + icon('x') + 'Cancel</button></div></form></div></div>';
  node.querySelector('.modal-close').addEventListener('click', () => closeModal(node.id));
  node.querySelector('.admin-time-cancel').addEventListener('click', () => closeModal(node.id));
  node.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const clockInAt = new Date(node.querySelector('#correctClockIn').value);
    const clockOutAt = new Date(node.querySelector('#correctClockOut').value);
    if (Number.isNaN(clockInAt.getTime()) || Number.isNaN(clockOutAt.getTime()) || clockOutAt < clockInAt) { showToast('Clock-out must be after clock-in.', 'warning'); return; }
    try {
      await liveRequest('/v1/time-entries/' + record.id + '/admin-time', { method: 'PATCH', body: JSON.stringify({ clockInAt: clockInAt.toISOString(), clockOutAt: clockOutAt.toISOString() }) });
      closeModal(node.id); showToast('Employee time corrected.', 'success');
      if (onSaved) await onSaved();
      else window.setTimeout(() => window.location.reload(), 400);
    } catch (error) { showToast(error.message || 'Could not correct this time entry.', 'error'); }
  });
  openModal(node.id);
}

function ensureAdminActionModal() {
  let node = document.getElementById('adminActionModal');
  if (!node) {
    node = document.createElement('div'); node.id = 'adminActionModal'; node.className = 'modal'; node.setAttribute('role', 'dialog'); node.setAttribute('aria-modal', 'true'); node.setAttribute('aria-labelledby', 'adminActionModalTitle');
    node.innerHTML = '<div class="modal-content"><div class="modal-header"><h3 class="modal-title" id="adminActionModalTitle"></h3><button class="modal-close" type="button" aria-label="Close">' + icon('x') + '</button></div><div class="modal-body"></div></div>';
    document.body.appendChild(node); node.querySelector('.modal-close').addEventListener('click', () => closeModal('adminActionModal'));
    node.addEventListener('click', event => { if (event.target === node) closeModal('adminActionModal'); });
    node.addEventListener('keydown', event => {if(event.key!=='Tab'||!node.classList.contains('account-manager-modal'))return;const controls=[...node.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].filter(el=>el.tabIndex>=0&&!el.disabled&&!el.closest('[inert]')&&el.getClientRects().length);const first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}});
  }
  return node;
}
function modal(view, primary, record, options = {}) {
  const node = ensureAdminActionModal(); delete node.dataset.accountLoading;
  const key = options.viewKey || document.body.dataset.adminView;
  const label = record?.cells.at(-1) || view.action;
  const edit = !primary && ['departments', 'projects'].includes(key);
  const remark = !primary && key === 'entries';
  const review = !primary && key === 'users' && /^review$/i.test(label);
  const manage = !primary && key === 'users' && /^manage$/i.test(label);
  const remove = !primary && key === 'users' && /^remove$/i.test(label);
  const cancelInvitation = !primary && key === 'invitations' && /^view$/i.test(label);
  const deleteRecord = !primary && (key === 'departments' || key === 'projects' || key === 'entries');
  const fields = remark ? [['Administrator remark', 'textarea', 'Add a clear internal remark for this time entry']]
    : primary && ['users', 'invitations'].includes(key) ? [['Work email', 'email', 'name@example.com'], ['Role', 'select', 'USER'], ['Department', 'select', '']]
        : (primary || edit) && key === 'departments' ? [['Department name', 'text', 'e.g. Client Services'], ['Description', 'textarea', 'What does this department handle?'], ...(edit ? [['Add employee (optional)', 'user-search', 'Search by employee name or email'], ['Schedule for selected employees (optional)', 'select', '']] : [])]
        : primary && key === 'projects' ? [['Project name', 'text', 'e.g. Customer Portal'], ['Description', 'textarea', 'Describe the project scope']]
          : manage ? [['Role', 'select', 'USER'], ['Department', 'select', ''], ['Project assignment', 'select', ''], ['Schedule assignment', 'select', '']] : review ? [['Approval', 'select', 'ACTIVE']] : [];
  node.classList.toggle('account-manager-modal', manage);
  node.classList.toggle('department-editor-modal', key === 'departments');
  node.querySelector('.modal-title').textContent = manage ? 'Manage account' : primary ? view.action : label + ' ' + view.title.toLowerCase();
  const summary = record ? '<div class="detail-summary"><strong>' + esc(record.cells[0]) + '</strong><p>' + record.cells.slice(1, -1).map(esc).join(' · ') + '</p></div>' : '';
  if (!fields.length) {
    node.querySelector('.modal-body').innerHTML = summary + (remove ? '<p class="modal-description">Archiving immediately blocks access while preserving time records and audit history.</p><div class="form-actions"><button class="btn btn-danger admin-remove-user" type="button">' + icon('folder') + 'Archive user</button><button class="btn btn-outline admin-modal-cancel" type="button">' + icon('x') + 'Cancel</button></div>' : cancelInvitation ? '<p class="modal-description">Resend the current welcome email without changing account access or extending this invitation.</p><p id="invitationResendStatus" role="status" aria-live="polite"></p><div class="form-actions">'+(['PENDING','ACCEPTED'].includes(record.invitationStatus)&&!(record.invitationStatus==='PENDING'&&Date.parse(record.expiresAt)<=Date.now())?'<button class="btn btn-primary admin-resend-invitation" type="button">'+icon('mail')+'Resend email</button>':'<p>This invitation has expired. Create a new invitation to grant access.</p>')+(record.invitationStatus==='PENDING'?'<button class="btn btn-danger admin-cancel-invitation" type="button">'+icon('x')+'Cancel invitation</button>':'')+'<button class="btn btn-outline admin-modal-cancel" type="button">' + icon('check') + 'Done</button></div>' : '<div class="form-actions"><button class="btn btn-primary admin-modal-cancel" type="button">' + icon('check') + 'Done</button></div>');
    node.querySelector('.admin-modal-cancel').addEventListener('click', () => closeModal('adminActionModal'));
    node.querySelector('.admin-remove-user')?.addEventListener('click', async () => {
      try {
        await liveRequest('/v1/users/' + record.id + '/remove', { method: 'PATCH' });
        closeModal('adminActionModal'); showToast('User access removed.', 'success'); window.setTimeout(() => window.location.reload(), 350);
      } catch (error) { showToast(error.message || 'Could not archive user.', 'error'); }
    });
    node.querySelector('.admin-resend-invitation')?.addEventListener('click', async event => {
      const button=event.currentTarget,status=node.querySelector('#invitationResendStatus'),cancel=node.querySelector('.admin-cancel-invitation');
      if(button.disabled)return;
      button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Sending…';if(cancel)cancel.disabled=true;status.textContent='Sending invitation email…';
      try {
        const result=await liveRequest('/v1/invitations/'+encodeURIComponent(record.id)+'/resend',{method:'POST'});
        if(status.isConnected){status.textContent=result.email_sent?'Invitation email sent to '+result.email+'. Check the inbox or spam folder.':(result.email_issue||'The email could not be sent.')+' Account access was not changed.';showToast(status.textContent,result.email_sent?'success':'warning');}
      } catch(error) {if(status.isConnected){status.textContent=error.message||'Could not resend this email. Please try again.';showToast(status.textContent,'error');}}
      finally {button.removeAttribute('aria-busy');button.textContent='Wait one minute to resend';if(cancel)cancel.disabled=false;window.setTimeout(()=>{if(button.isConnected){button.disabled=false;button.textContent='Resend email';}},60000);}
    });
    node.querySelector('.admin-cancel-invitation')?.addEventListener('click', async () => {
      const cancelButton = node.querySelector('.admin-cancel-invitation');
      if (cancelButton?.disabled) return;
      const originalLabel = cancelButton?.innerHTML;
      if (cancelButton) {
        cancelButton.disabled = true;
        cancelButton.setAttribute('aria-busy', 'true');
        cancelButton.textContent = 'Cancelling…';
      }
      try {
        await liveRequest('/v1/invitations/' + record.id, { method: 'DELETE' });
        closeModal('adminActionModal');
        showToast('Invitation cancelled. This email can be invited again.', 'success');
        // Preserve the success message and remove the record immediately.
        renderAdminSection().catch(error => console.error('Could not refresh invitations after cancellation.', error));
      } catch (error) {
        showToast(error.message || 'Could not cancel this invitation.', 'error');
        if (cancelButton) {
          cancelButton.disabled = false;
          cancelButton.removeAttribute('aria-busy');
          cancelButton.innerHTML = originalLabel;
        }
      }
    });
    openModal('adminActionModal'); return;
  }
  const buttonLabel = remark ? 'Add remark' : review ? 'Save decision' : manage ? 'Save changes' : primary ? view.action : 'Save changes';
  node.querySelector('.modal-body').innerHTML = summary + '<form id="adminActionForm">' + fields.map((field, index) => formField(field[0], field[1], field[2], edit ? record.cells[index] : manage ? (index === 0 ? record.cells[2] : index === 1 ? record.cells[4] : '') : '', index)).join('') + '<div class="form-actions"><button class="btn btn-primary" type="submit">' + icon('check') + buttonLabel + '</button>' + (manage ? '<button class="btn btn-danger admin-remove-user" type="button">' + icon('folder') + 'Archive user</button>' : '') + (deleteRecord ? '<button class="btn btn-danger admin-delete-record" type="button">' + icon('trash') + 'Delete</button>' : '') + '<button class="btn btn-outline admin-modal-cancel" type="button">' + icon('x') + 'Cancel</button></div></form>';
  const refreshAccountContext = async () => { try { if (options.onSaved) await options.onSaved(); else { await renderAdminSection(); if(!document.querySelector('.modal.active')) (document.getElementById('primaryUserActions')||document.getElementById('sectionSearch'))?.focus({preventScroll:true}); } } catch { showToast('Changes saved. Refresh the list to see the latest account details.', 'warning'); } };
  if (manage) {
    const roleSelect = node.querySelector('#adminField0');
    let photo='';try{const url=new URL(record.avatarUrl);if(['https:','http:'].includes(url.protocol))photo=url.href;}catch{}
    const identity='<div class="account-manager-identity"><span class="account-manager-avatar">'+esc(record.cells[0].trim().slice(0,1).toUpperCase())+(photo?'<img src="'+esc(photo)+'" alt="">':'')+'</span><div><strong>'+esc(record.cells[0])+'</strong><span>'+esc(record.cells[1])+'</span></div><span class="account-manager-status">'+esc(record.cells[5])+'</span></div>';
    const accountForm=node.querySelector('#adminActionForm'),groups=[...accountForm.querySelectorAll('.form-group')],footer=accountForm.querySelector('.form-actions');
    const scroll=document.createElement('div');scroll.className='account-manager-scroll';scroll.innerHTML=identity+'<section class="account-manager-section"><div class="account-section-heading">'+icon('user-pen')+'<h4>Account</h4></div><div class="account-manager-grid" id="accountCoreFields"></div></section><section class="account-manager-section" id="accountEmployeeFields"><div class="account-section-heading">'+icon('briefcase')+'<h4>Employee assignments</h4></div><div class="account-manager-grid" id="accountAssignmentFields"></div></section>';
    accountForm.querySelectorAll('.detail-summary').forEach(item=>item.remove());node.querySelector('.modal-body>.detail-summary')?.remove();accountForm.prepend(scroll);scroll.querySelector('#accountCoreFields').append(...groups.slice(0,2));scroll.querySelector('#accountAssignmentFields').append(...groups.slice(2));
    footer.classList.add('account-manager-footer');const archive=footer.querySelector('.admin-remove-user'),cancel=footer.querySelector('.admin-modal-cancel'),submit=footer.querySelector('[type=submit]');archive.classList.remove('btn-danger');archive.classList.add('btn-outline','account-manager-archive');archive.innerHTML=icon('archive')+'Archive account';footer.append(archive,cancel,submit);
    const updateAccountRole=()=>{const employee=roleSelect.value==='USER';scroll.querySelector('#accountEmployeeFields').hidden=!employee;const current=scroll.querySelector('.project-assignment-current');if(current)current.hidden=!employee;};roleSelect.addEventListener('change',updateAccountRole);updateAccountRole();
    scroll.querySelector('.account-manager-avatar img')?.addEventListener('error',event=>event.target.remove(),{once:true});
  }

  if (manage) {
    const assignedProjects = (typeof AppState === 'undefined' ? [] : AppState.userProjects || [])
      .filter(assignment => String(assignment.UserId) === String(record.id))
      .map(assignment => (AppState.projects || []).find(project => String(project.ProjectId) === String(assignment.ProjectId)))
      .filter(Boolean);
    const form = node.querySelector('#adminActionForm');
    const scroll=form.querySelector('.account-manager-scroll')||form,managed=document.createElement('section');managed.className='managed-projects-summary account-manager-section';scroll.appendChild(managed);
    let managerRows=null,managerFailed=false;
    const drawManaged=()=>{const client=node.querySelector('#adminField0').value==='CLIENT';managed.hidden=!client&&managerRows?.length===0&&!managerFailed;managed.innerHTML='<div class="account-section-heading">'+icon('shield')+'<h4>'+(client?'Shared projects':'Managed projects')+'</h4>'+(managerRows?'<span class="account-section-count">'+managerRows.length+'</span>':'')+'</div>'+(managerFailed?'<div class="account-section-empty">Project access could not be loaded. <button type="button" class="account-inline-button" id="retryManagedProjects">Try again</button></div>':managerRows===null?'<div class="account-project-loading" aria-hidden="true"><span class="skeleton data-loading-line"></span><span class="skeleton data-loading-line"></span></div>':managerRows.length?'<div class="account-access-list">'+managerRows.map(row=>'<div class="account-access-row"><span class="account-project-icon">'+icon(row.projects?.type==='CAMPAIGN'?'users':'folder')+'</span><div><strong>'+esc(row.projects?.name||'Project')+'</strong><small>'+esc(row.projects?.type==='CAMPAIGN'?'Campaign':'Project')+'</small></div><span class="account-access-badge'+(row.access_level==='VIEW_PLAN'?' is-planner':'')+'">'+icon(row.access_level==='VIEW_PLAN'?'calendar-days':'eye')+esc(row.access_level==='VIEW_PLAN'?'View & plan':'View only')+'</span></div>').join('')+'</div>':'<p class="account-section-empty">No shared projects.</p>');managed.querySelector('#retryManagedProjects')?.addEventListener('click',loadManaged);};
    const loadManaged=()=>{managerFailed=false;managerRows=null;drawManaged();return liveRequest('/v1/admin/users/'+record.id+'/managed-projects').then(rows=>{if(!managed.isConnected)return;managerRows=rows;drawManaged();}).catch(()=>{if(!managed.isConnected)return;managerFailed=true;drawManaged();});};void loadManaged();node.querySelector('#adminField0').addEventListener('change',drawManaged);
    const current=document.createElement('section');current.className='account-manager-section project-assignment-current';current.hidden=node.querySelector('#adminField0').value!=='USER';current.innerHTML='<div class="account-section-heading">'+icon('folder')+'<h4>Assigned projects</h4></div><div class="project-assignment-list">'+(assignedProjects.length?assignedProjects.map(project=>'<div class="account-assignment-row"><span class="account-project-icon">'+icon('folder')+'</span><strong>'+esc(project.ProjectName)+'</strong><button class="account-remove-project admin-unassign-project" type="button" data-project-id="'+esc(project.ProjectId)+'" aria-label="Remove '+esc(project.ProjectName)+' assignment">'+icon('x')+'Remove</button></div>').join(''):'<p class="account-section-empty">No projects assigned.</p>')+'</div>';scroll.insertBefore(current,managed);
    form.querySelectorAll('.admin-unassign-project').forEach(button => button.addEventListener('click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      try {
        await liveRequest('/v1/users/' + record.id + '/projects/' + button.dataset.projectId, { method: 'DELETE' });
        const row=button.closest('.account-assignment-row');if(row)row.remove();else button.remove();
        if (!form.querySelector('.admin-unassign-project')) form.querySelector('.project-assignment-list').innerHTML = '<p class="account-section-empty">No projects assigned.</p>';
        if (typeof AppState !== 'undefined') AppState.userProjects = (AppState.userProjects||[]).filter(a=>!(String(a.UserId)===String(record.id)&&String(a.ProjectId)===String(button.dataset.projectId)));
        await refreshAccountContext();
        showToast('Project assignment removed.', 'success');
      } catch (error) {
        button.disabled = false;
        showToast(error.message || 'Could not remove the project assignment.', 'error');
      }
    }));
  }
  if (manage || (key === 'departments' && edit)) {
    const scheduleSelect = document.getElementById('adminField3');
    liveRequest('/v1/schedules').then(schedules => {
      const assigned = manage ? schedules.find(schedule => (schedule.user_schedule_assignments || []).some(assignment => String(assignment.user_id) === String(record.id))) : null;
      scheduleSelect.innerHTML = '<option value="">' + (manage ? 'Leave schedule unchanged' : 'Do not change schedules') + '</option>' + (manage ? '<option value="__REMOVE__">Remove schedule</option>' : '') + schedules.filter(schedule => schedule.is_active).map(schedule => '<option value="' + esc(schedule.id) + '"' + (assigned?.id === schedule.id ? ' selected' : '') + '>' + esc(schedule.name) + '</option>').join('');
    }).catch(() => { scheduleSelect.innerHTML = '<option value="">Schedule list unavailable</option>'; });
  }
  const employeePicker = node.querySelector('#adminField2Add');
  if (employeePicker) {
    const search = document.getElementById('adminField2');
    const selectedInput = document.getElementById('adminField2Selected');
    const selectedList = document.getElementById('adminField2SelectedList');
    const selectedUsers = [];
    const renderSelectedUsers = () => {
      selectedInput.value = selectedUsers.map(user => user.id).join(',');
      selectedList.innerHTML = selectedUsers.length ? selectedUsers.map(user => '<button class="btn btn-sm btn-outline remove-selected-user" type="button" data-id="' + esc(user.id) + '">' + esc(user.name) + ' '+icon('x')+'</button>').join(' ') : 'No employees selected.';
      selectedList.querySelectorAll('.remove-selected-user').forEach(button => button.addEventListener('click', () => {
        const index = selectedUsers.findIndex(user => user.id === button.dataset.id);
        if (index >= 0) selectedUsers.splice(index, 1);
        renderSelectedUsers();
      }));
    };
    const addSelectedUser = () => {
      const option = Array.from(document.getElementById('adminField2Options')?.options || []).find(item => item.value === search.value);
      const userId = option?.dataset.userId;
      if (!userId) { showToast('Choose an employee from the search list first.', 'warning'); return; }
      if (!selectedUsers.some(user => user.id === userId)) selectedUsers.push({ id: userId, name: option.value });
      search.value = '';
      renderSelectedUsers();
    };
    employeePicker.addEventListener('click', addSelectedUser);
    // Datalist selection is otherwise only text in the field. Add it to the
    // hidden request list as soon as an employee is selected.
    search.addEventListener('change', () => { if (search.value) addSelectedUser(); });
  }
  node.querySelector('.admin-modal-cancel').addEventListener('click', () => closeModal('adminActionModal'));
  node.querySelector('.admin-remove-user')?.addEventListener('click', async () => {
    if(manage&&!await window.ACEUI.confirm({title:'Archive account?',message:'This blocks sign-in for '+record.cells[0]+'. Their attendance history is kept.',confirmLabel:'Archive account',danger:true}))return;
    try { await liveRequest('/v1/users/' + record.id + '/remove', { method: 'PATCH' }); closeModal('adminActionModal'); showToast('User moved to Archived users.', 'success'); if(manage)await refreshAccountContext();else window.setTimeout(() => window.location.reload(), 350); }
    catch (error) { showToast(error.message || 'Could not archive user.', 'error'); }
  });
  node.querySelector('.admin-delete-record')?.addEventListener('click', async () => {
    if(key==='departments'&&!await window.ACEUI.confirm({title:'Delete department?',message:'This removes '+record.cells[0]+'. Existing attendance records are kept.',confirmLabel:'Delete department',danger:true}))return;
    try {
      const path = key === 'entries' ? '/v1/time-entries/' + record.id : '/v1/' + key + '/' + record.id;
      await liveRequest(path, { method: 'DELETE' });
      closeModal('adminActionModal'); showToast('Record deleted.', 'success'); if(options.onSaved)await options.onSaved();else window.setTimeout(() => window.location.reload(), 350);
    } catch (error) { showToast(error.message || 'Could not delete record.', 'error'); }
  });
  node.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = form.querySelector('button[type="submit"]');
    // A slow email/database response used to leave this button active, making a
    // second click look like the first invitation had failed.
    if (submitButton?.disabled) return;
    const originalSubmitLabel = submitButton?.innerHTML;
    const managedValues = manage ? { role: form.querySelector('#adminField0').value, departmentId: form.querySelector('#adminField1').value || null, projectId: form.querySelector('#adminField2').value, scheduleId: form.querySelector('#adminField3').value } : null;
    if (manage) { node.dataset.accountSaving = 'true'; form.inert = true; }
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.setAttribute('aria-busy', 'true');
      submitButton.textContent = 'Saving…';
    }
    try {
      const first = document.getElementById('adminField0').value;
      let invitation;let savedDepartment;
      if (primary && ['users', 'invitations'].includes(key)) invitation = await liveRequest('/v1/invitations', { method: 'POST', body: JSON.stringify({ email: first, role: document.getElementById('adminField1').value, departmentId: document.getElementById('adminField2').value || null }) });
      else if (key === 'departments') {
        const userIds = (document.getElementById('adminField2Selected')?.value || '').split(',').filter(Boolean);
        const department = savedDepartment = await liveRequest(edit ? '/v1/departments/' + record.id : '/v1/departments', { method: edit ? 'PATCH' : 'POST', body: JSON.stringify({ name: first, description: document.getElementById('adminField1').value }) });
        await Promise.all(userIds.map(userId => liveRequest('/v1/users/' + userId + '/department', { method: 'PATCH', body: JSON.stringify({ departmentId: department.id }) })));
        const scheduleId = document.getElementById('adminField3')?.value;
        if (scheduleId) await Promise.all(userIds.map(userId => liveRequest('/v1/users/' + userId + '/schedule', { method: 'PUT', body: JSON.stringify({ scheduleId }) })));
      }
      else if (key === 'projects') {
        const project = await liveRequest(edit ? '/v1/projects/' + record.id : '/v1/projects', { method: edit ? 'PATCH' : 'POST', body: JSON.stringify({ name: first, description: document.getElementById('adminField1').value }) });
        const userIds = (document.getElementById('adminField2Selected')?.value || '').split(',').filter(Boolean);
        await Promise.all(userIds.map(userId => liveRequest('/v1/users/' + userId + '/projects/' + project.id, { method: 'PUT' })));
        const scheduleId = document.getElementById('adminField3')?.value;
        if (scheduleId) await Promise.all(userIds.map(userId => liveRequest('/v1/users/' + userId + '/schedule', { method: 'PUT', body: JSON.stringify({ scheduleId }) })));
      }
      else if (remark) await liveRequest('/v1/time-entries/' + record.id + '/remarks', { method: 'POST', body: JSON.stringify({ remark: first }) });
      else if (manage) {
        await liveRequest('/v1/users/' + record.id + '/role', { method: 'PATCH', body: JSON.stringify({ role: managedValues.role }) });
        await liveRequest('/v1/users/' + record.id + '/department', { method: 'PATCH', body: JSON.stringify({ departmentId: managedValues.departmentId }) });
        const projectId = managedValues.projectId;
        if (projectId && first === 'USER') await liveRequest('/v1/users/' + record.id + '/projects/' + projectId, { method: 'PUT' });
        const scheduleId = managedValues.scheduleId;
        if (scheduleId && first === 'USER') await liveRequest('/v1/users/' + record.id + '/schedule', { method: 'PUT', body: JSON.stringify({ scheduleId: scheduleId === '__REMOVE__' ? null : scheduleId }) });
      }
      else if (review) await liveRequest('/v1/users/' + record.id + '/approval', { method: 'PATCH', body: JSON.stringify({ status: first }) });
      if (manage) { delete node.dataset.accountSaving; form.inert = false; }
      closeModal('adminActionModal');
      if (invitation) {
        const message = invitation.email_sent
          ? `Invitation added for ${invitation.email}. An onboarding email was sent.`
          : `Invitation added for ${invitation.email}. Access is ready, but the onboarding email was not delivered: ${invitation.email_issue || 'check the email service settings.'}`;
        // A mail issue is useful context, but the invitation itself succeeded.
        showToast(message, 'success');
        // Keep the confirmation visible and update the records without a page
        // reload, so the newly added invitation is immediately verifiable.
        renderAdminSection().catch(error => console.error('Could not refresh invitations after creation.', error));
      } else if (manage) {
        showToast('Account updated.', 'success'); await refreshAccountContext();
      } else if(options.onSaved) {
        showToast('Department saved.', 'success'); await options.onSaved(savedDepartment);
      } else {
        showToast('Saved to the live database.', 'success');
        window.setTimeout(() => window.location.reload(), 350);
      }
    } catch (error) {
      if (manage) { delete node.dataset.accountSaving; form.inert = false; }
      showToast(error.message || 'Could not save changes.', 'error');
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.removeAttribute('aria-busy');
        submitButton.innerHTML = originalSubmitLabel;
      }
    }
  });
  openModal('adminActionModal');
}
function downloadCsv(records) {
  const rows = [['Employee', 'Project', 'Clock in', 'Clock out', 'Worked'], ...records.map(record => record.cells.slice(0, 5))];
  const csv = rows.map(row => row.map(cell => '"' + String(cell).replaceAll('"', '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'ace-time-entries.csv'; link.click(); URL.revokeObjectURL(url);
}
function openTimeEntryExport(records) {
  const existing = document.getElementById('timeEntryExportModal');
  existing?.remove();
  const users = [...new Map(records.map(record => [record.userId, record.cells[0]])).entries()].filter(([id]) => id);
  const projects = [...new Map(records.map(record => [record.cells[1], record.cells[1]])).keys()].filter(name => name && name !== '—');
  const localDate = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const today = new Date();
  const from = localDate(new Date(today.getFullYear(), today.getMonth(), 1));
  const to = localDate(today);
  const modal = document.createElement('div');
  modal.id = 'timeEntryExportModal'; modal.className = 'modal'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'timeEntryExportTitle');
  modal.innerHTML = '<div class="modal-content"><div class="modal-header"><div><p class="eyebrow">TIME ENTRIES</p><h3 class="modal-title" id="timeEntryExportTitle">Export entries</h3></div><button class="modal-close" type="button" aria-label="Close">' + icon('x') + '</button></div><form class="modal-body" id="timeEntryExportForm"><p class="modal-description">Choose the entries to include, then save as PDF, CSV or Excel.</p><div class="form-grid"><div class="form-group"><label class="form-label" for="exportDateFrom">From</label><input class="form-input" id="exportDateFrom" data-calendar-label="From date" type="date" value="' + from + '" required></div><div class="form-group"><label class="form-label" for="exportDateTo">To</label><input class="form-input" id="exportDateTo" data-calendar-label="To date" type="date" value="' + to + '" required></div><div class="form-group"><label class="form-label" for="exportEntryEmployee">Employee</label><select class="form-select" id="exportEntryEmployee"><option value="">All employees</option>' + users.map(([id, name]) => '<option value="' + esc(id) + '">' + esc(name) + '</option>').join('') + '</select></div><div class="form-group"><label class="form-label" for="exportEntryProject">Project</label><select class="form-select" id="exportEntryProject"><option value="">All projects</option>' + projects.map(name => { const project = (AppState.projects || []).find(item => item.ProjectName === name); return '<option value="' + esc(project?.ProjectId || '') + '">' + esc(name) + '</option>'; }).join('') + '</select></div><div class="form-group"><label class="form-label" for="exportEntryStatus">Status</label><select class="form-select" id="exportEntryStatus"><option value="">All entries</option><option value="COMPLETED">Completed</option><option value="ACTIVE">Active</option></select></div></div><p class="export-entry-summary" id="exportEntrySummary"></p><div class="form-actions"><div class="ace-button-group" data-slot="button-group" data-orientation="horizontal" role="group" aria-label="Save time entries"><button class="btn btn-outline" type="button" data-export-format="CSV">Save CSV</button><button class="btn btn-outline" type="button" data-export-format="XLSX">' + icon('download') + 'Save Excel</button><button class="btn btn-primary" type="button" data-export-format="PDF">' + icon('printer') + 'Save as PDF</button></div></div></form></div>';
  document.body.appendChild(modal);
  const close = () => closeModal(modal.id); modal.querySelector('.modal-close').addEventListener('click', close); modal.addEventListener('click', event => { if (event.target === modal) close(); });
  const read = () => ({ dateFrom: modal.querySelector('#exportDateFrom').value, dateTo: modal.querySelector('#exportDateTo').value, filters: { userId: modal.querySelector('#exportEntryEmployee').value, projectId: modal.querySelector('#exportEntryProject').value, status: modal.querySelector('#exportEntryStatus').value } });
  const updateSummary = () => { const config = read(); const count = (window.filterEntriesForReport ? window.filterEntriesForReport({ DateFrom: config.dateFrom, DateTo: config.dateTo, Filters: config.filters }) : []).length; modal.querySelector('#exportEntrySummary').textContent = count + ' entr' + (count === 1 ? 'y' : 'ies') + ' will be included.'; };
  modal.querySelectorAll('input, select').forEach(input => input.addEventListener('change', updateSummary));
  modal.querySelectorAll('[data-export-format]').forEach(button => window.ACEBindExportModes(button, async mode => { const config = read(); config.filters.exportMode = mode; config.filters.exportTimeZone = window.ACEExportTimeZone || 'Asia/Manila'; if (config.dateTo < config.dateFrom) return showToast('The end date must be on or after the start date.', 'warning'); try { await liveRequest('/v1/time-entry-exports', { method: 'POST', body: JSON.stringify({ format: button.dataset.exportFormat, dateFrom: config.dateFrom, dateTo: config.dateTo, filters: config.filters }) }); showToast('Export saved to Reports and Audit log.', 'success'); } catch (error) { showToast(error.message || 'Could not save this export to Reports.', 'error'); return; } window.ACEReportActions.preview({ ...config, format: button.dataset.exportFormat }); close(); }));
  modal.querySelectorAll('input[type=date]').forEach(input=>window.ACECalendar?.mount(input));
  updateSummary(); openModal(modal.id);
}

function auditDetailsMarkup(event) {
 const details=event.details || {};
 const labels={clock_in_at:'Clock in',clock_out_at:'Clock out',started_at:'Activity started',ended_at:'Activity ended',start_at:'Starts',end_at:'Ends',duration_seconds:'Worked time',user_id:'Employee',employee_id:'Employee',project_id:'Project',full_name:'Name',department_id:'Department',schedule_id:'Schedule',final_note:'Clock-out note',manual_reason:'Reason',overtime_approved_seconds:'Approved overtime seconds'};
 const label=key=>labels[key] || humanizeEnum(key);
 const value=(v,key)=>Array.isArray(v)&&key==='projectIds'?v.map(id=>event.reference_names?.[String(id).toLowerCase()]||'Unavailable project').join(' · '):typeof v==='string'&&['user_id','employee_id','project_id','userId','employeeId','projectId','department_id','departmentId','schedule_id','scheduleId'].includes(key)?(event.reference_names?.[v.toLowerCase()]||'Unavailable reference'):v!=null&&['duration_seconds','overtime_approved_seconds'].includes(key)&&Number.isFinite(Number(v))?Math.floor(Math.max(0,Number(v))/3600)+'h '+Math.floor(Math.max(0,Number(v))%3600/60)+'m '+Math.floor(Math.max(0,Number(v))%60)+'s':v===null||v===undefined?'Not set':typeof v==='boolean'?(v?'Yes':'No'):Array.isArray(v)?v.map(item=>value(item)).join(' · '):typeof v==='object'?Object.entries(v).map(([k,val])=>label(k)+': '+value(val,k)).join('\n'):typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'medium'}).format(new Date(v))+' PH':String(v);
 const rows=obj=>Object.entries(obj||{}).filter(([k])=>k!=='id').map(([k,v])=>'<div><dt>'+esc(label(k))+'</dt><dd>'+esc(value(v,k))+'</dd></div>').join('');
 let html='';
 for(const change of details.changes || []) {
  const before=change.before||{},after=change.after||{};
  const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>k!=='id'&&JSON.stringify(before[k])!==JSON.stringify(after[k]));
  if(!keys.length)continue;
  html+='<section class="admin-details-drawer-section audit-change-section"><h3>'+esc(humanizeEnum(change.table))+'</h3><div class="audit-change-heading"><span>Field</span><span>Before</span><span>After</span></div>'+keys.map(k=>'<div class="audit-change-row"><strong>'+esc(label(k))+'</strong><span>'+esc(value(before[k],k))+'</span><span>'+esc(value(after[k],k))+'</span></div>').join('')+'</section>';
 }
 if(details.inputs&&Object.keys(details.inputs).length)html+='<section class="admin-details-drawer-section audit-input-section"><h3>Submitted details</h3><dl>'+rows(details.inputs)+'</dl></section>';
 if(details.record&&!(details.changes||[]).length)html+='<section class="admin-details-drawer-section audit-input-section"><h3>Record at the time</h3><dl>'+rows(details.record)+'</dl></section>';
 const context={...(event.display_description&&event.display_description!==event.description?{'Original recorded description':event.description}:{}),...(event.entity_id?{'Target record ID':event.entity_id}:{}),...(event.request_id?{'Request ID':event.request_id}:{}),...(event.ip_address?{'IP address':event.ip_address}:{}),...(event.user_agent?{'Browser / device':event.user_agent}:{})};
 if(Object.keys(context).length)html+='<details class="audit-technical-context"><summary>Technical details</summary><dl>'+rows(context)+'</dl></details>';
 if(!details.inputs&&!details.record&&!(details.changes||[]).length)html+='<p class="audit-legacy-note">Additional change details were not captured for this event.</p>';
 return html;
}

function openAdminDetailsDrawer({ eyebrow, title, fields, href, trigger, avatarUrl = '', employeeNames = null, employeeListNote = '', auditEvent = null }) {
  let drawer = document.getElementById('adminDetailsDrawer');
  if (!drawer) {
    drawer = document.createElement('div');
    drawer.id = 'adminDetailsDrawer';
    drawer.className = 'admin-details-drawer';
    drawer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(drawer);
  }
  const close = () => {
    drawer.classList.remove('is-open'); drawer.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('drawer-open'); document.removeEventListener('keydown', drawer._onKeydown);
    drawer._trigger?.focus?.();
  };
  drawer._trigger = trigger || document.activeElement;
  drawer._onKeydown = event => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
  const isEmployee = eyebrow === 'Employee';
  drawer.classList.toggle('is-employee-drawer', isEmployee);
  const identity = isEmployee ? '<div class="admin-details-drawer-identity"><span class="admin-details-drawer-avatar">' + (avatarUrl ? '<img src="' + esc(avatarUrl) + '" alt="">' : esc(String(title).trim().slice(0, 1).toUpperCase())) + '</span><div><p class="admin-section-kicker">' + esc(eyebrow) + '</p><h2 id="adminDetailsDrawerTitle">' + esc(title) + '</h2><span class="admin-details-drawer-status">' + esc(fields.find(([label]) => label === 'Account status')?.[1] || 'Active') + '</span></div></div>' : '<div><p class="admin-section-kicker">' + esc(eyebrow) + '</p><h2 id="adminDetailsDrawerTitle">' + esc(title) + '</h2></div>';
  const employeeList = employeeNames === null ? '' : '<section class="admin-details-drawer-section admin-project-employees"><p>ASSIGNED EMPLOYEES · ' + employeeNames.length + '</p>' + (employeeListNote ? '<span class="admin-project-employees-note">' + esc(employeeListNote) + '</span>' : employeeNames.length ? '<ul>' + employeeNames.map(name => '<li>' + esc(name) + '</li>').join('') + '</ul>' : '<span class="admin-project-employees-note">No employees assigned.</span>') + '</section>';
  drawer.innerHTML = '<button class="admin-details-drawer-backdrop" type="button" aria-label="Close details"></button><aside class="admin-details-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="adminDetailsDrawerTitle"><header>' + identity + '<button class="modal-close" type="button" aria-label="Close details">' + icon('x') + '</button></header><section class="admin-details-drawer-section"><p>' + (auditEvent ? 'EVENT DETAILS' : isEmployee ? 'ACCOUNT DETAILS' : 'DETAILS') + '</p><dl>' + fields.map(([label, value]) => '<div><dt>' + esc(label) + '</dt><dd' + (label === 'Account status' ? ' class="is-status"' : '') + '>' + esc(value || '—') + '</dd></div>').join('') + '</dl></section>' + (auditEvent ? auditDetailsMarkup(auditEvent) : '') + employeeList + (href ? '<footer><a class="btn btn-primary admin-details-drawer-link" href="' + esc(href) + '">Open full profile</a></footer>' : '') + '</aside>';
  drawer.querySelectorAll('.modal-close,.admin-details-drawer-backdrop').forEach(button => button.addEventListener('click', close));
  drawer.classList.add('is-open'); drawer.setAttribute('aria-hidden', 'false'); document.body.classList.add('drawer-open');
  document.addEventListener('keydown', drawer._onKeydown);
  requestAnimationFrame(() => drawer.querySelector('.modal-close')?.focus());
}

function openDeletedTimeEntriesModal(trigger) {
  let modal = document.getElementById('deletedTimeEntriesModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'deletedTimeEntriesModal';
    modal.className = 'modal deleted-entries-modal';
    modal.innerHTML = '<div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="deletedEntriesTitle"><div class="modal-header"><div><p class="admin-section-kicker">TIME ENTRIES</p><h3 class="modal-title" id="deletedEntriesTitle">Deleted entries</h3><p class="modal-description">Restore an entry when it was removed by mistake, or permanently delete it when retention is no longer required.</p></div><button class="modal-close" type="button" aria-label="Close deleted entries">' + icon('x') + '</button></div><div class="modal-body"><div class="table-responsive"><table class="table"><thead><tr><th>Employee</th><th>Project</th><th>Clocked in</th><th>Worked</th><th>Actions</th></tr></thead><tbody id="deletedEntriesModalBody"><tr><td colspan="5">Loading deleted entries…</td></tr></tbody></table></div></div><div class="modal-footer"><button class="btn btn-outline deleted-entries-close" type="button">Close</button></div></div>';
    document.body.appendChild(modal);
  }
  const close = () => { closeModal(modal.id); trigger?.focus?.(); };
  modal.querySelectorAll('.modal-close,.deleted-entries-close').forEach(button => { button.onclick = close; });
  modal.onclick = event => { if (event.target === modal) close(); };
  const body = modal.querySelector('#deletedEntriesModalBody');
  const render = async () => {
    body.innerHTML = '<tr><td colspan="5"><div class="empty-state empty-state-compact"><p>Loading deleted entries…</p></div></td></tr>';
    try {
      const response = await liveRequest('/v1/time-entries?removed=true&page=1&pageSize=100');
      const entries = response.items || response;
      body.innerHTML = entries.length ? entries.map(entry => '<tr><td><strong>' + esc(entry.profiles?.full_name || entry.profiles?.email || 'Unknown') + '</strong></td><td>' + esc(entry.projects?.name || 'No project') + '</td><td>' + esc(time(entry.clock_in_at)) + '</td><td>' + esc(duration(entry.duration_seconds || 0)) + '</td><td><div class="table-actions"><button class="btn btn-sm btn-outline deleted-entry-restore" type="button" data-id="' + esc(entry.id) + '">' + icon('check') + 'Restore</button><button class="btn btn-sm btn-danger deleted-entry-permanent" type="button" data-id="' + esc(entry.id) + '">' + icon('trash') + 'Delete permanently</button></div></td></tr>').join('') : emptyTable('No deleted time entries', 'Entries moved to Deleted will appear here.', 5);
      body.querySelectorAll('.deleted-entry-restore').forEach(button => button.addEventListener('click', async () => {
        try { await liveRequest('/v1/time-entries/' + button.dataset.id + '/restore', { method: 'PATCH' }); showToast('Time entry restored.', 'success'); await render(); }
        catch (error) { showToast(error.message || 'Could not restore this time entry.', 'error'); }
      }));
      body.querySelectorAll('.deleted-entry-permanent').forEach(button => button.addEventListener('click', async () => {
        if (!await window.ACEUI.confirm({ title: 'Delete time entry permanently?', message: 'This cannot be undone.', confirmLabel: 'Delete permanently', danger: true })) return;
        try { await liveRequest('/v1/time-entries/' + button.dataset.id + '/permanent', { method: 'DELETE' }); showToast('Time entry permanently deleted.', 'success'); await render(); }
        catch (error) { showToast(error.message || 'Could not permanently delete this time entry.', 'error'); }
      }));
    } catch (error) { body.innerHTML = '<tr><td colspan="5"><div class="empty-state empty-state-compact"><h3>Could not load deleted entries</h3><p>' + esc(error.message || 'Please try again.') + '</p></div></td></tr>'; }
  };
  openModal(modal.id); void render();
}

function renderSectionMetrics(metrics) {
  const summary = document.getElementById('sectionStats');
  if (!summary) return;
  summary.innerHTML = metrics.map(([value, label]) => '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>').join('');
}

// Paint interface copy without requesting records or trusting cached data.
window.ACEPrepareAdminSection = function prepareAdminSection() {
  const key = document.body.dataset.adminView;
  if(key==='projects' && window.ACEPrepareProjectManagementShell){window.ACEPrepareProjectManagementShell();window.ACEMountRelatedPageTabs?.();return;}
  if(document.getElementById('peopleDirectoryWorkspace')){window.ACEMountRelatedPageTabs?.();return;}
  const view = ADMIN_SECTION_CONFIG[key];
  if (!view) return;
  if (key === 'users' && document.getElementById('usersDirectoryWorkspace')) return;
  document.getElementById('sectionTitle').textContent = view.title;
  const description = document.getElementById('sectionDescription');
  if (description) description.textContent = view.description;
  document.getElementById('sectionTableTitle').textContent = key==='entries'?'Shift history':view.title;
  document.getElementById('sectionTableHead').innerHTML = '<tr>' + view.columns.map(column => '<th>' + esc(column) + '</th>').join('') + '</tr>';
  window.ACEMountRelatedPageTabs?.();
  if(key==='entries'){
    window.ACEPrepareCardTips?.(document.querySelector('.attendance-page-heading'));
    if(!document.getElementById('activeEntriesPanel'))renderActiveEntriesPanel([],0,false,true);
    const body=document.getElementById('sectionTableBody');
    if(!body.children.length)body.innerHTML=Array.from({length:4},(_,i)=>renderAttendanceLedgerRow({cells:['','','','','','',''],remarks:[],activities:[]},i,true)).join('');
  }
  const actionButton = document.getElementById('sectionAction'); actionButton.hidden = !view.action;
  if (view.action) actionButton.innerHTML = icon(view.actionIcon) + view.action;

  const labels = {
    invitations: ['Pending', 'Accepted', 'Expires today'],
    projects: ['Total projects', 'Active projects'],
    entries: ['Worked · this page', 'Open entries · company', 'Matching entries'], audit: ['Recorded events', 'Sign-ins', 'Reports exported']
  };
  renderSectionMetrics((labels[key] || []).map(label => ['—', label]));
  if (key === 'users' && !document.querySelector('.admin-user-filters')) {
    const filters = document.createElement('div');
    filters.className = 'admin-user-filters';
    filters.innerHTML = ['Department', 'Account type', 'Projects'].map((label, index) => '<label>' + label + '<select class="form-select" disabled><option>' + ['All departments', 'All accounts', 'All projects'][index] + '</option></select></label>').join('');
    document.getElementById('sectionSearch').insertAdjacentElement('beforebegin', filters);
  }
};

async function renderAdminSection() {
  // Wait for the verified profile on a direct page refresh; cached identity
  // may not be ready when DOMContentLoaded runs. The API remains authoritative.
  if (document.body.dataset.adminView === 'inquiries' && !AppState.isAuthenticated) return;
  if (document.body.dataset.adminView === 'inquiries' && !AppState.currentUser?.IsHeadAdmin) {
    document.querySelector('.admin-section-page').innerHTML = '<div class="empty-state"><h1>Head administrator access required</h1><p>This inbox is only available to the head administrator.</p></div>';
    return;
  }
  const key = document.body.dataset.adminView; const config = ADMIN_SECTION_CONFIG[key]; if (!config) return;
  if (key === 'departments' && document.getElementById('peopleDirectoryWorkspace')) return window.mountPeopleDirectories?.();
  if (key === 'projects') return window.mountProjectManagement();
  if (key === 'users' && document.getElementById('usersDirectoryWorkspace')) return mountUsersDirectory();
  const serverPaged = ['users', 'entries', 'invitations', 'departments', 'projects', 'audit', 'inquiries'].includes(key);
  const stateKey = 'ace_admin_page_state_' + key;
  let savedState = {};
  try { savedState = JSON.parse(sessionStorage.getItem(stateKey) || '{}'); } catch { savedState = {}; }
  const pageState = { page: Number(savedState.page) || 1, size: Number(savedState.size) || 25 };
  const activeFilters = adminPageFilters.get(key) || {};
  const accountLinkParams = new URLSearchParams(window.location.search);
  if (key === 'users' && accountLinkParams.get('manage') && accountLinkParams.get('q')) {
    for (const name of Object.keys(activeFilters)) delete activeFilters[name];
    activeFilters.q = accountLinkParams.get('q').slice(0, 255); pageState.page = 1;
    const accountUrl = new URL(window.location.href); accountUrl.searchParams.delete('q'); history.replaceState(history.state, '', accountUrl);
  }
  adminPageFilters.set(key, activeFilters);
  const requestedRemarks = key === 'entries' ? new URLSearchParams(window.location.search).get('remarks') : null;
  if (requestedRemarks === 'with' || requestedRemarks === 'without') activeFilters.remarks = requestedRemarks;
  const persistState = () => {
    try { sessionStorage.setItem(stateKey, JSON.stringify({ page: pageState.page, size: pageState.size })); } catch { /* Storage may be disabled. */ }
  };
  // Remove previously saved staff searches; only pagination belongs in storage.
  persistState();
  // A live redraw must not stack filters or click handlers from the previous
  // pass. It only runs while no form or dialog is being edited.
  const existingAction = document.getElementById('sectionAction');
  if (existingAction?.parentNode) existingAction.parentNode.replaceChild(existingAction.cloneNode(true), existingAction);
  const existingSearch = document.getElementById('sectionSearch');
  if (existingSearch?.parentNode) existingSearch.parentNode.replaceChild(existingSearch.cloneNode(true), existingSearch);

  document.getElementById('queuedClockReviewLink')?.remove();
  if (key === 'entries' && AppState.currentUser?.QueuedClockReviewsEnabled) {
    const link = document.createElement('a');
    link.id = 'queuedClockReviewLink';
    link.className = 'btn btn-outline';
    link.href = '/queued-clock-reviews';
    link.innerHTML = icon('timer') + 'Clock sync review';
    const toolbar=document.querySelector('.time-entry-toolbar');if(toolbar)toolbar.prepend(link);else document.getElementById('sectionAction')?.after(link);
  }
  const view = { ...config, records: [], stats: [], total: 0 };
  try { await applyLiveData(key, view, serverPaged ? pageState : null, activeFilters); } catch (error) { showToast(error.message || 'Could not load live data.', 'error'); if (key === 'entries') { view.loadError = true; view.stats = [['—','Worked · this page'],['—','Open entries · company'],['—','Matching entries']]; } if (key === 'inquiries') { document.getElementById('sectionTableBody').innerHTML = emptyTable('Could not load inquiries', 'Please refresh to try again.', view.columns.length); return; } }
  if (key === 'entries' && !view.loadError && view.total > 0 && !view.records.length && pageState.page > 1) {
    pageState.page = Math.max(1, Math.ceil(view.total / pageState.size)); persistState();
    try { await applyLiveData(key, view, pageState, activeFilters); } catch (error) { view.loadError = true; showToast(error.message || 'Could not load time entries.', 'error'); }
  }
  document.title = view.title + ' · ACE Outsource Solutions';
  window.ACEPrepareAdminSection();
  if(key!=='entries')document.querySelectorAll('.admin-user-filters').forEach(node => node.remove());
  const actionButton = document.getElementById('sectionAction');
  if (key === 'entries') {
    const deletedButton = document.getElementById('deletedTimeEntriesButton') || document.createElement('button');
    deletedButton.id = 'deletedTimeEntriesButton';
    deletedButton.className = 'btn btn-outline';
    deletedButton.type = 'button';
    deletedButton.innerHTML = icon('trash') + 'Deleted entries';
    let toolbar = actionButton.closest('.time-entry-toolbar');
    if (!toolbar) {
      toolbar = document.createElement('div');
      toolbar.className = 'time-entry-toolbar';
      toolbar.setAttribute('role', 'group');
      toolbar.setAttribute('aria-label', 'Time entry actions');
      actionButton.before(toolbar);
    }
    const reviewLink = document.getElementById('queuedClockReviewLink');
    toolbar.append(...(reviewLink ? [reviewLink] : []), deletedButton, actionButton);
    deletedButton.onclick = () => openDeletedTimeEntriesModal(deletedButton);
  }
  renderSectionMetrics(view.stats);
  if (key === 'entries') renderActiveEntriesPanel(view.activeRecords || [], view.activeTotal, view.loadError);
  const tableTitle = document.getElementById('sectionTableTitle'); tableTitle.textContent = key === 'entries' ? 'Shift history' : view.title;
  document.getElementById('sectionTableHead').innerHTML = '<tr>' + view.columns.map(column => '<th>' + esc(column) + '</th>').join('') + '</tr>';
  const body = document.getElementById('sectionTableBody');
  let visibleRecords = [];
  let loadPage = null;
  let pager = document.getElementById('sectionPagination');
  if (!pager) { pager = document.createElement('div'); pager.id = 'sectionPagination'; pager.className = 'admin-pagination'; body.closest('.table-responsive').insertAdjacentElement('afterend', pager); }
  const draw = records => {
    visibleRecords = records;
    const totalRecords = serverPaged ? view.total : records.length;
    const pages = Math.max(1, Math.ceil(totalRecords / pageState.size));
    pageState.page = Math.min(pageState.page, pages);
    const start = serverPaged ? (pageState.page - 1) * pageState.size : (pageState.page - 1) * pageState.size;
    const pageRecords = serverPaged ? records : records.slice(start, start + pageState.size);
    const emptyCopy = view.loadError ? ['Time entries could not be loaded', 'Use Refresh to try again.'] : key === 'entries' && (activeFilters.q||activeFilters.status||activeFilters.employee||activeFilters.project||activeFilters.remarks) ? ['No matching shifts', 'Try another search or clear the filters.'] : {
      inquiries: ['No inquiries yet', 'Questions sent from ACE Help will appear here.'],
      users: ['No people yet', 'Invite your first employee or administrator to get started.'],
      invitations: ['No invitations yet', 'Invite someone when you are ready to add them to the workspace.'],
      departments: ['No departments yet', 'Create a department to organize your team.'],
      projects: ['No projects yet', 'Create a project before assigning work to it.'],
      entries: ['No time entries yet', 'Employee clock-ins will appear here for review.'],
      audit: ['No activity yet', 'Important workspace actions will appear here.']
    }[key] || ['Nothing here yet', 'New records will appear here.'];
    body.innerHTML = records.length ? pageRecords.map((record, rowIndex) => key === 'entries' ? renderAttendanceLedgerRow(record, rowIndex) : '<tr class="' + (key === 'entries' || key === 'users' ? 'admin-collapsible-row' : '') + '">' + record.cells.map((cell, index) => { const isEmployeeName = (key === 'users' && index === 0 && record.cells[2] === 'Employee') || (key === 'entries' && index === 0 && record.userRole === 'USER'); const nameCell = isEmployeeName ? '<a class="admin-employee-profile-link" href="employee-profile.html?user=' + encodeURIComponent(key === 'users' ? record.id : record.userId) + '">' + esc(cell) + '</a>' : '<strong>' + esc(cell) + '</strong>'; return '<td' + (key === 'entries' && index === 6 ? ' class="admin-entry-remarks"' : '') + '>' + (index === record.cells.length - 1 ? action(cell, rowIndex, key, record) : key === 'entries' && index === 6 ? (record.remarks?.length ? record.remarks.map(remark => '<article class="admin-entry-remark"><strong>' + esc(remark.admin) + '</strong><span>' + esc(remark.text) + '</span><small class="admin-remark-read-status ' + (remark.seenAt ? 'is-seen' : 'is-unseen') + '">' + icon(remark.seenAt ? 'check' : 'circle-alert') + (remark.seenAt ? 'Seen ' + time(remark.seenAt) : 'Not seen yet') + '</small></article>').join('') : '—') : key === 'users' && index === 0 ? '<span class="admin-user-identity"><span class="admin-user-avatar">' + (record.avatarUrl ? '<img src="' + esc(record.avatarUrl) + '" alt="">' : esc(String(cell).trim().slice(0, 1).toUpperCase())) + '</span>' + nameCell + '</span>' : key === 'entries' && index === 0 ? nameCell + (record.syncedLate ? '<small class="clock-sync-late-label">Confirmed · Synced late</small>' : '') : status(cell)) + (key === 'entries' && index === 1 ? (window.ACEActivitySummary?.(record.activities) || '')+(window.ACEPlanningSummary?.({Planning:record.planning}) || '') : '') + '</td>'; }).join('') + '</tr>').join('') : emptyTable(emptyCopy[0], emptyCopy[1], view.columns.length);
    body.querySelectorAll('[data-attendance-photo]').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));
    const pageList = [...new Set([1, pageState.page - 1, pageState.page, pageState.page + 1, pages].filter(page => page >= 1 && page <= pages))];
    pager.innerHTML = totalRecords > pageState.size ? '<span>Showing ' + (start + 1) + '–' + Math.min(start + pageState.size, totalRecords) + ' of ' + totalRecords + '</span><div class="pagination"><label class="sr-only" for="sectionPageSize">Rows per page</label><select class="form-select" id="sectionPageSize"><option value="25"' + (pageState.size === 25 ? ' selected' : '') + '>25</option><option value="50"' + (pageState.size === 50 ? ' selected' : '') + '>50</option><option value="100"' + (pageState.size === 100 ? ' selected' : '') + '>100</option></select><button type="button" data-section-page="' + (pageState.page - 1) + '" ' + (pageState.page === 1 ? 'disabled' : '') + ' aria-label="Previous page">‹</button>' + pageList.map(page => '<button type="button" data-section-page="' + page + '" class="' + (page === pageState.page ? 'active' : '') + '" aria-current="' + (page === pageState.page ? 'page' : 'false') + '">' + page + '</button>').join('') + '<button type="button" data-section-page="' + (pageState.page + 1) + '" ' + (pageState.page === pages ? 'disabled' : '') + ' aria-label="Next page">›</button></div>' : '';
    pager.querySelectorAll('[data-section-page]').forEach(button => button.addEventListener('click', () => { pageState.page = Number(button.dataset.sectionPage); persistState(); serverPaged ? loadPage?.() : draw(visibleRecords); }));
    pager.querySelector('#sectionPageSize')?.addEventListener('change', event => { pageState.size = Number(event.target.value); pageState.page = 1; persistState(); serverPaged ? loadPage?.() : draw(visibleRecords); });
    const actionMenuFor = set => set._actionMenu || set.querySelector('.admin-entry-action-menu,.admin-user-action-menu');
    const closeActionMenu = set => {
      const menu = actionMenuFor(set);
      set.classList.remove('is-open');
      set.querySelector('.admin-entry-actions-toggle,.admin-user-actions-toggle')?.setAttribute('aria-expanded', 'false');
      if (!menu) return;
      menu.hidden = true;
      menu.classList.remove('admin-action-menu-popover');
      menu.removeAttribute('style');
      set.append(menu);
      delete set._actionMenu;
    };
    const openActionMenu = (set, button) => {
      const menu = actionMenuFor(set);
      if (!menu) return;
      set._actionMenu = menu;
      menu.hidden = false;
      menu.classList.add('admin-action-menu-popover');
      document.body.append(menu);
      const buttonRect = button.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const left = Math.max(10, Math.min(buttonRect.right - menuRect.width, window.innerWidth - menuRect.width - 10));
      const below = buttonRect.bottom + 7;
      const top = below + menuRect.height <= window.innerHeight - 10 ? below : Math.max(10, buttonRect.top - menuRect.height - 7);
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      set.classList.add('is-open');
      button.setAttribute('aria-expanded', 'true');
    };
    const menuItems = menu => menu ? [...menu.querySelectorAll('button:not([disabled])')] : [];
    const moveMenuFocus = (menu, current, direction) => {
      const items = menuItems(menu); if (!items.length) return;
      const index = Math.max(0, items.indexOf(current));
      items[(index + direction + items.length) % items.length].focus();
    };
    const bindMenuKeyboard = (button, set) => {
      const menu = actionMenuFor(set); if (!menu) return;
      button.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (!set.classList.contains('is-open')) openActionMenu(set, button);
          const items = menuItems(menu); (event.key === 'ArrowDown' ? items[0] : items[items.length - 1])?.focus();
        } else if (event.key === 'Escape' && set.classList.contains('is-open')) {
          event.preventDefault(); closeActionMenu(set); button.focus();
        }
      });
      menu.addEventListener('keydown', event => {
        const item = event.target.closest('button');
        if (event.key === 'Escape') { event.preventDefault(); closeActionMenu(set); button.focus(); }
        else if (event.key === 'ArrowDown' && item) { event.preventDefault(); moveMenuFocus(menu, item, 1); }
        else if (event.key === 'ArrowUp' && item) { event.preventDefault(); moveMenuFocus(menu, item, -1); }
        else if (event.key === 'Home') { event.preventDefault(); menuItems(menu)[0]?.focus(); }
        else if (event.key === 'End') { event.preventDefault(); const items = menuItems(menu); items[items.length - 1]?.focus(); }
      });
    };
    const closeEntryActionMenus = except => body.querySelectorAll('.admin-entry-action-set.is-open').forEach(item => { if (item !== except) closeActionMenu(item); });
    body.querySelectorAll('.admin-entry-actions-toggle').forEach(button => button.addEventListener('click', event => {
      event.stopPropagation(); const set = button.closest('.admin-entry-action-set'); const open = !set.classList.contains('is-open'); closeEntryActionMenus(set); body.querySelectorAll('.admin-user-action-set.is-open').forEach(closeActionMenu); if (open) openActionMenu(set, button); else closeActionMenu(set);
    }));
    body.querySelectorAll('.admin-entry-actions-toggle').forEach(button => bindMenuKeyboard(button, button.closest('.admin-entry-action-set')));
    const closeUserActionMenus = except => body.querySelectorAll('.admin-user-action-set.is-open').forEach(item => { if (item !== except) closeActionMenu(item); });
    body.querySelectorAll('.admin-user-actions-toggle').forEach(button => button.addEventListener('click', event => {
      event.stopPropagation(); const set = button.closest('.admin-user-action-set'); const open = !set.classList.contains('is-open'); closeUserActionMenus(set); body.querySelectorAll('.admin-entry-action-set.is-open').forEach(closeActionMenu); if (open) openActionMenu(set, button); else closeActionMenu(set);
    }));
    body.querySelectorAll('.admin-user-actions-toggle').forEach(button => bindMenuKeyboard(button, button.closest('.admin-user-action-set')));
    if (!document.body.dataset.entryActionMenuCloseBound) {
      document.body.dataset.entryActionMenuCloseBound = 'true';
      document.addEventListener('click', event => { if (!event.target.closest('.admin-entry-action-set,.admin-user-action-set,.admin-action-menu-popover')) document.querySelectorAll('.admin-entry-action-set.is-open,.admin-user-action-set.is-open').forEach(closeActionMenu); });
      window.addEventListener('resize', () => document.querySelectorAll('.admin-entry-action-set.is-open,.admin-user-action-set.is-open').forEach(closeActionMenu));
      window.addEventListener('scroll', () => document.querySelectorAll('.admin-entry-action-set.is-open,.admin-user-action-set.is-open').forEach(closeActionMenu), true);
    }
    const dismissActionMenu = button => {
      const set = button.closest('.admin-entry-action-set,.admin-user-action-set') || [...body.querySelectorAll('.admin-entry-action-set,.admin-user-action-set')].find(item => item._actionMenu?.contains(button));
      if (set) closeActionMenu(set);
    };
    body.querySelectorAll('.admin-row-action').forEach(button => button.addEventListener('click', () => { dismissActionMenu(button); modal(view, false, pageRecords[Number(button.dataset.row)]); }));
    body.querySelectorAll('.admin-entry-remarks-open').forEach(button => button.addEventListener('click', () => { dismissActionMenu(button); openEntryFeedback(pageRecords[Number(button.dataset.row)]); }));
    body.querySelectorAll('.admin-entry-details-open').forEach(button => button.addEventListener('click', () => {
      dismissActionMenu(button);
      const record = pageRecords[Number(button.dataset.row)]; if (!record) return;
      openAdminDetailsDrawer({ eyebrow: 'Time entry', title: record.cells[0], trigger: button, href: 'time-entry-details.html?entry=' + encodeURIComponent(record.id), fields: [...(record.planning?[['Planned shift',window.ACEPlanningText?.({Planning:record.planning})||'']]:[]), ...(window.ACEActivityText?.({ Activities: record.activities }) ? [['Activities', window.ACEActivityText({ Activities: record.activities })]] : []), ['Project', record.cells[1]], ['Clocked in', record.clockInAt ? time(record.clockInAt) : record.cells[2]], ['Clocked out', record.clockOutAt ? time(record.clockOutAt) : record.cells[3]], ['Worked', record.cells[4]], ['Overtime', record.cells[5]], ['Remarks', record.cells[6]]] });
    }));
    body.querySelectorAll('.admin-project-details-open').forEach(button => button.addEventListener('click', async () => {
      dismissActionMenu(button);
      const record = pageRecords[Number(button.dataset.row)]; if (!record) return;
      let assignedEmployees = [];
      let employeeListNote = '';
      try {
        const [assignments, users] = await Promise.all([liveRequest('/v1/user-projects'), liveRequest('/v1/users')]);
        const assignedIds = new Set(assignments
          .filter(assignment => String(assignment.project_id) === String(record.id))
          .map(assignment => String(assignment.user_id)));
        assignedEmployees = users
          .filter(user => assignedIds.has(String(user.id)))
          .map(user => user.full_name || user.email)
          .filter(Boolean);
      } catch (error) {
        employeeListNote = 'Could not load assigned employees.';
        showToast(error.message || employeeListNote, 'warning');
      }
      openAdminDetailsDrawer({ eyebrow: 'Project', title: record.cells[0], trigger: button, fields: [['Description', record.cells[1]], ['Created', record.cells[2]], ['Status', record.cells[3]], ['Project ID', record.id]], employeeNames: assignedEmployees, employeeListNote });
    }));
    body.querySelectorAll('.admin-audit-details-open').forEach(button => button.addEventListener('click', () => {
      dismissActionMenu(button);
      const record = pageRecords[Number(button.dataset.row)]; if (!record) return;
      openAdminDetailsDrawer({ eyebrow: 'Audit event', title: record.cells[2], trigger: button, auditEvent: record.auditEvent, fields: [['When', record.cells[0]], ['Actor', record.cells[1]], ['Entity', record.cells[3]], ['Description', record.cells[4]], ['Record', record.cells[5]]] });
    }));
    body.querySelectorAll('.admin-edit-entry-time').forEach(button => button.addEventListener('click', () => { dismissActionMenu(button); editEntryTime(pageRecords[Number(button.dataset.row)]); }));
    body.querySelectorAll('.admin-approve-overtime').forEach(button => button.addEventListener('click', async () => { dismissActionMenu(button); const record = pageRecords[Number(button.dataset.row)]; if (!record || !await window.ACEUI.confirm({ title: 'Approve overtime?', message: 'Only time after the scheduled end will be approved as overtime.', confirmLabel: 'Approve overtime' })) return; try { const entry = await liveRequest('/v1/time-entries/' + record.id + '/overtime/approve', { method: 'POST' }); record.overtimeApprovedSeconds = entry.overtime_approved_seconds || 0; showToast('Overtime approved.', 'success'); renderAdminSection(); } catch (error) { showToast(error.message || 'Could not approve overtime.', 'error'); } }));
    body.querySelectorAll('.admin-view-employee').forEach(button => button.addEventListener('click', () => {
      dismissActionMenu(button);
      const record = pageRecords[Number(button.dataset.row)];
      if (!record) return;
      openAdminDetailsDrawer({ eyebrow: 'Employee', title: record.cells[0], trigger: button, avatarUrl: record.avatarUrl, href: 'employee-profile.html?user=' + encodeURIComponent(record.id), fields: [['Email', record.cells[1]], ['Role', record.cells[2]], ['Projects', record.cells[3]], ['Department', record.cells[4]], ['Account status', record.cells[5]]] });
    }));
    body.querySelectorAll('.admin-delete-entry').forEach(button => button.addEventListener('click', async () => {
      dismissActionMenu(button);
      const record = pageRecords[Number(button.dataset.row)];
      if (!record || !await window.ACEUI.confirm({ title: 'Move time entry to Deleted?', message: 'You can restore it later from Deleted time entries.', confirmLabel: 'Move to Deleted', danger: true })) return;
      try {
        await liveRequest('/v1/time-entries/' + record.id, { method: 'DELETE' });
        showToast('Time entry moved to Deleted time entries.', 'success');
        window.setTimeout(() => window.location.reload(), 350);
      } catch (error) {
        showToast(error.message || 'Could not delete this time entry.', 'error');
      }
    }));
    body.querySelectorAll('.admin-delete-section').forEach(button => button.addEventListener('click', async () => {
      dismissActionMenu(button);
      const record = pageRecords[Number(button.dataset.row)];
      if (!record || !await window.ACEUI.confirm({ title: `Delete ${key.slice(0, -1)}?`, message: `Delete ${record.cells[0]}? This cannot be undone.`, confirmLabel: 'Delete', danger: true })) return;
      try { await liveRequest('/v1/' + key + '/' + record.id, { method: 'DELETE' }); closeModal('adminActionModal'); showToast(`${key.slice(0, -1)} deleted.`, 'success'); window.setTimeout(() => window.location.reload(), 350); }
      catch (error) { showToast(error.message || `Could not delete ${key.slice(0, -1)}.`, 'error'); }
    }));
    body.querySelectorAll('.admin-mobile-details-toggle').forEach(button => button.addEventListener('click', () => {
      const row = button.closest('.admin-collapsible-row');
      const expanded = row?.classList.toggle('is-expanded');
      button.setAttribute('aria-expanded', String(expanded));
      button.textContent = expanded ? 'Hide details' : 'Details';
    }));
  };
  const quickAction = sessionStorage.getItem('ace_workspace_quick_action');
  const correctionFlow = key === 'entries' && quickAction === 'correct-missing-clock-out';
  const initialRecords = correctionFlow ? view.records.filter(record => !record.clockOutAt) : view.records;
  draw(initialRecords);
  const manageUserId = key === 'users' ? new URLSearchParams(window.location.search).get('manage') : null;
  if (manageUserId) {
    const target = view.records.find(record => String(record.id) === String(manageUserId));
    if (target) requestAnimationFrame(() => modal(view, false, target));
  }
  if (key === 'users' && new URLSearchParams(window.location.search).get('invite') === 'CLIENT') {
    const url = new URL(window.location.href); url.searchParams.delete('invite'); history.replaceState(history.state, '', url);
    requestAnimationFrame(() => { modal(view, true); const role = document.getElementById('adminField1'); if (role) { role.value = 'CLIENT'; role.dispatchEvent(new Event('change', { bubbles: true })); } });
  }
  const search = document.getElementById('sectionSearch'); const count = document.getElementById('sectionResultCount') || document.createElement('span');
  count.id = 'sectionResultCount'; count.className = 'result-count'; tableTitle.append(' ', count);
  const setCount = records => { const total = serverPaged ? view.total : records.length; count.textContent = total + ' record' + (total === 1 ? '' : 's'); }; setCount(initialRecords);
  let departmentFilter = null; let roleFilter = null; let employeeFilter = null; let projectFilter = null; let remarksFilter = null;
  if (key === 'users') {
    const [departments, projects] = serverPaged ? await Promise.all([liveRequest('/v1/departments'), liveRequest('/v1/projects')]) : [[...new Set(view.records.map(record => record.cells[4]))].sort((a, b) => a.localeCompare(b)), []];
    const filters = document.createElement('div'); filters.className = 'admin-user-filters';
    filters.innerHTML = '<label>Department<select class="form-select" id="userDepartmentFilter"><option value="">All departments</option>' + departments.map(department => '<option value="' + esc(serverPaged ? department.id : department) + '">' + esc(serverPaged ? department.name : department) + '</option>').join('') + '</select></label><label>Account type<select class="form-select" id="userRoleFilter"><option value="">All accounts</option><option value="Employee">Employees</option><option value="Admin">Administrators</option><option value="Client">Clients</option></select></label><label>Projects<select class="form-select" id="userProjectFilter"><option value="">All projects</option><option value="__UNASSIGNED__">Unassigned employees</option>' + projects.filter(project => project.is_active).map(project => '<option value="' + esc(project.id) + '">' + esc(project.name) + '</option>').join('') + '</select></label>';
    search.insertAdjacentElement('beforebegin', filters);
    departmentFilter = filters.querySelector('#userDepartmentFilter'); roleFilter = filters.querySelector('#userRoleFilter'); projectFilter = filters.querySelector('#userProjectFilter');
    departmentFilter.value = activeFilters.departmentId || ''; roleFilter.value = activeFilters.role === 'CLIENT' ? 'Client' : activeFilters.role === 'ADMIN' ? 'Admin' : activeFilters.role === 'USER' ? 'Employee' : '';
    projectFilter.value = activeFilters.projectId || '';
  }
  let syncEntryControls = () => {};
  if (key === 'entries') {
    const employees = [...new Set([...(AppState.users||[]).map(user=>user.FullName).filter(Boolean),...view.records.map(record=>record.cells[0]),activeFilters.employee].filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    const projects = [...new Set([...(AppState.projects||[]).map(project=>project.ProjectName),...view.records.map(record=>record.cells[1]),activeFilters.project].filter(name=>name&&name!=='—'))].sort((a,b)=>a.localeCompare(b));
    const filters = document.querySelector('.admin-entry-filters') || document.createElement('div'); filters.className = 'admin-user-filters admin-entry-filters';
    if(!filters.querySelector('#entryEmployeeFilter')){
    filters.innerHTML = '<label>Employee<select class="form-select" id="entryEmployeeFilter"><option value="">All employees</option>'+employees.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('')+'</select></label><label>Project<select class="form-select" id="entryProjectFilter"><option value="">All projects</option>'+projects.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('')+'</select></label><label>Feedback<select class="form-select" id="entryRemarksFilter"><option value="">All entries</option><option value="with">With remarks</option><option value="without">No remarks</option></select></label>';
    }else{
      filters.querySelector('#entryEmployeeFilter').innerHTML='<option value="">All employees</option>'+employees.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('');
      filters.querySelector('#entryProjectFilter').innerHTML='<option value="">All projects</option>'+projects.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('');
    }
    const host=document.querySelector('.attendance-filter-bar'),clear=document.getElementById('clearEntryFilters'),anchor=clear?.closest('.ace-disabled-action')||clear;if(host)host.insertBefore(filters,anchor?.parentNode===host?anchor:null);else search.insertAdjacentElement('beforebegin',filters);
    employeeFilter=filters.querySelector('#entryEmployeeFilter');projectFilter=filters.querySelector('#entryProjectFilter');remarksFilter=filters.querySelector('#entryRemarksFilter');
    employeeFilter.value=activeFilters.employee||'';projectFilter.value=activeFilters.project||'';remarksFilter.value=activeFilters.remarks||'';
    syncEntryControls=()=>{document.querySelectorAll('.attendance-status-tabs [data-entry-status]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.entryStatus===(activeFilters.status||''))));const clear=document.getElementById('clearEntryFilters');if(clear){clear.disabled=!activeFilters.q&&!activeFilters.status&&!activeFilters.employee&&!activeFilters.project&&!activeFilters.remarks;clear.dataset.disabledReason='No filters are applied.';}};
  }
  let loadVersion = 0;
  loadPage = async () => {
    const current = ++loadVersion; const table = body.closest('.table-container'); table?.classList.add('is-data-refreshing'); table?.setAttribute('aria-busy', 'true');
    try {
      const nextView = { ...view }; await applyLiveData(key, nextView, { ...pageState }, { ...activeFilters });
      if (current !== loadVersion || !body.isConnected) return;
      if (key === 'entries' && nextView.total > 0 && !nextView.records.length && pageState.page > Math.ceil(nextView.total / pageState.size)) { pageState.page = Math.max(1, Math.ceil(nextView.total / pageState.size)); persistState(); return loadPage(); }
      nextView.loadError = false; Object.assign(view, nextView);
      renderSectionMetrics(view.stats); if (key === 'entries') renderActiveEntriesPanel(view.activeRecords || [], view.activeTotal, view.loadError); draw(view.records); setCount(view.records);
    } catch (error) { showToast(error.message || 'Could not load this page.', 'error'); }
    finally { if(current===loadVersion){table?.classList.remove('is-data-refreshing'); table?.removeAttribute('aria-busy');} }
  };
  const applyFilters = () => {
    if (serverPaged) {
      activeFilters.q = search.value.trim();
      activeFilters.role = roleFilter?.value === 'Client' ? 'CLIENT' : roleFilter?.value === 'Admin' ? 'ADMIN' : roleFilter?.value === 'Employee' ? 'USER' : '';
      activeFilters.departmentId = departmentFilter?.value || '';
      activeFilters.projectId = key === 'users' ? (projectFilter?.value || '') : '';
      activeFilters.employee = employeeFilter?.value.trim() || '';
      activeFilters.project = projectFilter?.value.trim() || '';
      activeFilters.remarks = remarksFilter?.value || '';
      pageState.page = 1; persistState(); syncEntryControls(); void loadPage(); return;
    }
    const term = search.value.trim().toLowerCase();
    const employeeTerm = employeeFilter?.value.trim().toLowerCase() || '';
    const projectTerm = projectFilter?.value.trim().toLowerCase() || '';
    const records = view.records.filter(record => (!term || record.cells.join(' ').toLowerCase().includes(term)) && (!departmentFilter?.value || record.cells[4] === departmentFilter.value) && (!roleFilter?.value || record.cells[2] === roleFilter.value) && (!employeeTerm || record.cells[0].toLowerCase().includes(employeeTerm)) && (!projectTerm || record.cells[1].toLowerCase().includes(projectTerm)) && (!remarksFilter?.value || (remarksFilter.value === 'with' ? Boolean(record.remarks?.length) : !record.remarks?.length)));
    pageState.page = 1; persistState(); draw(records); setCount(records);
  };
  actionButton.addEventListener('click', () => /export/i.test(view.action) ? openTimeEntryExport(view.records) : modal(view, true));
  const expectedQuickAction = key === 'users' || key === 'invitations' ? 'invite-user' : key === 'projects' ? 'add-project' : '';
  if (correctionFlow) {
    sessionStorage.removeItem('ace_workspace_quick_action');
    requestAnimationFrame(() => {
      showToast(initialRecords.length
        ? `Showing ${initialRecords.length} active time entr${initialRecords.length === 1 ? 'y' : 'ies'}. Select Correct time after confirming the employee's actual clock-out time.`
        : 'There are no active time entries needing a clock-out correction.', initialRecords.length ? 'info' : 'success');
      document.getElementById('sectionTableTitle')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  if (quickAction && quickAction === expectedQuickAction) {
    sessionStorage.removeItem('ace_workspace_quick_action');
    requestAnimationFrame(() => actionButton.click());
  }
  search.value = activeFilters.q || '';
  let filterTimer = null;
  search.addEventListener('input', () => { window.clearTimeout(filterTimer); filterTimer = window.setTimeout(applyFilters, 220); });
  departmentFilter?.addEventListener('change', applyFilters); roleFilter?.addEventListener('change', applyFilters); employeeFilter?.addEventListener(employeeFilter.tagName === 'SELECT' ? 'change' : 'input', applyFilters); projectFilter?.addEventListener(projectFilter.tagName === 'SELECT' ? 'change' : 'input', applyFilters); remarksFilter?.addEventListener('change', applyFilters);
  if (key === 'entries') {
    syncEntryControls();document.querySelectorAll('.attendance-status-tabs [data-entry-status]').forEach(button=>button.onclick=()=>{clearTimeout(filterTimer);activeFilters.status=button.dataset.entryStatus;applyFilters();});
    if(document.getElementById('clearEntryFilters'))document.getElementById('clearEntryFilters').onclick=()=>{clearTimeout(filterTimer);search.value='';employeeFilter.value='';projectFilter.value='';remarksFilter.value='';activeFilters.status='';[employeeFilter,projectFilter,remarksFilter].forEach(select=>select._aceSelectRefresh?.());applyFilters();};
    if(document.getElementById('refreshTimeEntries'))document.getElementById('refreshTimeEntries').onclick=()=>{clearTimeout(filterTimer);activeFilters.q=search.value.trim();syncEntryControls();void loadPage();};
  }
}
// Also expose the renderer for the persistent dashboard shell. The normal
// document-ready path remains for a direct browser refresh.
window.renderAdminSection = renderAdminSection;
if (!window.adminSectionLiveRefreshBound) {
  window.adminSectionLiveRefreshBound = true;
  window.addEventListener('ace:live-data', event => {
    if (event.detail?.background) return;
    if (document.body.dataset.adminView && !document.querySelector('.modal.active, input:focus, textarea:focus, select:focus')) void renderAdminSection();
  });
}
window.addEventListener('ace:verified-profile-ready', () => {
  if (document.body.dataset.adminView === 'inquiries') void renderAdminSection();
});
document.addEventListener('DOMContentLoaded', renderAdminSection);
(() => {
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const request=(url,options)=>window.ACEAuth.request(url,options);
 const date=value=>value?new Date(value+'T00:00:00+08:00').toLocaleDateString('en-GB',{timeZone:'Asia/Manila',day:'2-digit',month:'short',year:'numeric'}):'No end date';
 let items=[],page=1,total=0,version=0;
 const notify=(text,type='success')=>window.showToast(text,type);
 async function load(){
  const current=++version,body=document.getElementById('sectionTableBody');if(!body)return;
  body.setAttribute('aria-busy','true');body.inert=true;
  if(!body.children.length)body.innerHTML=Array.from({length:4},()=>'<tr class="skeleton-table-row" aria-hidden="true">'+Array.from({length:6},()=>'<td><span class="skeleton data-loading-line"></span></td>').join('')+'</tr>').join('');
  const params=new URLSearchParams({page,pageSize:25});for(const [id,key]of [['sectionSearch','q'],['projectStatusFilter','status'],['projectTypeFilter','type']]){const value=document.getElementById(id).value;if(value)params.set(key,value);}
  try{
   const [result,counts]=await Promise.all([request('/v1/projects?'+params),request('/v1/projects/summary')]);if(current!==version)return;
   items=result.items;total=result.total;if(!items.length&&page>1&&total){page=1;return load();}
   const stats=new Map(counts.map(p=>[p.id,p]));
   document.getElementById('sectionStats').hidden=true;document.getElementById('sectionTableTitle').textContent='Projects & campaigns · '+Number(total);
   body.innerHTML=items.length?items.map((p,index)=>{const count=stats.get(p.id)||{},status=p.status||'ACTIVE',menu='project-actions-'+index,color=/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#357bb8';
    const action=(name,label,danger=false)=>'<button type="button" class="project-menu-action'+(danger?' is-danger':'')+'" data-project-action="'+name+'" data-index="'+index+'">'+label+'</button>';
    return '<tr><td data-label="Project / campaign"><div class="project-list-name"><span class="project-color" style="border-color:'+color+';color:'+color+'">'+icon(p.type==='CAMPAIGN'?'users':'folder')+'</span><div><button class="project-name-link" type="button" data-project-action="view" data-index="'+index+'">'+esc(p.name)+'</button><small>'+esc(p.description||p.client_name||'')+'</small></div></div></td><td data-label="Type"><span class="project-type-label">'+(p.type==='CAMPAIGN'?'Campaign':'Project')+'</span></td><td data-label="Dates"><div class="project-date-range"><span>'+esc(date(p.start_date))+'</span><small class="project-list-end">'+(p.end_date?'Until '+esc(date(p.end_date)):'Ongoing')+'</small></div></td><td data-label="People"><div class="project-people"><span><b>'+Number(count.employees||0)+'</b> employees</span><span><b>'+Number(count.clients||0)+'</b> managers</span><span class="project-working"><i aria-hidden="true"></i><b>'+Number(count.working_now||0)+'</b> working now</span></div></td><td data-label="Status"><span class="project-status project-status-'+esc(status.toLowerCase())+'"><i aria-hidden="true"></i>'+esc(status.toLowerCase())+'</span>'+(!p.is_available&&status==='ACTIVE'?'<small class="project-list-end">Outside dates</small>':'')+'</td><td data-label="Actions"><div class="project-row-actions"><button class="btn btn-sm btn-outline" type="button" data-project-action="edit" data-index="'+index+'">Edit</button><button class="project-more-button" type="button" popovertarget="'+menu+'" aria-label="More actions for '+esc(p.name)+'">'+icon('ellipsis')+'</button><div class="project-row-menu" id="'+menu+'" popover="auto" role="group" aria-label="Project actions">'+action('view','View details')+action('members','Manage employees')+action('managers','Managers')+action(status==='ACTIVE'?'pause':'activate',status==='ACTIVE'?'Pause project':'Activate project')+(status==='ARCHIVED'?'':action('archive','Archive project'))+action('delete','Delete project',true)+'</div></div></td></tr>';
   }).join(''):'<tr><td colspan="6"><div class="empty-state"><h3>No projects found</h3><p>Add a project or campaign, or change your filters.</p></div></td></tr>';
   document.getElementById('projectPage').textContent='Page '+page+' of '+Math.max(1,Math.ceil(total/25));document.getElementById('projectPrevious').disabled=page<=1;document.getElementById('projectNext').disabled=page*25>=total;
  }catch(error){if(current!==version)return;body.innerHTML='<tr><td colspan="6"><div class="empty-state"><h3>Projects unavailable</h3><p>'+esc(error.message||'Try refreshing the page.')+'</p></div></td></tr>';notify(error.message||'Could not load projects','error');}
  if(current===version){body.setAttribute('aria-busy','false');body.inert=false;}
 }
 function makeModal(title){document.getElementById('projectManagementModal')?.remove();const modal=document.createElement('div');modal.id='projectManagementModal';modal.className='modal';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','projectManagementTitle');modal.innerHTML='<div class="modal-content project-management-dialog"><header class="modal-header"><h2 class="modal-title" id="projectManagementTitle">'+esc(title)+'</h2><button type="button" class="modal-close" aria-label="Close">'+icon('x')+'</button></header><div class="modal-body" id="projectManagementContent"></div></div>';document.body.appendChild(modal);modal.querySelector('.modal-close').onclick=()=>closeModal(modal.id);modal.addEventListener('click',e=>{if(e.target===modal)closeModal(modal.id);});return modal;}
 async function edit(project){
  const modal=makeModal(project?'Edit '+project.name:'Add project or campaign'),content=modal.querySelector('#projectManagementContent');let departments=[];try{departments=await request('/v1/departments');}catch{}
  const field=(label,input)=>'<label class="form-group"><span class="form-label">'+label+'</span>'+input+'</label>';
  const option=(value,label,current)=>'<option value="'+value+'"'+(value===current?' selected':'')+'>'+label+'</option>';
  content.innerHTML='<form id="projectLifecycleForm"><div class="project-form-scroll"><p class="project-editor-intro">Set the details and availability for this project or campaign.</p><div class="project-form-grid">'+field('Name','<input class="form-input" name="name" maxlength="160" required value="'+esc(project?.name||'')+'">')+field('Type','<select class="form-select" name="type">'+option('PROJECT','Project',project?.type||'PROJECT')+option('CAMPAIGN','Campaign',project?.type)+'</select>')+field('Status','<select class="form-select" name="status">'+['ACTIVE','PAUSED','ARCHIVED'].map(value=>option(value,value[0]+value.slice(1).toLowerCase(),project?.status||'ACTIVE')).join('')+'</select>')+field('Identification color','<input class="form-input project-color-input" name="color" type="color" value="'+esc(project?.color||'#357bb8')+'">')+field('Start date','<input class="form-input" name="start_date" type="date" required value="'+esc(project?.start_date||new Date(Date.now()+8*3600000).toISOString().slice(0,10))+'">')+field('End date (optional)','<input class="form-input" name="end_date" type="date" value="'+esc(project?.end_date||'')+'">')+field('Client name (optional)','<input class="form-input" name="client_name" maxlength="160" value="'+esc(project?.client_name||'')+'">')+field('Department (optional)','<select class="form-select" name="department_id"><option value="">No department</option>'+departments.map(d=>option(d.id,esc(d.name),project?.department_id)).join('')+'</select>')+'</div>'+field('Description (optional)','<textarea class="form-textarea" name="description" maxlength="1000" rows="3">'+esc(project?.description||'')+'</textarea>')+'<p class="form-help">Paused and archived projects keep their history. Employees cannot start new shifts in them or outside the project dates.</p><p class="form-error" id="projectFormError" role="alert"></p></div><div class="form-actions"><button type="button" class="btn btn-outline" data-cancel>Cancel</button><button type="submit" class="btn btn-primary">'+(project?'Save changes':'Create')+'</button></div></form>';
  content.querySelector('[data-cancel]').onclick=()=>closeModal(modal.id);openModal(modal.id);
  content.querySelector('form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,data=Object.fromEntries(new FormData(form));data.end_date||=null;data.department_id||=null;if(data.end_date&&data.end_date<data.start_date){content.querySelector('#projectFormError').textContent='End date must be on or after start date.';return;}const submit=form.querySelector('[type=submit]');submit.disabled=true;try{await request('/v1/projects'+(project?'/'+project.id:''),{method:project?'PATCH':'POST',body:JSON.stringify(data)});closeModal(modal.id);notify(project?'Project updated.':'Project created.');await load();window.dispatchEvent(new CustomEvent('ace:projects-changed'));}catch(error){content.querySelector('#projectFormError').textContent=error.message;}finally{submit.disabled=false;}};
 }
async function manageManagers(project){
 const modal=makeModal('Access · '+project.name),content=modal.querySelector('#projectManagementContent');modal.classList.add('membership-manager');
 content.innerHTML='<form id="projectLifecycleForm"><div class="project-form-scroll"><div class="project-access-tabs"><button type="button" id="managerEmployeesTab">Employees</button><button type="button" class="is-active" aria-current="page">Managers</button></div><div class="membership-section-title">'+icon('users')+'<div><h3>Project managers</h3><p>Control who can view attendance and plan shifts for this project.</p></div></div><div id="managerList" class="project-manager-list" aria-live="polite">Loading managers…</div><section class="manager-add-section"><h3>Add manager</h3><p class="membership-section-caption">Choose an existing employee or client account. An employee cannot manage the same project they work in.</p><label class="form-group"><span class="form-label">Find an account</span><input type="search" id="managerSearch" class="form-input" placeholder="Name or email" autocomplete="off"></label><div id="managerOptions" class="membership-candidates manager-options"></div><div class="membership-pager"><button type="button" id="managerPrevious" class="btn btn-sm btn-outline">Previous</button><span id="managerPage"></span><button type="button" id="managerNext" class="btn btn-sm btn-outline">Next</button></div><label class="form-group manager-level-field"><span class="form-label">Access level</span><select id="managerLevel" class="form-select"><option value="VIEW">View only</option><option value="VIEW_PLAN">View &amp; plan</option></select></label><p class="manager-access-note">Both levels can view attendance and exports. View &amp; plan also grants permission for the shift-planning tools coming in Part 5.</p></section><p id="managerError" class="form-error" role="alert"></p></div><div class="form-actions"><button type="button" id="managerClose" class="btn btn-outline">Close</button><button type="submit" id="managerAdd" class="btn btn-primary" disabled>Add manager</button></div></form>';
 const find=id=>content.querySelector('#'+id);let selected=null,optionPage=1,version=0,managers=[],busy=false;
 const refresh=async()=>{try{managers=await request('/v1/projects/'+project.id+'/managers');find('managerList').innerHTML=managers.length?managers.map(m=>'<article class="project-manager-row" data-manager="'+esc(m.user_id)+'"><div class="project-manager-person"><span class="membership-avatar" aria-hidden="true">'+esc((m.profiles?.full_name||'?').split(/\s+/).map(n=>n[0]).slice(0,2).join(''))+'</span><div><strong>'+esc(m.profiles?.full_name||'Account')+'</strong><small>'+esc(m.profiles?.email||'')+(m.profiles?.status!=='ACTIVE'?' · Inactive':'')+'</small></div></div><div class="project-manager-actions"><label><select aria-label="Access for '+esc(m.profiles?.full_name||'manager')+'" class="form-select" data-manager-level="'+esc(m.user_id)+'"><option value="VIEW"'+(m.access_level==='VIEW'?' selected':'')+'>View only</option><option value="VIEW_PLAN"'+(m.access_level==='VIEW_PLAN'?' selected':'')+'>View &amp; plan</option></select></label><button type="button" class="btn btn-sm btn-outline" data-remove-manager="'+esc(m.user_id)+'" aria-label="Remove '+esc(m.profiles?.full_name||'manager')+'">'+icon('trash')+'<span>Remove</span></button></div></article>').join(''):'<div class="manager-empty">'+icon('users')+'<strong>No managers yet</strong><p>Add an account below to share this project’s attendance.</p></div>';}catch(error){find('managerList').textContent='Managers unavailable.';find('managerError').textContent=error.message;}};
 const options=async()=>{const current=++version;try{const result=await request('/v1/projects/'+project.id+'/manager-options?'+new URLSearchParams({q:find('managerSearch').value,page:optionPage}));if(current!==version)return;find('managerOptions').innerHTML=result.items.length?result.items.map(u=>'<label><input type="radio" name="managerAccount" value="'+esc(u.id)+'"'+(selected===u.id?' checked':'')+'><span><strong>'+esc(u.full_name||u.email)+'</strong><small>'+esc(u.email)+' · '+(u.role==='CLIENT'?'Client':'Employee')+'</small></span></label>').join(''):'<p class="form-help">No active accounts match this search.</p>';find('managerPage').textContent='Page '+optionPage+' of '+Math.max(1,Math.ceil(result.total/25));find('managerPrevious').disabled=optionPage<=1;find('managerNext').disabled=optionPage*25>=result.total;find('managerNext').parentElement.hidden=result.total<=25;}catch(error){find('managerError').textContent=error.message;}};
 const save=async(userId,level)=>request('/v1/projects/'+project.id+'/managers/'+userId,{method:'PUT',body:JSON.stringify({accessLevel:level})});
 find('managerEmployeesTab').onclick=()=>manageEmployees(project);find('managerClose').onclick=()=>closeModal(modal.id);find('managerOptions').onchange=e=>{if(e.target.name==='managerAccount'){selected=e.target.value;const current=managers.find(m=>m.user_id===selected);if(current)find('managerLevel').value=current.access_level;find('managerLevel').dispatchEvent(new Event('change',{bubbles:true}));find('managerAdd').disabled=false;find('managerAdd').textContent=current?'Save access':'Add manager';}};
 let timer;find('managerSearch').oninput=()=>{selected=null;find('managerAdd').disabled=true;find('managerAdd').textContent='Add manager';clearTimeout(timer);timer=setTimeout(()=>{optionPage=1;void options();},200);};find('managerPrevious').onclick=()=>{selected=null;find('managerAdd').disabled=true;optionPage--;void options();};find('managerNext').onclick=()=>{selected=null;find('managerAdd').disabled=true;optionPage++;void options();};
 find('managerList').onchange=async e=>{const userId=e.target.dataset.managerLevel;if(!userId)return;const previous=managers.find(m=>m.user_id===userId)?.access_level;e.target.disabled=true;try{await save(userId,e.target.value);notify('Manager access updated.');await refresh();}catch(error){e.target.value=previous;find('managerError').textContent=error.message;await refresh();}finally{e.target.disabled=false;}};
 find('managerList').onclick=async e=>{const button=e.target.closest('[data-remove-manager]');if(!button)return;if(!await window.ACEUI.confirm({title:'Remove manager access?',message:'New requests will no longer include this project. Attendance records are kept.',confirmLabel:'Remove access',danger:true}))return;button.disabled=true;try{await request('/v1/projects/'+project.id+'/managers/'+button.dataset.removeManager,{method:'DELETE'});notify('Manager access removed.');await refresh();await load();}catch(error){find('managerError').textContent=error.message;button.disabled=false;}};
 find('projectLifecycleForm').onsubmit=async e=>{e.preventDefault();if(busy||!selected)return;busy=true;find('managerAdd').disabled=true;find('managerError').textContent='';try{await save(selected,find('managerLevel').value);notify('Manager access saved.');selected=null;await refresh();await options();await load();find('managerAdd').textContent='Add manager';}catch(error){find('managerError').textContent=error.message;}finally{busy=false;find('managerAdd').disabled=!selected;}};
 openModal(modal.id);await Promise.all([refresh(),options()]);
}

async function manageEmployees(project){
 const modal=makeModal('Employees · '+project.name),content=modal.querySelector('#projectManagementContent'),selected=new Map();let candidatePage=1,memberPage=1,history=false,candidates=[],csvValid=true,searchVersion=0;
 modal.classList.add('membership-manager');content.innerHTML='<form id="projectLifecycleForm"><div class="project-form-scroll"><div class="project-access-tabs"><button type="button" class="is-active" aria-current="page">Employees</button><button type="button" id="employeeManagersTab">Managers</button></div><div class="membership-section-title">'+icon('users')+'<div><h3>Assign employees</h3><p>Choose who works on this project and when they joined.</p></div></div><div class="membership-filters"><label class="form-group"><span class="form-label">Search employees</span><input id="memberSearch" class="form-input" type="search" placeholder="Name or email"></label><label class="form-group"><span class="form-label">Department</span><select id="memberDepartment" class="form-select"><option value="">All departments</option></select></label><label class="form-group"><span class="form-label">Join date</span><input id="memberJoin" type="date" class="form-input" required></label></div><div class="membership-selection-bar"><div class="membership-selection-summary"><strong id="memberSelected">0 selected</strong><button type="button" id="memberSelectPage" class="membership-text-button">Select this page</button></div><button type="button" class="btn btn-sm btn-outline" id="memberClear">'+icon('x')+'<span>Clear selection</span></button></div><div id="memberCandidates" class="membership-candidates"></div><div class="membership-pager"><button type="button" class="btn btn-sm btn-outline" id="candidatePrevious">Previous</button><span id="candidatePage"></span><button type="button" class="btn btn-sm btn-outline" id="candidateNext">Next</button></div><details class="membership-import"><summary>'+icon('file-text')+'<span><strong>Import employees</strong><small>Add multiple employees from a CSV</small></span>'+icon('chevron-down','ui-icon membership-import-chevron')+'</summary><div class="membership-import-body"><p>Use <code>email</code> or <code>employee_id</code>. Optional: <code>joined_on</code> (YYYY-MM-DD).</p><label class="membership-upload" for="membershipCsv">'+icon('file-text')+'<strong>Choose a CSV file</strong><span id="membershipFileName">Up to 200 employees · 50 KB</span></label><input type="file" id="membershipCsv" class="membership-file-input" accept=".csv,text/csv"><button type="button" class="membership-text-button" id="membershipTemplate">Download template</button><div id="membershipPreview" aria-live="polite"></div></div></details><div class="membership-history-heading"><div><h3>Memberships</h3><p class="membership-section-caption">Current assignments and previous membership dates.</p></div><div class="client-tabs"><button type="button" id="memberCurrent" class="is-active" aria-pressed="true">Current</button><button type="button" id="memberPast" aria-pressed="false">History</button></div></div><div id="membershipList"></div><div class="membership-pager"><button type="button" class="btn btn-sm btn-outline" id="memberPrevious">Previous</button><span id="memberPage"></span><button type="button" class="btn btn-sm btn-outline" id="memberNext">Next</button></div><p id="memberError" class="form-error" role="alert"></p></div><div class="form-actions"><button type="button" class="btn btn-outline" id="memberCancel">Close</button><button type="submit" class="btn btn-primary" id="memberApply" disabled>Assign selected</button></div></form>';
 const find=id=>content.querySelector('#'+id);find('employeeManagersTab').onclick=()=>manageManagers(project);find('memberJoin').value=new Date(Date.now()+8*3600000).toISOString().slice(0,10);find('memberJoin').max=find('memberJoin').value;window.ACECalendar?.mount(find('memberJoin'));
 const selection=()=>{find('memberSelected').textContent=selected.size+' selected';find('memberSelectPage').textContent=candidates.length&&candidates.every(u=>selected.has(u.id))?'Clear this page':'Select this page';find('memberApply').disabled=!selected.size||!csvValid||project.status==='ARCHIVED';};
 const drawCandidates=()=>{find('memberCandidates').innerHTML=candidates.length?candidates.map(user=>'<label><input type="checkbox" data-candidate="'+esc(user.id)+'"'+(selected.has(user.id)?' checked':'')+'><span class="membership-avatar" aria-hidden="true">'+esc((user.full_name||user.email||'?').split(/\s+/).map(n=>n[0]).slice(0,2).join('').toUpperCase())+'</span><span><strong>'+esc(user.full_name||user.email)+'</strong><small>'+esc(user.email)+'</small></span></label>').join(''):'<p class="form-help">No active employees match these filters.</p>';};
 const loadCandidates=async()=>{const version=++searchVersion;find('memberCandidates').textContent='Loading employees…';const params=new URLSearchParams({page:candidatePage,q:find('memberSearch').value,departmentId:find('memberDepartment').value});try{const result=await request('/v1/projects/'+project.id+'/employee-options?'+params);if(version!==searchVersion)return;candidates=result.items;drawCandidates();selection();find('candidatePage').textContent='Page '+candidatePage+' of '+Math.max(1,Math.ceil(result.total/25));find('candidatePrevious').disabled=candidatePage<=1;find('candidateNext').disabled=candidatePage*25>=result.total;find('candidateNext').parentElement.hidden=result.total<=25;}catch(error){find('memberCandidates').textContent='Employees unavailable.';find('memberError').textContent=error.message;}};
 const loadMembers=async()=>{find('membershipList').textContent='Loading memberships…';try{const result=await request('/v1/projects/'+project.id+'/memberships?'+new URLSearchParams({history,page:memberPage}));find('membershipList').innerHTML=result.items.length?'<table class="membership-table"><thead><tr><th>Employee</th><th>Joined</th><th>Left</th><th></th></tr></thead><tbody>'+result.items.map(m=>'<tr><td><strong>'+esc(m.profiles?.full_name||'Employee')+'</strong><small>'+esc(m.profiles?.email||'')+'</small></td><td>'+esc(new Date(m.joined_at).toLocaleDateString('en-GB',{timeZone:'Asia/Manila'}))+'</td><td>'+(m.left_at?esc(new Date(m.left_at).toLocaleDateString('en-GB',{timeZone:'Asia/Manila'})):'Current')+'</td><td>'+(!m.left_at?'<button type="button" class="btn btn-sm btn-outline" data-end-membership="'+esc(m.user_id)+'">Remove</button>':'')+'</td></tr>').join('')+'</tbody></table>':'<p class="form-help">'+(history?'No past memberships.':'No employees assigned yet.')+'</p>';find('memberPage').textContent='Page '+memberPage+' of '+Math.max(1,Math.ceil(result.total/25));find('memberPrevious').disabled=memberPage<=1;find('memberNext').disabled=memberPage*25>=result.total;find('memberNext').parentElement.hidden=result.total<=25;}catch(error){find('membershipList').textContent='Memberships unavailable.';find('memberError').textContent=error.message;}};
 find('memberSelectPage').onclick=()=>{const all=candidates.every(u=>selected.has(u.id));for(const u of candidates){if(all)selected.delete(u.id);else if(selected.size<200)selected.set(u.id,{employeeId:u.id});}drawCandidates();selection();};find('memberCandidates').onchange=e=>{const id=e.target.dataset.candidate;if(!id)return;if(e.target.checked){if(selected.size>=200){e.target.checked=false;notify('Select up to 200 employees at once.','warning');return;}selected.set(id,{employeeId:id});}else selected.delete(id);selection();};
 let timer;find('memberSearch').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{candidatePage=1;void loadCandidates();},200);};find('memberDepartment').onchange=()=>{candidatePage=1;void loadCandidates();};find('candidatePrevious').onclick=()=>{candidatePage--;void loadCandidates();};find('candidateNext').onclick=()=>{candidatePage++;void loadCandidates();};
 find('memberClear').onclick=()=>{selected.clear();csvValid=true;find('membershipCsv').value='';find('membershipFileName').textContent='Up to 200 employees · 50 KB';find('membershipPreview').replaceChildren();drawCandidates();selection();};find('memberCancel').onclick=()=>closeModal(modal.id);
 for(const [id,value]of [['memberCurrent',false],['memberPast',true]])find(id).onclick=()=>{history=value;memberPage=1;find('memberCurrent').setAttribute('aria-pressed',String(!history));find('memberPast').setAttribute('aria-pressed',String(history));find('memberCurrent').classList.toggle('is-active',!history);find('memberPast').classList.toggle('is-active',history);void loadMembers();};find('memberPrevious').onclick=()=>{memberPage--;void loadMembers();};find('memberNext').onclick=()=>{memberPage++;void loadMembers();};
 find('membershipList').onclick=async e=>{const button=e.target.closest('[data-end-membership]');if(!button)return;if(!await window.ACEUI.confirm({title:'End employee membership?',message:'The leave time will be recorded. Attendance and membership history remain available. Existing shifts can still clock out.',confirmLabel:'Remove employee'}))return;button.disabled=true;try{await request('/v1/projects/'+project.id+'/memberships',{method:'POST',body:JSON.stringify({remove:true,assignments:[{employeeId:button.dataset.endMembership}]})});notify('Membership ended. History preserved.');await loadMembers();await load();window.dispatchEvent(new CustomEvent('ace:projects-changed'));}catch(error){find('memberError').textContent=error.message;button.disabled=false;}};
 find('membershipCsv').onchange=async e=>{const file=e.target.files[0];if(!file)return;find('membershipFileName').textContent=file.name;csvValid=false;selection();find('membershipPreview').textContent='Checking CSV…';try{if(file.size>50000)throw Error('CSV must be under 50 KB.');const result=await request('/v1/projects/'+project.id+'/employees/import-preview',{method:'POST',body:JSON.stringify({csv:await file.text(),joinedOn:find('memberJoin').value})});csvValid=result.valid;selected.clear();if(csvValid)result.items.forEach(row=>selected.set(row.employeeId,{employeeId:row.employeeId,joinedOn:row.joinedOn}));find('membershipPreview').innerHTML='<p>'+result.items.length+' rows · '+(csvValid?'Ready to assign. This replaces the previous selection.':'Fix the errors and upload again. Nothing has been saved.')+'</p><div class="membership-preview-rows">'+result.items.map(row=>'<div'+(row.error?' class="form-error"':'')+'>Row '+Number(row.row)+' · '+esc(row.name||row.email||'Unknown employee')+' · '+esc(row.error||row.joinedOn)+'</div>').join('')+'</div>';drawCandidates();}catch(error){find('membershipPreview').textContent=error.message;}selection();};
 find('membershipTemplate').onclick=()=>{const url=URL.createObjectURL(new Blob(['email,joined_on\nemployee@example.test,'+find('memberJoin').value+'\n'],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='employee-assignments-template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 find('projectLifecycleForm').onsubmit=async e=>{e.preventDefault();if(!selected.size||!csvValid)return;find('memberError').textContent='';find('memberApply').disabled=true;const assignments=[...selected.values()].map(row=>({...row,joinedOn:row.joinedOn||find('memberJoin').value}));try{const result=await request('/v1/projects/'+project.id+'/memberships',{method:'POST',body:JSON.stringify({assignments})});notify(result.changed+' assigned'+(result.skipped?' · '+result.skipped+' already assigned':''));selected.clear();find('membershipPreview').replaceChildren();find('membershipCsv').value='';drawCandidates();await loadMembers();await load();window.dispatchEvent(new CustomEvent('ace:projects-changed'));}catch(error){find('memberError').textContent=error.message;}selection();};
 openModal(modal.id);try{const departments=await request('/v1/departments');find('memberDepartment').innerHTML='<option value="">All departments</option>'+departments.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join('');}catch{}await Promise.all([loadCandidates(),loadMembers()]);
}

 async function view(project){const modal=makeModal(project.name),content=modal.querySelector('#projectManagementContent');content.innerHTML='<dl class="project-details">'+[['Type',project.type==='CAMPAIGN'?'Campaign':'Project'],['Status',project.status],['Dates',date(project.start_date)+' – '+date(project.end_date)],['Client',project.client_name||'—'],['Description',project.description||'—']].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl><h3>Assigned employees</h3><p id="projectMembers">Loading employees…</p><div class="form-actions"><button type="button" class="btn btn-outline" id="projectManageEmployees">Manage employees</button></div>';content.querySelector('#projectManageEmployees').onclick=()=>manageEmployees(project);openModal(modal.id);try{const [assignments,users]=await Promise.all([request('/v1/user-projects'),request('/v1/users')]);const ids=new Set(assignments.filter(a=>a.project_id===project.id).map(a=>a.user_id));content.querySelector('#projectMembers').textContent=users.filter(u=>ids.has(u.id)).map(u=>u.full_name||u.email).join(', ')||'No employees assigned.';}catch{content.querySelector('#projectMembers').textContent='Employee assignments unavailable.';}}
 window.ACEPrepareProjectManagementShell=()=>{
  const root=document.querySelector('[data-admin-view="projects"] #sectionTableBody');if(!root)return;
  if(root.dataset.layoutPrepared)return;root.dataset.layoutPrepared='true';
  root.closest('table').classList.add('project-management-table');
  document.getElementById('sectionTitle').textContent='Projects & campaigns';document.getElementById('sectionDescription').textContent='Manage project details, dates and availability. Paused and archived work remains in attendance history.';document.getElementById('sectionTableTitle').textContent='Projects & campaigns';document.getElementById('sectionAction').textContent='+ New project / campaign';document.getElementById('sectionTableHead').innerHTML='<tr>'+['Project / campaign','Type','Dates','People','Status','Actions'].map(name=>'<th>'+name+'</th>').join('')+'</tr>';
  const search=document.getElementById('sectionSearch');search.placeholder='Search projects and campaigns';const filters=document.createElement('div');filters.className='project-list-filters';filters.innerHTML='<label>Status<select id="projectStatusFilter" class="form-select"><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="PAUSED">Paused</option><option value="ARCHIVED">Archived</option></select></label><label>Type<select id="projectTypeFilter" class="form-select"><option value="">All types</option><option value="PROJECT">Project</option><option value="CAMPAIGN">Campaign</option></select></label>';const searchField=document.createElement('label');searchField.className='project-search-field';const searchLabel=document.createElement('span');searchLabel.textContent='Search';search.before(searchField);searchField.append(searchLabel,search);searchField.after(filters);
  const footer=document.createElement('div');footer.className='table-pagination project-list-pagination';footer.innerHTML='<button class="btn btn-sm btn-outline" id="projectPrevious" type="button">Previous</button><span id="projectPage"></span><button class="btn btn-sm btn-outline" id="projectNext" type="button">Next</button>';root.closest('.table-container').appendChild(footer);
  document.getElementById('sectionStats').hidden=true;
 };
 window.mountProjectManagement=async()=>{
  document.title='Projects & campaigns · ACE Outsource Solutions';
  const root=document.querySelector('[data-admin-view="projects"] #sectionTableBody');if(!root)return;if(root.dataset.projectManagement)return load();root.dataset.projectManagement='true';
  window.ACEPrepareProjectManagementShell();
  document.getElementById('sectionAction').onclick=()=>edit(null);
  const search=document.getElementById('sectionSearch'),filters=document.querySelector('.project-list-filters');
  let timer;search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{page=1;void load();},220);});filters.addEventListener('change',()=>{page=1;void load();});document.getElementById('projectPrevious').onclick=()=>{if(page>1){page--;void load();}};document.getElementById('projectNext').onclick=()=>{if(page*25<total){page++;void load();}};
  root.addEventListener('beforetoggle', e=>{
   const menu=e.target;if(!menu.classList.contains('project-row-menu')||e.newState!=='open')return;
   const trigger=root.querySelector('[popovertarget="'+menu.id+'"]');if(!trigger)return;const rect=trigger.getBoundingClientRect(),width=Math.min(210,innerWidth-24);menu.style.width=width+'px';menu.style.left=Math.max(12,Math.min(rect.right-width,innerWidth-width-12))+'px';menu.style.top=(rect.bottom+240<innerHeight?rect.bottom+6:Math.max(12,rect.top-240))+'px';
  },true);
  root.addEventListener('click',async e=>{const button=e.target.closest('[data-project-action]');if(!button)return;const project=items[Number(button.dataset.index)],action=button.dataset.projectAction;if(!project)return;button.closest('.project-row-menu')?.hidePopover();if(action==='managers')return manageManagers(project);if(action==='members')return manageEmployees(project);if(action==='view')return view(project);if(action==='edit')return edit(project);
   const status={pause:'PAUSED',activate:'ACTIVE',archive:'ARCHIVED'}[action];if(action==='delete'&&!await window.ACEUI.confirm({title:'Delete '+project.name+'?',message:'Projects with attendance history cannot be deleted. Archive them to retain the records.',confirmLabel:'Delete',danger:true}))return;
   button.disabled=true;try{await request('/v1/projects/'+project.id,{method:action==='delete'?'DELETE':'PATCH',...(status?{body:JSON.stringify({status})}:{})});notify(action==='delete'?'Project deleted.':'Project status updated.');await load();window.dispatchEvent(new CustomEvent('ace:projects-changed'));}catch(error){notify(error.message,'error');button.disabled=false;}
  });
  await load();
 };
})();

// Users share the searchable directory pattern while retaining the established account forms.
async function mountUsersDirectory(){
 const root=document.getElementById('usersDirectoryWorkspace');if(!root)return;if(root._directory)return root._directory.reload();
 const $=id=>document.getElementById(id),list=$('usersDirectoryList'),panel=$('usersAccountPanel'),search=$('sectionSearch');
 const filters=adminPageFilters.get('users')||{};adminPageFilters.set('users',filters);
 let saved={};try{saved=JSON.parse(sessionStorage.getItem('ace_admin_page_state_users')||'{}');}catch{}
 const state={page:Math.max(1,Number(saved.page)||1),size:[10,25,50,100].includes(Number(saved.size))?Number(saved.size):25};
 const params=new URLSearchParams(location.search);let manageId=params.get('manage'),inviteRole=params.get('invite'),selection='',version=0,loaded=false,view={...ADMIN_SECTION_CONFIG.users,records:[],total:0},timer;
 if(manageId&&params.get('q')){for(const name of Object.keys(filters))delete filters[name];filters.q=params.get('q').slice(0,255);state.page=1;}
 const consumeLink=()=>{const url=new URL(location.href);url.searchParams.delete('manage');url.searchParams.delete('q');url.searchParams.delete('invite');history.replaceState(history.state,'',url);};
 search.value=filters.q||'';$('usersPageSize').value=String(state.size);
 const avatar=record=>{let photo='';try{const url=new URL(record.avatarUrl);if(['https:','http:'].includes(url.protocol))photo=url.href;}catch{}const initial=(record.cells[0]||'User').trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase();return '<span class="access-avatar">'+esc(initial)+(photo?'<img src="'+esc(photo)+'" alt="" loading="lazy">':'')+'</span>';};
 const photos=node=>node.querySelectorAll('.access-avatar img').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));
 const canManage=record=>!record.isHeadAdmin||!!AppState.currentUser?.IsHeadAdmin;
 function refreshControls(){root.querySelectorAll('.users-role-filters [data-user-role]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.userRole===(filters.role||''))));$('usersClearFilters').disabled=!filters.q&&!filters.role&&!filters.departmentId&&!filters.projectId;}
 const persist=()=>{try{sessionStorage.setItem('ace_admin_page_state_users',JSON.stringify({page:state.page,size:state.size}));}catch{}};
 function drawList(){
  const pages=Math.max(1,Math.ceil(view.total/state.size));$('usersDirectoryCount').textContent=view.total;$('usersDirectoryPage').textContent=view.total?state.page+' / '+pages:'0 people';$('usersPrevious').disabled=state.page<=1;$('usersNext').disabled=state.page>=pages;
  list.innerHTML=view.records.length?view.records.map(record=>'<button type="button" class="access-client-row'+(record.id===selection?' is-selected':'')+'" data-user-id="'+esc(record.id)+'" aria-pressed="'+(record.id===selection)+'">'+avatar(record)+'<span class="access-client-row-info"><strong>'+esc(record.cells[0])+'</strong><span>'+esc(record.cells[1])+'</span><small><i class="access-status-dot'+(record.cells[5]==='Active'?' is-active':'')+'"></i>'+esc(record.isHeadAdmin?'Head admin':record.cells[2])+'<span>·</span>'+esc(record.cells[5])+'</small></span>'+icon('chevron-right')+'</button>').join(''):'<div class="access-directory-empty">'+icon('users')+'<strong>'+(filters.q||filters.role||filters.departmentId||filters.projectId?'No matching people':'No users yet')+'</strong><p>'+(filters.q||filters.role||filters.departmentId||filters.projectId?'Try another search or clear the filters.':'Invite someone to add them to the workspace.')+'</p><button type="button" class="btn btn-outline btn-sm" id="usersEmptyAction">'+(filters.q||filters.role||filters.departmentId||filters.projectId?'Clear filters':'Invite user')+'</button></div>';
  $('usersEmptyAction')?.addEventListener('click',()=>filters.q||filters.role||filters.departmentId||filters.projectId?clearFilters():invite());photos(list);
 }
 function drawAccount(){
  const record=view.records.find(r=>r.id===selection);if(!record){panel.innerHTML='<div class="access-directory-empty">'+icon('users')+'<strong>No account selected</strong><p>Matching accounts will appear in the directory.</p></div>';return;}
  const raw=view.userProfiles?.find(r=>r.id===record.id),employee=record.cells[2]==='Employee',client=record.cells[2]==='Client';
  const assignments=(view.userAssignments||[]).filter(a=>String(a.user_id)===String(record.id)).map(a=>(view.projectItems||[]).find(p=>p.id===a.project_id)).filter(Boolean);
  panel.innerHTML='<header class="access-client-identity"><div class="access-identity-person">'+avatar(record)+'<div><h2>'+esc(record.cells[0])+'</h2><p>'+esc(record.cells[1])+'</p><span class="access-account-status"><i class="access-status-dot'+(record.cells[5]==='Active'?' is-active':'')+'"></i>'+esc(record.cells[5])+' account</span></div></div><span class="users-account-role">'+esc(record.isHeadAdmin?'Head administrator':record.cells[2])+'</span></header><div class="users-account-actions">'+(canManage(record)?'<button type="button" class="btn btn-primary" id="primaryUserActions">'+icon('settings')+(record.cells[5]==='Pending'?'Review account':'Manage account')+'</button>':'<span class="users-protected-account">'+icon('shield')+'Managed by the head administrator</span>')+(employee?'<a class="btn btn-outline" href="employee-profile.html?user='+encodeURIComponent(record.id)+'">'+icon('eye')+'Employee profile</a>':client?'<a class="btn btn-outline" href="client-access.html?client='+encodeURIComponent(record.id)+'">'+icon('key-round')+'Client access</a>':'')+'</div><section class="users-account-section"><h3>Account details</h3><dl class="users-account-details">'+[['Email',record.cells[1]],['Account type',record.isHeadAdmin?'Head administrator':record.cells[2]],['Department',record.cells[4]==='—'?'No department':record.cells[4]],['Status',record.cells[5]],...(raw?.created_at?[['Added',new Date(raw.created_at).toLocaleDateString('en-GB',{timeZone:'Asia/Manila',day:'numeric',month:'short',year:'numeric'})]]:[])].map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl></section>'+(employee?'<section class="users-account-section"><div class="users-assignment-heading"><h3>Project assignments</h3><span>'+assignments.length+'</span></div><div class="users-assignment-list">'+(assignments.length?assignments.map(project=>'<div>'+icon('folder')+'<span>'+esc(project.name)+'</span><small>'+(project.is_active?'Active':'Inactive')+'</small></div>').join(''):'<p class="users-no-assignment">No projects assigned.</p>')+'</div><p class="users-account-help">Change project and schedule assignments in Manage account.</p></section>':client?'<section class="users-account-section"><h3>Attendance access</h3><p class="users-account-help">View or change the projects shared with this client from Client access.</p></section>':'');
  $('primaryUserActions')?.addEventListener('click',()=>modal(view,false,record));photos(panel);
 }
 function selectUser(id,scroll=false){selection=id;drawList();drawAccount();if(scroll&&matchMedia('(max-width:760px)').matches)requestAnimationFrame(()=>panel.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'}));}
 function invite(role){modal(view,true);if(role==='CLIENT'){const select=document.getElementById('adminField1');select.value='CLIENT';select.dispatchEvent(new Event('change',{bubbles:true}));}}
 let metadata,departments;
 function drawFilters(){for(const [id,items,all]of [['usersDepartment',departments,'All departments'],['usersProject',view.projectItems||[],'All projects']]){const select=$(id),value=id==='usersDepartment'?filters.departmentId:filters.projectId;select.innerHTML='<option value="">'+all+'</option>'+(id==='usersProject'?'<option value="__UNASSIGNED__">Unassigned employees</option>':'')+items.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.name)+'</option>').join('');select.value=value||'';select.disabled=false;select._aceSelectRefresh?.();}refreshControls();}
 async function reload(){
  const current=++version;list.setAttribute('aria-busy','true');$('usersRefresh').disabled=true;$('usersRefresh').textContent='Refreshing…';refreshControls();
  const next={...ADMIN_SECTION_CONFIG.users,records:[],total:0};
  try{const results=await Promise.all([applyLiveData('users',next,{...state},{...filters}),departments?Promise.resolve(departments):(metadata ||= liveRequest('/v1/departments'))]);if(!root.isConnected||current!==version)return;departments=results[1];view=next;loaded=true;
   const pages=Math.max(1,Math.ceil(view.total/state.size));if(state.page>pages){state.page=pages;persist();return reload();}
   AppState.departments=departments.map(departmentRecord);AppState.projects=(view.projectItems||[]).map(projectRecord);AppState.userProjects=(view.userAssignments||[]).map(a=>({UserId:a.user_id,ProjectId:a.project_id,AssignedAt:a.assigned_at,IsActive:true}));
   drawFilters();selectUser(view.records.some(r=>r.id===manageId)?manageId:view.records.some(r=>r.id===selection)?selection:view.records[0]?.id||'');
   if(manageId){const record=view.records.find(r=>r.id===manageId);manageId=null;consumeLink();if(record&&canManage(record))requestAnimationFrame(()=>modal(view,false,record));}
   const quick=sessionStorage.getItem('ace_workspace_quick_action');if(inviteRole==='CLIENT'||quick==='invite-user'){const role=inviteRole;inviteRole=null;consumeLink();if(quick==='invite-user')sessionStorage.removeItem('ace_workspace_quick_action');requestAnimationFrame(()=>invite(role));}
  }catch(error){if(!root.isConnected||current!==version)return;metadata=null;showToast(error.message||'Could not load users.','error');if(!loaded){list.innerHTML='<div class="access-directory-empty"><strong>Users could not be loaded</strong><p>Please try again.</p><button class="btn btn-outline btn-sm" type="button" id="usersRetry">Try again</button></div>';panel.innerHTML='<div class="access-directory-empty">'+icon('users')+'<strong>Account details unavailable</strong><p>Retry loading the directory to view accounts.</p></div>';$('usersDirectoryCount').textContent='—';$('usersRetry').onclick=reload;}}
  finally{if(root.isConnected&&current===version){list.setAttribute('aria-busy','false');$('usersRefresh').disabled=false;$('usersRefresh').textContent='Refresh';}}
 }
 function applyFilters(){filters.q=search.value.trim();filters.departmentId=$('usersDepartment').value;filters.projectId=$('usersProject').value;state.page=1;persist();void reload();}
 function clearFilters(){for(const key of Object.keys(filters))delete filters[key];search.value='';$('usersDepartment').value='';$('usersProject').value='';state.page=1;persist();if(departments)drawFilters();else refreshControls();void reload();}
 list.addEventListener('click',event=>{const row=event.target.closest('[data-user-id]');if(row)selectUser(row.dataset.userId,true);});search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(applyFilters,220);});
 root.querySelectorAll('.users-role-filters [data-user-role]').forEach(button=>button.addEventListener('click',()=>{clearTimeout(timer);filters.role=button.dataset.userRole;applyFilters();}));$('usersDepartment').onchange=applyFilters;$('usersProject').onchange=applyFilters;$('usersClearFilters').onclick=clearFilters;$('usersRefresh').onclick=reload;
 $('usersPrevious').onclick=()=>{if(state.page<=1)return;state.page--;persist();void reload();};$('usersNext').onclick=()=>{if(state.page>=Math.ceil(view.total/state.size))return;state.page++;persist();void reload();};$('usersPageSize').onchange=()=>{state.size=Number($('usersPageSize').value);state.page=1;persist();void reload();};$('sectionAction').onclick=()=>invite();
 root._directory={reload};await reload();
}

let accountManagerRequestVersion=0;
window.ACEOpenAccountManager = async (account, options = {}) => {
 let renderingAccount=false;const trigger=options.trigger||document.activeElement,current=++accountManagerRequestVersion,node=ensureAdminActionModal();node.classList.add('account-manager-modal');node.dataset.accountLoading=String(current);node.querySelector('.modal-title').textContent='Manage account';
 node.querySelector('.modal-body').innerHTML='<div class="account-manager-loading"><div class="account-manager-loading-identity"><strong>'+esc(account.full_name||account.cells?.[0]||'Account')+'</strong><span>'+esc(account.email||account.cells?.[1]||'')+'</span></div><div class="account-manager-grid" aria-hidden="true">'+Array.from({length:4},()=>'<span class="skeleton data-loading-line"></span>').join('')+'</div><div class="account-manager-loading-footer"><button class="btn btn-outline" type="button" id="cancelAccountLoad">Cancel</button></div></div>';node.querySelector('#cancelAccountLoad').onclick=()=>closeModal(node.id);openModal(node.id);node._trigger=trigger;
 try {
  const email=account.email||account.cells?.[1];if(!account.id||!email)throw Error('Choose a valid account.');
  const query=new URLSearchParams({page:'1',pageSize:'25',q:email});if(account.status==='DENIED'||account.cells?.[5]==='Denied')query.set('removed','true');
  const [response,departments,projects,assignments]=await Promise.all([liveRequest('/v1/users?'+query),liveRequest('/v1/departments'),liveRequest('/v1/projects'),liveRequest('/v1/user-projects')]);
  if(current!==accountManagerRequestVersion||node.dataset.accountLoading!==String(current)||!node.classList.contains('active')||options.contextNode&&!options.contextNode.isConnected)return;
  const person=(response.items||response).find(profile=>String(profile.id)===String(account.id));if(!person)throw Error('This account is no longer available. Refresh the client list.');
  if(person.is_head_admin&&!AppState.currentUser?.IsHeadAdmin)throw Error('Only the head administrator can manage this account.');
  AppState.departments=departments.map(departmentRecord);AppState.projects=projects.map(projectRecord);AppState.userProjects=assignments.map(a=>({UserId:a.user_id,ProjectId:a.project_id,AssignedAt:a.assigned_at,IsActive:true}));
  const role=person.role==='CLIENT'?'Client':person.role==='ADMIN'?'Admin':'Employee',department=person.departments?.name||departments.find(d=>d.id===person.department_id)?.name||'—';
  const record={id:person.id,email:person.email,avatarUrl:person.profile_picture_url||'',isHeadAdmin:!!person.is_head_admin,cells:[person.full_name||person.email,person.email,role,'—',department,person.status[0]+person.status.slice(1).toLowerCase(),person.status==='PENDING'?'Review':'Manage']};
  renderingAccount=true;modal(ADMIN_SECTION_CONFIG.users,false,record,{viewKey:'users',onSaved:options.onSaved});node._trigger=trigger;renderingAccount=false;
 } catch(error) {
  if(current!==accountManagerRequestVersion||(!renderingAccount&&node.dataset.accountLoading!==String(current))||!node.classList.contains('active')||options.contextNode&&!options.contextNode.isConnected)return;
  node.querySelector('.modal-body').innerHTML='<div class="account-manager-loading"><div class="account-section-empty"><strong>Account could not be opened</strong><p>'+esc(error.message||'Please try again.')+'</p></div><div class="account-manager-loading-footer"><button type="button" class="btn btn-outline" id="closeAccountLoad">Close</button><button type="button" class="btn btn-primary" id="retryAccountLoad">Try again</button></div></div>';node.querySelector('#closeAccountLoad').onclick=()=>closeModal(node.id);node.querySelector('#retryAccountLoad').onclick=()=>window.ACEOpenAccountManager(account,options);
 }
};

window.ACEOpenDepartmentEditor=function(department,options={}){
 const record=department?{id:department.id,cells:[department.name,department.description||'',date(department.created_at),'Active','Edit']}:null;
 modal(ADMIN_SECTION_CONFIG.departments,!record,record,{...options,viewKey:'departments'});
 const node=document.getElementById('adminActionModal');if(node){node.querySelector('.modal-title').textContent=department?'Edit '+department.name:'Add department';if(options.trigger)node._trigger=options.trigger;}
};
