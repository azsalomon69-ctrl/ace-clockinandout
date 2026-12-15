// Akio <3: Project source maintained by Akio Zaki Salomon.
// ============================================
// ACE Clock In/Out System - Main JavaScript
// ============================================

// Global State
const AppState = {
    currentUser: null,
    isAuthenticated: false,
    isClockedIn: false,
    currentSession: null,
    adminClockInCountRequest: null,
    clockInTime: null,
    timerInterval: null,
    projects: [],
    departments: [],
    timeEntries: [],
    employeeHistoryStatus: 'ready',
    reports: [],
    users: [],
    invitations: [],
    auditLogs: [],
    userProjects: [],
    adminRemarks: [],
    assignedSchedule: null,
    scheduleAlertKeys: new Set(),
    recentEntriesPage: 1,
    recentEntriesPageSize: 3,
    database: null
};
window.AppState = AppState;

const profileRecord = item => ({ UserId: item.id, Email: item.email, FullName: item.full_name, ProfilePictureUrl: item.profile_picture_url, HasManagerAccess: Boolean(item.has_manager_access), UnreadShiftUpdates: Number(item.unread_shift_updates)||0, Role: item.role, Status: item.status, DepartmentId: item.department_id, CreatedAt: item.created_at, IsHeadAdmin: Boolean(item.is_head_admin), QueuedClockReviewsEnabled: Boolean(item.queued_clock_reviews_enabled), RawTutorial: { tutorial_status: item.tutorial_status, tutorial_step: item.tutorial_step, tutorial_version: item.tutorial_version } });
// Render serves the real .html files, while these clean routes are resolved by
// the Static Site rewrite rules. Keep every internal page link canonical.
const cleanInternalRoute = value => {
    const url = new URL(value, document.baseURI || window.location.href);
    if (url.origin !== window.location.origin || !/\.html$/i.test(url.pathname)) return value;
    url.pathname = url.pathname.replace(/\/index\.html$/i, '/').replace(/\.html$/i, '');
    return `${url.pathname}${url.search}${url.hash}`;
};
const cleanInternalPageLinks = root => root.querySelectorAll?.('a[href]').forEach(link => {
    const href = link.getAttribute('href');
    if (!href || /^(?:#|mailto:|tel:|javascript:)/i.test(href)) return;
    const cleaned = cleanInternalRoute(href);
    if (cleaned !== href) link.setAttribute('href', cleaned);
});
const enableCleanInternalPageLinks = () => {
    cleanInternalPageLinks(document);
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE) cleanInternalPageLinks(node);
    }))).observe(document.body, { childList: true, subtree: true });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enableCleanInternalPageLinks, { once: true });
else enableCleanInternalPageLinks();
const departmentRecord = item => ({ DepartmentId: item.id, DepartmentName: item.name, Description: item.description, IsActive: item.is_active, CreatedAt: item.created_at });
const projectRecord = item => ({ ProjectId: item.id, ProjectName: item.name, Description: item.description, IsActive: item.is_available ?? item.is_active, Status: item.status, Type: item.type, StartDate: item.start_date, EndDate: item.end_date, Color: item.color, CreatedAt: item.created_at });
const timeEntryRecord = item => ({ Planning: item.planning_comparison || null, Activities: item.activities || [], TimeEntryId: item.id, UserId: item.user_id, ProjectId: item.project_id, ClockInAt: item.clock_in_at, ClockOutAt: item.clock_out_at, UserNote: item.user_note, FinalNote: item.final_note, StoppedByName: item.stopped_by?.full_name || item.stopped_by?.email || '', StoppedByAt: item.stopped_by_at, DurationSeconds: item.duration_seconds, QueuedClockSyncedLate: item.queued_clock_synced_late === true, ScheduleType: item.schedule_type, ScheduledEndTime: item.scheduled_end_time, OvertimeApprovedSeconds: item.overtime_approved_seconds || 0, OvertimeApprovedAt: item.overtime_approved_at, ProjectName: item.projects?.name, UserName: item.profiles?.full_name });
const adminRemarkRecord = item => ({ RemarkId: item.id, TimeEntryId: item.time_entry_id, AdminUserId: item.admin_user_id, Remark: item.remark, CreatedAt: item.created_at, SeenAt: item.seen_at, AdminName: item.profiles?.full_name || item.profiles?.email || 'Administrator' });
const employeeTimeEntries = () => AppState.timeEntries.filter(entry => AppState.users.find(user => String(user.UserId) === String(entry.UserId))?.Role === 'USER');
const reportRecord = item => ({ ReportId: item.id, CreatedByUserId: item.created_by_user_id, ReportType: item.report_type, DateFrom: item.date_from, DateTo: item.date_to, Filters: item.filters, GeneratedAt: item.generated_at, TotalRecords: item.total_records });
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
const formatAppDate = value => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
const formatAppDateTime = value => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)) : '—';
const formatAppTime = value => value ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)) : '—';
const formatReportType = value => String(value || '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, character => character.toUpperCase());
const reportDate = value => {
    if (!value) return '—';
    return formatAppDate(`${value}T00:00:00`);
};
const reportDateTime = (value, timeZone) => {
    if (!timeZone) return formatAppDateTime(value);
    if (!value || !Number.isFinite(Date.parse(value))) return '—';
    return new Intl.DateTimeFormat('en-GB',{timeZone:timeZone==='Asia/Jerusalem'?'Asia/Jerusalem':'Asia/Manila',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZoneName:'shortOffset'}).format(new Date(value));
};
const defaultScheduleWeekdays = [1, 2, 3, 4, 5];
const isScheduledToday = (schedule, date = new Date()) => {
    if (schedule?.schedule_type === 'AS_NEEDED') return false;
    const weekdays = Array.isArray(schedule?.scheduled_weekdays) && schedule.scheduled_weekdays.length ? schedule.scheduled_weekdays.map(Number) : defaultScheduleWeekdays;
    return weekdays.includes(new Date(date.getTime() + 8 * 3600000).getUTCDay());
};

// Native select popups differ wildly between browsers and operating systems.
// Keep the original select for its value, form behaviour and existing change
// handlers, then provide one consistent, keyboard-friendly menu above it.
let aceAutocompleteObserver;
function initializeSelectControls(root = document) {
    initializeActivityPopovers();
    window.ACESelectControls?.init(root);
}

// Browser datalist popups cannot be styled consistently (and some browsers use
// an opaque black system bubble). Replace the presentation layer while keeping
// the original input value and change events that the existing filters use.
function closeAceAutocompleteMenus(except = null) {
    document.querySelectorAll('.ace-autocomplete.is-open').forEach(control => {
        if (control === except) return;
        control.classList.remove('is-open');
        control.querySelector('.ace-autocomplete-input')?.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.analytics-toolbar.ace-autocomplete-menu-open').forEach(toolbar => toolbar.classList.remove('ace-autocomplete-menu-open'));
    if (except?.closest('.analytics-toolbar')) except.closest('.analytics-toolbar').classList.add('ace-autocomplete-menu-open');
}

function enhanceDatalistControl(input) {
    if (!(input instanceof HTMLInputElement) || input.dataset.aceAutocompleteBound) return;
    const listId = input.getAttribute('list');
    const datalist = listId && document.getElementById(listId);
    if (!(datalist instanceof HTMLDataListElement)) return;

    input.dataset.aceAutocompleteBound = 'true';
    input.dataset.aceDatalist = listId;
    input.removeAttribute('list');
    input.classList.add('ace-autocomplete-input');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    const control = document.createElement('div');
    control.className = 'ace-autocomplete';
    const menu = document.createElement('div');
    const menuId = `${input.id || listId}-ace-menu`;
    menu.className = 'ace-autocomplete-menu';
    menu.id = menuId;
    menu.setAttribute('role', 'listbox');
    input.setAttribute('aria-controls', menuId);
    input.insertAdjacentElement('beforebegin', control);
    control.append(input, menu);

    let activeIndex = -1;
    const options = () => Array.from(datalist.options).map(option => option.value || option.textContent || '').filter(Boolean);
    const choose = value => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        closeAceAutocompleteMenus();
    };
    const render = () => {
        const query = input.value.trim().toLowerCase();
        const values = options().filter(value => !query || value.toLowerCase().includes(query));
        activeIndex = values.length ? Math.min(Math.max(activeIndex, 0), values.length - 1) : -1;
        menu.innerHTML = values.length
            ? values.map((value, index) => `<button class="ace-autocomplete-option${index === activeIndex ? ' is-active' : ''}" type="button" role="option" aria-selected="${index === activeIndex}" data-value="${escapeHtml(value)}">${escapeHtml(value)}</button>`).join('')
            : '<p class="ace-autocomplete-empty">No matches</p>';
        menu.querySelectorAll('.ace-autocomplete-option').forEach(button => button.addEventListener('mousedown', event => {
            event.preventDefault(); choose(button.dataset.value || ''); input.focus();
        }));
        return values;
    };
    const open = () => {
        activeIndex = -1;
        const values = render();
        control.classList.toggle('is-open', Boolean(values.length));
        input.setAttribute('aria-expanded', String(Boolean(values.length)));
        if (values.length) closeAceAutocompleteMenus(control);
    };
    datalist._aceAutocompleteRefresh = () => { if (control.classList.contains('is-open')) open(); };
    input.addEventListener('focus', open);
    input.addEventListener('input', open);
    input.addEventListener('keydown', event => {
        const values = options().filter(value => !input.value.trim() || value.toLowerCase().includes(input.value.trim().toLowerCase()));
        if (event.key === 'Escape') { closeAceAutocompleteMenus(); return; }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!control.classList.contains('is-open')) { open(); return; }
            activeIndex = values.length ? (activeIndex + (event.key === 'ArrowDown' ? 1 : values.length - 1)) % values.length : -1;
            render();
        } else if (event.key === 'Enter' && control.classList.contains('is-open') && activeIndex >= 0) {
            event.preventDefault(); choose(values[activeIndex]);
        }
    });
}

function initializeAutocompleteControls(root = document) {
    root.querySelectorAll?.('input[list]:not([data-ace-autocomplete-bound])').forEach(enhanceDatalistControl);
    if (aceAutocompleteObserver) return;
    document.addEventListener('pointerdown', event => { if (!event.target.closest('.ace-autocomplete')) closeAceAutocompleteMenus(); });
    aceAutocompleteObserver = new MutationObserver(records => records.forEach(record => {
        if (record.type === 'childList' && record.target instanceof HTMLDataListElement) record.target._aceAutocompleteRefresh?.();
        record.addedNodes.forEach(node => {
            if (!(node instanceof Element)) return;
            if (node.matches?.('input[list]:not([data-ace-autocomplete-bound])')) enhanceDatalistControl(node);
            node.querySelectorAll?.('input[list]:not([data-ace-autocomplete-bound])').forEach(enhanceDatalistControl);
        });
    }));
    aceAutocompleteObserver.observe(document.body, { childList: true, subtree: true });
}

// Live data is supplied exclusively by the Render API and Supabase.
async function loadAllTimeEntries({ mine = false, retryPage = false } = {}) {
    const pageSize = 100;
    const entries = [];
    let page = 1;
    let total = null;

    do {
        const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
        if (mine) params.set('mine', 'true');
        const path = `/v1/time-entries?${params}`;
        let response;
        for (let attempt = 0; ; attempt++) {
            try {
                response = await window.ACEAuth.request(path);
                if (retryPage && !Array.isArray(response?.items)) throw new Error('Invalid time-entry history response');
                break;
            }
            catch (error) {
                if (!retryPage || attempt >= 2 || (error.status && error.status < 500 && error.status !== 429)) throw error;
                await pause(1000 * (attempt + 1));
            }
        }
        const items = Array.isArray(response) ? response : (response.items || []);
        entries.push(...items);
        total = Array.isArray(response) ? null : Number(response.total);
        if (!items.length || (Number.isFinite(total) && entries.length >= total)) break;
        page += 1;
    } while (true);

    return entries;
}

async function loadDatabase() {
    if (!window.ACEAuth) throw new Error('Authentication service is unavailable.');
    const { profile } = await window.ACEAuth.request('/v1/me');
    AppState.currentUser = profileRecord(profile);
    AppState.isAuthenticated = true;
    localStorage.setItem('ace_current_user', JSON.stringify(AppState.currentUser));
    // The identity is server-verified at this point. Let the persistent shell
    // appear while the remaining page data is fetched, instead of making the
    // workspace look like a full-page reload on every navigation.
    window.ACEAkio?.mount(AppState.currentUser);
    window.dispatchEvent(new CustomEvent('ace:verified-profile-ready'));
    if (profile.role === 'CLIENT') {
        AppState.users = [AppState.currentUser]; AppState.timeEntries = []; AppState.projects = []; AppState.adminRemarks = [];
        AppState.currentSession = null; AppState.isClockedIn = false;
        if (!isPublicRoute()) window.location.replace('/client-dashboard');
        return true;
    }
    const deferEmployeeHistory = profile.role === 'USER' && /\/user-dashboard(?:\.html)?\/?$/i.test(window.location.pathname);
    const [departments, projects, entries, userProjects, remarks, assignedSchedule] = await Promise.all([
        window.ACEAuth.request('/v1/departments'),
        window.ACEAuth.request('/v1/projects'),
        deferEmployeeHistory ? loadCurrentEmployeeEntries(profile.id) : loadAllTimeEntries({ mine: AppState.currentUser.Role !== 'ADMIN' }),
        window.ACEAuth.request('/v1/user-projects'),
        window.ACEAuth.request('/v1/admin-remarks'),
        window.ACEAuth.request('/v1/my-schedule')
    ]);
    AppState.departments = departments.map(departmentRecord);
    AppState.projects = projects.map(projectRecord);
    AppState.timeEntries = entries.map(timeEntryRecord);
    AppState.employeeHistoryStatus = deferEmployeeHistory ? 'pending' : 'ready';
    AppState.adminRemarks = remarks.map(adminRemarkRecord);
    AppState.assignedSchedule = assignedSchedule;
    AppState.userProjects = userProjects.map(item => ({ UserId: item.user_id, ProjectId: item.project_id, AssignedAt: item.assigned_at, IsActive: true }));
    if (AppState.currentUser.Role === 'ADMIN') {
        const [users, invitations, reports, auditLogs] = await Promise.all([
            window.ACEAuth.request('/v1/users'), window.ACEAuth.request('/v1/invitations'),
            window.ACEAuth.request('/v1/reports'), window.ACEAuth.request('/v1/audit-logs')
        ]);
        AppState.users = users.map(profileRecord);
        AppState.invitations = invitations;
        AppState.reports = reports.map(reportRecord);
        AppState.auditLogs = auditLogs;
    } else {
        AppState.users = [AppState.currentUser]; AppState.invitations = []; AppState.reports = []; AppState.auditLogs = [];
    }
    // Administrators load the whole team's entries for reporting. Only the
    // signed-in person's entry may control their timer or browser reminders.
    const active = AppState.timeEntries.find(entry =>
        !entry.ClockOutAt && entry.UserId === AppState.currentUser.UserId
    );
    AppState.currentSession = active || null;
    AppState.isClockedIn = Boolean(active);
    AppState.clockInTime = active ? new Date(active.ClockInAt) : null;
    if (active) startTimer();
    return true;
}

async function loadCurrentEmployeeEntries(userId, options) {
    const response = await window.ACEAuth.request('/v1/time-entries?mine=true&status=ACTIVE&page=1&pageSize=1', options);
    const entries = response?.items;
    if (!Array.isArray(entries) || entries.length > 1 ||
        entries.some(entry => !entry?.id || entry.user_id !== userId || !entry.clock_in_at || entry.clock_out_at !== null)) {
        throw new Error('Could not verify your current clock-in.');
    }
    return entries;
}

async function loadEmployeeHistory() {
    if (!['pending', 'error'].includes(AppState.employeeHistoryStatus)) return;
    const userId = AppState.currentUser?.UserId;
    const initialEntries = new Map(AppState.timeEntries.map(entry => [entry.TimeEntryId, entry]));
    AppState.employeeHistoryStatus = 'loading';
    const render = () => { if (document.querySelector('.user-dashboard')) loadUserDashboard(); };
    render();
    try {
        const records = await loadAllTimeEntries({ mine: true, retryPage: true });
        if (AppState.currentUser?.UserId !== userId) return;
        const history = new Map(records.map(raw => {
            const entry = timeEntryRecord(raw);
            return [entry.TimeEntryId, entry];
        }));
        // Keep clock-ins and clock-outs saved locally while history was in flight.
        for (const entry of AppState.timeEntries) {
            if (!history.has(entry.TimeEntryId) || initialEntries.get(entry.TimeEntryId) !== entry) history.set(entry.TimeEntryId, entry);
        }
        AppState.timeEntries = [...history.values()].sort((a, b) => Date.parse(b.ClockInAt) - Date.parse(a.ClockInAt));
        AppState.employeeHistoryStatus = 'ready';
    } catch (error) {
        if (AppState.currentUser?.UserId !== userId) return;
        console.warn('Could not load time-entry history.', error);
        AppState.employeeHistoryStatus = 'error';
    }
    render();
}

async function refreshUserProjectAssignments() {
    const owner = AppState.currentUser?.UserId;
    const [userProjects, projects] = await Promise.all([
        window.ACEAuth.request('/v1/user-projects'),
        window.ACEAuth.request('/v1/projects')
    ]);
    if (AppState.currentUser?.UserId !== owner) return;
    AppState.projects = projects.map(projectRecord);
    AppState.userProjects = userProjects.map(item => ({
        UserId: item.user_id,
        ProjectId: item.project_id,
        AssignedAt: item.assigned_at,
        IsActive: true
    }));
}

const pause = milliseconds => new Promise(resolve => window.setTimeout(resolve, milliseconds));
const inactiveAccountMessage = 'Your account is not active. Contact your administrator or HR representative for an invitation.';
function showStartupWarmupNotice() {
    if (document.body?.classList?.contains('employee-clock-reconnecting')) return;
    const shell = document.querySelector('.app-shell-skeleton');
    const host = shell || document.body;
    if (!host || document.querySelector('.shell-startup-warmup')) return;
    if (shell) shell.setAttribute('aria-hidden', 'false');
    const notice = document.createElement('section');
    notice.className = 'shell-startup-warmup' + (shell ? '' : ' startup-warmup-fullpage');
    notice.setAttribute('aria-label', 'Service connection status');
    notice.innerHTML = '' +
        '<div class="startup-message">' +
            '<header class="startup-brand"><span class="ace-logo-mark" aria-hidden="true"></span><span>ACE Clock In / Out</span></header>' +
            '<div class="startup-connection-body">' +
                '<h1 data-warmup-title>Getting your workspace ready</h1>' +
                '<p data-warmup-description>ACE may take a moment to wake up. We’re connecting you automatically.</p>' +
                '<div class="startup-connection-status">' +
                    '<div class="startup-loading-track" aria-hidden="true"><span></span></div>' +
                    '<p class="startup-warmup-status" role="status">We’ll continue automatically when ACE is ready. You don’t need to refresh.</p>' +
                '</div>' +
                '<button class="btn btn-primary" type="button" data-startup-refresh hidden>Try again</button>' +
            '</div>' +
        '</div>';
    notice.innerHTML += '<section class="startup-mole" aria-label="Whack-a-Mole" hidden><div class="startup-mole-top"><h2>Whack-a-Mole</h2><button type="button" data-mole-exit>Exit game</button></div><div class="startup-mole-stats"><span>Score <strong data-mole-score>0</strong></span><span>Time left <strong data-mole-time>60s</strong></span></div><div class="startup-mole-board"></div><p role="status" data-mole-status>Tap the mole when it pops up.</p><button type="button" class="btn btn-primary" data-mole-replay hidden>Play again</button></section>';
    const message = notice.querySelector('.startup-message');
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'btn startup-mole-play';
    play.textContent = 'Play Whack-a-Mole';
    message.querySelector('.startup-connection-body').append(play);
    play.addEventListener('click', () => startStartupMole(notice, play));
    host.prepend(notice);
    notice.querySelector('[data-startup-refresh]').addEventListener('click', () => window.location.reload());
    // Keep connection feedback primary; the existing game starts on request.
}

function showStartupConnectionError() {
    showStartupWarmupNotice();
    const notice = document.querySelector('.shell-startup-warmup');
    if (!notice) return;
    notice.stopMole?.();
    notice.classList.add('is-connection-error');
    notice.querySelector('[data-warmup-title]').textContent = 'Unable to connect';
    notice.querySelector('[data-warmup-description]').textContent = 'ACE is taking longer than expected. Check your internet connection, then try again.';
    notice.querySelector('.startup-warmup-status').textContent = 'Select Try again to reconnect.';
    notice.querySelector('[data-startup-refresh]').hidden = false;
}

function clearStartupWarmupNotice(fade = false) {
    const notice = document.querySelector('.shell-startup-warmup');
    if (!notice) return;
    if (fade && notice.classList.contains?.('is-startup-complete')) return;
    if (fade && notice.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        notice.stopMole?.(true);
        notice.inert = true;
        notice.classList.add('startup-warmup-fullpage', 'is-startup-complete');
        document.body.prepend(notice);
        const animation = notice.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 260, easing: 'ease-out', fill: 'forwards'
        });
        const remove = () => {
            notice.stopMole?.();
            notice.remove();
        };
        void animation.finished.then(remove, remove);
        return;
    }
    notice.stopMole?.();
    notice.remove();
}

function startStartupMole(notice, play, focus = true) {
    const game = notice.querySelector('.startup-mole');
    const board = game.querySelector('.startup-mole-board');
    const scoreText = game.querySelector('[data-mole-score]');
    const timeText = game.querySelector('[data-mole-time]');
    const status = game.querySelector('[data-mole-status]');
    const replay = game.querySelector('[data-mole-replay]');
    let score = 0;
    let active = -1;
    let previous = -1;
    let timer;
    let impactTimer;
    let disposeScene;
    let stopped = false;
    let deadline = performance.now() + 60000;
    const sounds = typeof Audio === 'function' ? [
        new Audio('/assets/whack-a-mole/miss.ogg'),
        new Audio('/assets/whack-a-mole/whack04.mp3')
    ] : [];
    if (sounds.length) {
        sounds[0].volume = .28;
        sounds[1].volume = .9;
    }
    function playStrike(hit) {
        const sound = sounds[Number(hit)];
        if (!sound) return;
        sound.currentTime = 0;
        void sound.play().catch(() => {});
    }
    const holes = Array.from({ length: 9 }, (_, index) => {
        const hole = document.createElement('button');
        hole.type = 'button';
        hole.setAttribute('aria-label', 'Hole ' + (index + 1));
        hole.innerHTML = '<span class="startup-mole-burrow" aria-hidden="true"><span class="startup-mole-face"><i></i><b></b></span></span><span class="startup-mole-hammer" aria-hidden="true"></span><span class="startup-mole-impact" aria-hidden="true"></span><span class="startup-mole-point" aria-hidden="true">+1</span>';
        hole.addEventListener('animationend', event => {
            if (event.animationName === 'startup-mole-strike') hole.classList.remove('is-hit', 'is-miss', 'has-impact');
        });
        hole.addEventListener('click', () => {
            if (performance.now() >= deadline) return;
            const hit = active === index;
            if (!hit) {
                playStrike(false);
                if (!hole.classList.contains('is-hit')) hole.classList.add('is-miss');
                return;
            }
            hole.classList.add('is-hit');
            hideMole();
            impactTimer = window.setTimeout(() => {
                playStrike(true);
                scoreText.textContent = ++score;
                status.textContent = 'WHACK! +1';
                hole.classList.add('has-impact');
            }, 84);
            window.clearTimeout(timer);
            timer = window.setTimeout(tick, Math.min(500, deadline - performance.now()));
        });
        return hole;
    });
    function hideMole() {
        if (active < 0) return;
        holes[active].classList.remove('has-mole');
        holes[active].setAttribute('aria-label', 'Hole ' + (active + 1));
        active = -1;
    }
    function tick() {
        const remaining = deadline - performance.now();
        timeText.textContent = Math.max(0, Math.ceil(remaining / 1000)) + 's';
        hideMole();
        if (remaining <= 0) {
            status.textContent = 'Time’s up! Final score: ' + score + '.';
            replay.hidden = false;
            return;
        }
        const pick = Math.floor(Math.random() * (previous < 0 ? 9 : 8));
        status.textContent = 'Tap the mole when it pops up.';
        active = previous >= 0 && pick >= previous ? pick + 1 : pick;
        previous = active;
        holes[active].classList.add('has-mole');
        holes[active].setAttribute('aria-label', 'Whack mole in hole ' + (active + 1));
        timer = window.setTimeout(tick, Math.min(850, remaining));
    }
    notice.stopMole = (keepVisible = false) => {
        window.clearTimeout(timer);
        window.clearTimeout(impactTimer);
        stopped = true;
        for (const sound of sounds) sound.pause();
        if (keepVisible) {
            notice.getAnimations?.().forEach(animation => animation.pause());
            return;
        }
        disposeScene?.();
        board.classList?.remove('has-mole-scene');
        board.classList?.remove('is-loading-mole-scene');
        board.inert = false;
        hideMole();
        game.hidden = true;
        notice.classList.remove('is-playing-mole');
        play.hidden = false;
    };
    const exit = game.querySelector('[data-mole-exit]');
    exit.onclick = () => {
        notice.stopMole();
        play.focus();
    };
    replay.onclick = () => {
        notice.stopMole();
        startStartupMole(notice, play);
    };
    replay.hidden = true;
    scoreText.textContent = '0';
    status.textContent = 'Tap the mole when it pops up.';
    board.replaceChildren(...holes);
    game.hidden = false;
    play.hidden = true;
    notice.classList.add('is-playing-mole');
    if (focus) exit.focus();
    if (window.WebGL2RenderingContext && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        board.classList.add('is-loading-mole-scene');
        board.inert = true;
        status.textContent = 'Loading the game…';
        void import('/assets/whack-a-mole/scene.js').then(({ mountMoleScene }) => {
            if (stopped) return;
            disposeScene = mountMoleScene(board);
            board.classList.add('has-mole-scene');
        }).catch(() => {}).finally(() => {
            if (stopped) return;
            board.classList.remove('is-loading-mole-scene');
            board.inert = false;
            status.textContent = 'Tap the mole when it pops up.';
            deadline = performance.now() + 60000;
            tick();
        });
        return;
    }
    tick();
}

async function withStartupWarmup(operation) {
    try {
        const result = await operation();
        clearStartupWarmupNotice(true);
        return result;
    } catch (error) {
        if (error?.status === 401 || error?.status === 403) clearStartupWarmupNotice();
        else if (document.querySelector('.shell-startup-warmup:not(.is-startup-complete)')) showStartupConnectionError();
        throw error;
    }
}

async function loadDatabaseWhenServiceIsReady(operation = loadDatabase) {
    // Once the service responds, the workspace skeletons own data loading.
    const retryDelays = [1500, 2500, 4000, 6000, 8000];
    let startupDeadline = Date.now() + 300000;
    let serviceReady = false;
    for (let attempt = 0; ; attempt += 1) {
        if (Date.now() >= startupDeadline && document.body?.classList?.contains('employee-clock-reconnecting')) {
            startupDeadline = Date.now() + 300000;
        }
        const remaining = startupDeadline - Date.now();
        if (remaining <= 0) {
            const timeoutError = new Error('ACE could not finish loading the workspace before the startup deadline.');
            timeoutError.status = 504;
            timeoutError.code = 'ETIMEDOUT';
            throw timeoutError;
        }
        let deadlineTimer;
        let warmupTimer;
        try {
            const deadline = new Promise((_, reject) => {
                deadlineTimer = window.setTimeout(() => {
                    const timeoutError = new Error('ACE could not finish loading the workspace before the startup deadline.');
                    timeoutError.status = 504;
                    timeoutError.code = 'ETIMEDOUT';
                    reject(timeoutError);
                }, remaining);
            });
            if (!serviceReady) {
                warmupTimer = window.setTimeout(showStartupWarmupNotice, 3000);
                await Promise.race([window.ACEAuth?.checkService?.(), deadline]);
                window.clearTimeout(warmupTimer);
                serviceReady = true;
                clearStartupWarmupNotice(true);
            }
            return await Promise.race([operation(), deadline]);
        } catch (error) {
            const retryable = !error.status || error.status >= 500 || error.status === 429;
            const clockAvailable = document.body?.classList?.contains('employee-clock-reconnecting');
            if (!retryable || (Date.now() >= startupDeadline && !clockAvailable)) throw error;
            if (!serviceReady) {
                showStartupWarmupNotice();
                const status = document.querySelector('.startup-warmup-status');
                if (status) status.textContent = 'Still trying to connect. Keep this page open. You don’t need to refresh.';
            }
            await pause(Math.min(retryDelays[attempt] || 10000, Math.max(0, startupDeadline - Date.now())));
        } finally {
            window.clearTimeout(deadlineTimer);
            window.clearTimeout(warmupTimer);
        }
    }
}

let employeeClockPreview = false;
let employeeClockState;
let clockModalsBound = false;
let clockOutTarget;

function initializeClockControls() {
    document.getElementById('recordActivityBtn')?.addEventListener('click', openProjectActivityModal);
    for (const id of ['mainClockInBtn', 'clockInBtn']) document.getElementById(id)?.addEventListener('click', openClockInModal);
    for (const id of ['mainClockOutBtn', 'clockOutBtn', 'sessionClockOutBtn']) document.getElementById(id)?.addEventListener('click', openClockOutModal);
    document.getElementById('clockInForm')?.addEventListener('submit', handleClockIn);
    document.getElementById('clockOutForm')?.addEventListener('submit', handleClockOut);
}

function showEmployeeClockConfirmation(receipt, previousReceipt) {
    if (receipt?.state !== 'confirmed' || !receipt.entry ||
        !['pending', 'needs_review'].includes(previousReceipt?.state) ||
        previousReceipt.payload.actionId !== receipt.payload.actionId) return;
    showRecordedEmployeeClockTime(receipt.payload.type, receipt.entry);
}

function showRecordedEmployeeClockTime(type, entry) {
    const dialog = document.getElementById('employeeClockConfirmation');
    if (!dialog) return false;
    const clockIn = type === 'clock_in';
    const recordedAt = clockIn ? entry.clock_in_at : entry.clock_out_at;
    if (!recordedAt || !Number.isFinite(Date.parse(recordedAt))) return false;
    const time = new Intl.DateTimeFormat('en-PH', {
        timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'medium'
    }).format(new Date(recordedAt));
    dialog.querySelector('h2').textContent = clockIn ? 'Clock-in confirmed' : 'Clock-out confirmed';
    dialog.querySelector('time').dateTime = recordedAt;
    dialog.querySelector('time').textContent = time + ' Manila time';
    if (!dialog.open) {
        const confetti = dialog.querySelector('.employee-clock-confetti');
        if (confetti && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const colors = ['#0ea5af', '#178467', '#f1b85a', '#557dd2'];
            confetti.replaceChildren(...Array.from({ length: 16 }, (_, index) => {
                const piece = document.createElement('span');
                const angle = index * Math.PI / 8;
                const distance = index % 2 ? 112 : 70;
                piece.style.setProperty('--confetti-x', Math.round(Math.cos(angle) * distance) + 'px');
                piece.style.setProperty('--confetti-y', Math.round(Math.sin(angle) * distance * .55) + 'px');
                piece.style.setProperty('--confetti-color', colors[index % colors.length]);
                return piece;
            }));
        }
        dialog.showModal();
    }
    return true;
}

function renderEmployeeClockQueue(state) {
    const previous = employeeClockState;
    employeeClockState = state;
    if (!state && !previous) return;
    const shift = state?.shift;
    AppState.currentSession = shift ? {
        TimeEntryId: shift.id, ClockInAt: shift.startedAt, ProjectId: shift.projectId, Activities: shift.activities || []
    } : null;
    AppState.isClockedIn = Boolean(shift);
    AppState.clockInTime = shift ? new Date(shift.startedAt) : null;
    if (shift && !AppState.timerInterval) startTimer();
    if (!shift) stopTimer();
    if (state && !state.connected) AppState.projects = state.snapshot.projects;
    const receipt = state?.receipt;
    const rejectedDependency = state?.clockIn?.state === 'rejected' && state.clockOut?.state === 'pending';
    if (state?.connected && receipt?.state === 'confirmed' && receipt.entry) {
        const newlyConfirmed = previous?.connected && (previous.receipt?.state !== 'confirmed' ||
            previous.receipt.payload.actionId !== receipt.payload.actionId);
        if (newlyConfirmed) {
            const saved = timeEntryRecord(receipt.entry);
            AppState.timeEntries = [saved, ...AppState.timeEntries.filter(entry => entry.TimeEntryId !== saved.TimeEntryId)];
            if (AppState.currentUser?.Role === 'USER') {
                const verifiedShift = state.snapshot.shift;
                saveEmployeeBootSnapshot(AppState.currentUser.UserId, verifiedShift ? { ClockInAt: verifiedShift.startedAt } : null);
            }
            loadPageSpecificData();
        }
    }
    if (!state) {
        closeModal('clockInModal');
        closeModal('clockOutModal');
        const note = document.getElementById('clockOutNote');
        if (note) note.value = '';
        clockOutTarget = null;
    }
    updateUI();
    const status = document.getElementById('employeeClockQueueStatus');
    if (!status) return;
    if (!state) document.getElementById('employeeClockConfirmation')?.close();
    showEmployeeClockConfirmation(receipt, previous?.receipt);
    const tap = state?.clockOut?.payload || receipt?.payload;
    const action = tap?.type === 'clock_out' ? 'Clock-out' : 'Clock-in';
    const reconnect = document.getElementById('employeeClockReconnect');
    reconnect.hidden = !state || state.connected || Boolean(receipt);
    reconnect.textContent = reconnect.hidden ? '' : state.accepting
        ? 'Reconnecting. You can still use the clock.'
        : 'Reconnecting. Clock controls will return when ACE is online.';
    let message = '';
    let hint = '';
    let tone = 'info';
    if (!state || state.paused) {
        message = state && !state.needsSignIn ? 'Clock unavailable' : 'Sign in to continue';
        hint = state?.paused || 'Any saved clock actions stay on this device.';
        tone = 'attention';
    } else if (state.clockOut && state.clockIn?.state === 'needs_review') {
        message = 'Clock-out saved on this device';
        hint = 'ACE will send it after your clock-in is approved.';
    } else if (rejectedDependency || (state.clockOut && state.clockIn?.state === 'not_submitted')) {
        message = 'Clock-out needs help';
        hint = 'Your clock-out is still saved here. Ask an administrator about your clock-in.';
        if (state.clockIn.reason) hint += ' ' + state.clockIn.reason;
        tone = 'attention';
    } else if (receipt?.state === 'pending') {
        message = action + ' saved on this device';
        hint = 'ACE will send it automatically when it reconnects. ' +
            (tap.type === 'clock_in' ? 'You can keep working.' : 'You don’t need to clock out again.');
    } else if (receipt?.state === 'needs_review') {
        message = receipt.code === 'ACTION_PAYLOAD_MISMATCH' ? action + ' needs help' : action + ' sent for review';
        hint = receipt.code === 'ACTION_PAYLOAD_MISMATCH'
            ? 'Ask an administrator to check this clock action.'
            : 'An administrator needs to check this entry. You can check back here for a decision.';
        tone = 'attention';
    } else if (receipt?.state === 'not_submitted') {
        message = action + ' could not be sent';
        hint = 'It is still saved on this device. Ask an administrator for help.';
        tone = 'attention';
    } else if (receipt?.state === 'dismissed') {
        message = 'Saved clock-out dismissed';
    } else if (receipt?.state === 'rejected') {
        message = action + ' was declined';
        hint = receipt.code === 'SHIFT_NOT_OPEN'
            ? 'Your shift is already closed. Check Recent activity for the recorded time.'
            : 'Ask an administrator if you need help.';
        tone = 'attention';
    } else if (receipt?.state === 'confirmed') {
        message = action + ' confirmed';
        if (receipt.acceptedLate) hint = 'ACE received it later and kept your original time.';
        tone = 'confirmed';
    }
    if (receipt?.reason) hint += (hint ? ' ' : '') + 'Admin note: ' + receipt.reason;
    const panel = document.getElementById('employeeClockReceipt');
    panel.hidden = !message;
    panel.dataset.tone = tone;
    if (status.textContent !== message) status.textContent = message;
    const guidance = document.getElementById('employeeClockQueueHint');
    guidance.hidden = !hint;
    if (guidance.textContent !== hint) guidance.textContent = hint;
    if (state?.clockOut) {
        document.getElementById('currentShiftTitle').textContent = 'Shift ended on this device';
        document.getElementById('currentShiftDescription').textContent = receipt?.state === 'needs_review'
            ? 'Clock In will return after an administrator resolves the review.'
            : 'Clock In will return after ACE confirms this clock-out.';
    }
    document.getElementById('dismissEmployeeClockOut').hidden = !rejectedDependency;
    document.getElementById('refreshEmployeeClockReceipt').hidden = receipt?.state !== 'needs_review';
    document.getElementById('employeeClockSignIn').hidden = Boolean(state && !state.needsSignIn);
    const details = document.getElementById('employeeClockQueueDetails');
    details.hidden = !tap || ['confirmed', 'rejected'].includes(receipt?.state);
    details.textContent = details.hidden ? '' :
        [tap.type === 'clock_in' ? 'Clock-in' : 'Clock-out', new Date(tap.tappedAt).toLocaleString(), tap.note].filter(Boolean).join(' · ');
    const blocked = Boolean(!state || state.paused || (!state.connected && !state.accepting) || state.clockOut || ['not_submitted', 'rejected'].includes(state.clockIn?.state));
    for (const id of ['mainClockInBtn', 'mainClockOutBtn']) document.getElementById(id).disabled = blocked;
    const mobileAction = document.querySelector('[data-mobile-clock-action]');
    if (mobileAction) mobileAction.disabled = blocked;
}

async function readEmployeeClockSnapshot(owner) {
    await refreshUserProjectAssignments();
    const [active] = await loadCurrentEmployeeEntries(owner, { expectedUserId: owner });
    const ids = new Set(AppState.userProjects.filter(item => item.UserId === owner && item.IsActive).map(item => item.ProjectId));
    const projects = AppState.projects.filter(project => ids.has(project.ProjectId) && project.IsActive !== false)
        .map(({ ProjectId, ProjectName }) => ({ ProjectId, ProjectName }));
    return { projects, shift: active ? { id: active.id, startedAt: active.clock_in_at, projectId: active.project_id, activities: active.activities || [] } : null };
}

const employeeBootSnapshotKey = 'ace_employee_boot_shift';
const employeeBootSnapshotMaxAge = 24 * 60 * 60 * 1000;

async function readEmployeeBootSnapshot() {
    try {
        const session = await window.ACEAuth?.cachedAuthSession?.();
        const owner = session?.user?.id;
        if (!owner || !session.access_token || !(session.expires_at > Date.now() / 1000)) return null;
        const profile = JSON.parse(localStorage.getItem('ace_current_user'));
        const saved = JSON.parse(localStorage.getItem(employeeBootSnapshotKey));
        if (profile?.UserId !== owner || profile.Role !== 'USER' || profile.Status !== 'ACTIVE' ||
            saved?.owner !== owner || saved.apiOrigin !== window.ACE_API_URL ||
            !(Date.now() - saved.savedAt >= 0 && Date.now() - saved.savedAt < employeeBootSnapshotMaxAge)) return null;
        return saved;
    } catch { return null; }
}

function saveEmployeeBootSnapshot(owner, shift) {
    try {
        localStorage.setItem(employeeBootSnapshotKey, JSON.stringify({
            owner, apiOrigin: window.ACE_API_URL, savedAt: Date.now(),
            shift: shift ? { ClockInAt: shift.ClockInAt } : null
        }));
    } catch { /* A storage failure falls back to live startup. */ }
}

async function startPublicEmployeeBoot(loginNotice) {
    const cached = loginNotice ? Promise.resolve(null) : readEmployeeBootSnapshot();
    // Start the wake request alongside the local check. The dashboard can
    // continue verification even if this page navigates away first.
    const wake = window.ACEAuth?.checkService?.();
    void wake?.catch(() => {});
    if (!await cached) return false;
    window.location.replace('/user-dashboard');
    return true;
}

async function showEmployeeBootPreview() {
    const card = document.getElementById('employeeStatusPanel');
    if (!card) return;
    const cached = readEmployeeBootSnapshot();
    void window.ACEAuth?.checkService?.().catch(() => {});
    const saved = await cached;
    if (!saved) return;
    const start = saved.shift?.ClockInAt;
    const title = document.getElementById('currentShiftTitle');
    const description = document.getElementById('currentShiftDescription');
    title.classList.remove('data-value-pending');
    description.classList.remove('data-value-pending');
    title.textContent = start ? 'Last verified shift was open' : 'No open shift at last check';
    description.textContent = start
        ? 'Clocked in at ' + new Date(start).toLocaleString() + '. Clock controls will be available once ACE reconnects.'
        : 'Clock controls will be available once ACE reconnects.';
    const main = card.closest('main');
    if (main) main.inert = false;
    const hide = event => {
        if (event.detail === saved.owner) return;
        if (main) main.inert = true;
        document.body.classList.remove('employee-boot-preview');
        document.body.classList.add('app-shell-pending');
    };
    window.addEventListener('ace:auth-account', hide);
    const dismiss = () => {
        window.removeEventListener('ace:auth-account', hide);
        document.body.classList.remove('employee-boot-preview');
    };
    window.addEventListener('ace:app-ready', dismiss, { once: true });
    document.body.classList.add('employee-boot-preview');
    document.body.classList.remove('app-shell-pending');
}

// Initialize App
async function initApp() {
    // The application shell is independent of page data. Keep it resilient so
    // a stale browser preference can never leave an empty sidebar-sized gap.
    try {
        applySuppliedIcons();
        applyStoredAppearance();
        // A previously verified profile is used only to paint the navigation
        // chrome immediately. It never authorizes data or bypasses the /v1/me
        // check below; that remains the source of truth for every refresh.
        mountCachedDashboardShell();
        renderInitialSkeletons();
    } catch (error) {
        console.warn('Recovered from a saved interface preference.', error);
        localStorage.removeItem('ace_current_user');
        localStorage.removeItem('ace_current_session');
    }
    if (isPublicRoute()) {
        initializeNavigation();
        initializeModals();
        initializeForms();
        initializeSelectControls();
        initializeAutocompleteControls();
        initializeUXEnhancements();
        const loginNotice = sessionStorage.getItem('ace_login_notice');
        if (loginNotice) {
            sessionStorage.removeItem('ace_login_notice');
            window.setTimeout(() => showToast(loginNotice, 'warning'), 0);
        }
        clearInitialSkeletons();
        if (await startPublicEmployeeBoot(loginNotice)) return;
        try { await withStartupWarmup(() => loadDatabaseWhenServiceIsReady(resumePublicSession)); }
        catch (error) {
            if (error?.status !== 401 && error?.status !== 403 && !document.querySelector('.shell-startup-warmup:not(.is-startup-complete)')) {
                showToast('ACE could not load your session. Please try signing in again.', 'error');
            }
        }
        return;
    }

    const clockQueue = document.getElementById('employeeClockQueueStatus') ? window.ACEClockQueue : null;
    if (clockQueue) {
        clockQueue.setup(renderEmployeeClockQueue);
        document.getElementById('refreshEmployeeClockReceipt').addEventListener('click', clockQueue.checkReceipt);
        document.getElementById('dismissEmployeeClockOut').addEventListener('click', async () => {
            if (!await window.ACEUI.confirm({
                title: 'Dismiss this saved clock-out?',
                message: 'ACE will keep the details on this device. The clock-out will stay out of attendance records. Ask an administrator about any correction you need.',
                confirmLabel: 'Dismiss saved clock-out'
            })) return;
            try { await clockQueue.dismissBlockedClockOut(); }
            catch (error) { showToast(error.message || 'Could not dismiss the saved clock-out.', 'error'); }
        });
        try {
            if (await clockQueue.restore()) {
                employeeClockPreview = true;
                initializeClockControls();
                initializeModals();
                clockModalsBound = true;
                clearInitialSkeletons();
                document.body.classList.add('employee-clock-reconnecting');
                document.body.classList.remove('app-shell-pending');
                document.querySelector('.app-shell-skeleton')?.remove();
                updateClock();
            }
        } catch (error) { console.info('Could not restore the saved shift.', error); }
    }

    if (!employeeClockPreview) await showEmployeeBootPreview();

    let earlyShellMounted = false;
    const mountVerifiedShell = () => {
        if (earlyShellMounted) return;
        try { earlyShellMounted = initializeAppShell(); }
        catch (error) { console.error('Could not mount the application navigation.', error); }
    };
    window.addEventListener('ace:verified-profile-ready', mountVerifiedShell, { once: true });
    let loaded;
    try {
        loaded = await withStartupWarmup(() => loadDatabaseWhenServiceIsReady());
    } catch (error) {
        document.body.classList.remove('employee-boot-preview');
        // Static files can be requested directly, but protected page
        // content must never be mounted unless the Render API confirms a valid
        // Supabase session.  A missing, expired, or disallowed session belongs
        // on the sign-in page instead of briefly exposing a dashboard shell.
        if (error?.status === 401 || error?.status === 403) {
            sessionStorage.setItem('ace_login_notice', AppState.currentUser?.Status === 'DENIED'
                ? inactiveAccountMessage
                : error.message || 'Unable to load your account.');
            localStorage.removeItem('ace_current_user');
            localStorage.removeItem('ace_current_session');
            sessionStorage.removeItem('ace_login_audited');
            window.location.replace('/login');
            return;
        }
        if (!employeeClockPreview) throw error;
        window.removeEventListener('ace:verified-profile-ready', mountVerifiedShell);
        const retry = document.getElementById('employeeClockReconnect');
        if (!retry.hidden) retry.textContent = 'Still reconnecting. You can save your clock action here.';
        return;
    }
    window.removeEventListener('ace:verified-profile-ready', mountVerifiedShell);
    if (loaded) {
        if (AppState.currentUser?.Role === 'USER' && document.getElementById('employeeStatusPanel')) {
            saveEmployeeBootSnapshot(AppState.currentUser.UserId, AppState.currentSession);
        }
        let shellMounted = earlyShellMounted;
        if (!shellMounted) {
            try { shellMounted = initializeAppShell(); }
            catch (error) { console.error('Could not mount the application navigation.', error); }
        }
        if (!shellMounted) throw new Error('The application navigation could not be initialized.');
        initializeNavigation();
        if (!clockModalsBound) initializeModals();
        initializeForms();
        if (employeeClockState) {
            if (AppState.currentUser?.Role === 'USER') clockQueue.refresh();
            else clockQueue.clear();
        }
        if (clockQueue && AppState.currentUser?.Role === 'USER') {
            const owner = AppState.currentUser.UserId;
            void clockQueue.verified(owner, () => readEmployeeClockSnapshot(owner))
                .then(status => {
                    if (status !== 201) console.info('Queued clock actions are unavailable on this device. Setup status:', status);
                })
                .catch(error => console.info('Could not refresh the clock queue.', error));
        }
        employeeClockPreview = false;
        document.body.classList.remove('employee-clock-reconnecting');
        updateUI();
        startClock();
        loadPageSpecificData();
        initializeSelectControls();
        initializeAutocompleteControls();
        initializeResponsiveTables();
        initializeUXEnhancements();
        startRemarkNotifications();
    }
    clearInitialSkeletons();
    requestAnimationFrame(() => {
        document.body.classList.remove('app-shell-pending');
        document.querySelector('.app-shell-skeleton')?.remove();
        if (loaded) window.dispatchEvent(new CustomEvent('ace:app-ready'));
        if (AppState.employeeHistoryStatus === 'pending') void loadEmployeeHistory();
    });
}

function mountCachedDashboardShell() {
    if (isPublicRoute() || document.body.classList.contains('has-app-shell')) return;
    try {
        const cached = JSON.parse(localStorage.getItem('ace_current_user') || 'null');
        if (!cached || cached.Status !== 'ACTIVE' || !cached.UserId || !cached.Role) return;
        AppState.currentUser = cached;
        initializeAppShell();
    } catch {
        // A damaged cache simply falls back to the protected loading state.
    }
}

// Tables stay semantic on desktop, then become labelled record cards on phones.
// This avoids clipped columns without duplicating data markup for every page.
function initializeResponsiveTables() {
    if (document.body.dataset.responsiveTablesReady === 'true') return;
    document.body.dataset.responsiveTablesReady = 'true';
    // applyTableLabels owns the single mutation observer used by all tables.
    applyTableLabels();
}

function isPublicRoute() {
    if(document.body.dataset.workspacePage==='planning')return false;
    const routeName = (window.location.pathname.split('/').pop() || '').toLowerCase();
    return !routeName || routeName === 'index.html' || routeName === 'login.html' || routeName === 'index' || routeName === 'login';
}

async function resumePublicSession() {
    if (!window.ACEAuth) return;
    const session = await window.ACEAuth.session();
    if (!session) return;
    const { profile } = await window.ACEAuth.request('/v1/me');
    AppState.currentUser = profileRecord(profile);
    AppState.isAuthenticated = true;
    localStorage.setItem('ace_current_user', JSON.stringify(AppState.currentUser));
    if (AppState.currentUser.Status === 'ACTIVE') {
        await recordLoginOnce();
        window.location.replace(AppState.currentUser.Role === 'CLIENT' ? '/client-dashboard?resume=1' : AppState.currentUser.Role === 'ADMIN' ? '/admin-dashboard' : '/user-dashboard');
    } else if (AppState.currentUser.Status === 'DENIED') {
        sessionStorage.setItem('ace_login_notice', inactiveAccountMessage);
    } else {
        sessionStorage.setItem('ace_login_notice', inactiveAccountMessage);
    }
}

async function recordLoginOnce() {
    if (sessionStorage.getItem('ace_login_audited') === 'true' || !window.ACEAuth) return;
    try {
        await window.ACEAuth.request('/v1/auth/session-start', { method: 'POST' });
        sessionStorage.setItem('ace_login_audited', 'true');
    } catch (error) {
        console.warn('Could not record login audit event.', error);
    }
}

function redirectAuthenticatedPublicRoute() {
    const routeName = (window.location.pathname.split('/').pop() || '').toLowerCase();
    const isPublicRoute = !routeName || routeName === 'index.html' || routeName === 'login.html' || routeName === 'index' || routeName === 'login';
    if (!isPublicRoute || AppState.currentUser?.Status !== 'ACTIVE') return;
    window.location.replace(AppState.currentUser.Role === 'CLIENT' ? '/client-dashboard?resume=1' : AppState.currentUser.Role === 'ADMIN' ? '/admin-dashboard' : '/user-dashboard');
}

function applyStoredAppearance() {
    try {
        const appearance = JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
        document.documentElement.dataset.fontSize = appearance.fontSize || 'medium';
        applyTheme(appearance.theme || 'light');
        document.body.classList.toggle('compact-mode', Boolean(appearance.compact));
    } catch (error) {
        document.documentElement.dataset.fontSize = 'medium';
        applyTheme('light');
    }
}

function applyTheme(theme) {
  if(document.documentElement.classList.contains('marketing-dark-only')){ document.documentElement.dataset.theme='dark'; return; }
    const root = document.documentElement;
    const preference = root.classList.contains('public-light-theme') ? 'light'
        : root.classList.contains('public-system-theme') ? 'system' : theme;
    const resolvedTheme = preference === 'system' ? (systemThemeMedia.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.dataset.themePreference = preference;
}

const systemThemeMedia = window.matchMedia('(prefers-color-scheme: dark)');
if (systemThemeMedia.addEventListener) {
    systemThemeMedia.addEventListener('change', () => {
        if (document.documentElement.dataset.themePreference === 'system') applyTheme('system');
    });
}

function renderInitialSkeletons() {
    window.ACERenderInitialSkeletons?.();
}

function clearInitialSkeletons() {
    const main = document.querySelector('main.main-content');
    if (main) { main.inert = false; main.removeAttribute('aria-busy'); }
    document.querySelectorAll('.data-value-pending').forEach(node => node.classList.remove('data-value-pending'));
    document.querySelectorAll('[data-skeleton="true"]').forEach(node => {
        if (node.querySelector('.skeleton')) node.innerHTML = '';
        delete node.dataset.skeleton;
    });
    document.querySelectorAll('.skeleton:not(.data-loading-line)').forEach(node => node.classList.remove('skeleton'));
}

function emptyState(title, message, actionLabel = '', actionHref = '') {
    const action = actionLabel ? `<a class="btn btn-primary" href="${actionHref || '#'}">${actionLabel}</a>` : '';
    return `<div class="empty-state"><div class="empty-state-icon">${suppliedIconMarkup('folder')}</div><h3>${title}</h3><p>${message}</p>${action}</div>`;
}

function analyticsEmpty(title, message, iconName = 'chart-column-big') {
    return `<div class="analytics-empty"><span class="analytics-empty-icon">${suppliedIconMarkup(iconName)}</span><div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(message)}</p></div></div>`;
}

// Responsive table cards use the column heading as their label.  Keeping this
// automatic means dynamically-rendered admin, employee, and report rows stay
// understandable on a phone without every renderer duplicating markup.
function applyTableLabels(root = document) {
    const tables = [root.matches?.('table') ? root : null, ...(root.querySelectorAll?.('table') || [])].filter(Boolean);
    tables.forEach(table => {
        const headings = [...table.querySelectorAll('thead th')].map(cell => cell.textContent.trim());
        if (!headings.length) return;
        table.querySelectorAll('tbody tr').forEach(row => {
            [...row.children].forEach((cell, index) => {
                if (cell.tagName !== 'TD' || cell.hasAttribute('colspan')) return;
                const label = headings[index];
                if (label && !cell.dataset.label) cell.dataset.label = label;
            });
        });
    });
}

// Related work stays in actual pages, not local-only tabs. This preserves
// refresh, browser history, and shareable links while keeping the sidebar calm.
const workspacePageGroups = {
people:[['Users','users.html'],['Invitations','invitations.html'],['Client access','client-access.html'],['Archived users','deleted-users.html'],['Departments','departments.html']],
work:[['Projects & campaigns','projects.html'],['Schedules','shift-planning/'],['Time entries','admin-time-entries.html'],['Holidays','holidays.html']],
insights:[['Reports','reports.html'],['Individual reports','individual-reports.html']]
};
window.ACEMountRelatedPageTabs = function() {
 if(AppState.currentUser?.Role!=='ADMIN'&&!document.body.dataset.adminView)return;
 const normalize=href=>href.replace(/^\/|\/$/g,'').replace(/\.html$/,'');
 const route=normalize(location.pathname);
 const key=route==='schedule-flex'?'work':Object.keys(workspacePageGroups).find(k=>workspacePageGroups[k].some(([,href])=>normalize(href)===route));
 if(!key)return;
 let nav=document.getElementById('adminSectionTabs')||document.getElementById('workspaceSectionTabs');
 if(!nav){const anchor=document.querySelector('.admin-page-toolbar, .access-page-heading, .planning-heading, .scheduling-area-header, .reports-header, .admin-section-header');const wrap=document.querySelector('.admin-section-wrap, main.main-content');if(!anchor&&!wrap)return;nav=document.createElement('nav');nav.id='workspaceSectionTabs';if(anchor)anchor.after(nav);else wrap.prepend(nav);}
 nav.className='admin-section-tabs workspace-section-tabs';nav.setAttribute('aria-label',key+' pages');
 nav.innerHTML=workspacePageGroups[key].map(([label,href])=>'<a href="/'+href+'"'+((normalize(href)===route||(route==='schedule-flex'&&href==='shift-planning/'))?' aria-current="page"':'')+'>'+escapeHtml(label)+'</a>').join('');
};
function mountRelatedPageTabs(){window.ACEMountRelatedPageTabs();}
window.ACEPrepareCardTips = root => initializeCardTips(root);

// Move supporting copy into a shared help tip for compact workspace headers.
const cardTipHeaders = [
    '.dashboard-section-heading', '.admin-section-header', '.employee-section-heading',
    '.schedule-card-heading', '.table-header', '.active-entries-heading-copy',
    '.settings-header', '.reports-header', '.shell-sidebar-updates-panel'
].join(',');
let cardTipSequence = 0;
let openCardTip;
let pinnedCardTip;

function closeCardTip() {
    if (!openCardTip) return;
    const { tip } = openCardTip;
    openCardTip = null;
    pinnedCardTip = null;
    if (tip.matches(':popover-open')) tip.hidePopover();
    tip.hidden = true;
}

function showCardTip(control) {
    if (openCardTip?.button === control.button) return;
    closeCardTip();
    const { button, tip, description } = control;
    tip.textContent = description.textContent.trim();
    if (!tip.textContent) return;
    tip.hidden = false;
    if (tip.showPopover) tip.showPopover();
    const anchor = button.getBoundingClientRect();
    const width = tip.offsetWidth;
    const left = Math.max(8, Math.min(anchor.left, document.documentElement.clientWidth - width - 8));
    const top = anchor.bottom + tip.offsetHeight + 8 < window.innerHeight
        ? anchor.bottom + 6 : Math.max(8, anchor.top - tip.offsetHeight - 6);
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
    openCardTip = control;
}

function initializeCardTips(root) {
    const headers = new Set(root.querySelectorAll(cardTipHeaders));
    const parentHeader = root.closest?.(cardTipHeaders);
    if (parentHeader) headers.add(parentHeader);
    headers.forEach(header => {
        if (header.dataset.cardTipReady) return;
        const heading = header.querySelector(':scope > h1, :scope > h2, :scope > div > h1, :scope > div > h2');
        if (!heading) return;
        const description = heading.nextElementSibling || (heading.parentElement !== header ? heading.parentElement.nextElementSibling : null);
        if (!description?.matches('p:not([role]):not([aria-live])') || !description.textContent.trim()) return;

        header.dataset.cardTipReady = 'true';
        const titleRow = document.createElement('div');
        titleRow.className = 'card-heading-line';
        heading.before(titleRow);
        titleRow.append(heading);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'card-tip-button';
        button.setAttribute('aria-label', 'About ' + heading.textContent.trim());
        button.innerHTML = suppliedIconMarkup('info', 'ui-icon');
        if (!description.id) description.id = 'aceCardTip' + (++cardTipSequence);
        button.setAttribute('aria-describedby', description.id);
        description.hidden = true;
        description.classList.add('card-tip-source');
        titleRow.append(button);

        const tip = document.createElement('span');
        tip.className = 'card-tip-popup';
        tip.setAttribute('aria-hidden', 'true');
        tip.setAttribute('popover', 'manual');
        tip.hidden = true;
        titleRow.append(tip);
        const control = { button, tip, description };
        button.addEventListener('pointerenter', event => {
            if (event.pointerType !== 'touch') showCardTip(control);
        });
        button.addEventListener('pointerleave', () => {
            if (openCardTip === control && pinnedCardTip !== control && document.activeElement !== button) closeCardTip();
        });
        button.addEventListener('focus', () => showCardTip(control));
        button.addEventListener('blur', () => {
            if (openCardTip === control) closeCardTip();
        });
        button.addEventListener('click', () => {
            if (pinnedCardTip === control) { closeCardTip(); return; }
            showCardTip(control);
            if (openCardTip === control) pinnedCardTip = control;
        });
    });
}

document.addEventListener('pointerdown', event => {
    if (openCardTip && !openCardTip.button.contains(event.target)) closeCardTip();
}, true);
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && openCardTip) {
        event.preventDefault();
        closeCardTip();
    }
});
window.addEventListener('scroll', closeCardTip, { capture: true, passive: true });
window.addEventListener('resize', closeCardTip);

function initializeUXEnhancements() {
    initializeCardTips(document);
    mountRelatedPageTabs();
    document.querySelectorAll('.modal').forEach(modal => {
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-hidden', modal.classList.contains('active') ? 'false' : 'true');
        const title = modal.querySelector('.modal-title');
        if (title) {
            if (!title.id) title.id = `${modal.id || 'modal'}Title`;
            modal.setAttribute('aria-labelledby', title.id);
        }
    });
    document.querySelectorAll('.faq-question').forEach(question => {
        question.setAttribute('type', 'button');
        question.setAttribute('aria-expanded', question.classList.contains('active') ? 'true' : 'false');
    });
    document.querySelectorAll('.table-container').forEach(container => {
        if (!container.closest('.table-responsive') && container.querySelector('table')) {
            container.setAttribute('tabindex', '0');
            container.setAttribute('aria-label', 'Scrollable data table');
        }
    });
    applyTableLabels();
    if (!window.__aceTableLabelObserver) {
        window.__aceTableLabelObserver = new MutationObserver(mutations => {
            const roots = new Set();
            mutations.forEach(mutation => mutation.addedNodes.forEach(node => {
                if (node.nodeType === Node.ELEMENT_NODE) roots.add(node);
            }));
            roots.forEach(root => {
                applyTableLabels(root.closest?.('table') || root);
                if (root.isConnected) initializeCardTips(root);
            });
            mutations.forEach(({ target }) => {
                if (target.id === 'sectionDescription') initializeCardTips(target);
            });
        });
        window.__aceTableLabelObserver.observe(document.body, { childList: true, subtree: true });
    }
    document.querySelectorAll('.empty-state .btn[href="#"]').forEach(button => {
        button.addEventListener('click', event => {
            event.preventDefault();
            const clockButton = document.getElementById('mainClockInBtn') || document.getElementById('clockInBtn');
            clockButton?.click();
        });
    });

    // Warm internal pages before navigation so sidebar changes feel immediate.
    document.querySelectorAll('a[href$=".html"], a[href*=".html?"]').forEach(link => {
        if (link.dataset.prefetchReady) return;
        link.dataset.prefetchReady = 'true';
        const prefetch = () => {
            if (link.dataset.prefetched) return;
            link.dataset.prefetched = 'true';
            const preload = document.createElement('link');
            preload.rel = 'prefetch';
            preload.href = link.href;
            document.head.appendChild(preload);
        };
        link.addEventListener('pointerenter', prefetch, { once: true });
        link.addEventListener('touchstart', prefetch, { once: true, passive: true });
    });
}

// Authenticated pages share one long-lived shell. Internal navigation swaps
// only <main>; sidebar, top bar, and their event handlers stay mounted.
function installPageFadeNavigation() {
    if (document.body.dataset.pageFadeReady === 'true') return;
    document.body.dataset.pageFadeReady = 'true';
    let navigating = false;
    const routeModules={'people-directories.js':'mountPeopleDirectories','deleted-users.js':'mountDeletedUsers','schedule-flex.js':'mountScheduleFlex','deleted-time-entries.js':'mountDeletedTimeEntries','individual-reports.js':'mountIndividualReports','employee-profile.js':'mountEmployeeProfile','client-access-admin.js':'mountClientAccess','admin-sections.js':'renderAdminSection','shift-planning.js':'mountShiftPlanning'};
    const aliases={'people-directories':'people-directories.js','archived-users':'deleted-users.js','work-hours':'schedule-flex.js','deleted-entries':'deleted-time-entries.js','individual-reports':'individual-reports.js','employee-profile':'employee-profile.js','client-access':'client-access-admin.js','admin-sections':'admin-sections.js','shift-planning':'shift-planning.js'};
    const globals={'api-config.js':'core','supabase.js':'core','supabase-auth.js':'core','script.js':'core','xlsx.js':'core','sidebar.js':'core','initial-skeletons.js':'core','select-controls.js':'select','client-date-controls.js':'calendar','onboarding-config.js':'onboarding-config','onboarding.js':'onboarding'};
    const sourceName=node=>aliases[node.dataset.aceModule]||new URL(node.getAttribute('src'),location.href).pathname.split('/').pop();
    const globalName=node=>node.dataset.aceGlobal||globals[sourceName(node)];
    const loadScript=async(src)=>{if([...document.scripts].some(node=>node.src===src))return;await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=reject;document.head.appendChild(script);});};
    const mountRouteModule = async (doc,base) => {
      for(const node of doc.querySelectorAll('script[src]')){
       const name=sourceName(node),shared=globalName(node),src=new URL(node.getAttribute('src'),base).href;
       if(shared){const ready=shared==='core'||shared==='select'&&window.initializeSelectControls||shared==='calendar'&&window.ACECalendar||shared==='onboarding-config'&&window.ACELearningCatalog||shared==='onboarding'&&window.ACEOnboarding;if(!ready)await loadScript(src);continue;}
       const mountName=routeModules[name];if(!mountName)throw Error('Unsupported route module');
       if(!window[mountName])await loadScript(src);await window[mountName]?.();
      }
    };
    const routeKey=url=>url.pathname.replace(/\/$/,'').split('/').pop().replace(/\.html$/i,'').toLowerCase();
    const updateShellRoute = destination => {
        const currentFile=routeKey(destination),routeFile=currentFile+'.html';
        document.querySelectorAll('.shell-link').forEach(link => {
            const linkUrl=new URL(link.href,document.baseURI),linkFile=routeKey(linkUrl);
            const active=linkFile==='shift-planning'&&AppState.currentUser?.Role==='ADMIN'&&['shift-planning','schedule-flex'].includes(currentFile)?true:linkFile===currentFile&&(currentFile!=='shift-planning'||linkUrl.searchParams.has('mine')===destination.searchParams.has('mine'));
            link.classList.toggle('active', active);
            if (active) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
        document.querySelectorAll('.shell-nav-group').forEach(group => {
            const hasActiveChild = Boolean(group.querySelector('.shell-link.active'));
            group.classList.toggle('has-active-route', hasActiveChild);
            const toggle = group.querySelector('.shell-nav-group-toggle');
            const items = group.querySelector('.shell-nav-group-items');
            if (hasActiveChild && toggle && items) {
                items.hidden = false;
                group.classList.add('is-open');
                toggle.setAttribute('aria-expanded', 'true');
            }
        });
        document.querySelectorAll('.employee-bottom-nav-item[href]').forEach(link => {
            const linkFile = (new URL(link.href, window.location.href).pathname.split('/').pop() || '').toLowerCase();
            const active = linkFile === currentFile;
            link.classList.toggle('is-active', active);
            if (active) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
        const moreButton = document.querySelector('[data-bottom-nav-more]');
        const moreIsActive = ['settings.html','shift-planning.html'].includes(routeFile);
        moreButton?.classList.toggle('is-active', moreIsActive);
        if (moreIsActive) moreButton?.setAttribute('aria-current', 'page');
        else moreButton?.removeAttribute('aria-current');
        window.ACECloseMobileNavigation?.({ restoreFocus: false });
    };

    const updateBottomNavRoute = destination => {
        const currentFile = (destination.pathname.split('/').pop() || '').toLowerCase();
        document.querySelectorAll('.employee-bottom-nav-item[href]').forEach(link => {
            const linkFile = (new URL(link.href, window.location.href).pathname.split('/').pop() || '').toLowerCase();
            const active = linkFile === currentFile;
            link.classList.toggle('is-active', active);
            if (active) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
        const moreButton = document.querySelector('[data-bottom-nav-more]');
        const moreIsActive = currentFile === 'settings.html';
        moreButton?.classList.toggle('is-active', moreIsActive);
        if (moreIsActive) moreButton?.setAttribute('aria-current', 'page');
        else moreButton?.removeAttribute('aria-current');
    };

    const runMountedPage = async doc => {
      if(document.body.dataset.workspacePage==='planning'){initializeSelectControls();return;}
      applySuppliedIcons();initializeNavigation();initializeModals();initializeForms();initializeUXEnhancements();initializeResponsiveTables();updateUI();startClock();
      if(![...doc.querySelectorAll('script[src]')].some(node=>routeModules[sourceName(node)]))loadPageSpecificData();
      initializeSelectControls();initializeAutocompleteControls();
    };

    const navigateDashboardRoute = async (href, push = true) => {
        const destination = new URL(href, document.baseURI || window.location.href);
        const requiresHistory = /\/(?:time-entries|remarks)(?:\.html)?\/?$/i.test(destination.pathname);
        const employeeClockPage = /\/user-dashboard(?:\.html)?\/?$/i.test(destination.pathname);
        if (AppState.currentUser?.Role === 'CLIENT' || document.body.dataset.workspacePage === 'client' || navigating || employeeClockPage || (requiresHistory && AppState.employeeHistoryStatus !== 'ready') ||
            destination.origin !== window.location.origin || !document.body.classList.contains('has-app-shell')) {
            window.location.assign(destination.href);
            return;
        }
        navigating = true;
        const main = document.querySelector('main.main-content');
        if (!main) { window.location.assign(destination.href); return; }
        const isEmployeeNavigation = document.body.dataset.userRole === 'employee';
        updateBottomNavRoute(destination);
        main.classList.add('is-route-loading');
        main.setAttribute('aria-busy', 'true');
        try {
            const response = await fetch(destination.href, { credentials: 'same-origin' });
            if (!response.ok) throw new Error(`Could not load ${destination.pathname}`);
            const parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
            const nextMain = parsed.querySelector('main.main-content');
            if (!nextMain) throw new Error('The selected dashboard page is unavailable.');
            const unsupported=[...parsed.querySelectorAll('script[src]')].find(node=>!globalName(node)&&!routeModules[sourceName(node)]);
            if(unsupported){window.location.assign(destination.href);return;}
            const wasPlanning=document.body.dataset.workspacePage==='planning',nextPlanning=parsed.body.dataset.workspacePage==='planning';
            if(wasPlanning)window.unmountShiftPlanning?.();
            if(push)history.pushState({aceDashboard:true},'',destination.href);
            const parsedBase=parsed.querySelector('base[href]'),routeBase=new URL(parsedBase?.getAttribute('href')||'.',destination.href);
            let base=document.querySelector('base');
            if(parsedBase){if(!base){base=document.createElement('base');document.head.prepend(base);}base.href=routeBase.href;base.dataset.aceNavBase='true';}
            else if(base&&(wasPlanning||base.dataset.aceNavBase))base.remove();
            for(const style of parsed.querySelectorAll('link[rel="stylesheet"]')){const href=new URL(style.getAttribute('href'),routeBase).href;if(![...document.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===href)){await new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href=href;link.onload=resolve;link.onerror=reject;document.head.appendChild(link);});}}
            document.body.classList.toggle('planning-page',nextPlanning);
            if(nextPlanning)document.body.dataset.workspacePage='planning';else delete document.body.dataset.workspacePage;
            main.className=nextMain.className;
            for(const key of Object.keys(main.dataset))delete main.dataset[key];
            for(const [key,value]of Object.entries(nextMain.dataset))main.dataset[key]=value;
            main.innerHTML=nextMain.innerHTML;
            const nextView=parsed.body.dataset.adminView;if(nextView)document.body.dataset.adminView=nextView;else delete document.body.dataset.adminView;
            document.title=parsed.title||document.title;updateShellRoute(destination);
            await runMountedPage(parsed);await mountRouteModule(parsed,routeBase);
            const reviewSection = destination.hash === '#reviewAlertsSection' && document.getElementById('reviewAlertsSection');
            if (reviewSection) reviewSection.scrollIntoView({ block: 'start' });
            else window.scrollTo({ top: 0, behavior: 'auto' });
            window.dispatchEvent(new CustomEvent('ace:route-ready'));
        } catch (error) {
            console.warn('Dashboard content navigation fell back to a normal page load.', error);
            if (isEmployeeNavigation) updateBottomNavRoute(new URL(window.location.href));
            window.location.assign(destination.href);
            return;
        } finally {
            main.removeAttribute('aria-busy');
            main.classList.remove('is-route-loading');
            navigating = false;
        }
    };

    window.ACEDashboardNavigate = navigateDashboardRoute;

    document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || navigating || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (link.target || link.hasAttribute('download')) return;
        if(AppState.currentUser?.Role==='CLIENT'||document.body.dataset.workspacePage==='client')return;

        const destination = new URL(link.href, window.location.href);
        const current = new URL(window.location.href);
        const sameDocument = destination.origin === current.origin
            && destination.pathname === current.pathname
            && destination.search === current.search;
        if (destination.origin !== current.origin || sameDocument || !document.body.classList.contains('has-app-shell')) return;

        event.preventDefault();
        void navigateDashboardRoute(destination.href);
    });

    window.addEventListener('popstate', () => {
        if (document.body.classList.contains('has-app-shell')) void navigateDashboardRoute(window.location.href, false);
    });
}

// Shared application shell for every authenticated page.
function initializeAppShell() {
    if (document.body.classList.contains('has-app-shell')) return true;
    const routeName = (window.location.pathname.split('/').pop() || '').toLowerCase();
    // Render rewrites clean URLs to the deployed .html files. Normalize both
    // forms before selecting the application shell.
    const isPlanning=document.body.dataset.workspacePage==='planning';
    const isClientDashboard=document.body.dataset.workspacePage==='client';
    const isClient=(isPlanning||isClientDashboard)&&AppState.currentUser?.Role==='CLIENT';
    const file = isPlanning?'shift-planning.html':routeName && !routeName.includes('.') ? `${routeName}.html` : routeName;
    const adminFiles = ['client-access.html', 'admin-dashboard.html', 'admin-management.html', 'employee-profile.html', 'time-entry-details.html', 'users.html', 'deleted-users.html', 'invitations.html', 'departments.html', 'projects.html', 'schedule-flex.html', 'admin-time-entries.html', 'deleted-time-entries.html', 'reports.html', 'individual-reports.html', 'audit-logs.html', 'chatbot-inquiry.html', 'queued-clock-reviews.html'];
    const employeeFiles = ['user-dashboard.html', 'time-entries.html', 'remarks.html', 'holidays.html', 'settings.html'];
    if (AppState.currentUser?.Role === 'CLIENT' && !isClient) { window.location.replace('/client-dashboard'); return false; }
    const isSharedSettings = file === 'settings.html';
    const isAdmin = (isPlanning&&AppState.currentUser?.Role==='ADMIN') || adminFiles.includes(file) || ((isSharedSettings || file === 'holidays.html') && AppState.currentUser?.Role === 'ADMIN');
    const isEmployee = (employeeFiles.includes(file)||(isPlanning||isClientDashboard)&&AppState.currentUser?.Role==='USER') && !isAdmin;
    if (!isAdmin && !isEmployee && !isClient) return true;
    if (AppState.currentUser && isAdmin && AppState.currentUser.Role !== 'ADMIN') {
        window.location.replace('/user-dashboard');
        return false;
    }
    if (AppState.currentUser && isEmployee && AppState.currentUser.Role === 'ADMIN') {
        window.location.replace('/admin-dashboard');
        return false;
    }

    const icons = { dashboard: 'layout-panel-top', users: 'users', mail: 'mail', building: 'building', folder: 'folder', archive: 'archive', document: 'file-text', clock: 'timer', calendar: 'calendar-days', schedule: 'clock', chart: 'chart-column-big', audit: 'brick-wall-shield', download: 'download', settings: 'settings', remarks: 'message-circle-more', logout: 'log-out', chevron: 'chevron-left' };
    const icon = name => suppliedIconMarkup(icons[name], 'shell-icon');
    const adminGroups = [
        ['Workspace', [['admin-dashboard.html', 'dashboard', 'Dashboard']]],
        ['People', [['users.html', 'users', 'Users'], ['client-access.html', 'users', 'Client access'], ['deleted-users.html', 'archive', 'Archived users'], ['departments.html', 'building', 'Departments']]],
        ['Work', [['projects.html', 'folder', 'Projects & Campaign'], ['shift-planning/', 'schedule', 'Schedules'], ['admin-time-entries.html', 'clock', 'Time entries'], ['holidays.html', 'calendar', 'Holidays']]],
        ['Insights', [['reports.html', 'chart', 'Reports'], ['individual-reports.html', 'document', 'Individual reports']]],
        ['Administration', [...(AppState.currentUser?.IsHeadAdmin ? [['chatbot-inquiry.html', 'remarks', 'Help inquiry archive']] : []), ['audit-logs.html', 'audit', 'Audit log'], ['settings.html', 'settings', 'Settings']]]
    ];
    const employeeGroups = [
        ['Workspace', [['user-dashboard.html', 'dashboard', 'Dashboard']]],
        ['Work', [...(AppState.currentUser?.HasManagerAccess ? [['client-dashboard', 'users', 'Team attendance'], ['shift-planning/', 'calendar', 'Schedules']] : []), ['time-entries.html', 'clock', 'My time entries'], ['shift-planning/?mine=1', 'calendar', 'My shifts'], ['remarks.html', 'remarks', 'Remarks'], ['holidays.html', 'calendar', 'Holidays']]],
        ['Account', [['settings.html', 'settings', 'Settings']]]
    ];
    const clientGroups=[['Workspace',[['client-dashboard','dashboard','Today’s attendance'],['client-history','clock','History'],['client-employees','users','Employees']]],['Work',[['shift-planning/','calendar','Plan shifts']]]];
    const groups = isClient?clientGroups:isAdmin ? adminGroups : employeeGroups;
    const user = AppState.currentUser || { FullName: isAdmin ? 'ACE Administrator' : 'ACE Employee', Role: isAdmin ? 'ADMIN' : 'USER' };
    const initials = String(user.FullName || '').split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase();
    const unreadRemarks = !isAdmin ? AppState.adminRemarks.filter(remark => !remark.SeenAt).length : 0;
    const minePlanning=isPlanning&&AppState.currentUser?.Role==='USER'&&(!AppState.currentUser.HasManagerAccess||new URLSearchParams(location.search).has('mine'));
    const isActiveRoute=href=>isClientDashboard&&['client-dashboard','client-history','client-employees'].includes(href)?href+'.html'===file:file==='schedule-flex.html'&&AppState.currentUser?.Role==='ADMIN'&&href.startsWith('shift-planning/')?true:isPlanning&&href.startsWith('shift-planning/')?(minePlanning?href.includes('mine=1'):!href.includes('mine=1')):file===href;
    const links = groups.map(([groupLabel, items]) => { const collapsible = isAdmin && (groupLabel === 'People' || groupLabel === 'Work'); const groupKey = `ace_sidebar_group_${groupLabel.toLowerCase().replace(/\s+/g, '-')}`; const groupId = `shell-nav-group-${groupLabel.toLowerCase().replace(/\s+/g, '-')}`; const hasActive = items.some(([href]) => isActiveRoute(href)); const open = hasActive || localStorage.getItem(groupKey) === '1' || groupLabel === 'Workspace'; const header = collapsible ? `<button class="shell-nav-label shell-nav-group-toggle" type="button" aria-expanded="${open}" aria-controls="${groupId}" aria-label="${open ? 'Collapse' : 'Expand'} ${groupLabel}"><span>${groupLabel}</span><b aria-hidden="true">${suppliedIconMarkup('chevron-right', 'shell-nav-group-chevron')}</b></button>` : `<p class="shell-nav-label">${groupLabel}</p>`; const railButton = collapsible ? `<button class="shell-folded-group" type="button" title="${groupLabel}" aria-label="${groupLabel} pages" aria-expanded="false" aria-controls="shellGroupFlyout">${suppliedIconMarkup(groupLabel === 'People' ? 'hierarchy' : 'briefcase', 'shell-icon')}${suppliedIconMarkup('chevron-right', 'shell-folded-chevron')}</button>` : ''; return `<section class="shell-nav-group${collapsible ? ' shell-nav-group--collapsible' : ''}${hasActive ? ' has-active-route' : ''}${collapsible && open ? ' is-open' : ''}" aria-label="${groupLabel}" data-group-label="${groupLabel}"${collapsible ? ` data-group-key="${groupKey}"` : ''}>${header}${railButton}<div class="shell-nav-group-items" id="${groupId}"${collapsible && !open ? ' hidden' : ''}>${items.map(([href, iconName, label]) => {
        const active = isActiveRoute(href) || (file === 'admin-management.html' && new URLSearchParams(location.search).get('view') === href.replace('.html', '').replace('admin-time-entries', 'entries').replace('audit-logs', 'audit'));
        const remarkBadge = href === 'remarks.html' && unreadRemarks ? `<b class="shell-notification-badge" aria-label="${unreadRemarks} new administrator remark${unreadRemarks === 1 ? '' : 's'}">${unreadRemarks > 9 ? '9+' : unreadRemarks}</b>` : '';
        return `<a class="shell-link${active ? ' active' : ''}" href="${href}" title="${label}"${active ? ' aria-current="page"' : ''}>${icon(iconName)}<span class="shell-label">${label}</span>${remarkBadge}</a>`;
    }).join('')}</div></section>`; }).join('');

    document.body.classList.add('has-app-shell');
    document.body.dataset.userRole = isClient?'client':isAdmin ? 'admin' : 'employee';
    document.body.classList.toggle('client-portal',isClient||isClientDashboard);
    if (isSharedSettings && isAdmin) {
        const title = document.querySelector('.settings-title');
        const subtitle = document.querySelector('.settings-subtitle');
        if (title) title.textContent = 'Administrator Settings';
        if (subtitle) subtitle.textContent = 'Manage your administrator account and workspace preferences';
    }
    const sidebar = document.createElement('aside');
    sidebar.className = 'app-sidebar';
    sidebar.id = 'appSidebar';
    sidebar.innerHTML = `<div class="shell-brand"><a href="${isClient?'/client-dashboard':isAdmin ? 'admin-dashboard.html' : 'user-dashboard.html'}" aria-label="ACE Outsource Solutions"><span class="ace-logo-mark" aria-hidden="true"></span></a><button class="shell-collapse" type="button" aria-label="Collapse sidebar">${icon('chevron')}</button></div><nav class="shell-nav" aria-label="${isClient?'Client':isAdmin ? 'Administrator' : 'Employee'} navigation">${links}</nav><div class="shell-account-wrap"><button class="shell-account" type="button" aria-label="Open account menu" aria-expanded="false" aria-controls="shellAccountMenu"><span class="shell-avatar">${user.ProfilePictureUrl ? `<img src="${escapeHtml(user.ProfilePictureUrl)}" alt="">` : escapeHtml(initials)}</span><span class="shell-user"><strong>${escapeHtml(user.FullName)}</strong><span>${isClient?'Client':isAdmin ? 'Administrator' : 'Employee'}</span></span>${suppliedIconMarkup('chevrons-up-down', 'shell-icon shell-account-menu-icon')}</button><div class="shell-account-menu" id="shellAccountMenu" role="menu" hidden><a href="${isClient?'/client-dashboard?account=1':'settings.html'}" role="menuitem">${suppliedIconMarkup('settings', 'shell-icon')}<span>Profile &amp; settings</span></a><button type="button" role="menuitem" data-open-learning>${suppliedIconMarkup('info', 'shell-icon')}<span>Learning Center</span></button><button type="button" role="menuitem" data-account-logout>${suppliedIconMarkup('log-out', 'shell-icon')}<span>Sign out</span></button></div></div>`;
    const sidebarUpdates = document.createElement('section');
    sidebarUpdates.className = 'shell-sidebar-updates';
    sidebarUpdates.setAttribute('aria-label', isAdmin ? 'Time-entry alerts' : 'Recent notifications');
    sidebar.querySelector('.shell-account-wrap').before(sidebarUpdates);
    const overlay = document.createElement('button');
    overlay.className = 'shell-overlay'; overlay.type = 'button'; overlay.setAttribute('aria-label', 'Close navigation');
    const mobileToggle = document.createElement('button');
    mobileToggle.className = 'shell-mobile-toggle'; mobileToggle.type = 'button'; mobileToggle.setAttribute('aria-label', 'Open navigation'); mobileToggle.setAttribute('aria-expanded', 'false'); mobileToggle.setAttribute('aria-controls', 'appSidebar');
    mobileToggle.innerHTML = suppliedIconMarkup('menu', 'shell-icon');
    const topbar = document.createElement('header');
    topbar.className = 'shell-topbar';
    topbar.innerHTML = `<div class="shell-topbar-search-wrap"><label class="shell-topbar-search" for="shellGlobalSearch" title="Search workspace (Ctrl+K)">${suppliedIconMarkup('search', 'shell-icon')}<input id="shellGlobalSearch" type="search" role="combobox" aria-label="Search the workspace. Press Control K to focus." aria-keyshortcuts="Control+K Meta+K" aria-autocomplete="list" aria-expanded="false" aria-controls="shellGlobalResults" autocomplete="off" placeholder="${isAdmin ? 'Search workspace, people, projects…' : 'Search workspace, projects, help…'}"></label><div class="shell-global-results" id="shellGlobalResults" role="listbox" hidden></div></div><div class="shell-topbar-actions"><button class="shell-topbar-icon-button shell-theme-toggle" type="button" aria-label="Switch to dark mode" title="Switch to dark mode"></button><div class="shell-topbar-notification-wrap"><button class="shell-topbar-icon-button" type="button" aria-label="Open notifications" aria-expanded="false" aria-controls="shellNotificationMenu">${suppliedIconMarkup('bell', 'shell-icon')}<b class="shell-topbar-badge" hidden>0</b></button><div class="shell-topbar-menu shell-notification-menu" id="shellNotificationMenu" role="menu" hidden></div></div><div class="shell-topbar-account-wrap"><button class="shell-topbar-user-button" type="button" aria-label="Open account menu" aria-expanded="false" aria-controls="shellTopbarAccountMenu"><span class="shell-avatar">${user.ProfilePictureUrl ? `<img src="${escapeHtml(user.ProfilePictureUrl)}" alt="">` : escapeHtml(initials)}</span><span class="shell-topbar-user-name">${escapeHtml(user.FullName)}</span>${suppliedIconMarkup('chevron-down', 'shell-icon')}</button><div class="shell-topbar-menu shell-topbar-account-menu" id="shellTopbarAccountMenu" role="menu" hidden><a href="${isClient?'/client-dashboard?account=1':'settings.html'}" role="menuitem">${suppliedIconMarkup('settings', 'shell-icon')}<span>Profile &amp; settings</span></a><button type="button" role="menuitem" data-open-learning>${suppliedIconMarkup('info', 'shell-icon')}<span>Learning Center</span></button><button type="button" role="menuitem" data-topbar-logout>${suppliedIconMarkup('log-out', 'shell-icon')}<span>Sign out</span></button></div></div></div>`;
    document.body.prepend(overlay); document.body.prepend(sidebar); document.body.prepend(topbar); document.body.prepend(mobileToggle);

    let employeeBottomNav = null;
    if (isEmployee) {
        document.body.classList.add('has-employee-bottom-nav');
        const bottomNavItems = [
            ['user-dashboard.html', 'layout-panel-top', 'Home'],
            ['time-entries.html', 'timer', 'My time'],
            ['remarks.html', 'message-circle-more', 'Remarks']
        ];
        employeeBottomNav = document.querySelector('.employee-bottom-nav');
        if (!employeeBottomNav) {
            employeeBottomNav = document.createElement('nav');
            employeeBottomNav.className = 'employee-bottom-nav';
            employeeBottomNav.setAttribute('aria-label', 'Employee mobile navigation');
            const navLink = ([href, iconName, label]) => `<a class="employee-bottom-nav-item${file === href ? ' is-active' : ''}" href="${href}"${file === href ? ' aria-current="page"' : ''}>${suppliedIconMarkup(iconName, 'shell-icon')}<span>${label}</span></a>`;
            const moreIsActive = isPlanning||['settings.html', 'holidays.html'].includes(file);
            employeeBottomNav.innerHTML = `${navLink(bottomNavItems[0])}${navLink(bottomNavItems[1])}<button class="employee-bottom-nav-clock" type="button" data-mobile-clock-action aria-label="Open time actions">${suppliedIconMarkup('timer', 'shell-icon')}</button>${navLink(bottomNavItems[2])}<button class="employee-bottom-nav-item${moreIsActive ? ' is-active' : ''}" type="button" data-bottom-nav-more aria-label="Open navigation" aria-expanded="false"${moreIsActive ? ' aria-current="page"' : ''}>${suppliedIconMarkup('menu', 'shell-icon')}<span>More</span></button>`;
            document.body.append(employeeBottomNav);
        }
        if (!employeeBottomNav.dataset.shellBound) {
            employeeBottomNav.dataset.shellBound = 'true';
            employeeBottomNav.querySelector('[data-bottom-nav-more]')?.addEventListener('click', () => setMobileNavigation(true));
            employeeBottomNav.querySelector('[data-mobile-clock-action]')?.addEventListener('click', openMobileClockActions);
        }
        updateEmployeeBottomNav();
    }

    const compactNavigation = window.matchMedia('(max-width: 1180px)');
    const foldedGroupFlyout = document.createElement('nav');
    foldedGroupFlyout.id = 'shellGroupFlyout';
    foldedGroupFlyout.className = 'shell-group-flyout';
    foldedGroupFlyout.hidden = true;
    document.body.append(foldedGroupFlyout);

    let flyoutTrigger = null;
    const closeGroupFlyout = (restoreFocus = false) => {
        if (!flyoutTrigger) return;
        const trigger = flyoutTrigger;
        flyoutTrigger = null;
        trigger.setAttribute('aria-expanded', 'false');
        foldedGroupFlyout.hidden = true;
        if (restoreFocus) trigger.focus();
    };
    const openGroupFlyout = button => {
        if (flyoutTrigger === button) { closeGroupFlyout(true); return; }
        closeGroupFlyout();
        const group = button.closest('.shell-nav-group');
        const heading = document.createElement('p');
        heading.textContent = group.dataset.groupLabel;
        foldedGroupFlyout.setAttribute('aria-label', heading.textContent + ' pages');
        const links = [...group.querySelectorAll('.shell-link')].map(link => link.cloneNode(true));
        foldedGroupFlyout.replaceChildren(heading, ...links);
        flyoutTrigger = button;
        button.setAttribute('aria-expanded', 'true');
        foldedGroupFlyout.hidden = false;
        const bounds = button.getBoundingClientRect();
        const top = Math.max(8, Math.min(bounds.top, window.innerHeight - foldedGroupFlyout.offsetHeight - 8));
        foldedGroupFlyout.style.top = top + 'px';
        (foldedGroupFlyout.querySelector('[aria-current="page"]') || links[0])?.focus({ preventScroll: true });
    };
    sidebar.querySelectorAll('.shell-folded-group').forEach(button => {
        button.addEventListener('click', () => openGroupFlyout(button));
    });
    foldedGroupFlyout.addEventListener('click', event => {
        if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.target.closest('a')) closeGroupFlyout(true);
    });
    foldedGroupFlyout.addEventListener('focusout', event => {
        if (!foldedGroupFlyout.contains(event.relatedTarget) && event.relatedTarget !== flyoutTrigger) closeGroupFlyout();
    });
    document.addEventListener('pointerdown', event => {
        if (flyoutTrigger && !foldedGroupFlyout.contains(event.target) && !flyoutTrigger.contains(event.target)) closeGroupFlyout();
    });
    document.addEventListener('keydown', event => {
        if (flyoutTrigger && (event.key === 'Escape' || (event.key === 'ArrowLeft' && foldedGroupFlyout.contains(event.target)))) {
            event.preventDefault();
            closeGroupFlyout(true);
        }
    });
    window.addEventListener('resize', () => closeGroupFlyout());
    window.addEventListener('ace:route-ready', () => closeGroupFlyout());

    const setCollapsed = collapsed => {
        closeGroupFlyout();
        document.body.classList.toggle('shell-collapsed', collapsed);
        const collapseButton = sidebar.querySelector('.shell-collapse');
        collapseButton.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
        collapseButton.setAttribute('aria-expanded', String(!collapsed));
        collapseButton.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
        localStorage.setItem('ace_sidebar_collapsed', collapsed ? '1' : '0');
        window.dispatchEvent(new CustomEvent('ace:sidebar-state-change', { detail: { collapsed } }));
    };
    setCollapsed(localStorage.getItem('ace_sidebar_collapsed') === '1');
    sidebar.querySelector('.shell-collapse').addEventListener('click', () => setCollapsed(!document.body.classList.contains('shell-collapsed')));
    const setGroupOpen = (group, open) => {
        const content = group.querySelector('.shell-nav-group-items');
        const button = group.querySelector('.shell-nav-group-toggle');
        if (!content || !button) return;
        content.hidden = !open;
        group.classList.toggle('is-open', open);
        button.setAttribute('aria-expanded', String(open));
        button.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} ${group.dataset.groupLabel}`);
        localStorage.setItem(group.dataset.groupKey, open ? '1' : '0');
        window.dispatchEvent(new CustomEvent('ace:sidebar-state-change', { detail: { group: group.dataset.groupLabel, open } }));
    };
    sidebar.querySelectorAll('.shell-nav-group-toggle').forEach(button => button.addEventListener('click', () => {
        const group = button.closest('.shell-nav-group');
        setGroupOpen(group, group.querySelector('.shell-nav-group-items').hidden);
    }));
    let mobileReturnFocus = null;
    const setMobileNavigation = (open, { restoreFocus = true } = {}) => {
        if (open && !document.body.classList.contains('shell-mobile-open')) mobileReturnFocus = document.activeElement;
        const hidden = !open && compactNavigation.matches;
        if (!hidden) { sidebar.inert = false; sidebar.removeAttribute('aria-hidden'); }
        // Move focus before hiding the sidebar. This also covers link navigation
        // and a desktop-to-mobile resize while a sidebar link is focused.
        if (hidden && (sidebar.contains(document.activeElement) || restoreFocus)) {
            let target = restoreFocus && mobileReturnFocus instanceof HTMLElement && document.contains(mobileReturnFocus) && !sidebar.contains(mobileReturnFocus) ? mobileReturnFocus : document.querySelector('main.main-content');
            if (target?.matches('main')) target.setAttribute('tabindex','-1');
            target?.focus({preventScroll:true});
            if (sidebar.contains(document.activeElement)) mobileToggle.focus({preventScroll:true});
        }
        document.body.classList.toggle('shell-mobile-open', open);
        sidebar.inert = hidden;
        if (hidden) sidebar.setAttribute('aria-hidden','true');
        mobileToggle.setAttribute('aria-expanded', String(open));
        mobileToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
        employeeBottomNav?.querySelector('[data-bottom-nav-more]')?.setAttribute('aria-expanded', String(open));
        if (open) requestAnimationFrame(() => { if(document.body.classList.contains('shell-mobile-open')) sidebar.querySelector('.shell-link.active, .shell-nav-group-toggle, .shell-link, .shell-account')?.focus(); });
        window.dispatchEvent(new CustomEvent('ace:sidebar-state-change', { detail: { mobileOpen: open } }));
    };
    window.ACECloseMobileNavigation = setMobileNavigation.bind(null, false);
    setMobileNavigation(false, { restoreFocus: false });
    compactNavigation.addEventListener('change', () => setMobileNavigation(document.body.classList.contains('shell-mobile-open'), {restoreFocus:false}));
    mobileToggle.addEventListener('click', () => setMobileNavigation(!document.body.classList.contains('shell-mobile-open')));
    overlay.addEventListener('click', () => setMobileNavigation(false));
    sidebar.querySelectorAll('.shell-link').forEach(link => link.addEventListener('click', () => setMobileNavigation(false, { restoreFocus: false })));
    document.addEventListener('keydown', event => {
        if (!document.body.classList.contains('shell-mobile-open')) return;
        if (event.key === 'Escape') { event.preventDefault(); setMobileNavigation(false); return; }
        if (event.key !== 'Tab') return;
        const focusable = [...sidebar.querySelectorAll('a[href], button:not([disabled])')].filter(element => !element.closest('[hidden]'));
        if (!focusable.length) return;
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    sidebar.addEventListener('keydown', event => {
        const controls = [...sidebar.querySelectorAll('.shell-folded-group, .shell-nav-group-toggle, .shell-link')].filter(element => element.getClientRects().length);
        const index = controls.indexOf(document.activeElement);
        if (index < 0) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); controls[(index + (event.key === 'ArrowDown' ? 1 : controls.length - 1)) % controls.length].focus();
        } else if (event.key === 'ArrowRight' && document.activeElement.matches('.shell-folded-group')) {
            event.preventDefault(); openGroupFlyout(document.activeElement);
        } else if (event.key === 'ArrowRight' && document.activeElement.matches('.shell-nav-group-toggle')) {
            event.preventDefault(); const group = document.activeElement.closest('.shell-nav-group'); setGroupOpen(group, true); group.querySelector('.shell-link')?.focus();
        } else if (event.key === 'ArrowLeft' && document.activeElement.matches('.shell-nav-group-toggle')) {
            event.preventDefault(); setGroupOpen(document.activeElement.closest('.shell-nav-group'), false);
        }
    });
    let touchStartX = null;
    document.addEventListener('touchstart', event => { touchStartX = event.touches[0]?.clientX ?? null; }, { passive: true });
    document.addEventListener('touchend', event => {
        if (touchStartX === null) return;
        const deltaX = (event.changedTouches[0]?.clientX ?? touchStartX) - touchStartX;
        const isOpen = document.body.classList.contains('shell-mobile-open');
        if (!isOpen && touchStartX <= 24 && deltaX >= 64) setMobileNavigation(true);
        if (isOpen && touchStartX <= sidebar.getBoundingClientRect().right && deltaX <= -64) setMobileNavigation(false);
        touchStartX = null;
    }, { passive: true });
    const accountButton = sidebar.querySelector('.shell-account');
    const accountMenu = sidebar.querySelector('.shell-account-menu');
    const setAccountMenu = open => {
        accountButton.setAttribute('aria-expanded', String(open));
        accountButton.setAttribute('aria-label', open ? 'Close account menu' : 'Open account menu');
        accountMenu.hidden = !open;
        window.dispatchEvent(new CustomEvent('ace:sidebar-state-change', { detail: { accountOpen: open } }));
    };
    accountButton.addEventListener('click', () => setAccountMenu(accountMenu.hidden));
    sidebar.querySelector('[data-account-logout]').addEventListener('click', handleLogout);
    topbar.querySelector('[data-topbar-logout]').addEventListener('click', handleLogout);
    [...document.querySelectorAll('[data-open-learning]')].forEach(button => button.addEventListener('click', () => window.ACEOnboarding?.openLearning()));

    const topbarAccountButton = topbar.querySelector('.shell-topbar-user-button');
    const topbarAccountMenu = topbar.querySelector('.shell-topbar-account-menu');
    const themeToggle = topbar.querySelector('.shell-theme-toggle');
    const notificationButton = topbar.querySelector('.shell-topbar-notification-wrap .shell-topbar-icon-button');
    const notificationMenu = topbar.querySelector('.shell-notification-menu');
    const notificationBadge = topbar.querySelector('.shell-topbar-badge');
    const setTopbarMenu = (button, menu, open) => {
        button.setAttribute('aria-expanded', String(open));
        menu.hidden = !open;
    };
    const renderThemeToggle = () => {
        const dark = document.documentElement.dataset.theme === 'dark';
        const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
        themeToggle.innerHTML = suppliedIconMarkup(dark ? 'sun' : 'moon', 'shell-icon');
        themeToggle.setAttribute('aria-label', label);
        themeToggle.title = label;
        themeToggle.setAttribute('aria-pressed', String(dark));
    };
    renderThemeToggle();
    themeToggle.addEventListener('click', () => {
        const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        const appearance = JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
        localStorage.setItem('ace_appearance_preferences', JSON.stringify({ ...appearance, theme: nextTheme }));
        window.dispatchEvent(new CustomEvent('ace:appearance-saved'));
        applyTheme(nextTheme);
        renderThemeToggle();
    });
    const renderNotifications = () => {
        if(isClient){topbar.querySelector('.shell-topbar-notification-wrap').style.display='none';sidebarUpdates.hidden=true;return;}
        const reviewedRemarks = getReviewedAdminRemarkIds();
        const unreadRemarks = AppState.adminRemarks.filter(remark => !remark.SeenAt && (!isAdmin || !reviewedRemarks.has(String(remark.RemarkId))))
            .sort((a, b) => (Date.parse(b.CreatedAt) || 0) - (Date.parse(a.CreatedAt) || 0));
        const shiftUpdates=isAdmin?0:Number(AppState.currentUser?.UnreadShiftUpdates)||0;
        const total = unreadRemarks.length+shiftUpdates;
        const unreadLabel = total > 99 ? '99+' : String(total);
        const feedbackList = isAdmin ? 'admin-time-entries.html?remarks=with' : 'remarks.html';
        notificationBadge.hidden = !total;
        notificationBadge.textContent = unreadLabel;

        const entryById = new Map(AppState.timeEntries.map(entry => [String(entry.TimeEntryId), entry]));
        const notices = unreadRemarks.slice(0, 3).map(remark => {
            const entry = entryById.get(String(remark.TimeEntryId));
            const employee = AppState.users.find(user => String(user.UserId) === String(entry?.UserId));
            const summary = String(remark.Remark || '').replace(/\s+/g, ' ').trim();
            const href = isAdmin ? `time-entry-details.html?entry=${encodeURIComponent(remark.TimeEntryId)}` : `remarks.html?remark=${encodeURIComponent(remark.RemarkId)}`;
            const title = isAdmin
                ? `Feedback awaiting review${employee?.FullName ? ` · ${employee.FullName}` : ''}`
                : `Feedback from ${remark.AdminName || 'an administrator'}`;
            return { href, title, preview: summary.length > 100 ? `${summary.slice(0, 99)}…` : summary || 'Open to read the feedback.' };
        });
        if(shiftUpdates)notices.unshift({href:'shift-planning/?mine=1',title:shiftUpdates+' shift update'+(shiftUpdates===1?'':'s'),preview:'View published, changed and cancelled shifts.',iconName:'calendar-days'});
        const renderNotice = ({ href, title, preview, iconName='message-circle-more' }, role = '') => `<a class="shell-notification-item shell-remark-notice" href="${href}"${role}><span class="shell-notification-item-icon">${suppliedIconMarkup(iconName, 'shell-icon')}</span><span class="shell-notification-item-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(preview)}</small></span>${suppliedIconMarkup('chevron-right', 'shell-icon shell-notification-item-chevron')}</a>`;
        const countLabel = total ? `<span class="shell-notification-count">${unreadLabel} new</span>` : '';
        const emptyState = `<div class="shell-topbar-empty">${suppliedIconMarkup('bell', 'shell-icon')}<strong>You’re all caught up</strong><span>No unread feedback or shift updates.</span></div>`;
        const viewAll = `<a class="shell-sidebar-updates-link" href="${feedbackList}">View all feedback ${suppliedIconMarkup('chevron-right', 'shell-icon')}</a>`;
        notificationMenu.innerHTML = `<div class="shell-notification-header"><p class="shell-topbar-menu-title">Notifications</p>${countLabel}</div><div class="shell-notification-list">${total ? notices.map(notice => renderNotice(notice, ' role="menuitem"')).join('') : emptyState}</div><a class="shell-sidebar-updates-link" href="${feedbackList}" role="menuitem">View all feedback ${suppliedIconMarkup('chevron-right', 'shell-icon')}</a>`;
        if (isAdmin) return;
        sidebarUpdates.innerHTML = `<div class="shell-sidebar-updates-panel"><div class="shell-sidebar-updates-heading"><h2>Recent updates</h2>${countLabel}</div><div class="shell-sidebar-updates-list">${total ? notices.slice(0, 2).map(notice => renderNotice(notice)).join('') : '<p>No unread feedback</p>'}</div>${viewAll}</div><a class="shell-sidebar-updates-rail" href="${feedbackList}" title="Feedback" aria-label="Feedback${total ? `, ${unreadLabel} unread` : ''}">${suppliedIconMarkup('bell', 'shell-icon')}${total ? `<span aria-hidden="true">${unreadLabel}</span>` : ''}</a>`;
    };
    // Render the notification snapshot loaded with this page.
    window.ACERenderNotifications = renderNotifications;
    renderNotifications();
    if (isAdmin) renderAdminSidebarAlerts();
    topbarAccountButton.addEventListener('click', () => {
        setTopbarMenu(notificationButton, notificationMenu, false);
        setTopbarMenu(topbarAccountButton, topbarAccountMenu, topbarAccountMenu.hidden);
    });
    notificationButton.addEventListener('click', () => {
        setTopbarMenu(topbarAccountButton, topbarAccountMenu, false);
        setTopbarMenu(notificationButton, notificationMenu, notificationMenu.hidden);
    });

    if(isClient){topbar.querySelector('.shell-topbar-search-wrap').hidden=true;}
    const searchInput = topbar.querySelector('#shellGlobalSearch');
    const searchResults = topbar.querySelector('.shell-global-results');
    const workspaceSearchItems = isClient ? [['Today’s attendance','Workspace','/client-dashboard','attendance hours'],['History','Workspace','/client-history','past attendance'],['Employees','Workspace','/client-employees','people team'],['Schedules','Work','/shift-planning/','planning schedule']] : isAdmin ? [
        ['Dashboard', 'Workspace', 'admin-dashboard.html', 'dashboard home overview'],
        ['Invite user', 'People · Users tab', 'users.html', 'invite employee administrator email access'],
        ['Users', 'People · Manage accounts', 'users.html', 'people employees staff manage accounts'],
        ['Departments', 'People · Organize your team', 'departments.html', 'department team organization'],
        ['Projects', 'Work · Create and manage projects', 'projects.html', 'project assignment assign'],
        ['Schedules', 'Work · Plan shifts or manage regular hours', '/shift-planning/', 'schedule planning flextime workdays'],
        ['Time entries', 'Work · Review and correct time', 'admin-time-entries.html', 'time clock clock out correct entry'],
        ['Deleted time entries', 'Work · Time entries recovery list', 'admin-time-entries.html', 'deleted restore time entries'],
        ['Reports', 'Insights · Reports and exports', 'reports.html', 'report export analytics'],
        ['Individual reports', 'Insights · Employee reports', 'individual-reports.html', 'individual employee report'],
        ['Audit log', 'Administration · Review changes', 'audit-logs.html', 'audit history activity'],
        ['Settings', 'Administration · Profile, security, appearance', 'settings.html', 'settings profile security appearance']
    ] : [
        ['Dashboard', 'Workspace · Clock in and clock out', 'user-dashboard.html', 'home start shift clock in clock out'],
        ['My time entries', 'Work · Review your shifts', 'time-entries.html', 'time entries history shifts filters'],
        ['Remarks', 'Work · Read administrator feedback', 'remarks.html', 'remarks feedback admin note'],
        ['Holidays', 'Work · Philippine holiday calendar', 'holidays.html', 'holiday philippines calendar'],
        ['Profile & settings', 'Account · Profile, security, appearance', 'settings.html', 'settings profile password security appearance']
    ];
    const quickActionItems = isClient ? [] : isAdmin ? [
        { label: 'Invite user', detail: 'Quick action · Open the invitation form', href: 'users.html', quickAction: 'invite-user', keywords: 'invite employee administrator access add person' },
        { label: 'Add project', detail: 'Quick action · Open the project form', href: 'projects.html', quickAction: 'add-project', keywords: 'add create project work' }
    ] : [
        AppState.isClockedIn
            ? { label: 'Clock out', detail: 'Quick action · Open clock-out confirmation', href: 'user-dashboard.html', quickAction: 'clock-out', keywords: 'clock out end shift finish work' }
            : { label: 'Clock in', detail: 'Quick action · Open clock-in form', href: 'user-dashboard.html', quickAction: 'clock-in', keywords: 'clock in start shift begin work' }
    ];
    const naturalLanguageActions = isAdmin ? [
        { label: 'Correct a missed clock-out', detail: 'Natural-language action · Show active entries that need review', href: 'admin-time-entries.html', quickAction: 'correct-missing-clock-out', keywords: 'employee forgot missed clock out clock-out active shift correction', phrases: [['forgot', 'clock', 'out'], ['missed', 'clock', 'out'], ['employee', 'clock', 'out']], icon: 'timer' },
        { label: 'Invite a new employee', detail: 'Natural-language action · Open the invitation form', href: 'users.html', quickAction: 'invite-user', keywords: 'add invite new employee staff person', phrases: [['add', 'employee'], ['new', 'employee'], ['invite', 'employee']], icon: 'user-plus' },
        { label: 'Create a project', detail: 'Natural-language action · Open the project form', href: 'projects.html', quickAction: 'add-project', keywords: 'create add new project', phrases: [['create', 'project'], ['new', 'project']], icon: 'folder' }
    ] : [
        { label: 'Get help with a missed clock-out', detail: 'Natural-language action · Learn what to do next', action: 'help', keywords: 'forgot missed clock out clock-out correction', phrases: [['forgot', 'clock', 'out'], ['missed', 'clock', 'out']], icon: 'info' },
        AppState.isClockedIn
            ? { label: 'Clock out', detail: 'Natural-language action · Open clock-out confirmation', href: 'user-dashboard.html', quickAction: 'clock-out', keywords: 'end finish shift work clock out', phrases: [['end', 'shift'], ['finish', 'work']], icon: 'timer' }
            : { label: 'Clock in', detail: 'Natural-language action · Open clock-in form', href: 'user-dashboard.html', quickAction: 'clock-in', keywords: 'start begin shift work clock in', phrases: [['start', 'shift'], ['begin', 'work']], icon: 'timer' }
    ];
    // Keep search convenience local to this browser and separate by signed-in
    // account and role, so a different person using this device does not see
    // someone else's recent page names or search terms.
    // We deliberately retain page names and submitted search terms only; no
    // entry, report, or employee record data is copied into local storage.
    const searchHistoryPrefix = `ace_workspace_search_v1_${isAdmin ? 'admin' : 'employee'}_${encodeURIComponent(AppState.currentUser?.UserId || 'unknown')}`;
    const recentPagesKey = `${searchHistoryPrefix}_pages`;
    const recentQueriesKey = `${searchHistoryPrefix}_queries`;
    const readSearchHistory = key => {
        try {
            const value = JSON.parse(localStorage.getItem(key) || '[]');
            return Array.isArray(value) ? value : [];
        } catch { return []; }
    };
    const writeSearchHistory = (key, value) => localStorage.setItem(key, JSON.stringify(value.slice(0, 5)));
    const rememberPage = () => {
        const current = workspaceSearchItems.find(item => item[2] === file);
        if (!current) return;
        const page = { label: current[0], detail: current[1], href: current[2], keywords: current[3] };
        writeSearchHistory(recentPagesKey, [page, ...readSearchHistory(recentPagesKey).filter(item => item.href !== page.href)]);
    };
    const rememberQuery = value => {
        const query = String(value || '').trim().replace(/\s+/g, ' ');
        if (query.length < 2) return;
        writeSearchHistory(recentQueriesKey, [query, ...readSearchHistory(recentQueriesKey).filter(item => String(item).toLowerCase() !== query.toLowerCase())]);
    };
    rememberPage();
    let visibleSearchResults = [];
    let activeSearchIndex = -1;
    const closeSearchResults = () => {
        searchResults.hidden = true;
        searchInput.setAttribute('aria-expanded', 'false');
        searchInput.removeAttribute('aria-activedescendant');
        activeSearchIndex = -1;
    };
    const searchWrap = searchInput.closest('.shell-topbar-search-wrap');
    document.addEventListener('pointerdown', event => {
        if (!searchWrap.contains(event.target)) closeSearchResults();
    }, true);
    searchWrap.addEventListener('focusout', event => {
        if (!searchWrap.contains(event.relatedTarget)) closeSearchResults();
    });
    searchWrap.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || searchResults.hidden) return;
        event.preventDefault();
        if (event.target !== searchInput) searchInput.focus();
        closeSearchResults();
    });
    const openSearchResult = result => {
        if (!result) return;
        if (result.action === 'search') {
            searchInput.value = result.query || '';
            renderSearchResults({ showSuggestions: true });
            return;
        }
        rememberQuery(searchInput.value);
        if (result.quickAction) sessionStorage.setItem('ace_workspace_quick_action', result.quickAction);
        closeSearchResults();
        window.location.assign(result.href);
    };
    const timeEntrySearchResult = entry => {
        const person = AppState.users.find(userItem => String(userItem.UserId) === String(entry.UserId)) || AppState.currentUser;
        const project = AppState.projects.find(projectItem => String(projectItem.ProjectId) === String(entry.ProjectId));
        const personName = person?.FullName || 'Employee';
        const projectName = project?.ProjectName || project?.name || entry.ProjectName || 'No project';
        const status = entry.ClockOutAt ? 'Completed' : 'Active';
        const clockIn = new Date(entry.ClockInAt);
        const dateTerms = Number.isNaN(clockIn.getTime()) ? '' : [
            clockIn.toISOString().slice(0, 10),
            formatAppDate(entry.ClockInAt),
            clockIn.toLocaleDateString('en-GB'),
            clockIn.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
        ].join(' ');
        return {
            label: isAdmin ? `${personName} · ${projectName}` : `Time entry · ${projectName}`,
            detail: `Time entry · ${formatAppDate(entry.ClockInAt)} · ${status}`,
            keywords: `${personName} ${person?.Email || ''} ${projectName} ${status} ${dateTerms} ${entry.FinalNote || ''}`,
            href: isAdmin
                ? `time-entry-details.html?entry=${encodeURIComponent(entry.TimeEntryId)}`
                : `time-entries.html#timeEntry-${encodeURIComponent(entry.TimeEntryId)}`,
            icon: 'timer'
        };
    };
    const reportSearchResult = report => {
        const filters = report.Filters || {};
        const creator = AppState.users.find(userItem => String(userItem.UserId) === String(report.CreatedByUserId));
        const project = AppState.projects.find(projectItem => String(projectItem.ProjectId) === String(filters.projectId));
        const department = AppState.departments.find(departmentItem => String(departmentItem.DepartmentId) === String(filters.departmentId));
        const employee = AppState.users.find(userItem => String(userItem.UserId) === String(filters.userId));
        const filterTerms = [project?.ProjectName, department?.DepartmentName, employee?.FullName].filter(Boolean).join(' ');
        return {
            label: `${formatReportType(report.ReportType)} report`,
            detail: `Saved report · ${reportDate(report.DateFrom)} to ${reportDate(report.DateTo)} · ${report.TotalRecords} record${report.TotalRecords === 1 ? '' : 's'}`,
            keywords: `${report.ReportType || ''} ${report.DateFrom || ''} ${report.DateTo || ''} ${formatAppDateTime(report.GeneratedAt)} ${creator?.FullName || ''} ${filterTerms}`,
            href: `reports.html?report=${encodeURIComponent(report.ReportId)}`,
            icon: 'chart-column-big'
        };
    };
    const setActiveSearchResult = index => {
        const options = [...searchResults.querySelectorAll('[data-search-result]')];
        if (!options.length) return;
        activeSearchIndex = (index + options.length) % options.length;
        options.forEach((option, optionIndex) => {
            const selected = optionIndex === activeSearchIndex;
            option.classList.toggle('is-active', selected);
            option.setAttribute('aria-selected', String(selected));
        });
        const active = options[activeSearchIndex];
        searchInput.setAttribute('aria-activedescendant', active.id);
        active.scrollIntoView({ block: 'nearest' });
    };
    const renderSearchResults = ({ showSuggestions = false } = {}) => {
        const rawQuery = searchInput.value.trim();
        const query = rawQuery.toLowerCase();
        const highlightSearchText = value => {
            const source = String(value || '');
            if (!query) return escapeHtml(source);
            const terms = [rawQuery, ...rawQuery.split(/[^a-z0-9]+/i)]
                .map(term => term.trim())
                .filter(term => term.length > 1)
                .filter((term, index, list) => list.findIndex(candidate => candidate.toLowerCase() === term.toLowerCase()) === index)
                .sort((left, right) => right.length - left.length);
            if (!terms.length) return escapeHtml(source);
            const expression = new RegExp(`(${terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
            let cursor = 0;
            const parts = [];
            for (const match of source.matchAll(expression)) {
                parts.push(escapeHtml(source.slice(cursor, match.index)));
                parts.push(`<mark class="shell-search-highlight">${escapeHtml(match[0])}</mark>`);
                cursor = match.index + match[0].length;
            }
            parts.push(escapeHtml(source.slice(cursor)));
            return parts.join('');
        };
        const matches = (item, value) => `${item.label || ''} ${item.detail || ''} ${item.keywords || ''}`.toLowerCase().includes(value);
        const matchesNaturalPhrase = action => {
            const words = query.replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);
            return action.phrases?.some(phrase => phrase.every(word => words.includes(word)));
        };
        const results = [];
        if (!query && showSuggestions) {
            quickActionItems.forEach(action => results.push({ ...action, icon: 'search' }));
            readSearchHistory(recentPagesKey).forEach(page => {
                if (page?.label && page?.href) results.push({ ...page, detail: `Recent page · ${page.detail || 'Workspace'}`, icon: 'timer' });
            });
            readSearchHistory(recentQueriesKey).forEach(previousQuery => {
                if (typeof previousQuery === 'string' && previousQuery) results.push({ label: `Search again: “${previousQuery}”`, detail: 'Recent search on this device', action: 'search', query: previousQuery, icon: 'search' });
            });
            const suggested = isAdmin ? ['Dashboard', 'Invite user', 'Users', 'Time entries'] : ['Dashboard', 'My time entries', 'Remarks', 'Profile & settings'];
            suggested.forEach(label => {
                const item = workspaceSearchItems.find(candidate => candidate[0] === label);
                if (item && !results.some(result => result.href === item[2])) results.push({ label: item[0], detail: item[1], href: item[2], keywords: item[3], icon: 'search' });
            });
        } else if (query) {
            naturalLanguageActions.filter(matchesNaturalPhrase).forEach(action => results.push({ ...action, icon: action.icon || 'search' }));
            quickActionItems.filter(action => matches(action, query)).forEach(action => results.push({ ...action, icon: 'search' }));
            // Put real work records first: someone searching a person, date,
            // project, or status is usually trying to reach that exact entry.
            AppState.timeEntries.map(timeEntrySearchResult).filter(entry => matches(entry, query)).slice(0, 4).forEach(entry => results.push(entry));
            if (isAdmin) AppState.reports.map(reportSearchResult).filter(report => matches(report, query)).slice(0, 4).forEach(report => results.push(report));
            if (isAdmin) AppState.users.filter(person => `${person.FullName || ''} ${person.Email || ''}`.toLowerCase().includes(query)).slice(0, 4).forEach(person => results.push({ label: person.FullName || person.Email, detail: person.Role === 'ADMIN' ? 'Person · Administrator' : 'Person · Employee', href: person.Role === 'USER' ? `employee-profile.html?user=${encodeURIComponent(person.UserId)}` : 'users.html', picture: person.ProfilePictureUrl, icon: 'users' }));
            AppState.projects.filter(project => project.IsActive !== false && `${project.ProjectName || ''} ${project.Description || ''}`.toLowerCase().includes(query)).slice(0, 4).forEach(project => results.push({ label: project.ProjectName, detail: 'Project', href: isAdmin ? 'projects.html' : 'time-entries.html', icon: 'folder' }));
            workspaceSearchItems.filter(item => matches({ label: item[0], detail: item[1], keywords: item[3] }, query)).slice(0, 4).forEach(item => results.push({ label: item[0], detail: item[1], href: item[2], keywords: item[3], icon: 'search' }));
            const directTopicMatch = workspaceSearchItems.concat(quickActionItems, naturalLanguageActions).some(item => matches(item, query));
            if (!directTopicMatch) {
                const topics = [
                    ...workspaceSearchItems.map(item => ({ label: item[0], keywords: `${item[1]} ${item[3]}`, query: item[0] })),
                    ...quickActionItems.map(item => ({ label: item.label, keywords: `${item.detail} ${item.keywords}`, query: item.label })),
                ];
                findSearchSuggestions(rawQuery, topics).forEach(suggestion => results.unshift({ label: `Try “${suggestion.label}”`, detail: 'Did you mean this workspace topic?', action: 'search', query: suggestion.query, icon: 'search', suggestion: true }));
            }
        }
        visibleSearchResults = results.slice(0, 8);
        if (!visibleSearchResults.length) { closeSearchResults(); searchResults.innerHTML = ''; return; }
        const heading = query ? 'Search results' : 'Recent & quick access';
        searchInput.removeAttribute('aria-activedescendant');
        searchResults.innerHTML = `<p class="shell-search-results-heading">${heading}</p>${visibleSearchResults.map((result, index) => `<button class="shell-global-result${result.suggestion ? ' shell-search-suggestion' : ''}" id="shellSearchResult${index}" type="button" role="option" aria-selected="false" data-search-result="${index}"><span class="shell-search-result-avatar">${result.picture ? `<img src="${escapeHtml(result.picture)}" alt="">` : suppliedIconMarkup(result.icon || 'search', 'shell-icon')}</span><span><strong>${highlightSearchText(result.label)}</strong><small>${highlightSearchText(result.detail)}</small></span>${suppliedIconMarkup('chevron-right', 'shell-search-open-icon')}</button>`).join('')}`;
        searchResults.hidden = false;
        searchInput.setAttribute('aria-expanded', 'true');
        searchResults.querySelectorAll('[data-search-result]').forEach(button => button.addEventListener('click', () => openSearchResult(visibleSearchResults[Number(button.dataset.searchResult)])));
        activeSearchIndex = -1;
    };
    searchInput.addEventListener('focus', () => renderSearchResults({ showSuggestions: true }));
    searchInput.addEventListener('input', () => renderSearchResults({ showSuggestions: true }));
    searchInput.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); if (searchResults.hidden) renderSearchResults({ showSuggestions: true }); setActiveSearchResult(activeSearchIndex + 1); return; }
        if (event.key === 'ArrowUp') { event.preventDefault(); if (searchResults.hidden) renderSearchResults({ showSuggestions: true }); setActiveSearchResult(activeSearchIndex - 1); return; }
        if (event.key === 'Enter' && activeSearchIndex >= 0) { event.preventDefault(); openSearchResult(visibleSearchResults[activeSearchIndex]); }
    });
    document.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            searchInput.focus();
            searchInput.select();
            renderSearchResults({ showSuggestions: true });
        }
    });
    document.addEventListener('click', event => {
        if (!sidebar.contains(event.target)) setAccountMenu(false);
        if (!searchWrap.contains(event.target)) closeSearchResults();
        if (!topbar.contains(event.target)) {
            setTopbarMenu(topbarAccountButton, topbarAccountMenu, false);
            setTopbarMenu(notificationButton, notificationMenu, false);
        }
    });
    return true;
}

function updateEmployeeBottomNav() {
    const button = document.querySelector('[data-mobile-clock-action]');
    if (!button) return;
    button.setAttribute('aria-label', 'Open time actions');
    if (!button.firstElementChild) button.innerHTML = suppliedIconMarkup('timer', 'shell-icon');
}

function ensureMobileClockActionsModal() {
    let modal = document.getElementById('mobileClockActionsModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'mobileClockActionsModal';
    modal.className = 'modal mobile-clock-action-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `<div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="mobileClockActionsTitle"><div class="modal-header"><div><p class="mobile-clock-action-status"></p><h3 class="modal-title" id="mobileClockActionsTitle">What would you like to do?</h3></div><button class="modal-close" type="button" aria-label="Close">${suppliedIconMarkup('x')}</button></div><div class="modal-body"><div class="mobile-clock-action-list"></div><button class="btn btn-outline mobile-clock-action-cancel" type="button">Cancel</button></div></div>`;
    document.body.appendChild(modal);
    modal.querySelectorAll('.modal-close, .mobile-clock-action-cancel').forEach(button => button.addEventListener('click', () => closeModal(modal.id)));
    modal.addEventListener('click', event => { if (event.target === modal) closeModal(modal.id); });
    return modal;
}

function openMobileClockActions() {
    const modal = ensureMobileClockActionsModal();
    const status = modal.querySelector('.mobile-clock-action-status');
    const actions = modal.querySelector('.mobile-clock-action-list');
    const clockInTime = AppState.clockInTime instanceof Date ? AppState.clockInTime : new Date(AppState.currentSession?.ClockInAt);
    const actionButton = (action, label) => `<button class="mobile-clock-action" type="button" data-mobile-clock-choice="${action}">${suppliedIconMarkup('timer', 'shell-icon')}<span>${label}</span></button>`;

    if (!AppState.isClockedIn) {
        status.textContent = 'You are currently clocked out.';
        actions.innerHTML = actionButton('clock-in', 'Clock In');
    } else {
        const time = Number.isNaN(clockInTime.getTime()) ? '' : ` since ${clockInTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
        status.textContent = `Clocked in${time}.`;
        actions.innerHTML = actionButton('clock-out', 'Clock Out');
    }
    actions.querySelectorAll('[data-mobile-clock-choice]').forEach(button => button.addEventListener('click', event => {
        closeModal(modal.id);
        if (button.dataset.mobileClockChoice === 'clock-in') openClockInModal();
        else if (button.dataset.mobileClockChoice === 'clock-out') openClockOutModal();
    }));
    openModal(modal.id);
}

function suppliedIconMarkup(name, className = 'ui-icon') {
    return `<img class="${className}" src="assets/icons/${name}.svg" alt="" aria-hidden="true">`;
}

function findSearchSuggestions(query, candidates, limit = 2) {
    const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const needle = normalize(query);
    const queryWords = needle.split(' ').filter(word => word.length > 2);
    if (needle.length < 3 || !queryWords.length) return [];
    const distance = (left, right) => {
        const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
        for (let row = 1; row <= left.length; row += 1) {
            let diagonal = previous[0]; previous[0] = row;
            for (let column = 1; column <= right.length; column += 1) {
                const above = previous[column];
                previous[column] = Math.min(previous[column] + 1, previous[column - 1] + 1, diagonal + (left[row - 1] === right[column - 1] ? 0 : 1));
                diagonal = above;
            }
        }
        return previous[right.length];
    };
    return candidates.map(candidate => {
        const label = String(candidate.label || '');
        const source = normalize(`${label} ${candidate.keywords || ''}`);
        if (!source || source.includes(needle)) return null;
        const sourceWords = [...new Set(source.split(' ').filter(word => word.length > 2))];
        const scores = queryWords.map(word => Math.max(...sourceWords.map(target => {
            if (target === word) return 1;
            if (target.startsWith(word) || word.startsWith(target)) return .86;
            const editDistance = distance(word, target);
            const threshold = Math.max(1, Math.floor(Math.max(word.length, target.length) / 3));
            return editDistance <= threshold ? 1 - editDistance / Math.max(word.length, target.length) : 0;
        }), 0));
        const score = scores.reduce((sum, value) => sum + value, 0) / scores.length;
        return score >= .58 ? { ...candidate, score } : null;
    }).filter(Boolean).sort((left, right) => right.score - left.score).filter((candidate, index, list) => list.findIndex(item => normalize(item.label) === normalize(candidate.label)) === index).slice(0, limit);
}

function applySuppliedIcons() {
    const buttonIcons = {
        heroLoginBtn: 'log-in', googleLoginBtn: 'log-in',
        generateReportBtn: 'file-text', inviteUserBtn: 'user-plus', manageDepartmentsBtn: 'building', manageProjectsBtn: 'folder',
        mainClockInBtn: 'timer', mainClockOutBtn: 'log-out', clockInBtn: 'timer', clockOutBtn: 'log-out', sessionClockOutBtn: 'log-out',
        applyFiltersBtn: 'funnel', clearFiltersBtn: 'eraser', exportCsvBtn: 'download', exportXlsxBtn: 'download', exportPdfBtn: 'download',
        viewAllEntriesBtn: 'eye', logoutBtn:'log-out', recordActivityBtn:'file-text', planningSettings:'settings', manageSchedulesBtn:'calendar-days'
    };
    const inferIcon = text => {
        const value = String(text || '').toLowerCase();
        if (/sign out|log out|logout/.test(value)) return 'log-out';
        if (value.includes('sign in') || value.includes('log in') || value.includes('login')) return 'log-in';
        if (value.includes('clock out')) return 'log-out';
        if (value.includes('secure') || value.includes('security') || value.includes('permission')) return 'shield';
        if (value.includes('responsive') || value.includes('mobile') || value.includes('device')) return 'smartphone';
        if (value.includes('team management')) return 'users';
        if (value.includes('remark') || value.includes('message') || value.includes('note')) return 'message-circle-more';
        if (value.includes('@')) return 'mail';
        if (value.includes('phone') || /\(\d{3}\)\s*\d{3}/.test(value)) return 'phone';
        if (value.includes('password') || value.includes('key')) return 'key-round';
        if (value.includes('email') || value.includes('mail') || value.includes('invitation')) return 'mail';
        if (value.includes('department') || value.includes('office')) return 'building';
        if (value.includes('project') || value.includes('folder')) return 'folder';
        if (value.includes('audit')) return 'brick-wall-shield';
        if (value.includes('report') || value.includes('analytic') || value.includes('chart') || value.includes('month')) return 'chart-column-big';
        if (value.includes('schedule') || value.includes('calendar') || value.includes('date') || value.includes('week')) return 'calendar-days';
        if (value.includes('clock') || value.includes('time') || value.includes('hour') || value.includes('duration') || value.includes('entries')) return 'timer';
        if (value.includes('invite') || value.includes('add user')) return 'user-plus';
        if (value.includes('user') || value.includes('profile') || value.includes('account') || value.includes('active')) return 'users';
        if (value.includes('setting') || value.includes('preference') || value.includes('appearance')) return 'settings';
        if (value.includes('filter')) return 'funnel';
        if (value.includes('search')) return 'search';
        if (value.includes('download') || value.includes('export')) return 'download';
        if (value.includes('print')) return 'printer';
        if (value.includes('edit') || value.includes('change')) return 'square-pen';
        if (value.includes('delete') || value.includes('remove')) return 'trash';
        if (value.includes('close') || value.includes('cancel')) return 'x';
        if (value.includes('view') || value.includes('show')) return 'eye';
        if (value.includes('warning') || value.includes('error') || value.includes('deny') || value.includes('pending')) return 'triangle-alert';
        if (value.includes('success') || value.includes('approve')) return 'check';
        if (value.includes('dashboard') || value.includes('overview')) return 'layout-panel-top';
        return 'info';
    };
    document.querySelectorAll('svg:not(.akio-icon)').forEach(svg => {
        if(svg.closest('.btn-google'))return;
        const owner = svg.closest('button, a, .stat-card, .summary-card, .feature-card, .step-card, .info-feature, .modal-header, .input-group, .settings-tab, .profile-avatar') || svg.parentElement;
        const button = svg.closest('button');
        const inputGroup = svg.closest('.input-group');
        const input = inputGroup?.querySelector('input');
        let name = button && buttonIcons[button.id];
        if(!name&&button?.matches('.btn'))name=inferActionIcon(button.textContent||button.getAttribute('aria-label'));
        if (!name && button?.classList.contains('password-toggle')) name = 'eye';
        if (!name && svg.closest('.modal-close')) name = 'x';
        if (!name && !button && input) name = input.type === 'password' || input.id.toLowerCase().includes('password') ? 'key-round' : 'mail';
        if (!name && svg.closest('.login-icon')) name = 'log-in';
        if (!name && svg.closest('.avatar-preview')) name = 'users';
        if (!name) name = inferIcon(owner?.textContent || owner?.getAttribute?.('aria-label'));
        const replacement = document.createElement('img');
        replacement.className = 'ui-icon';
        if (svg.classList.contains('nav-logo')) replacement.classList.add('nav-logo');
        replacement.src = `assets/icons/${name}.svg`;
        replacement.alt = '';
        replacement.setAttribute('aria-hidden', 'true');
        svg.replaceWith(replacement);
    });

    // Keep action buttons consistent across every legacy page. Only genuine
    // actions receive icons; tabs, pagination, disclosure controls and icon-only
    // buttons retain their purpose-built treatment. Routed pages and dialogs
    // can add buttons after this initial pass, so the same small helper is used
    // by the observer below as well.
    function inferActionIcon(text) {
        const label=String(text||'').trim().toLowerCase();
        if (/^(clear|reset)/.test(label)) return 'eraser';
        if (/^(refresh|reload|retry|try again|check again)/.test(label)) return 'refresh-cw';
        if (/^restore/.test(label)) return 'rotate-ccw';
        if (/^(delete|remove|revoke|reject)/.test(label)) return 'trash';
        if (/^(archive|move to deleted)/.test(label)) return 'archive';
        if (/^(save|apply|confirm|accept|approve|done|publish)/.test(label)) return 'check';
        if (/^(cancel|close|discard)/.test(label)) return 'x';
        if (/^(export|download)/.test(label)) return 'download';
        if (/^import/.test(label)) return 'file-text';
        if (/^copy/.test(label)) return 'copy';
        if (/^plan/.test(label)) return 'calendar-days';
        if (/^(submit|send)/.test(label)) return /message|feedback|remark/.test(label)?'message-circle-more':'mail';
        if (/^(edit|change|correct)/.test(label)) return 'square-pen';
        if (/^(new|add|create)/.test(label)) return /user|client|employee/.test(label)?'user-plus':'plus';
        if (/^invite/.test(label)) return 'user-plus';
        if (/^sign out|^log out|^logout/.test(label)) return 'log-out';
        if (/^view|^open/.test(label)) return 'eye';
        if (/activity/.test(label)) return 'file-text';
        return inferIcon(text);
    };
    const addActionButtonIcon = button => {
        if (!(button instanceof HTMLElement) || button.matches('.btn-google,.password-toggle') || button.getAttribute('aria-busy')==='true' || button.querySelector('.btn-busy-spinner')) return;
        if(button.matches('.modal-close,.toast-close,.project-more-button')&&!button.querySelector('img,svg')) {
            button.innerHTML=suppliedIconMarkup(button.matches('.project-more-button')?'ellipsis':'x');
            if(!button.hasAttribute('aria-label'))button.setAttribute('aria-label','Close');
            return;
        }
        if(!button.matches('button.btn,a.btn')||button.querySelector('img,svg'))return;
        const name=buttonIcons[button.id] || inferActionIcon(button.textContent || button.getAttribute('aria-label'));
        if(!name || name==='info'&&!/learn|help|details/i.test(button.textContent||''))return;
        button.insertAdjacentHTML('afterbegin', suppliedIconMarkup(name));
    };
    const selector='button.btn,a.btn,.modal-close,.toast-close,.project-more-button';
    document.querySelectorAll(selector).forEach(addActionButtonIcon);
    if (!window.aceActionButtonIconObserver) {
        window.aceActionButtonIconObserver = new MutationObserver(records => {
            const targets=new Set();
            records.forEach(record=>{
                const owner=record.target instanceof Element?record.target.closest(selector):record.target.parentElement?.closest(selector);
                if(owner)targets.add(owner);
                record.addedNodes.forEach(node=>{if(!(node instanceof Element))return;if(node.matches(selector))targets.add(node);node.querySelectorAll(selector).forEach(button=>targets.add(button));});
            });
            targets.forEach(addActionButtonIcon);
        });
        window.aceActionButtonIconObserver.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy']});
    }
}

// Navigation
function initializeNavigation() {
    // Logout buttons
    document.querySelectorAll('#logoutBtn').forEach(btn => {
        btn.addEventListener('click', handleLogout);
    });

    // Help buttons
    document.querySelectorAll('#navHelpBtn, #footerHelpLink').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            openModal('helpModal');
        });
    });

    // Login buttons
    document.querySelectorAll('#navLoginBtn, #heroLoginBtn, #footerLoginLink').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            window.location.href = '/login';
        });
    });

    const heroLearnMoreBtn = document.getElementById('heroLearnMoreBtn');
    if (heroLearnMoreBtn) {
        heroLearnMoreBtn.addEventListener('click', () => {
            document.querySelector('.features-section').scrollIntoView({ behavior: 'smooth' });
        });
    }

    // Sidebar navigation
    document.querySelectorAll('.sidebar-link').forEach(link => {
        link.addEventListener('click', function() {
            document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
            this.classList.add('active');
        });
    });
}

// Modals
function initializeModals() {
    // Normalise the older static dialogs as well as the newer generated ones.
    // This gives screen-reader users a title and keeps the page semantics
    // consistent no matter which workflow opened the dialog.
    document.querySelectorAll('.modal').forEach((modal, index) => {
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        if (!modal.hasAttribute('aria-hidden')) modal.setAttribute('aria-hidden', 'true');
        const title = modal.querySelector('.modal-title');
        if (title) {
            if (!title.id) title.id = `aceModalTitle${index + 1}`;
            modal.setAttribute('aria-labelledby', title.id);
        }
    });
    document.querySelectorAll('.modal-close').forEach(button => {
        if (!button.getAttribute('aria-label')) button.setAttribute('aria-label', 'Close dialog');
    });
    // Close modal buttons
    document.querySelectorAll('.modal-close').forEach(btn => {
        btn.addEventListener('click', function() {
            const modal = this.closest('.modal');
            closeModal(modal.id);
        });
    });

    // Close modal when clicking outside
    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeModal(modal.id);
            }
        });
    });

    // Close modal with Escape key
    document.addEventListener('keydown', (e) => {
        const activeModal = document.querySelector('.modal.active');
        if (e.key === 'Tab' && activeModal) {
            const focusable = [...activeModal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
                .filter(element => !element.hidden && getComputedStyle(element).visibility !== 'hidden');
            if (focusable.length) {
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        }
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal.active').forEach(modal => {
                closeModal(modal.id);
            });
        }
    });

    // Invite user
    const inviteUserBtn = document.getElementById('inviteUserBtn');
    if (inviteUserBtn) {
        inviteUserBtn.addEventListener('click', () => {
            openModal('inviteUserModal');
            populateDepartmentSelect('inviteDepartment');
        });
    }

    // Generate report
    const generateReportBtn = document.getElementById('generateReportBtn');
    if (generateReportBtn) {
        generateReportBtn.addEventListener('click', () => {
            if (document.getElementById('dashboardRange')) {
                openAnalyticsExportModal();
                return;
            }
            openModal('generateReportModal');
            const reportMonth = document.getElementById('reportMonth');
            if (reportMonth) {
                const currentMonth = new Date().toISOString().slice(0, 7);
                reportMonth.max = currentMonth;
                if (!reportMonth.value) reportMonth.value = currentMonth;
            }
            populateDepartmentSelect('reportDepartment');
            populateProjectSelect('reportProject');
            populateUserSelect('reportUser');
        });
    }

    initializeClockControls();

    initializeHomePreview();

    // Dashboard and legacy footer shortcuts must behave like their matching
    // sidebar destinations instead of looking clickable without doing anything.
    const routeButtons = {
        manageDepartmentsBtn: 'departments.html',
        manageProjectsBtn: 'projects.html',
        footerUsersLink: 'users.html',
        footerReportsLink: 'reports.html',
        footerAuditLogsLink: 'audit-logs.html'
    };
    Object.entries(routeButtons).forEach(([id, href]) => {
        const control = document.getElementById(id);
        if (!control) return;
        control.addEventListener('click', event => {
            event.preventDefault();
            if (window.ACEDashboardNavigate && document.body.classList.contains('has-app-shell')) window.ACEDashboardNavigate(href);
            else window.location.href = cleanInternalRoute(href);
        });
    });

    // Settings tabs
    const settingsTabs = document.querySelectorAll('.settings-tab');
    settingsTabs.forEach(tab => {
        tab.addEventListener('click', function() {
            const tabId = this.id;
            document.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
            this.classList.add('active');
            
            document.querySelectorAll('.settings-section').forEach(section => {
                section.style.display = 'none';
            });
            
            const sectionMap = {
                'profileTab': 'profileSettings',
                'securityTab': 'securitySettings',
                'appearanceTab': 'appearanceSettings'
            };
            
            const targetSection = document.getElementById(sectionMap[tabId]);
            if (targetSection) {
                targetSection.style.display = 'block';
            }
        });
    });

    // FAQ toggles
    document.querySelectorAll('.faq-question').forEach(question => {
        question.addEventListener('click', function() {
            this.classList.toggle('active');
            this.setAttribute('aria-expanded', this.classList.contains('active') ? 'true' : 'false');
            const answer = this.nextElementSibling;
            if (answer.style.display === 'block') {
                answer.style.display = 'none';
            } else {
                answer.style.display = 'block';
            }
        });
    });
}

function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal._trigger = document.activeElement;
        modal.inert = false;
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('modal-open');
        const focusTarget = modal._focusTarget || modal.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button');
        window.setTimeout(() => {if(modal.classList.contains('active')&&!modal.inert)focusTarget?.focus();}, 30);
    }

}

function initializeHomePreview() {
    const button = document.getElementById('homePreviewClockButton');
    if (!button || button.dataset.bound) return;
    button.dataset.bound = 'true';
    button.addEventListener('click', () => {
        window.location.assign('/login');
    });
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal?.dataset.accountSaving === 'true') return;
    if (modal) {
        const trigger = modal._trigger;
        if (trigger?.isConnected && !modal.contains(trigger)) trigger.focus?.({preventScroll:true});
        if (modal.contains(document.activeElement)) {
            const parent = [...document.querySelectorAll('.modal.active')].find(node=>node!==modal);
            const fallback = parent?.querySelector('button:not([disabled]),input:not([disabled])') || document.querySelector('main.main-content');
            if(fallback?.matches('main'))fallback.setAttribute('tabindex','-1');
            fallback?.focus({preventScroll:true});
            if(modal.contains(document.activeElement))document.activeElement?.blur?.();
        }
        modal.inert = true;
        modal.setAttribute('aria-hidden', 'true');
        modal.classList.remove('active');
        if (!document.querySelector('.modal.active')) document.body.classList.remove('modal-open');
    }
}

// Shared application dialogs replace browser-native confirm and prompt windows.
// They are promise-based so every destructive action gets the same accessible UI.
function ensureAceDialog() {
    let modal = document.getElementById('aceActionDialog');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'aceActionDialog';
    modal.className = 'modal ace-action-dialog';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = '<div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="aceActionDialogTitle"><div class="modal-header"><div class="ace-action-dialog-heading"><span class="ace-action-dialog-icon" aria-hidden="true"></span><div><p class="ace-action-dialog-kicker"></p><h3 class="modal-title" id="aceActionDialogTitle"></h3></div></div><button class="modal-close" type="button" aria-label="Close">×</button></div><div class="modal-body"><p class="modal-description"></p><div class="form-group ace-action-dialog-input" hidden><label class="form-label" for="aceActionDialogInput"></label><input class="form-input" id="aceActionDialogInput" maxlength="2000"></div></div><div class="modal-footer"><button class="btn btn-outline ace-action-cancel" type="button">Cancel</button><button class="btn btn-primary ace-action-confirm" type="button">Confirm</button></div></div>';
    document.body.appendChild(modal);
    return modal;
}

function showAceDialog(options = {}) {
    return new Promise(resolve => {
        const modal = ensureAceDialog();
        const title = modal.querySelector('.modal-title');
        const kicker = modal.querySelector('.ace-action-dialog-kicker');
        const dialogIcon = modal.querySelector('.ace-action-dialog-icon');
        const description = modal.querySelector('.modal-description');
        const inputWrap = modal.querySelector('.ace-action-dialog-input');
        const inputLabel = inputWrap.querySelector('label');
        const input = inputWrap.querySelector('input');
        const confirmButton = modal.querySelector('.ace-action-confirm');
        const cancelButton = modal.querySelector('.ace-action-cancel');
        const closeButton = modal.querySelector('.modal-close');
        const hasInput = Boolean(options.input);
        const danger = Boolean(options.danger);
        title.textContent = options.title || 'Please confirm';
        kicker.textContent = danger ? 'CONFIRM DESTRUCTIVE ACTION' : hasInput ? 'UPDATE DETAILS' : 'CONFIRM ACTION';
        dialogIcon.innerHTML = suppliedIconMarkup(danger ? 'triangle-alert' : hasInput ? 'square-pen' : 'check');
        modal.classList.toggle('is-danger', danger);
        description.textContent = options.message || '';
        description.hidden = !options.message;
        inputWrap.hidden = !hasInput;
        inputLabel.textContent = options.label || 'Value';
        input.value = options.value || '';
        input.placeholder = options.placeholder || '';
        confirmButton.textContent = options.confirmLabel || 'Confirm';
        confirmButton.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary') + ' ace-action-confirm';
        modal._focusTarget = hasInput ? input : (danger ? cancelButton : confirmButton);
        const finish = value => {
            modal.removeEventListener('click', onBackdrop);
            closeButton.onclick = null; cancelButton.onclick = null; confirmButton.onclick = null;
            input.onkeydown = null; modal.onkeydown = null;
            modal._focusTarget = null;
            closeModal('aceActionDialog');
            resolve(value);
        };
        const onBackdrop = event => { if (event.target === modal) finish(null); };
        modal.addEventListener('click', onBackdrop);
        closeButton.onclick = () => finish(null);
        cancelButton.onclick = () => finish(null);
        confirmButton.onclick = () => finish(hasInput ? input.value : true);
        input.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); finish(input.value); } };
        modal.onkeydown = event => { if (event.key === 'Escape') { event.preventDefault(); finish(null); } };
        openModal('aceActionDialog');
    });
}

window.ACEUI = {
    confirm: options => showAceDialog(options),
    prompt: options => showAceDialog({ ...options, input: true })
};

// Forms
function initializeForms() {
    // Google login
    const googleLoginBtn = document.getElementById('googleLoginBtn');
    if (googleLoginBtn) {
        googleLoginBtn.addEventListener('click', handleGoogleLogin);
    }


    // Invite user form
    const inviteUserForm = document.getElementById('inviteUserForm');
    if (inviteUserForm) {
        inviteUserForm.addEventListener('submit', handleInviteUser);
    }

    // Generate report form
    const generateReportForm = document.getElementById('generateReportForm');
    if (generateReportForm) {
        const generateButton = generateReportForm.querySelector('button[type="submit"]');
        bindExportModeChoice(generateButton, mode => {
            if (generateReportForm.reportValidity()) return handleGenerateReport({ preventDefault() {} }, mode);
        });
        generateReportForm.addEventListener('submit', event => {
            event.preventDefault();
            generateButton?.click();
        });
    }

    // Profile form
    const profileForm = document.getElementById('profileForm');
    if (profileForm) {
        profileForm.addEventListener('submit', handleProfileUpdate);
    }
    const profilePhoto = document.getElementById('profilePhoto');
    const profilePhotoFeedback = document.getElementById('profilePhotoFeedback');
    if (profilePhoto && profilePhotoFeedback) {
        profilePhoto.addEventListener('change', () => {
            const file = profilePhoto.files?.[0];
            if (!file) { profilePhotoFeedback.textContent = ''; profilePhotoFeedback.className = 'profile-photo-feedback'; return; }
            const isSupported = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
            const isWithinLimit = file.size <= 5 * 1024 * 1024;
            if (!isSupported) {
                profilePhoto.value = '';
                profilePhotoFeedback.textContent = 'Choose an image only: JPG, PNG, or WebP. Videos are not supported.';
                profilePhotoFeedback.className = 'profile-photo-feedback is-error';
            } else if (!isWithinLimit) {
                profilePhoto.value = '';
                profilePhotoFeedback.textContent = `This file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Choose an image under 5 MB.`;
                profilePhotoFeedback.className = 'profile-photo-feedback is-error';
            } else {
                profilePhotoFeedback.textContent = `${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB — ready to upload.`;
                profilePhotoFeedback.className = 'profile-photo-feedback is-success';
            }
        });
    }

    // Appearance form
    const appearanceForm = document.getElementById('appearanceForm');
    if (appearanceForm) {
        appearanceForm.addEventListener('submit', handleAppearanceUpdate);
    }

    // Filter buttons
    const applyFiltersBtn = document.getElementById('applyFiltersBtn');
    if (applyFiltersBtn) {
        applyFiltersBtn.addEventListener('click', applyFilters);
    }

    const clearFiltersBtn = document.getElementById('clearFiltersBtn');
    if (clearFiltersBtn) {
        clearFiltersBtn.addEventListener('click', clearFilters);
    }

    // View all entries
    const viewAllEntriesBtn = document.getElementById('viewAllEntriesBtn');
    if (viewAllEntriesBtn) {
        viewAllEntriesBtn.addEventListener('click', () => {
        if (window.ACEDashboardNavigate && document.body.classList.contains('has-app-shell')) window.ACEDashboardNavigate('/time-entries');
        else window.location.href = '/time-entries';
        });
    }

    initializeSecondaryActions();
}

function initializeSecondaryActions() {
    document.getElementById('cancelProfileBtn')?.addEventListener('click', () => {
        loadUserSettings();
        showToast('Unsaved profile changes discarded.', 'info');
    });

    const exportButtons = {
        exportCsvBtn: 'CSV',
        exportXlsxBtn: 'XLSX',
        exportPdfBtn: 'PDF'
    };
    Object.entries(exportButtons).forEach(([id, type]) => {
        bindExportModeChoice(document.getElementById(id), mode => exportReport(null, type, mode));
    });
}

// Auth Handlers
async function handleGoogleLogin(event) {
    event?.preventDefault();
    const loginButton = document.getElementById('googleLoginBtn');
    const loginStatus = document.getElementById('googleLoginStatus');
    if (loginButton) loginButton.disabled = true;
    if (loginStatus) loginStatus.textContent = 'Opening Google sign-in…';
    try {
        if (!window.ACEAuth) throw new Error('Authentication service is unavailable.');
        const auth = await withStartupWarmup(() => loadDatabaseWhenServiceIsReady(() => window.ACEAuth.client()));
        const { error } = await auth.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/login`, queryParams: { prompt: 'select_account' } } });
        if (error) throw error;
    } catch (error) {
        hideSpinner();
        showToast(error.message || 'Unable to start Google sign-in', 'error');
    } finally {
        if (loginButton) loginButton.disabled = false;
        if (loginStatus) loginStatus.textContent = '';
    }
}

function handleLogout() {
    let modal = document.getElementById('logoutConfirmModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'logoutConfirmModal';
        modal.className = 'modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'logoutConfirmTitle');
        modal.innerHTML = `<div class="modal-content logout-confirm-card"><div class="modal-header"><h3 class="modal-title" id="logoutConfirmTitle">Confirm logout</h3><button class="modal-close" type="button" aria-label="Close">${suppliedIconMarkup('x')}</button></div><div class="modal-body"><div class="logout-confirm-icon">${suppliedIconMarkup('log-out')}</div><h4>Leave your ACE workspace?</h4><p>You will need to sign in again to access your time records and company tools.</p><div class="form-actions"><button class="btn btn-outline logout-cancel" type="button">${suppliedIconMarkup('x')}Stay signed in</button><button class="btn btn-primary logout-confirm" type="button">${suppliedIconMarkup('log-out')}Log out</button></div></div></div>`;
        document.body.appendChild(modal);
        modal.querySelectorAll('.modal-close, .logout-cancel').forEach(button => button.addEventListener('click', () => closeModal('logoutConfirmModal')));
        modal.addEventListener('click', event => { if (event.target === modal) closeModal('logoutConfirmModal'); });
        modal.querySelector('.logout-confirm').addEventListener('click', performLogout);
    }
    openModal('logoutConfirmModal');
}

async function performLogout() {
    closeModal('logoutConfirmModal');
    try {
        if (window.ACEAuth) {
            try {
                await window.ACEAuth.request('/v1/auth/session-end', { method: 'POST' });
            } catch (error) {
                // This endpoint records session/audit bookkeeping only. The
                // Supabase sign-out below remains the authority for leaving.
                console.warn('Could not record session end before logout:', error.message || error);
                showToast('You have been signed out. Session activity could not be recorded.', 'warning');
            }
            const auth = await window.ACEAuth.client();
            const { error } = await auth.auth.signOut();
            if (error) throw error;
        }
    } catch (error) {
        showToast(error.message || 'Unable to sign out of the authentication service', 'error');
        return;
    }
    window.ACEAkio?.destroy();
    AppState.currentUser = null;
    AppState.isAuthenticated = false;
    AppState.isClockedIn = false;
    
    localStorage.removeItem('ace_current_user');
    localStorage.removeItem('ace_current_session');
    sessionStorage.removeItem('ace_login_audited');
    
    showToast('Logged out successfully', 'success');
    
    setTimeout(() => {
        window.location.href = '/login';
    }, 450);
}

function canOpenClockForm(action) {
    if (navigator.onLine !== false || employeeClockState?.accepting) return true;
    showToast('Reconnect to the internet and open your dashboard before you ' + action + '.', 'info');
    return false;
}

async function openClockInModal() {
    if (document.getElementById('mainClockInBtn')?.disabled) return;
    if (!canOpenClockForm('clock in')) return;
    openModal('clockInModal');
    const projectSelect = document.getElementById('clockInProject');
    if (employeeClockState?.accepting && projectSelect) {
        const queueState = employeeClockState;
        const projects = queueState.snapshot.projects;
        projectSelect.required = projects.length > 0;
        const projectLabel = document.querySelector?.('label[for="clockInProject"]');
        if (projectLabel) projectLabel.textContent = projects.length ? 'Project' : 'Project (optional)';
        projectSelect.replaceChildren(...(projects.length ? [] : [new Option('No project', '')]), ...projects.map(project => new Option(project.ProjectName, project.ProjectId)));
        projectSelect._aceSelectRefresh?.();
        if (queueState.connected && navigator.onLine !== false) {
            const owner = AppState.currentUser?.UserId;
            void refreshUserProjectAssignments().then(() => {
                if (AppState.currentUser?.UserId === owner &&
                    document.getElementById('clockInModal')?.classList.contains('active')) {
                    const selected = projectSelect.value;
                    populateProjectSelect('clockInProject');
                    if ([...projectSelect.options].some(option => option.value === selected)) projectSelect.value = selected;
                    projectSelect._aceSelectRefresh?.();
                }
            }).catch(() => { /* The queued form can use its last verified projects. */ });
        }
        return;
    }
    if (projectSelect) {
        projectSelect.disabled = true;
        projectSelect.innerHTML = '<option value="">Loading assigned projects…</option>';
    }
    try {
        // An administrator can assign a project while this employee remains
        // signed in. Refresh here so the next clock-in uses the live list.
        await refreshUserProjectAssignments();
    } catch (error) {
        if (navigator.onLine !== false && error.status && error.status < 500) {
            showToast('Could not refresh assigned projects. Showing the last available list.', 'warning');
        }
    } finally {
        populateProjectSelect('clockInProject');
        if (projectSelect) projectSelect.disabled = false;
    }
}

function projectActivityText(entry, timeZone) {
    return recordedActivities(entry.Activities || entry.activities).map(activity =>
        [activity.project_id ? activity.project_name || 'No project' : 'No project', activity.description,
            reportDateTime(activity.started_at,timeZone) + ' – ' + reportDateTime(activity.ended_at,timeZone),
            activity.note || '', activity.completion_note || '',
            formatClockDuration(activityDurationSeconds(activity)) + (activity.ended_at ? '' : ' · In progress')].filter(Boolean).join(' · ')).join('\n');
}

function recordedActivities(activities) {
    return (activities || []).filter(activity =>
        activity.unrecorded !== true &&
        String(activity.description || '').trim() !== '' &&
        String(activity.description).trim() !== 'No activity recorded');
}

function activityDurationSeconds(activity) {
    if (activity.ended_at) return Math.max(0, Number(activity.duration_seconds) || 0);
    const started = Date.parse(activity.started_at);
    return Number.isFinite(started) ? Math.max(0, Math.floor((Date.now() - started) / 1000)) : 0;
}

function entryWorkedSeconds(entry, asOf) {
    if (entry.ClockOutAt) return Math.max(0, Number(entry.DurationSeconds) || 0);
    const start = Date.parse(entry.ClockInAt);
    return Number.isFinite(start) ? Math.max(0, Math.floor(((asOf ? Date.parse(asOf) : Date.now()) - start) / 1000)) : 0;
}

function currentShiftActivity() {
    const id = AppState.currentSession?.TimeEntryId;
    const entry = AppState.timeEntries.find(item => item.TimeEntryId === id) || AppState.currentSession;
    const activity = entry?.Activities?.at(-1);
    return activity && !activity.ended_at ? activity : null;
}

function updateCurrentActivityDisplay() {
    const activity = currentShiftActivity();
    const button = document.getElementById('recordActivityBtn');
    if (button) button.textContent = activity ? 'Change activity' : 'Record activity';
    const summary = document.getElementById('currentActivitySummary');
    if (!summary) return;
    summary.hidden = !activity || !AppState.isClockedIn;
    if (activity) {
        summary.querySelector('strong').textContent = activity.description;
        summary.querySelector('time').textContent = formatClockDuration(activityDurationSeconds(activity));
    }
}

function projectActivityMarkup(entry) {
    const activities = recordedActivities(entry.Activities || entry.activities);
    if (!activities.length) return '';
    return '<section class="entry-activities"><h3>Activities</h3>' +
        activities.map(activity => '<div class="entry-activity-line"><span>' +
            escapeHtml(activity.project_id ? activity.project_name || 'No project' : 'No project') +
            '</span><span>' + escapeHtml([activity.description, activity.note, activity.completion_note].filter(Boolean).join(' · ')) + '</span><time' + (activity.ended_at ? '' : ' data-activity-start="' + escapeHtml(activity.started_at) + '"') + '>' +
            formatClockDuration(activityDurationSeconds(activity)) + (activity.ended_at ? '' : ' · Active') + '</time></div>').join('') + '</section>';
}

let activityPopoverSequence = 0;

function activitySummaryMarkup(activities) {
    activities = recordedActivities(activities);
    if (!activities.length) return '';
    const id = 'entry-activities-' + (++activityPopoverSequence);
    return '<span class="entry-activity-summary"><button type="button" class="entry-activity-trigger" popovertarget="' +
        id + '" aria-label="View ' + activities.length + ' activities">' + activities.length +
        ' activit' + (activities.length === 1 ? 'y' : 'ies') + '</button></span>' +
        '<div id="' + id + '" class="entry-activity-popover" popover="auto" role="dialog" aria-label="Recorded activities">' +
        '<header><strong>Recorded activities</strong><button type="button" class="entry-activity-close" popovertarget="' +
        id + '" popovertargetaction="hide" aria-label="Close activities">×</button></header>' +
        projectActivityMarkup({ Activities: activities }) + '</div>';
}

function initializeActivityPopovers() {
    if (document.documentElement.dataset.activityPopoversBound) return;
    document.documentElement.dataset.activityPopoversBound = 'true';
    const position = popover => {
        const trigger = document.querySelector('[popovertarget="' + popover.id + '"]:not([popovertargetaction])');
        if (!trigger) return;
        const anchor = trigger.getBoundingClientRect();
        const width = Math.min(440, window.innerWidth - 24);
        const availableBelow = window.innerHeight - anchor.bottom - 20;
        const availableAbove = anchor.top - 20;
        const below = availableBelow >= Math.min(popover.scrollHeight || 280, 320) || availableBelow >= availableAbove;
        const available = Math.max(80, below ? availableBelow : availableAbove);
        popover.style.width = width + 'px';
        popover.style.maxHeight = Math.min(360, available) + 'px';
        popover.style.left = Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12)) + 'px';
        popover.style.top = (below ? anchor.bottom + 8 : Math.max(12, anchor.top - popover.getBoundingClientRect().height - 8)) + 'px';
    };
    document.addEventListener('beforetoggle', event => {
        if (event.newState === 'open' && event.target.classList.contains('entry-activity-popover')) position(event.target);
    }, true);
    document.addEventListener('toggle', event => {
        if (event.newState === 'open' && event.target.classList.contains('entry-activity-popover')) position(event.target);
    }, true);
    document.addEventListener('toggle', event => {
        const popover = event.target;
        if (!popover.classList.contains('entry-activity-popover')) return;
        window.clearInterval(popover._activityTicker);
        if (event.newState !== 'open') return;
        const update = () => {
            if (!popover.isConnected || !popover.matches(':popover-open')) {
                window.clearInterval(popover._activityTicker);
                return;
            }
            popover.querySelectorAll('time[data-activity-start]').forEach(time => {
                time.textContent = formatClockDuration(activityDurationSeconds({ started_at: time.dataset.activityStart })) + ' · Active';
            });
        };
        update();
        if (popover.querySelector('time[data-activity-start]')) popover._activityTicker = window.setInterval(update, 1000);
    }, true);
    let openingTimer;
    let closingTimer;
    let hoveredPopover;
    const cancelTimers = () => {
        window.clearTimeout(openingTimer);
        window.clearTimeout(closingTimer);
    };
    document.addEventListener('pointerover', event => {
        if (event.pointerType !== 'mouse' || event.buttons) return;
        const trigger = event.target.closest?.('.entry-activity-trigger');
        const popover = event.target.closest?.('.entry-activity-popover');
        if (popover) {
            window.clearTimeout(closingTimer);
            return;
        }
        if (!trigger || trigger.contains(event.relatedTarget)) return;
        cancelTimers();
        openingTimer = window.setTimeout(() => {
            const target = document.getElementById(trigger.getAttribute('popovertarget'));
            if (!target || !trigger.isConnected || target.matches(':popover-open')) return;
            hoveredPopover = target;
            target.showPopover();
        }, 140);
    });
    document.addEventListener('pointerout', event => {
        if (event.pointerType !== 'mouse') return;
        const trigger = event.target.closest?.('.entry-activity-trigger');
        const popover = event.target.closest?.('.entry-activity-popover');
        if (!trigger && !popover) return;
        if (event.relatedTarget && (trigger?.contains(event.relatedTarget) || popover?.contains(event.relatedTarget))) return;
        window.clearTimeout(openingTimer);
        window.clearTimeout(closingTimer);
        closingTimer = window.setTimeout(() => {
            if (!hoveredPopover?.matches(':popover-open')) return;
            if (hoveredPopover.matches(':hover') || hoveredPopover.contains(document.activeElement)) return;
            hoveredPopover.hidePopover();
            hoveredPopover = undefined;
        }, 240);
    });
    document.addEventListener('click', event => {
        const trigger = event.target.closest?.('.entry-activity-trigger');
        if (trigger && hoveredPopover?.id === trigger.getAttribute('popovertarget') && hoveredPopover.matches(':popover-open')) {
            event.preventDefault();
            cancelTimers();
            hoveredPopover = undefined;
        }
    });
    document.addEventListener('beforetoggle', event => {
        if (event.target.classList.contains('entry-activity-popover')) window.clearTimeout(openingTimer);
        if (event.newState === 'closed' && event.target === hoveredPopover) {
            cancelTimers();
            hoveredPopover = undefined;
        }
    }, true);
    const close = () => document.querySelectorAll('.entry-activity-popover:popover-open').forEach(popover => popover.hidePopover());
    window.addEventListener('resize', close);
    document.addEventListener('scroll', event => {
        if (!event.target.closest?.('.entry-activity-popover')) close();
    }, true);
}

function projectActivityTotals(entries, projects = AppState.projects) {
    const totals = new Map();
    for (const entry of entries) {
        let remaining = Math.max(0, Number(entry.DurationSeconds ?? entry.duration_seconds) || 0);
        for (const activity of entry.Activities || entry.activities || []) {
            const seconds = Math.min(remaining, Math.max(0, Number(activity.duration_seconds) || 0));
            const project = projects.find(item => (item.ProjectId || item.id) === activity.project_id);
            const name = activity.project_id ? project?.ProjectName || project?.name || activity.project_name || 'No project' : 'No project';
            totals.set(name, (totals.get(name) || 0) + seconds);
            remaining -= seconds;
        }
        if (remaining > 0) {
            const project = projects.find(item => (item.ProjectId || item.id) === (entry.ProjectId || entry.project_id));
            const name = (entry.Activities || entry.activities)?.length ? 'No project' : project?.ProjectName || entry.ProjectName || 'No project';
            totals.set(name, (totals.get(name) || 0) + remaining);
        }
    }
    return totals;
}

if (typeof window !== 'undefined') {
    window.ACEActivitySummary = activitySummaryMarkup;
    window.ACEActivityText = projectActivityText;
    window.ACEProjectActivityTotals = projectActivityTotals;
}

function openProjectActivityModal() {
    const shift = employeeClockState?.shift;
    const entryId = shift?.id || AppState.currentSession?.TimeEntryId;
    if (!entryId || employeeClockState?.clockOut || (employeeClockState && !employeeClockState.connected)) {
        showToast('Connect to ACE and confirm your shift before recording activity.', 'info');
        return;
    }
    let modal = document.getElementById('projectActivityModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'projectActivityModal';
        modal.className = 'modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'projectActivityTitle');
        modal.innerHTML = '<div class="modal-content"><div class="modal-header"><h3 class="modal-title" id="projectActivityTitle">Record activity</h3><button type="button" class="modal-close" aria-label="Close">×</button></div><form id="projectActivityForm" class="modal-body" novalidate><div class="form-group"><label class="form-label" for="activityDescription">New activity</label><textarea class="form-textarea" id="activityDescription" maxlength="50" required placeholder="What are you starting now?"></textarea></div><p id="projectActivityError" class="form-error" role="alert" hidden></p><div class="form-actions"><button class="btn btn-primary" type="submit">Save activity</button></div></form></div>';
        document.body.appendChild(modal);
        modal.querySelector('.modal-close').addEventListener('click', () => closeModal(modal.id));
        modal.addEventListener('click', event => { if (event.target === modal) closeModal(modal.id); });
        modal.querySelector('form').addEventListener('submit', async event => {
            event.preventDefault();
            const button = event.currentTarget.querySelector('button[type="submit"]');
            if (button.disabled) return;
            const description = document.getElementById('activityDescription').value.trim();
            const errorMessage = modal.querySelector('#projectActivityError');
            errorMessage.hidden = true;
            if (!description || Array.from(description).length > 50) {
                errorMessage.textContent = !description
                    ? 'Enter the activity you are starting.'
                    : 'Keep the activity description within 50 characters.';
                errorMessage.hidden = false;
                document.getElementById('activityDescription').focus();
                return;
            }
            const payload = { description, expectedActivityId: modal._expectedActivityId };
            const fingerprint = JSON.stringify(payload);
            if (modal._fingerprint !== fingerprint) {
                modal._fingerprint = fingerprint;
                modal._actionId = crypto.randomUUID();
            }
            try {
                setActionBusy(button, true, 'Saving…');
                const saved = await window.ACEAuth.request('/v1/time-entries/' + modal._entryId + '/activities', {
                    method: 'POST', body: JSON.stringify({ ...payload, actionId: modal._actionId })
                });
                const record = timeEntryRecord(saved);
                AppState.timeEntries = [record, ...AppState.timeEntries.filter(item => item.TimeEntryId !== record.TimeEntryId)];
                AppState.currentSession = record;
                updateUI();
                loadPageSpecificData();
                if (employeeClockState) void window.ACEClockQueue.refreshShift({
                    id: saved.id, startedAt: saved.clock_in_at, projectId: saved.project_id, activities: saved.activities
                }).catch(() => {});
                closeModal(modal.id);
                document.getElementById('activityDescription').value = '';
                modal._fingerprint = null;
                showToast('Activity started. Your shift is still running.', 'success');
            } catch (error) {
                errorMessage.textContent = error.message || 'Activity could not be confirmed. Retry to check it.';
                errorMessage.hidden = false;
            }
            finally { setActionBusy(button, false); }
        });
    }
    modal._entryId = entryId;
    modal._expectedActivityId = currentShiftActivity()?.id || null;
    modal.querySelector('#projectActivityTitle').textContent = modal._expectedActivityId ? 'Change activity' : 'Start activity';
    modal.querySelector('button[type="submit"]').textContent = modal._expectedActivityId ? 'Change activity' : 'Start activity';
    modal.querySelector('#projectActivityError').hidden = true;
    openModal(modal.id);
}

function openClockOutModal() {
    if (document.getElementById('mainClockOutBtn')?.disabled || !AppState.currentSession) return;
    if (!canOpenClockForm('clock out')) return;
    clockOutTarget = employeeClockState?.shift;
    showClockOutSummary();
    openModal('clockOutModal');
}

async function saveEmployeeClockTap(type, input, submitButton, shift) {
    const clockIn = type === 'clock_in';
    const modal = clockIn ? 'clockInModal' : 'clockOutModal';
    setActionBusy(submitButton, true, 'Saving…');
    try {
        const duplicate = await window.ACEClockQueue.save(type, input, shift, type === 'clock_out' ? shift?.projectId ?? AppState.currentSession?.ProjectId ?? null : null);
        if (!clockIn) document.getElementById('clockOutNote').value = '';
        closeModal(modal);
        if (duplicate) showToast('This clock action was already saved on this device.', 'info');
    } catch (error) {
        const label = clockIn ? 'Clock-in' : 'Clock-out';
        showToast(label + ' wasn’t saved. ' + (error.message || 'Try again.'), 'error');
    } finally { setActionBusy(submitButton, false); }
}

// Clock In/Out Handlers
async function handleClockIn(e) {
    e.preventDefault();
    const submitButton = e.currentTarget.querySelector('button[type="submit"]');
    if (submitButton?.disabled) return;
    const projectId = document.getElementById('clockInProject')?.value;
    if (employeeClockState?.accepting) return saveEmployeeClockTap('clock_in', projectId, submitButton);
    if (employeeClockPreview || document.getElementById('mainClockInBtn')?.disabled || !canOpenClockForm('clock in')) return;
    try {
        setActionBusy(submitButton, true, 'Clocking in…');
        const entry = await window.ACEAuth.request('/v1/time-entries/clock-in', { method: 'POST', body: JSON.stringify({ projectId: projectId || null }) });
        AppState.currentSession = timeEntryRecord(entry);
        AppState.timeEntries.unshift(AppState.currentSession);
        AppState.isClockedIn = true; AppState.clockInTime = new Date(AppState.currentSession.ClockInAt);
        closeModal('clockInModal'); startTimer(); updateUI(); loadPageSpecificData();
        if (employeeClockState) void window.ACEClockQueue.refreshShift({
            id: entry.id, startedAt: entry.clock_in_at, projectId: entry.project_id
        }).catch(() => {});
        if (AppState.currentUser?.Role === 'USER') saveEmployeeBootSnapshot(AppState.currentUser.UserId, AppState.currentSession);
        if (!showRecordedEmployeeClockTime('clock_in', entry)) showToast('Clocked in successfully', 'success');
    } catch (error) {
        const message = !error.status || error.status >= 500
            ? 'ACE couldn’t confirm your clock-in. Reconnect and check your shift before trying again.'
            : error.message || 'Unable to clock in';
        showToast(message, 'error');
    }
    finally { setActionBusy(submitButton, false); }
}

async function handleClockOut(e) {
    e.preventDefault();
    const submitButton = e.currentTarget.querySelector('button[type="submit"]');
    if (submitButton?.disabled) return;
    const note = document.getElementById('clockOutNote')?.value;
    if (employeeClockState?.accepting || employeeClockState?.clockIn) return saveEmployeeClockTap('clock_out', note || '', submitButton, clockOutTarget);
    if (employeeClockPreview || document.getElementById('mainClockOutBtn')?.disabled || !AppState.currentSession || !canOpenClockForm('clock out')) return;
    try {
        setActionBusy(submitButton, true, 'Clocking out…');
        const entry = await window.ACEAuth.request(`/v1/time-entries/${AppState.currentSession.TimeEntryId}/clock-out`, { method: 'POST', body: JSON.stringify({ note: note || '', activityProjectId: AppState.currentSession.ProjectId || null }) });
        const saved = timeEntryRecord(entry);
        AppState.timeEntries = AppState.timeEntries.map(item => item.TimeEntryId === saved.TimeEntryId ? saved : item);
        AppState.isClockedIn = false; AppState.currentSession = null; AppState.clockInTime = null;
        stopTimer(); closeModal('clockOutModal'); updateUI(); loadPageSpecificData();
        if (employeeClockState) void window.ACEClockQueue.refreshShift(null).catch(() => {});
        if (AppState.currentUser?.Role === 'USER') saveEmployeeBootSnapshot(AppState.currentUser.UserId, null);
        if (!showRecordedEmployeeClockTime('clock_out', entry)) showToast('Clocked out successfully', 'success');
    } catch (error) {
        const message = !error.status || error.status >= 500
            ? 'ACE couldn’t confirm your clock-out. Reconnect and check your shift before trying again.'
            : error.message || 'Unable to clock out';
        showToast(message, 'error');
    }
    finally { setActionBusy(submitButton, false); }
}


function setActionBusy(button, busy, label = '') {
    if (!button) return;
    if (busy) {
        if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        const spinner = document.createElement('span');
        spinner.className = 'btn-busy-spinner'; spinner.setAttribute('aria-hidden', 'true');
        const text = document.createElement('span');
        text.textContent = label || 'Working…';
        button.replaceChildren(spinner, text);
    } else {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        if (button.dataset.originalHtml) {
            button.innerHTML = button.dataset.originalHtml;
            delete button.dataset.originalHtml;
        }
    }
}

function startTimer() {
    if (AppState.timerInterval) {
        clearInterval(AppState.timerInterval);
    }
    
    AppState.timerInterval = setInterval(() => {
        updateTimerDisplay();
    }, 1000);
}

function stopTimer() {
    if (AppState.timerInterval) {
        clearInterval(AppState.timerInterval);
        AppState.timerInterval = null;
    }
}

function updateTimerDisplay() {
    updateCurrentActivityDisplay();
    if (!AppState.isClockedIn || !AppState.clockInTime) return;
    
    const now = new Date();
    const duration = Math.max(0, Math.floor((now - AppState.clockInTime) / 1000));
    const hours = Math.floor(duration / 3600);
    const minutes = Math.floor((duration % 3600) / 60);
    const seconds = duration % 60;
    
    const timeString = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    
    const timerElements = document.querySelectorAll('#sessionTimer, #currentDuration, #sessionStateTime');
    timerElements.forEach(el => {
        if (el) el.textContent = timeString;
    });
}

function showClockOutSummary() {
    if (!AppState.currentSession) return;
    
    const clockInTime = new Date(AppState.currentSession.ClockInAt);
    const now = new Date();
    const duration = Math.max(0, Math.floor((now - clockInTime) / 1000));
    const hours = Math.floor(duration / 3600);
    const minutes = Math.floor((duration % 3600) / 60);
    const seconds = duration % 60;
    
    const timeString = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    
    const clockOutInTime = document.getElementById('clockOutInTime');
    const clockOutDuration = document.getElementById('clockOutDuration');
    const clockOutProject = document.getElementById('clockOutProject');
    
    if (clockOutInTime) {
        clockOutInTime.textContent = clockInTime.toLocaleTimeString();
    }
    if (clockOutDuration) {
        clockOutDuration.textContent = timeString;
    }
    if (clockOutProject && AppState.currentSession.ProjectId) {
        const project = AppState.projects.find(p => p.ProjectId === AppState.currentSession.ProjectId);
        clockOutProject.textContent = project ? project.ProjectName : 'None';
    }
}

// Admin Handlers
async function handleInviteUser(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const submitButton = form.querySelector('button[type="submit"]');
    // Prevent a slow mail/database response from being mistaken for a failed
    // click, and make the in-progress state obvious to the administrator.
    if (submitButton?.disabled) return;

    const email = document.getElementById('inviteEmail').value.trim().toLowerCase();
    const departmentId = document.getElementById('inviteDepartment')?.value;
    const role = document.getElementById('inviteRole')?.value;
    const originalLabel = submitButton?.innerHTML;
    if (submitButton) {
        submitButton.disabled = true;
        submitButton.setAttribute('aria-busy', 'true');
        submitButton.textContent = 'Sending invitation…';
    }

    try {
        const invitation = await window.ACEAuth.request('/v1/invitations', { method: 'POST', body: JSON.stringify({ email, departmentId: departmentId || null, role: role || 'USER' }) });
        if (Array.isArray(AppState.invitations)) AppState.invitations.unshift(invitation);
        closeModal('inviteUserModal');
        form.reset();
        const emailMessage = invitation.email_sent
            ? `${email} now has access and the onboarding email was sent.`
            : `${email} now has access. The onboarding email was not delivered: ${invitation.email_issue || 'check the email service settings.'}`;
        // Access is granted before the optional email is sent, so a delivery
        // issue must not make a successful invitation look like it failed.
        showToast(emailMessage, 'success');
    } catch (error) {
        showToast(error.message || 'Unable to grant access to this account.', 'error');
    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.removeAttribute('aria-busy');
            submitButton.innerHTML = originalLabel;
        }
    }
}

async function handleGenerateReport(e, exportMode = 'ACTIVITY') {
    e.preventDefault();
    
    const reportType = document.getElementById('reportType').value;
    const reportMonth = document.getElementById('reportMonth')?.value;
    const currentMonth = new Date().toISOString().slice(0, 7);
    if (!reportMonth || reportMonth > currentMonth) {
        showToast('Choose the current month or an earlier reporting month.', 'warning');
        document.getElementById('reportMonth')?.focus();
        return;
    }
    const [reportYear, reportMonthIndex] = (reportMonth || '').split('-').map(Number);
    const lastDay = reportYear && reportMonthIndex ? new Date(reportYear, reportMonthIndex, 0).getDate() : null;
    const dateFrom = reportMonth ? `${reportMonth}-01` : document.getElementById('dateFrom')?.value;
    const dateTo = reportMonth ? `${reportMonth}-${String(lastDay).padStart(2, '0')}` : document.getElementById('dateTo')?.value;
    const departmentId = document.getElementById('reportDepartment')?.value;
    const projectId = document.getElementById('reportProject')?.value;
    const userId = document.getElementById('reportUser')?.value;
    const exportFormat = document.getElementById('reportExportFormat')?.value === 'XLSX' ? 'XLSX' : 'PDF';
    
    const previewFilters = {
        exportMode,
        exportTimeZone: window.ACEExportTimeZone || 'Asia/Manila',
        departmentId: departmentId || null,
        projectId: projectId || null,
        userId: userId || null
    };
    try {
        const saved = await window.ACEAuth.request('/v1/reports', { method: 'POST', body: JSON.stringify({ reportType, dateFrom, dateTo, filters: previewFilters }) });
        const report = reportRecord(saved);
        AppState.reports.unshift(report);
        closeModal('generateReportModal'); document.getElementById('generateReportForm').reset();
        showToast('Report generated from Supabase data.', 'success');
        if (window.location.href.includes('reports.html')) loadReportsList();
        renderGeneratedReport(report);
        if (exportFormat === 'XLSX') window.setTimeout(() => exportExcelReport(report.ReportId), 80);
        else window.setTimeout(printGeneratedReport, 80);
    } catch (error) { showToast(error.message || 'Unable to generate report', 'error'); }
}

function filterEntriesForReport(report) {
    const from = report.DateFrom ? new Date(`${report.DateFrom}T00:00:00+08:00`).getTime() : -Infinity;
    const to = report.DateTo ? new Date(`${report.DateTo}T23:59:59.999+08:00`).getTime() : Infinity;
    const filters = report.Filters || {};
    const matchesId = (expected, actual) => !expected || String(expected) === String(actual);
    return AppState.timeEntries.filter(entry => {
        const time = new Date(entry.ClockInAt).getTime();
        const user = AppState.users.find(item => item.UserId === entry.UserId);
        return time >= from && time <= to &&
            (matchesId(filters.projectId, entry.ProjectId) || (entry.Activities || []).some(activity => matchesId(filters.projectId, activity.project_id))) &&
            matchesId(filters.userId, entry.UserId) &&
            matchesId(filters.departmentId, user?.DepartmentId) &&
            (!filters.status || (filters.status === 'COMPLETED' ? Boolean(entry.ClockOutAt) : !entry.ClockOutAt));
    });
}

if (typeof window !== 'undefined') window.filterEntriesForReport = filterEntriesForReport;

function ensureGeneratedReportModal() {
    let modal = document.getElementById('generatedReportModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'generatedReportModal';
    modal.className = 'modal generated-report-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'generatedReportModalTitle');
    modal.innerHTML = `<div class="modal-content"><div class="modal-header"><div><p class="eyebrow">REPORT PREVIEW</p><h3 class="modal-title" id="generatedReportModalTitle">Time tracking report</h3></div><button class="modal-close" type="button" aria-label="Close">${suppliedIconMarkup('x')}</button></div><div class="modal-body"><article class="printable-report" id="printableReport"></article><div class="report-preview-actions"><button class="btn btn-outline report-preview-close" type="button">${suppliedIconMarkup('x')}Close</button><div class="ace-button-group" data-slot="button-group" data-orientation="horizontal" role="group" aria-label="Save report"><button class="btn btn-outline" id="exportGeneratedReportExcelBtn" type="button">${suppliedIconMarkup('download')}Save Excel</button><button class="btn btn-primary" id="printGeneratedReportBtn" type="button">${suppliedIconMarkup('printer')}Save as PDF</button></div></div></div></div>`;
    document.body.appendChild(modal);
    modal.querySelectorAll('.modal-close, .report-preview-close').forEach(button => button.addEventListener('click', () => closeModal('generatedReportModal')));
    modal.addEventListener('click', event => { if (event.target === modal) closeModal('generatedReportModal'); });
    bindExportModeChoice(modal.querySelector('#printGeneratedReportBtn'), mode => {
        renderGeneratedReport({ ...modal._report, Filters: { ...modal._report?.Filters, exportMode: mode, exportTimeZone:window.ACEExportTimeZone||'Asia/Manila' } }, { printOnly: true });
        printGeneratedReport();
    });
    bindExportModeChoice(modal.querySelector('#exportGeneratedReportExcelBtn'), mode => exportExcelReport(modal._report || modal.dataset.reportId || null, mode));
    return modal;
}

function printGeneratedReport() {
    const report = document.getElementById('printableReport');
    if (!report || document.body.classList.contains('printing-report')) return;

    const originalParent = report.parentNode;
    const originalNextSibling = report.nextSibling;
    const restoreReport = () => {
        if (originalNextSibling?.parentNode === originalParent) originalParent.insertBefore(report, originalNextSibling);
        else originalParent.appendChild(report);
        document.body.classList.remove('printing-report');
    };

    document.body.appendChild(report);
    document.body.classList.add('printing-report');
    window.addEventListener('afterprint', restoreReport, { once: true });
    window.setTimeout(() => window.print(), 50);
}

function renderGeneratedReport(report, options = {}) {
    const modal = ensureGeneratedReportModal();
    modal.dataset.reportId = report.ReportId || '';
    modal._report = report;
    const reportElement = modal.querySelector('#printableReport');
    report = { ...report, GeneratedAt: new Date().toISOString() };
    modal._report = report;
    const entries = filterEntriesForReport(report);
    const exportZone=report.Filters?.exportTimeZone==='Asia/Jerusalem'?'Asia/Jerusalem':'Asia/Manila';
    const totalSeconds = entries.reduce((sum, entry) => sum + entryWorkedSeconds(entry, report.GeneratedAt), 0);
    reportElement.innerHTML = `<section class="print-report-table"><h2>ACE · Time entry report</h2><p><strong>Period:</strong> ${escapeHtml(report.DateFrom || "All available dates")} – ${escapeHtml(report.DateTo || "Present")} · Date filters use Philippine time.</p><p><strong>Generated:</strong> ${escapeHtml(reportDateTime(report.GeneratedAt || new Date().toISOString(),exportZone))} · ${entries.length} entries · ${new Set(entries.map(entry=>entry.UserId)).size} employees</p><p>Times shown in ${exportZone==='Asia/Jerusalem'?'Israel time · Asia/Jerusalem':'Philippine time · Asia/Manila'}</p><p><strong>Total worked:</strong> ${formatClockDuration(totalSeconds)}</p>${entries.some(entry=>!entry.ClockOutAt)?"<p><strong>Provisional total:</strong> Includes open shifts as of generation time. Imported open shifts may need review.</p>":""}<table><thead><tr><th>Employee</th><th>Project</th><th>Clock in</th><th>Clock out</th><th>Worked</th><th>Clock-out note</th><th>Status</th></tr></thead><tbody>${entries.length ? entries.map(entry => { const user = AppState.users.find(item => item.UserId === entry.UserId); const project = entry.ProjectName || AppState.projects.find(item => item.ProjectId === entry.ProjectId)?.ProjectName || 'Unassigned'; return `<tr><td>${escapeHtml(user?.FullName || 'Unknown')}</td><td>${escapeHtml(project)}</td><td>${reportDateTime(entry.ClockInAt,exportZone)}</td><td>${entry.ClockOutAt ? reportDateTime(entry.ClockOutAt,exportZone) : 'Active'}</td><td>${entry.ClockOutAt ? formatClockDuration(entryWorkedSeconds(entry, report.GeneratedAt)) : formatClockDuration(entryWorkedSeconds(entry, report.GeneratedAt)) + ' · Active'}</td><td>${escapeHtml(entry.FinalNote || '—')}</td><td>${entry.ClockOutAt ? 'Completed' : 'Active'}${entry.QueuedClockSyncedLate ? ' · Confirmed · Synced late' : ''}</td></tr>${report.Filters?.exportMode !== 'DEFAULT' && entry.Planning ? '<tr class="print-plan-row"><td colspan="7">'+escapeHtml(entryPlanningText(entry,exportZone))+'</td></tr>' : ''}${report.Filters?.exportMode !== 'DEFAULT' && recordedActivities(entry.Activities).length ? '<tr class="print-activity-row"><td colspan="7">' + recordedActivities(entry.Activities).map(activity => '<div class="print-activity-line"><span>' + escapeHtml(activity.project_id ? activity.project_name || 'No project' : 'No project') + '</span><span>' + escapeHtml([activity.description, activity.note, activity.completion_note].filter(Boolean).join(' · ')) + '</span><span>' + formatClockDuration(activityDurationSeconds(activity)) + (activity.ended_at ? '' : ' · Active') + '</span></div>').join('') + '</td></tr>' : ''}`; }).join('') : '<tr><td colspan="7">No entries match this report.</td></tr>'}</tbody></table></section>`;
    if (!options.printOnly) openModal('generatedReportModal');
}

// Settings Handlers
async function handleProfileUpdate(e) {
    e.preventDefault();
    const fullName = document.getElementById('fullName')?.value.trim();
    if (!fullName || !AppState.currentUser) return;
    const submitButton = document.querySelector('#profileForm button[type="submit"]');
    try {
        setActionBusy(submitButton, true, 'Saving…');
        const photo = document.getElementById('profilePhoto')?.files?.[0];
        if (photo) {
            const upload = await window.ACEAuth.request('/v1/me/avatar-upload', { method: 'POST', body: JSON.stringify({ contentType: photo.type, contentLength: photo.size }) });
            const uploadBody = new FormData();
            uploadBody.append('file', photo); uploadBody.append('api_key', upload.apiKey); uploadBody.append('timestamp', upload.timestamp); uploadBody.append('signature', upload.signature); uploadBody.append('public_id', upload.publicId);
            const uploadResponse = await fetch(upload.uploadUrl, { method: 'POST', body: uploadBody });
            if (!uploadResponse.ok) throw new Error('Could not upload your profile photo');
            const completed = await window.ACEAuth.request('/v1/me/avatar-complete', { method: 'POST', body: JSON.stringify({ publicId: upload.publicId }) });
            AppState.currentUser = profileRecord(completed.profile);
        }
        const { profile } = await window.ACEAuth.request('/v1/me', { method: 'PATCH', body: JSON.stringify({ fullName }) });
        AppState.currentUser = profileRecord(profile);
        localStorage.setItem('ace_current_user', JSON.stringify(AppState.currentUser));
        document.querySelectorAll('#userName, .shell-user strong').forEach(node => { node.textContent = fullName; });
        showToast('Profile updated successfully', 'success');
    } catch (error) {
        showToast(error.message || 'Could not update your profile.', 'error');
    } finally {
        setActionBusy(submitButton, false);
    }
}

function handleAppearanceUpdate(e) {
    e.preventDefault();
    const theme = document.querySelector('input[name="theme"]:checked')?.value || 'light';
    const fontSize = document.getElementById('fontSize')?.value || 'medium';
    const compact = Boolean(document.getElementById('compactMode')?.checked);
    localStorage.setItem('ace_appearance_preferences', JSON.stringify({ theme, fontSize, compact }));
    window.dispatchEvent(new CustomEvent('ace:appearance-saved'));
    document.documentElement.dataset.fontSize = fontSize;
    applyTheme(theme);
    document.body.classList.toggle('compact-mode', compact);
    showToast('Appearance settings saved', 'success');
}

// UI Updates
function updateUI() {
    updateEmployeeBottomNav();
    // Update user name
    const userNameElements = document.querySelectorAll('#userName');
    userNameElements.forEach(el => {
        if (el && AppState.currentUser) {
            el.textContent = AppState.currentUser.FullName;
        }
    });
    
    // Update clock status
    const clockStatus = document.getElementById('clockStatus');
    if (clockStatus) {
        const statusDot = clockStatus.querySelector('.status-dot');
        const statusText = clockStatus.querySelector('.status-text');
        
        if (AppState.isClockedIn) {
            statusDot?.classList.add('active');
            if (statusText && statusText.textContent !== 'Clocked in') statusText.textContent = 'Clocked in';
        } else {
            statusDot?.classList.remove('active');
            if (statusText && statusText.textContent !== 'Clocked out') statusText.textContent = 'Clocked out';
        }
    }

    const statusPanel = document.getElementById('employeeStatusPanel');
    const shiftTitle = document.getElementById('currentShiftTitle');
    const shiftDescription = document.getElementById('currentShiftDescription');
    const sessionTimer = document.getElementById('employeeSessionTimer');
    const sessionFacts = document.getElementById('employeeSessionFacts');
    const sessionStarted = document.getElementById('sessionStartedAt');
    const sessionProject = document.getElementById('sessionProjectName');
    if (statusPanel) statusPanel.dataset.state = AppState.isClockedIn ? 'active' : 'idle';
    const hasActiveShift = Boolean(AppState.isClockedIn && AppState.clockInTime);
    updateCurrentActivityDisplay();
    const recordActivityButton = document.getElementById('recordActivityBtn');
    if (recordActivityButton) {
        recordActivityButton.hidden = !hasActiveShift;
        recordActivityButton.disabled = Boolean(employeeClockPreview || employeeClockState?.clockOut || (employeeClockState && !employeeClockState.connected));
    }
    if (sessionTimer) sessionTimer.hidden = !hasActiveShift;
    if (hasActiveShift) {
        if (shiftTitle) shiftTitle.textContent = 'Shift in progress';
        if (shiftDescription) shiftDescription.textContent = 'Clock out when you finish work.';
        updateTimerDisplay();
        if (sessionFacts) sessionFacts.hidden = false;
        if (sessionStarted) sessionStarted.textContent = AppState.clockInTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        if (sessionProject) {
            const project = AppState.projects.find(item => item.ProjectId === AppState.currentSession?.ProjectId);
            sessionProject.textContent = project?.ProjectName || 'No project';
        }
    } else {
        if (shiftTitle) shiftTitle.textContent = 'Start your shift';
        if (shiftDescription) shiftDescription.textContent = 'Clock in to start tracking your work time.';
        if (sessionFacts) sessionFacts.hidden = true;
    }
    
    // Update clock buttons
    const clockInBtn = document.getElementById('mainClockInBtn');
    const clockOutBtn = document.getElementById('mainClockOutBtn');
    const clockInBtnAlt = document.getElementById('clockInBtn');
    const clockOutBtnAlt = document.getElementById('clockOutBtn');
    
    if (AppState.isClockedIn) {
        if (clockInBtn) clockInBtn.style.display = 'none';
        if (clockOutBtn) clockOutBtn.style.display = 'inline-flex';
        if (clockInBtnAlt) clockInBtnAlt.style.display = 'none';
        if (clockOutBtnAlt) clockOutBtnAlt.style.display = 'inline-flex';
    } else {
        if (clockInBtn) clockInBtn.style.display = 'inline-flex';
        if (clockOutBtn) clockOutBtn.style.display = 'none';
        if (clockInBtnAlt) clockInBtnAlt.style.display = 'inline-flex';
        if (clockOutBtnAlt) clockOutBtnAlt.style.display = 'none';
    }
    
    // Update current session card
    const currentSessionCard = document.getElementById('currentSessionCard');
    if (currentSessionCard) {
        if (AppState.isClockedIn) {
            currentSessionCard.style.display = 'block';
            const sessionClockInTime = document.getElementById('sessionClockInTime');
            const sessionProject = document.getElementById('sessionProject');
            
            if (sessionClockInTime && AppState.clockInTime) {
                sessionClockInTime.textContent = AppState.clockInTime.toLocaleTimeString();
            }
            if (sessionProject && AppState.currentSession?.ProjectId) {
                const project = AppState.projects.find(p => p.ProjectId === AppState.currentSession.ProjectId);
                sessionProject.textContent = project ? project.ProjectName : 'None';
            }
        } else {
            currentSessionCard.style.display = 'none';
        }
    }
    
}

// Clock
function startClock() {
    updateClock();
    setInterval(updateClock, 1000);
}

function updateClock() {
    const now = new Date();
    const timeString = now.toLocaleTimeString();
    updateEmployeeScheduleNotice(now);

    const clockTimeElements = document.querySelectorAll('#clockTime');
    clockTimeElements.forEach(el => {
        if (el) el.textContent = timeString;
    });

    const homePreviewTime = document.getElementById('homePreviewTime');
    if (homePreviewTime) {
        homePreviewTime.textContent = now.toLocaleTimeString('en-US', {
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
    }
    const workDurationLabel = document.getElementById('workDurationLabel');
    if (workDurationLabel) workDurationLabel.textContent = 'Worked';
    
    // Update date
    const currentDateElement = document.getElementById('currentDate');
    if (currentDateElement) {
        currentDateElement.textContent = now.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    }

    const homePreviewDate = document.getElementById('homePreviewDate');
    if (homePreviewDate) {
        homePreviewDate.textContent = now.toLocaleDateString('en-US', {
            weekday: 'long', month: 'long', day: 'numeric'
        });
    }
}

// Page Specific Data
function loadPageSpecificData() {
    const routeName = (window.location.pathname.split('/').pop() || '').toLowerCase();
    const page = routeName && !routeName.includes('.') ? `${routeName}.html` : routeName;
    // User Dashboard
    if (page === 'user-dashboard.html') {
        loadUserDashboard();
    }
    
    // Admin Dashboard
    if (page === 'admin-dashboard.html') {
        loadAdminDashboard();
        loadTimeLeaderboard('adminLeaderboard', 'adminLeaderboardRank');
    } else if (AppState.currentUser?.Role === 'ADMIN') {
        void loadReviewAlerts();
    }

    if (page === 'time-entry-details.html') {
        loadAdminTimeEntryDetails();
    }
    
    // Time Entries
    if (page === 'time-entries.html') {
        loadTimeEntries();
    }

    if (page === 'remarks.html') {
        loadRemarksPage();
        void markRemarksRead();
    }
    
    // Reports
    if (page === 'reports.html') {
        loadReportsList();
    }
    
    // Settings
    if (page === 'settings.html') {
        loadUserSettings();
    }
    runPendingWorkspaceQuickAction(page);
}

function runPendingWorkspaceQuickAction(page) {
    const action = sessionStorage.getItem('ace_workspace_quick_action');
    if (!action) return;
    if ((action === 'clock-in' || action === 'clock-out') && page === 'user-dashboard.html') {
        sessionStorage.removeItem('ace_workspace_quick_action');
        requestAnimationFrame(() => {
            if (action === 'clock-in' && !AppState.isClockedIn) openClockInModal();
            else if (action === 'clock-out' && AppState.isClockedIn) openClockOutModal();
            else showToast(action === 'clock-in' ? 'You are already clocked in.' : 'You are not currently clocked in.', 'info');
        });
    }
}

// Native integration of the official shadcn Base dropdown structure.
// Reference: https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/bases/base/ui/dropdown-menu.tsx
function bindEntryActionDropdown(root) {
    const trigger=root.querySelector('#entryActionsTrigger'),menu=root.querySelector('#entryActionsMenu');
    if(!trigger||!menu)return;
    const items=()=>[...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    let firstFocus='first',stopPositioning;
    const close=()=>{if(menu.matches(':popover-open'))menu.hidePopover();};
    const position=()=>{
        const rect=trigger.getBoundingClientRect(),gap=4,width=Math.min(240,window.innerWidth-24);
        menu.style.width=width+'px';menu.style.left=Math.max(12,Math.min(rect.right-width,window.innerWidth-width-12))+'px';
        const height=menu.getBoundingClientRect().height;
        menu.style.top=(rect.bottom+gap+height<=window.innerHeight-12?rect.bottom+gap:Math.max(12,rect.top-gap-height))+'px';
        menu.style.maxHeight=Math.max(80,window.innerHeight-24)+'px';
    };
    trigger.addEventListener('keydown',event=>{
        if(!['ArrowDown','ArrowUp'].includes(event.key))return;
        event.preventDefault();firstFocus=event.key==='ArrowUp'?'last':'first';
        if(menu.matches(':popover-open'))(firstFocus==='last'?items().at(-1):items()[0])?.focus();else menu.showPopover();
    });
    menu.addEventListener('toggle',event=>{
        const open=event.newState==='open';trigger.setAttribute('aria-expanded',String(open));stopPositioning?.();
        if(!open)return;
        position();(firstFocus==='last'?items().at(-1):items()[0])?.focus();firstFocus='first';
        const controller=new AbortController();stopPositioning=()=>controller.abort();
        window.addEventListener('resize',close,{signal:controller.signal});
        window.addEventListener('scroll',event=>{if(!menu.contains(event.target))close();},{capture:true,signal:controller.signal});
    });
    let typed='',typedAt=0;
    menu.addEventListener('keydown',event=>{
        const options=items(),index=options.indexOf(document.activeElement);
        if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
            event.preventDefault();const target=event.key==='Home'?0:event.key==='End'?options.length-1:(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length;options[target]?.focus();
        }else if(event.key==='Escape'){event.preventDefault();close();trigger.focus();}
        else if(event.key==='Tab'){close();trigger.focus();}
        else if(event.key.length===1&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key!==' '){
            typed=Date.now()-typedAt>700?event.key:typed+event.key;typedAt=Date.now();
            options.find(option=>option.textContent.trim().toLowerCase().startsWith(typed.toLowerCase()))?.focus();
        }
    });
}


function loadAdminTimeEntryDetails() {
    const root = document.getElementById('timeEntryDetailsContent');
    if (!root) return;
    const entryId = new URLSearchParams(window.location.search).get('entry');
    const entry = AppState.timeEntries.find(item => String(item.TimeEntryId) === String(entryId));
    if (!entry) {
        root.innerHTML = `<section class="time-entry-detail-empty"><h1>Time entry not found</h1><p>This entry may have been removed or you may not have access to it.</p><a class="btn btn-primary" href="admin-dashboard.html">Back to dashboard</a></section>`;
        return;
    }
    const user = AppState.users.find(item => String(item.UserId) === String(entry.UserId));
    const project = AppState.projects.find(item => String(item.ProjectId) === String(entry.ProjectId));
    const remarks = AppState.adminRemarks.filter(item => String(item.TimeEntryId) === String(entry.TimeEntryId));
    const worked = entry.ClockOutAt ? formatDuration(Number(entry.DurationSeconds) || 0) : 'In progress';
    const canManage = AppState.currentUser?.Role === 'ADMIN';
    const canApprove = entry.ClockOutAt && entry.ScheduleType === 'FIXED' && entry.ScheduledEndTime && !entry.OvertimeApprovedAt;
    const dateTime = value => value ? new Date(value).toLocaleString() : '—';
    root.innerHTML = `<nav class="entry-breadcrumb" aria-label="Breadcrumb"><a href="admin-time-entries.html">Time entries</a><span aria-hidden="true">/</span><span>Session details</span></nav>
        <header class="entry-page-heading"><div><div class="entry-heading-label"><p class="admin-section-kicker">TIME ENTRY</p><span class="badge ${entry.ClockOutAt ? 'badge-success' : 'badge-warning'}">${entry.ClockOutAt ? 'Completed' : 'Active'}</span></div><h1>${escapeHtml(user?.FullName || entry.UserName || 'Employee')}</h1><p>Work session · ${dateTime(entry.ClockInAt)}</p></div><div class="entry-page-actions"><a class="btn btn-outline" href="employee-profile.html?user=${encodeURIComponent(entry.UserId)}">Employee profile</a>${canManage ? `<div class="entry-action-disclosure" data-slot="dropdown-menu"><button class="btn btn-outline" type="button" data-slot="dropdown-menu-trigger" id="entryActionsTrigger" popovertarget="entryActionsMenu" aria-haspopup="menu" aria-expanded="false" aria-controls="entryActionsMenu">Entry actions ${suppliedIconMarkup('chevron-down')}</button><div class="entry-action-options" id="entryActionsMenu" data-slot="dropdown-menu-content" popover="auto" role="menu" aria-labelledby="entryActionsTrigger"><div class="entry-menu-label" data-slot="dropdown-menu-label">Session actions</div><div role="group" data-slot="dropdown-menu-group"><button type="button" role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-entry-action="correct">${suppliedIconMarkup('square-pen')}Correct time</button>${canApprove ? `<button type="button" role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-entry-action="approve">${suppliedIconMarkup('check')}Approve overtime</button>` : ''}${!entry.ClockOutAt ? `<button type="button" role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-entry-action="stop" class="entry-danger">${suppliedIconMarkup('timer')}Stop clock-in</button>` : ''}</div><div class="entry-menu-separator" data-slot="dropdown-menu-separator" role="separator"></div><div role="group" data-slot="dropdown-menu-group"><button type="button" role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="destructive" data-entry-action="delete" class="entry-danger">${suppliedIconMarkup('trash')}Move to deleted</button></div></div></div>` : ''}</div></header>
        <div class="entry-detail-workspace"><div class="entry-session-column"><section class="entry-session-card" aria-labelledby="entrySessionTitle"><div class="entry-section-heading"><div><p class="admin-section-kicker">SESSION OVERVIEW</p><h2 id="entrySessionTitle">Time &amp; attendance</h2></div>${suppliedIconMarkup('timer')}</div><div class="entry-duration-highlight"><span>Worked time</span><strong>${worked}</strong><small>${entry.ClockOutAt ? 'Recorded for this session' : 'This session has not clocked out yet'}</small></div><dl class="entry-facts"><div><dt>Clock in</dt><dd>${dateTime(entry.ClockInAt)}</dd></div><div><dt>Clock out</dt><dd>${entry.ClockOutAt ? dateTime(entry.ClockOutAt) : 'Not clocked out'}</dd></div><div><dt>Project</dt><dd>${escapeHtml(project?.ProjectName || entry.ProjectName || 'Unassigned')}</dd></div><div><dt>Approved overtime</dt><dd>${formatDuration(Number(entry.OvertimeApprovedSeconds) || 0)}</dd></div></dl>${window.ACEPlanningSummary?.(entry) || ''}</section>
        ${projectActivityMarkup(entry)}<section class="entry-note-card"><div class="entry-section-heading"><h2>Employee notes</h2>${suppliedIconMarkup('message-circle-more')}</div><h3>Clock-out note</h3><p>${escapeHtml(entry.FinalNote || (entry.ClockOutAt ? 'No note was added when this session ended.' : 'A clock-out note will appear here when the session ends.'))}</p>${entry.UserNote ? `<h3>Clock-in note</h3><p>${escapeHtml(entry.UserNote)}</p>` : ''}</section>
        ${entry.StoppedByName ? `<section class="entry-stop-notice"><strong>Stopped by an administrator</strong><p>${escapeHtml(entry.StoppedByName)} · ${dateTime(entry.StoppedByAt || entry.ClockOutAt)}</p></section>` : ''}</div>
        <section class="entry-feedback-card" aria-labelledby="entryFeedbackTitle"><div class="entry-section-heading"><div><p class="admin-section-kicker">ADMINISTRATOR NOTES</p><h2 id="entryFeedbackTitle">Feedback <span class="entry-feedback-count">${remarks.length}</span></h2></div>${suppliedIconMarkup('message-circle-more')}</div>${remarks.length ? `<div class="entry-feedback-timeline">${remarks.map(remark => `<article><div class="entry-feedback-author"><strong>${escapeHtml(remark.AdminName)}</strong><small>${dateTime(remark.CreatedAt)}</small></div><p>${escapeHtml(remark.Remark)}</p><span class="admin-remark-read-status ${remark.SeenAt ? 'is-seen' : 'is-unseen'}">${suppliedIconMarkup(remark.SeenAt ? 'check' : 'circle-alert')}${remark.SeenAt ? `Seen ${dateTime(remark.SeenAt)}` : 'Not seen yet'}</span></article>`).join('')}</div>` : `<div class="entry-feedback-empty">${suppliedIconMarkup('message-circle-more')}<strong>No feedback yet</strong><p>Add a note about this session to start the conversation.</p></div>`}${canManage ? `<form class="entry-feedback-form" id="entryDetailFeedbackForm"><div class="form-group"><label class="form-label" for="entryDetailFeedbackText">Add a remark</label><textarea class="form-textarea" id="entryDetailFeedbackText" rows="4" maxlength="2000" required aria-describedby="entryFeedbackHelp" placeholder="What should the employee know about this session?"></textarea><small id="entryFeedbackHelp">The employee will be notified when you post.</small></div><div class="form-actions"><button class="btn btn-primary" type="submit">${suppliedIconMarkup('message-circle-plus')}Post remark</button></div></form>` : ''}</section></div>`;
    acknowledgeAdminRemarks(remarks.map(remark => remark.RemarkId));
    const actionMenu = root.querySelector('#entryActionsMenu');
    bindEntryActionDropdown(root);
    root.querySelectorAll('[data-entry-action]').forEach(button => button.addEventListener('click', async () => {
        if (!canManage || button.disabled) return;
        const action = button.dataset.entryAction;
        if (actionMenu?.matches(':popover-open')) { actionMenu.hidePopover(); root.querySelector('#entryActionsTrigger')?.focus(); }
        if (action === 'remark') { root.querySelector('#entryDetailFeedbackText')?.focus(); return; }
        if (action === 'correct') {
            editEntryTime({ id: entry.TimeEntryId, clockInAt: entry.ClockInAt, clockOutAt: entry.ClockOutAt, cells: [user?.FullName || entry.UserName || 'Employee', project?.ProjectName || entry.ProjectName || 'Unassigned'] });
            return;
        }
        const operations = {
            stop: { title: 'Stop this clock-in?', message: 'This ends the employee’s active shift now.', label: 'Stop clock-in', suffix: '/admin-stop', method: 'POST' },
            approve: { title: 'Approve overtime?', message: 'Only time after the scheduled end will be approved as overtime.', label: 'Approve', suffix: '/overtime/approve', method: 'POST' },
            delete: { title: 'Move this entry to Deleted?', message: 'You can restore it later from Deleted time entries.', label: 'Move to deleted', suffix: '', method: 'DELETE' }
        };
        const operation = operations[action];
        if (!operation || !await window.ACEUI.confirm({ title: operation.title, message: operation.message, confirmLabel: operation.label, danger: action !== 'approve' })) return;
        button.disabled = true;
        try {
            await window.ACEAuth.request('/v1/time-entries/' + encodeURIComponent(entry.TimeEntryId) + operation.suffix, { method: operation.method });
            if (action === 'delete') window.location.assign('deleted-time-entries.html');
            else window.location.reload();
        } catch (error) { showToast(error.message || 'Could not update this entry.', 'error'); button.disabled = false; }
    }));
    const feedbackForm = root.querySelector('#entryDetailFeedbackForm');
    feedbackForm?.addEventListener('submit', async event => {
        event.preventDefault();
        const button = feedbackForm.querySelector('button[type="submit"]');
        const remark = feedbackForm.querySelector('#entryDetailFeedbackText').value.trim();
        if (!remark || button.disabled) return;
        button.disabled = true;
        button.textContent = 'Posting…';
        try {
            await window.ACEAuth.request(`/v1/time-entries/${entry.TimeEntryId}/remarks`, { method: 'POST', body: JSON.stringify({ remark }) });
            showToast('Feedback posted. The employee will be notified.', 'success');
            window.location.reload();
        } catch (error) {
            showToast(error.message || 'Could not post feedback.', 'error');
            button.disabled = false;
            button.innerHTML = suppliedIconMarkup('message-circle-plus') + 'Post remark';
        }
    });
}

function employeeScheduleMessage(schedule, entries, active, now = new Date(), historyKnown = true) {
    if (!schedule) return '';
    const time = value => new Date(value).toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
    if (schedule.schedule_type === 'AS_NEEDED') return active
        ? schedule.name + ': as-needed shift in progress. Target: ' + Number(schedule.daily_elapsed_minutes) / 60 + ' hours for this shift.'
        : schedule.name + ': clock in when assigned work, any day. Days without work are not absences.';
    if (schedule.schedule_type === 'FIXED' && schedule.start_time && schedule.end_time) {
        const local = new Date(now.getTime() + 8 * 3600000);
        let day = local.toISOString().slice(0, 10);
        const startTime = String(schedule.start_time).slice(0,5);
        const endTime = String(schedule.end_time).slice(0,5);
        const overnight = endTime <= startTime;
        if (overnight && local.toISOString().slice(11,16) < endTime) day = new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0,10);
        const start = new Date(day + 'T' + startTime + ':00+08:00');
        const end = new Date(day + 'T' + endTime + ':00+08:00');
        if (overnight) end.setTime(end.getTime() + 86400000);
        const dayStart = Date.parse(day + 'T00:00:00+08:00');
        const shiftEntries = entries.filter(entry => {
            const clockIn = Date.parse(entry.ClockInAt);
            return clockIn >= dayStart && clockIn <= Math.min(now.getTime(), end.getTime()) && (!overnight || clockIn >= dayStart + Number(endTime.slice(0,2)) * 3600000 + Number(endTime.slice(3)) * 60000);
        }).sort((a,b) => Date.parse(a.ClockInAt) - Date.parse(b.ClockInAt));
        const recorded = shiftEntries[0] || active;
        const scheduled = schedule.name + ': ' + time(start) + '–' + time(end) + ' (Manila time).';
        // Show facts rather than labeling someone late from the current clock.
        // Existing entries may follow a different historical schedule snapshot.
        if (recorded) return scheduled + ' Recorded clock-in: ' + time(recorded.ClockInAt) + '.';
        if (!isScheduledToday(schedule, start)) return schedule.name + ': no work is scheduled today.';
        return scheduled + (historyKnown && now > start ? ' No clock-in recorded for this shift yet.' : '');
    }
    if (active) return 'Flextime: expected finish ' + time(Date.parse(active.ClockInAt) + Number(schedule.daily_elapsed_minutes || 540) * 60000) + ' (Manila time).';
    if (!isScheduledToday(schedule, now)) return schedule.name + ': no work is scheduled today.';
    return schedule.name + ': clock in for ' + Math.floor(Number(schedule.daily_elapsed_minutes || 540) / 60) + ' hours total.';
}

function updateEmployeeScheduleNotice(now = new Date()) {
    const intro = document.querySelector('.user-dashboard .employee-dashboard-intro');
    if (!intro) return;
    let notice = document.getElementById('employeeScheduleNotice');
    if (!AppState.assignedSchedule) { notice?.remove(); return; }
    if (!notice) {
        notice = document.createElement('section'); notice.id = 'employeeScheduleNotice'; notice.className = 'employee-schedule-notice';
        intro.insertAdjacentElement('afterend', notice);
    }
    const entries = AppState.timeEntries.filter(entry => entry.UserId === AppState.currentUser?.UserId);
    const historyKnown = !['pending', 'loading', 'error'].includes(AppState.employeeHistoryStatus);
    const message = employeeScheduleMessage(AppState.assignedSchedule, entries, AppState.currentSession, now, historyKnown);
    notice.classList.remove('is-late');
    if (notice.textContent !== message) notice.textContent = message;
}

function loadUserDashboard() {
    updateEmployeeScheduleNotice();
    const historyLoading = ['pending', 'loading'].includes(AppState.employeeHistoryStatus);
    const historyUnavailable = historyLoading || AppState.employeeHistoryStatus === 'error';
    const userEntriesForStats = AppState.timeEntries.filter(te => te.UserId === AppState.currentUser?.UserId && te.ClockOutAt);
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    startOfWeek.setHours(0, 0, 0, 0);
    const completedWeekEntries = userEntriesForStats.filter(entry => {
        const started = new Date(entry.ClockInAt);
        return started >= startOfWeek && started <= now;
    });
    const weekSeconds = completedWeekEntries.reduce((total, entry) => total + Number(entry.DurationSeconds || 0), 0);
    const dashboardStats = {
        weekHours: formatDuration(weekSeconds),
        weekEntries: completedWeekEntries.length
    };
    Object.entries(dashboardStats).forEach(([id, value]) => {
        const node = document.getElementById(id);
        if (node) {
            node.textContent = historyUnavailable ? '—' : value;
            node.classList.toggle('data-value-pending', historyLoading);
        }
    });
    const weekChart = document.getElementById('employeeWeekChart');
    const weekState = document.getElementById('employeeWeekState');
    const showChart = !historyUnavailable && completedWeekEntries.length > 0;
    if (weekState) {
        weekState.hidden = showChart || historyLoading;
        weekState.textContent = AppState.employeeHistoryStatus === 'error' ? 'Could not load weekly activity.'
            : historyUnavailable ? 'Loading time-entry history…' : 'Completed sessions will appear here.';
    }
    if (weekChart) {
        weekChart.hidden = !showChart && !historyLoading;
        if (historyLoading) window.ACERenderLoadingRegion?.(weekChart);
        else window.ACEClearLoadingRegion?.(weekChart);
    }
    if (weekChart && showChart) {
        const dailySeconds = Array.from({ length: 7 }, (_, index) => {
            const day = new Date(startOfWeek);
            day.setDate(startOfWeek.getDate() + index);
            const nextDay = new Date(day); nextDay.setDate(day.getDate() + 1);
            return { day, seconds: completedWeekEntries.filter(entry => {
                const clockIn = new Date(entry.ClockInAt);
                return clockIn >= day && clockIn < nextDay;
            }).reduce((total, entry) => total + Number(entry.DurationSeconds || 0), 0) };
        });
        const largestDay = Math.max(...dailySeconds.map(item => item.seconds), 1);
        weekChart.innerHTML = dailySeconds.map(({ day, seconds }) => {
            const height = seconds / largestDay * 100;
            const label = day.toLocaleDateString([], { weekday: 'short' });
            const today = day.toDateString() === now.toDateString();
            return `<div class="employee-week-day"${today ? ' data-today' : ''} role="listitem"${today ? ' aria-current="date"' : ''}><strong>${escapeHtml(label)}</strong><span class="employee-week-slot" aria-hidden="true"><span class="employee-week-bar${seconds === largestDay ? ' is-peak' : ''}" style="height:${height}%"></span></span><small>${escapeHtml(formatDuration(seconds))}</small></div>`;
        }).join('');
    }

    // Populate user projects
    const myProjects = document.getElementById('myProjects');
    if (myProjects) {
        window.ACEClearLoadingRegion?.(myProjects);
        const userProjects = AppState.userProjects.filter(up => up.UserId === AppState.currentUser?.UserId);
        const projects = userProjects.map(up => AppState.projects.find(p => p.ProjectId === up.ProjectId)).filter(Boolean);
        
        myProjects.innerHTML = projects.length ? projects.map(project => `
            <button class="project-card project-card-action" type="button" data-project-id="${project.ProjectId}" aria-label="View ${escapeHtml(project.ProjectName)} details">
                <h3>${escapeHtml(project.ProjectName)}</h3>
                <p>${escapeHtml(project.Description || 'No description')}</p>
            </button>
        `).join('') : emptyState('No projects assigned', 'Project assignment is optional. Your administrator can add you to a project when needed.');
        myProjects.querySelectorAll('.project-card-action').forEach(card => {
            card.addEventListener('click', () => viewProject(card.dataset.projectId));
        });
    }
    
    // Populate recent activity
    const recentActivity = document.getElementById('recentActivity');
    if (recentActivity && historyLoading) {
        window.ACERenderLoadingRegion?.(recentActivity);
    } else if (recentActivity && historyUnavailable) {
        window.ACEClearLoadingRegion?.(recentActivity);
        recentActivity.innerHTML = '<p role="status">Could not load time-entry history. You can still clock in or out.</p><button class="btn btn-outline" type="button" data-retry-employee-history>Retry history</button>';
        recentActivity.querySelector('[data-retry-employee-history]')?.addEventListener('click', () => void loadEmployeeHistory());
    } else if (recentActivity) {
        window.ACEClearLoadingRegion?.(recentActivity);
        const userEntries = AppState.timeEntries.filter(te => te.UserId === AppState.currentUser?.UserId).slice(0, 5);
        recentActivity.innerHTML = userEntries.length
            ? `<ol class="employee-activity-list">${userEntries.map(renderEmployeeActivityRow).join('')}</ol>`
            : emptyState('No sessions yet', 'Clock in when you are ready to begin your first tracked work session.', 'Clock in', '#');
    }

    const dashboardRemarks = document.getElementById('dashboardRemarks');
    if (dashboardRemarks) {
        window.ACEClearLoadingRegion?.(dashboardRemarks);
        const entryById = new Map(AppState.timeEntries.map(entry => [entry.TimeEntryId, entry]));
        const remarks = AppState.adminRemarks.slice(0, 5);
        dashboardRemarks.innerHTML = remarks.length ? remarks.map(remark => {
            const entry = entryById.get(remark.TimeEntryId);
            const session = entry ? new Date(entry.ClockInAt).toLocaleDateString() : 'Time entry';
            return `<article class="remark-item"><strong>${escapeHtml(remark.AdminName)}</strong><p>${escapeHtml(remark.Remark)}</p><small>${escapeHtml(session)} · ${new Date(remark.CreatedAt).toLocaleString()}</small></article>`;
        }).join('') : emptyState('No administrator notes yet', 'Notes from your administrator will appear here.');
    }
}

async function loadTimeLeaderboard(listId, rankId) {
    const list = document.getElementById(listId);
    const rank = document.getElementById(rankId);
    if (!list || !window.ACEAuth) return;
    try {
        const data = await window.ACEAuth.request('/v1/time-leaderboard');
        window.ACEClearLoadingRegion?.(list);
        if (rank) rank.textContent = AppState.currentUser?.Role === 'ADMIN' ? 'Top ten by completed worked time.' : `Your team rank: #${data.my_rank} of ${data.total_people}`;
        list.innerHTML = data.leaders.length ? data.leaders.map((person, index) => {
            const initials = (person.full_name || '?').split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase();
            const isMe = person.id === AppState.currentUser?.UserId;
            const name = `<strong>${escapeHtml(person.full_name || 'Team member')}${isMe ? ' <small>You</small>' : ''}</strong>`;
            const profileName = listId === 'adminLeaderboard' && person.role === 'USER' ? `<a class="time-leaderboard-profile-link" href="employee-profile.html?user=${encodeURIComponent(person.id)}" aria-label="View ${escapeHtml(person.full_name || 'employee')} profile">${name}</a>` : name;
            return `<li class="time-leaderboard-row${isMe ? ' is-current-user' : ''}"><b class="time-leaderboard-rank">${index + 1}</b><span class="time-leaderboard-avatar">${person.profile_picture_url ? `<img src="${escapeHtml(person.profile_picture_url)}" alt="">` : escapeHtml(initials)}</span>${profileName}<span>${formatDuration(person.tracked_seconds)}</span></li>`;
        }).join('') : `<li class="time-leaderboard-empty"><span>${suppliedIconMarkup('users')}</span><strong>No completed work sessions yet</strong><p>Team rankings will appear after people finish their first shifts.</p></li>`;
    } catch {
        window.ACEClearLoadingRegion?.(list);
        if (rank) rank.textContent = 'Leaderboard is unavailable right now.';
        list.innerHTML = `<li class="time-leaderboard-empty"><span>${suppliedIconMarkup('circle-alert')}</span><strong>Rankings are unavailable</strong><p>Refresh the page and try again in a moment.</p></li>`;
    }
}

function analyticsDateValue(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function analyticsDateFromValue(value) {
    return value ? new Date(`${value}T00:00:00`) : null;
}

function renderAnalyticsRangeCalendars() {
    const mount = document.getElementById('analyticsCalendars');
    const from = document.getElementById('analyticsDateFrom');
    const to = document.getElementById('analyticsDateTo');
    const summary = document.getElementById('analyticsDateRangeSummary');
    if (!mount || !from || !to) return;
    const start = analyticsDateFromValue(from.value);
    const end = analyticsDateFromValue(to.value);
    const current = new Date();
    const startMonth = new Date(Number(mount.dataset.startYear || current.getFullYear()), Number(mount.dataset.startMonth || current.getMonth()), 1);
    const endMonth = new Date(Number(mount.dataset.endYear || startMonth.getFullYear()), Number(mount.dataset.endMonth || startMonth.getMonth() + 1), 1);
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const calendar = (month, endpoint) => {
        const monthStart = new Date(month.getFullYear(), month.getMonth(), 1);
        const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
        const cells = Array.from({ length: monthStart.getDay() + monthEnd.getDate() }, (_, index) => {
            if (index < monthStart.getDay()) return '<span class="analytics-calendar-blank" aria-hidden="true"></span>';
            const date = new Date(month.getFullYear(), month.getMonth(), index - monthStart.getDay() + 1);
            const value = analyticsDateValue(date);
            const selectedStart = start && value === from.value;
            const selectedEnd = end && value === to.value;
            const inRange = start && end && date > start && date < end;
            const classes = ['analytics-calendar-day'];
            if (selectedStart || selectedEnd) classes.push('is-selected');
            if (inRange) classes.push('is-in-range');
            return `<button class="${classes.join(' ')}" type="button" data-date="${value}" aria-pressed="${selectedStart || selectedEnd}">${date.getDate()}</button>`;
        }).join('');
        const title = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        return `<section class="analytics-calendar-month" aria-label="${title}"><div class="analytics-calendar-month-header"><button class="analytics-calendar-nav" type="button" data-calendar-endpoint="${endpoint}" data-calendar-step="-1" aria-label="Previous month for ${endpoint === 'start' ? 'start' : 'end'} date">‹</button><h3>${title}</h3><button class="analytics-calendar-nav" type="button" data-calendar-endpoint="${endpoint}" data-calendar-step="1" aria-label="Next month for ${endpoint === 'start' ? 'start' : 'end'} date">›</button></div><div class="analytics-calendar-weekdays">${weekdays.map(day => `<span>${day}</span>`).join('')}</div><div class="analytics-calendar-days">${cells}</div></section>`;
    };
    mount.innerHTML = calendar(startMonth, 'start') + calendar(endMonth, 'end');
    mount.querySelectorAll('[data-calendar-endpoint]').forEach(button => button.addEventListener('click', () => {
        const endpoint = button.dataset.calendarEndpoint;
        const shown = endpoint === 'start' ? startMonth : endMonth;
        const next = new Date(shown.getFullYear(), shown.getMonth() + Number(button.dataset.calendarStep), 1);
        mount.dataset[`${endpoint}Year`] = String(next.getFullYear());
        mount.dataset[`${endpoint}Month`] = String(next.getMonth());
        renderAnalyticsRangeCalendars();
    }));
    mount.querySelectorAll('.analytics-calendar-day').forEach(button => button.addEventListener('click', () => {
        const picked = button.dataset.date;
        if (!from.value || (from.value && to.value) || picked < from.value) {
            from.value = picked;
            to.value = '';
        } else {
            to.value = picked;
        }
        if (summary) summary.textContent = from.value && to.value ? `${from.value} — ${to.value}` : `Start: ${from.value}; choose an end date`;
        renderAnalyticsRangeCalendars();
        if (from.value && to.value) renderAdminAnalytics(Number(document.getElementById('dashboardRange')?.value || 7));
    }));
    if (summary) summary.textContent = from.value && to.value ? `${from.value} — ${to.value}` : from.value ? `Start: ${from.value}; choose an end date` : 'Choose a start and end date';
}

function initializeAnalyticsRangePicker() {
    const mount = document.getElementById('analyticsCalendars');
    if (!mount || mount.dataset.bound) return;
    mount.dataset.bound = 'true';
    const current = new Date();
    mount.dataset.startYear = String(current.getFullYear());
    mount.dataset.startMonth = String(current.getMonth());
    const followingMonth = new Date(current.getFullYear(), current.getMonth() + 1, 1);
    mount.dataset.endYear = String(followingMonth.getFullYear());
    mount.dataset.endMonth = String(followingMonth.getMonth());
    renderAnalyticsRangeCalendars();
}

function getAdminAnalyticsFilters(fallbackDays = 7) {
    const range = document.getElementById('dashboardRange');
    const dateFromInput = document.getElementById('analyticsDateFrom');
    const dateToInput = document.getElementById('analyticsDateTo');
    const selectedRange = range?.value || String(fallbackDays);
    // "This week" and "This month" always mean the current calendar period.
    // Do not anchor them to the newest historical record: doing so can make
    // a quiet current month appear to contain entries from a previous month.
    const periodEnd = new Date();
    periodEnd.setHours(23, 59, 59, 999);
    const periodStart = new Date(periodEnd);
    let days = Number(selectedRange) || fallbackDays;

    if (selectedRange === 'week') {
        const weekday = periodEnd.getDay() || 7;
        periodStart.setDate(periodEnd.getDate() - weekday + 1);
        periodStart.setHours(0, 0, 0, 0);
        days = Math.max(1, Math.round((periodEnd - periodStart) / 86400000) + 1);
    } else if (selectedRange === 'month') {
        periodStart.setDate(1);
        periodStart.setHours(0, 0, 0, 0);
        days = Math.max(1, Math.round((periodEnd - periodStart) / 86400000) + 1);
    } else if (selectedRange === 'custom' && dateFromInput?.value && dateToInput?.value) {
        const customStart = new Date(`${dateFromInput.value}T00:00:00`);
        const customEnd = new Date(`${dateToInput.value}T23:59:59.999`);
        if (customEnd >= customStart) {
            periodStart.setTime(customStart.getTime());
            periodEnd.setTime(customEnd.getTime());
            days = Math.max(1, Math.round((periodEnd - periodStart) / 86400000) + 1);
        }
    } else {
        periodStart.setDate(periodEnd.getDate() - days + 1);
        periodStart.setHours(0, 0, 0, 0);
    }
    return { periodStart, periodEnd, days };
}

function toAnalyticsDateValue(date) {
    const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return offsetDate.toISOString().slice(0, 10);
}

function getAnalyticsEmployeeId() {
    const value = document.getElementById('analyticsEmployee')?.value.trim() || '';
    if (!value) return 0;
    const byId = AppState.users.find(user => String(user.UserId) === value);
    const byName = AppState.users.find(user => user.FullName.toLowerCase() === value.toLowerCase());
    return byId?.UserId || byName?.UserId || '';
}

function getAnalyticsProjectId() {
    const value = document.getElementById('analyticsProject')?.value.trim() || '';
    if (!value) return '';
    const project = AppState.projects.find(item => String(item.ProjectId) === value || item.ProjectName.toLowerCase() === value.toLowerCase());
    return project?.ProjectId || '';
}

function getAnalyticsDepartmentId() {
    const value = document.getElementById('analyticsDepartment')?.value.trim() || '';
    if (!value) return '';
    const department = AppState.departments.find(item => String(item.DepartmentId) === value || item.DepartmentName.toLowerCase() === value.toLowerCase());
    return department?.DepartmentId || '';
}

function ensureAnalyticsExportModal() {
    let modal = document.getElementById('analyticsExportModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'analyticsExportModal';
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'analyticsExportModalTitle');
    modal.innerHTML = `<div class="modal-content"><div class="modal-header"><h3 class="modal-title" id="analyticsExportModalTitle">Save report as</h3><button class="modal-close" type="button" aria-label="Close">${suppliedIconMarkup('x')}</button></div><div class="modal-body"><p class="modal-description">Choose the format for the report using the filters currently shown on your dashboard.</p><div class="form-actions"><button class="btn btn-outline analytics-export-choice" type="button" data-format="XLSX">${suppliedIconMarkup('download')}Excel workbook</button><button class="btn btn-primary analytics-export-choice" type="button" data-format="PDF">${suppliedIconMarkup('printer')}PDF</button></div></div></div>`;
    document.body.appendChild(modal);
    modal.querySelector('.modal-close').addEventListener('click', () => closeModal('analyticsExportModal'));
    modal.addEventListener('click', event => { if (event.target === modal) closeModal('analyticsExportModal'); });
    modal.querySelectorAll('.analytics-export-choice').forEach(button => bindExportModeChoice(button, mode => {
        closeModal('analyticsExportModal');
        generateAdminAnalyticsReport(button.dataset.format, mode);
    }));
    return modal;
}
function openAnalyticsExportModal() {
    openModal(ensureAnalyticsExportModal().id);
}
async function generateAdminAnalyticsReport(exportFormat = 'PDF', exportMode = 'ACTIVITY') {
    const range = document.getElementById('dashboardRange');
    const from = document.getElementById('analyticsDateFrom')?.value;
    const to = document.getElementById('analyticsDateTo')?.value;
    if (range?.value === 'custom' && (!from || !to || to < from)) {
        showToast('Choose a valid start and end date before generating the report.', 'warning');
        return;
    }
    const filters = getAdminAnalyticsFilters();
    try {
        const saved = await window.ACEAuth.request('/v1/reports', { method: 'POST', body: JSON.stringify({ reportType: 'TEAM_PERFORMANCE', dateFrom: toAnalyticsDateValue(filters.periodStart), dateTo: toAnalyticsDateValue(filters.periodEnd), filters: { exportMode, exportTimeZone:window.ACEExportTimeZone||'Asia/Manila', departmentId: getAnalyticsDepartmentId() || null, projectId: getAnalyticsProjectId() || null, userId: getAnalyticsEmployeeId() || null } }) });
        const report = reportRecord(saved);
        AppState.reports.unshift(report);
        if (exportFormat === 'XLSX') {
            exportExcelReport(report.ReportId);
            return;
        }
        renderGeneratedReport(report, { printOnly: true });
        showToast('Your A4 report is ready. Choose “Save as PDF” in the print dialog.', 'success');
        window.setTimeout(printGeneratedReport, 250);
    } catch (error) { showToast(error.message || 'Unable to generate report', 'error'); }
}

function dashboardPeriodBounds(range = 'month') {
    const periodEnd = new Date();
    periodEnd.setHours(23, 59, 59, 999);
    const periodStart = new Date(periodEnd);
    if (range === 'week') {
        const weekday = periodEnd.getDay() || 7;
        periodStart.setDate(periodEnd.getDate() - weekday + 1);
    } else if (range === 'quarter') {
        periodStart.setMonth(periodEnd.getMonth() - 2, 1);
    } else if (range === 'today') {
        // Already anchored to the current date.
    } else {
        periodStart.setDate(1);
    }
    periodStart.setHours(0, 0, 0, 0);
    return { periodStart, periodEnd, days: Math.max(1, Math.round((periodEnd - periodStart) / 86400000) + 1) };
}

function niceChartTickStep(maximum) {
    const roughStep = Math.max(1, maximum / 4);
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    const normalized = roughStep / magnitude;
    const multiplier = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
    return multiplier * magnitude;
}

function formatDashboardDuration(seconds) {
    const value = Number(seconds || 0);
    return value > 0 && value < 60 ? '<1m' : formatDuration(value);
}

function renderTrackedTimeBarChart(mount, buckets, totalEntries, periodStart, periodEnd) {
    const width = 640, height = 154, left = 34, right = 12, top = 10, baseline = 126;
    const slot = (width - left - right) / buckets.length;
    const barWidth = Math.min(34, slot * .55);
    const maximumCount = Math.max(...buckets.map(bucket => bucket.count), 1);
    const tick = Math.max(1, niceChartTickStep(maximumCount));
    const steps = Math.ceil(maximumCount / tick);
    const scale = (baseline - top) / (steps * tick);
    const grid = Array.from({ length: steps + 1 }, (_, index) => {
        const value = index * tick;
        const y = baseline - value * scale;
        return `<path class="activity-gridline" d="M${left} ${y}H${width - right}"/><text class="activity-axis-label" x="${left - 8}" y="${y + 4}" text-anchor="end">${value}</text>`;
    }).join('');
    const peakIndex = buckets.findIndex(bucket => bucket.count === maximumCount);
    const columns = buckets.map((bucket, index) => {
        const center = left + slot * (index + .5);
        const barHeight = bucket.count * scale;
        const date = bucket.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const label = buckets.length <= 8 ? bucket.start.toLocaleDateString('en-US', { weekday: 'short' }) : date;
        const countLabel = bucket.count === 1 ? 'entry' : 'entries';
        const labelVisible = buckets.length <= 7 || index % 2 === 0 || (index === buckets.length - 1 && buckets.length % 2 === 0 && buckets.length < 10);
        const bar = barHeight ? `<rect class="activity-column${index === peakIndex ? ' is-peak' : ''}" x="${center - barWidth / 2}" y="${baseline - barHeight}" width="${barWidth}" height="${barHeight}" rx="${Math.min(6, barHeight / 2)}"/>` : '';
        return `<g><title>${date}: ${bucket.count} completed ${countLabel}</title><rect x="${center - slot / 2}" y="${top}" width="${slot}" height="${baseline - top}" fill="transparent"/>${bar}${labelVisible ? `<text class="activity-axis-label" x="${center}" y="146" text-anchor="middle">${label}</text>` : ''}</g>`;
    }).join('');
    mount.setAttribute('aria-label', `Completed time entries from ${toAnalyticsDateValue(periodStart)} to ${toAnalyticsDateValue(periodEnd)}: ${totalEntries}`);
    mount.innerHTML = `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${grid}${columns}</svg>`;
}

function renderAdminAnalytics() {
    const hoursChart = document.getElementById('hoursChart');
    const projectChart = document.getElementById('projectAllocationChart');
    if (!hoursChart || !projectChart) return;
    window.ACEClearLoadingRegion?.(hoursChart);
    window.ACEClearLoadingRegion?.(projectChart);
    const completed = employeeTimeEntries().filter(entry => entry.ClockOutAt);
    const trackedRange = document.getElementById('trackedTimeRange');
    const projectRange = document.getElementById('projectHoursRange');
    const trackedBounds = dashboardPeriodBounds(trackedRange?.value || 'month');
    const trackedEntries = completed.filter(entry => {
        const time = new Date(entry.ClockInAt).getTime();
        return time >= trackedBounds.periodStart.getTime() && time <= trackedBounds.periodEnd.getTime();
    });
    const totalSeconds = trackedEntries.reduce((sum, entry) => sum + Number(entry.DurationSeconds || 0), 0);
    const bucketCount = Math.min(trackedBounds.days, trackedBounds.days <= 8 ? trackedBounds.days : 10);
    const bucketDays = Math.ceil(trackedBounds.days / bucketCount);
    const buckets = Array.from({ length: Math.ceil(trackedBounds.days / bucketDays) }, (_, index) => {
        const start = new Date(trackedBounds.periodStart);
        start.setDate(start.getDate() + index * bucketDays);
        const end = new Date(Math.min(new Date(start).setDate(start.getDate() + bucketDays), trackedBounds.periodEnd.getTime() + 1));
        const entries = trackedEntries.filter(entry => {
            const time = new Date(entry.ClockInAt).getTime();
            return time >= start.getTime() && time < end.getTime();
        });
        return { start, count: entries.length };
    });
    const rangeDescription = `${trackedBounds.periodStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${trackedBounds.periodEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    const totalNode = document.getElementById('analyticsTotalHours');
    const entryTotalNode = document.getElementById('analyticsEntryTotal');
    const detailNode = document.getElementById('analyticsDetail');
    const averageNode = document.getElementById('analyticsAverage');
    if (totalNode) totalNode.textContent = formatDashboardDuration(totalSeconds);
    if (entryTotalNode) entryTotalNode.textContent = String(trackedEntries.length);
    if (detailNode) detailNode.textContent = rangeDescription;
    if (averageNode) averageNode.textContent = (trackedEntries.length / trackedBounds.days).toFixed(trackedEntries.length && trackedEntries.length / trackedBounds.days < 1 ? 1 : 0);
    if (trackedEntries.length) renderTrackedTimeBarChart(hoursChart, buckets, trackedEntries.length, trackedBounds.periodStart, trackedBounds.periodEnd);
    else hoursChart.innerHTML = analyticsEmpty('No completed entries in this period', 'Choose a different date range or wait for the first completed shift.');

    const projectBounds = dashboardPeriodBounds(projectRange?.value || 'month');
    const projectEntries = completed.filter(entry => {
        const time = new Date(entry.ClockInAt).getTime();
        return time >= projectBounds.periodStart.getTime() && time <= projectBounds.periodEnd.getTime() && Number(entry.DurationSeconds) > 0;
    });
    const projectSeconds = projectEntries.reduce((sum, entry) => sum + Number(entry.DurationSeconds || 0), 0);
    const projectTotals = projectActivityTotals(projectEntries);
    const projects = [...projectTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const largestProject = Math.max(...projects.map(([, seconds]) => seconds), 1);
    const projectDetail = document.getElementById('projectAllocationDetail');
    if (projectDetail) projectDetail.textContent = `${formatDashboardDuration(projectSeconds)} tracked`;
    projectChart.innerHTML = projects.length ? `<div class="project-bar-chart">${projects.map(([name, seconds]) => {
        const share = projectSeconds ? Math.round(seconds / projectSeconds * 100) : 0;
        const detail = `${name}: ${formatDashboardDuration(seconds)} tracked (${share}% of selected time)`;
        const width = Math.max(2, Math.round(seconds / largestProject * 100));
        return `<div class="project-bar-row analytics-tooltip" tabindex="0" role="listitem" aria-label="${escapeHtml(detail)}" data-tooltip="${escapeHtml(detail)}"><span class="project-bar-name">${escapeHtml(name)}</span><div class="project-bar-track" aria-hidden="true"><div class="project-bar-fill" style="width:${width}%"></div></div><span class="project-bar-value">${formatDashboardDuration(seconds)}</span></div>`;
    }).join('')}</div>` : analyticsEmpty('No project time in this period', 'Completed time assigned to a project will appear here.', 'folder');
    [trackedRange, projectRange].forEach(select => {
        if (select && !select.dataset.bound) {
            select.dataset.bound = 'true';
            select.addEventListener('change', renderAdminAnalytics);
        }
    });
}

function renderAdminSidebarAlerts(alerts) {
    const sidebar = document.querySelector('.shell-sidebar-updates');
    if (!sidebar) return;
    const count = alerts?.length;
    const countLabel = count ? String(count) : '';
    const href = 'admin-dashboard.html#reviewAlertsSection';
    sidebar.innerHTML = `<div class="shell-sidebar-updates-panel"><div class="shell-sidebar-updates-heading"><span class="admin-section-kicker">Needs review</span>${countLabel ? `<span class="shell-notification-count">${countLabel}</span>` : ''}</div><h2 class="shell-sidebar-review-title">Time-entry alerts</h2><p class="shell-sidebar-review-description">Open entries that may have missed a clock-out and shifts stopped by an administrator.</p><a class="shell-sidebar-updates-link" href="${href}">Review alerts ${suppliedIconMarkup('chevron-right', 'shell-icon')}</a></div><a class="shell-sidebar-updates-rail" href="${href}" title="Time-entry alerts" aria-label="Time-entry alerts${countLabel ? `, ${countLabel} to review` : ''}">${suppliedIconMarkup('circle-alert', 'shell-icon')}${countLabel ? `<span aria-hidden="true">${countLabel}</span>` : ''}</a>`;
}

async function loadReviewAlerts() {
    if (AppState.currentUser?.Role !== 'ADMIN') return;
    const list = document.getElementById('reviewAlertsList');
    if (!AppState.adminReviewAlertsRequest) {
        AppState.adminReviewAlertsRequest = window.ACEAuth.request('/v1/time-entry-review')
            .finally(() => { AppState.adminReviewAlertsRequest = null; });
    }
    try {
        const response = await AppState.adminReviewAlertsRequest;
        const alerts = response.items || [];
        renderAdminSidebarAlerts(alerts);
        if (!list || !list.isConnected) return;
        if (!alerts.length) { list.innerHTML = '<p>No time-entry alerts to review.</p>'; return; }
        list.innerHTML = alerts.map(alert => {
            const isMissedClockOut = alert.type === 'MISSED_CLOCK_OUT';
            const iconName = isMissedClockOut ? 'circle-alert' : 'user-pen';
            return `<article class="review-alert-card review-alert-card--${isMissedClockOut ? 'warning' : 'info'}">
                <span class="review-alert-icon">${suppliedIconMarkup(iconName)}</span>
                <div class="review-alert-copy"><p class="review-alert-type">Needs attention</p><h3>${escapeHtml(alert.label)}</h3><p>${escapeHtml(alert.detail)}</p><time datetime="${escapeHtml(alert.occurredAt)}">${new Date(alert.occurredAt).toLocaleString()}</time></div>
                <a class="btn btn-sm btn-outline review-alert-action" href="time-entry-details.html?entry=${encodeURIComponent(alert.id)}">Review entry</a>
            </article>`;
        }).join('');
    } catch (error) {
        if (list?.isConnected) list.innerHTML = '<p>Time-entry alerts are temporarily unavailable.</p>';
        console.warn('Could not load time-entry review alerts.', error);
    }
}

async function refreshAdminClockInCount() {
    const countElement = document.getElementById('clockedInUsers');
    if (!countElement) return;
    if (AppState.adminClockInCountRequest && AppState.adminClockInCountElement === countElement) return AppState.adminClockInCountRequest;
    AppState.adminClockInCountElement = countElement;
    const request = window.ACEAuth.request('/v1/admin-dashboard/active-clock-in-count')
        .then(result => {
            if (!Number.isSafeInteger(result?.count) || result.count < 0) throw new Error('Invalid active clock-in count');
            if (document.getElementById('clockedInUsers') === countElement) {
                AppState.adminClockInCount = result.count;
                countElement.textContent = String(result.count);
            }
        })
        .catch(error => console.warn('Could not refresh the active clock-in count.', error))
        .finally(() => {
            if (AppState.adminClockInCountRequest === request) AppState.adminClockInCountRequest = null;
        });
    AppState.adminClockInCountRequest = request;
    return request;
}

function loadAdminDashboard() {
    // Update stats
    const clockedInUsers = document.getElementById('clockedInUsers');
    if (clockedInUsers) {
        // Never replace a fresh server count with the older dashboard history.
        clockedInUsers.textContent = Number.isSafeInteger(AppState.adminClockInCount) ? String(AppState.adminClockInCount) : '—';
        void refreshAdminClockInCount();
    }
    
    void loadReviewAlerts();
    
    const todayEntries = document.getElementById('todayEntries');
    if (todayEntries) {
        const today = new Date().toDateString();
        todayEntries.textContent = employeeTimeEntries().filter(te => new Date(te.ClockInAt).toDateString() === today).length;
    }
    const monthTrackedHours = document.getElementById('monthTrackedHours');
    if (monthTrackedHours) {
        const { periodStart, periodEnd } = dashboardPeriodBounds('month');
        const seconds = employeeTimeEntries().filter(entry => {
            const time = new Date(entry.ClockInAt).getTime();
            return entry.ClockOutAt && time >= periodStart.getTime() && time <= periodEnd.getTime();
        }).reduce((total, entry) => total + Number(entry.DurationSeconds || 0), 0);
        monthTrackedHours.textContent = formatDuration(seconds);
    }
    
    renderAdminAnalytics();
    
    // Populate recent time entries
    const recentTimeEntries = document.getElementById('recentTimeEntries');
    if (recentTimeEntries) {
        const entries = AppState.timeEntries;
        const controls = document.getElementById('recentEntriesControls');
        const pageSize = document.getElementById('recentEntriesPageSize');
        const pagination = document.getElementById('recentEntriesPagination');
        const recentRange = document.getElementById('recentEntriesRange');
        const renderRecentEntries = () => {
            const bounds = recentRange?.value === 'all' ? null : dashboardPeriodBounds(recentRange?.value || 'month');
            const filteredEntries = bounds ? entries.filter(entry => {
                const time = new Date(entry.ClockInAt).getTime();
                return time >= bounds.periodStart.getTime() && time <= bounds.periodEnd.getTime();
            }) : entries;
            const size = AppState.recentEntriesPageSize;
            const totalPages = Math.max(1, Math.ceil(filteredEntries.length / size));
            AppState.recentEntriesPage = Math.min(Math.max(1, AppState.recentEntriesPage), totalPages);
            const start = (AppState.recentEntriesPage - 1) * size;
            const pageEntries = filteredEntries.slice(start, start + size);
            recentTimeEntries.innerHTML = pageEntries.length ? pageEntries.map(entry => {
            const user = AppState.users.find(u => u.UserId === entry.UserId);
            const project = entry.ProjectId ? AppState.projects.find(p => p.ProjectId === entry.ProjectId) : null;
            const clockIn = new Date(entry.ClockInAt);
            const clockOut = entry.ClockOutAt ? new Date(entry.ClockOutAt) : null;
            const duration = clockOut ? formatDuration(entry.DurationSeconds ?? 0) : '—';
            const remarks = AppState.adminRemarks.filter(remark => remark.TimeEntryId === entry.TimeEntryId);
            const userName = escapeHtml(user?.FullName || 'Unknown');
            const userLabel = user?.Role === 'USER' ? `<a class="admin-employee-profile-link" href="employee-profile.html?user=${encodeURIComponent(entry.UserId)}">${userName}</a>` : `<strong>${userName}</strong>`;
            
            return `
                <tr class="admin-recent-entry-row">
                    <td><span class="admin-entry-user"><span class="admin-entry-avatar">${user?.ProfilePictureUrl ? `<img src="${escapeHtml(user.ProfilePictureUrl)}" alt="">` : escapeHtml((user?.FullName || 'Unknown').trim().slice(0, 1).toUpperCase())}</span>${userLabel}</span></td>
                    <td>${escapeHtml(project?.ProjectName || 'No project')}${activitySummaryMarkup(entry.Activities)}${window.ACEPlanningSummary?.(entry) || ''}</td>
                    <td>${renderRecentEntryTime(clockIn, true)}</td>
                    <td>${clockOut ? renderRecentEntryTime(clockOut, clockOut.toDateString() !== clockIn.toDateString()) : '—'}</td>
                    <td class="admin-recent-duration">${duration}</td>
                    <td>${renderRecentEntryNote(entry.FinalNote)}</td>
                    <td><span class="badge ${clockOut ? 'badge-success' : 'badge-warning'}">${clockOut ? 'Completed' : 'Active'}</span>${entry.StoppedByName ? `<small class="entry-admin-stop">Stopped by ${escapeHtml(entry.StoppedByName)} · ${new Date(entry.StoppedByAt || entry.ClockOutAt).toLocaleString()}</small>` : ''}</td>
                    <td>${remarks.length ? `<strong>${remarks.length} remark${remarks.length === 1 ? '' : 's'}</strong><small class="entry-remark-author">Latest by ${escapeHtml(remarks[0].AdminName || 'Administrator')}</small>` : '—'}</td>
                    <td>
                        <a class="btn btn-sm btn-outline admin-recent-entry-view" href="time-entry-details.html?entry=${encodeURIComponent(entry.TimeEntryId)}">View</a>
                        <button class="btn btn-sm btn-outline admin-recent-entry-toggle" type="button" aria-expanded="false">Details</button>
                    </td>
                </tr>
            `;
        }).join('') : `<tr class="table-empty-row"><td colspan="9">${emptyState('No time entries yet', 'Completed and active sessions will appear here.')}</td></tr>`;
            if (controls) controls.hidden = filteredEntries.length <= 3;
            if (pageSize) pageSize.value = String(size);
            if (pagination) {
                const firstVisiblePage = Math.max(1, Math.min(AppState.recentEntriesPage - 1, totalPages - 2));
                const pages = Array.from({ length: Math.min(3, totalPages) }, (_, index) => firstVisiblePage + index);
                pagination.innerHTML = totalPages > 1 ? `<button type="button" data-recent-page="${AppState.recentEntriesPage - 1}" ${AppState.recentEntriesPage === 1 ? 'disabled' : ''} aria-label="Previous page">‹</button>${pages.map(page => `<button type="button" data-recent-page="${page}" class="${page === AppState.recentEntriesPage ? 'active' : ''}" aria-label="Page ${page}" aria-current="${page === AppState.recentEntriesPage ? 'page' : 'false'}">${page}</button>`).join('')}<button type="button" data-recent-page="${AppState.recentEntriesPage + 1}" ${AppState.recentEntriesPage === totalPages ? 'disabled' : ''} aria-label="Next page">›</button>` : '';
                pagination.querySelectorAll('[data-recent-page]').forEach(button => button.addEventListener('click', () => { AppState.recentEntriesPage = Number(button.dataset.recentPage); renderRecentEntries(); }));
            }
            recentTimeEntries.querySelectorAll('.admin-recent-entry-toggle').forEach(button => {
            button.addEventListener('click', () => {
                const row = button.closest('.admin-recent-entry-row');
                const expanded = row.classList.toggle('is-expanded');
                button.setAttribute('aria-expanded', String(expanded));
                button.textContent = expanded ? 'Hide details' : 'Details';
            });
            });
        };
        pageSize?.addEventListener('change', () => { AppState.recentEntriesPageSize = Number(pageSize.value); AppState.recentEntriesPage = 1; renderRecentEntries(); });
        recentRange?.addEventListener('change', () => { AppState.recentEntriesPage = 1; renderRecentEntries(); });
        renderRecentEntries();
    }
}

function renderEmployeeActivityRow(entry) {
    const clockIn = new Date(entry.ClockInAt);
    const clockOut = entry.ClockOutAt ? new Date(entry.ClockOutAt) : null;
    const date = Number.isFinite(clockIn.getTime())
        ? clockIn.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
        : 'Date unavailable';
    const range = clockOut
        ? `${renderRecentEntryTime(clockIn, false)} – ${renderRecentEntryTime(clockOut, clockOut.toDateString() !== clockIn.toDateString())}`
        : `Since ${renderRecentEntryTime(clockIn, false)}`;
    return `<li class="activity-item">
        <div class="activity-date">
            <strong>${escapeHtml(date)}</strong>
            <div class="activity-time">${range}</div>
            ${activitySummaryMarkup(entry.Activities)}
            ${entry.StoppedByName ? `<small class="activity-time">Stopped by ${escapeHtml(entry.StoppedByName)}</small>` : ''}
        </div>
        <div class="activity-duration">${clockOut
            ? formatDuration(entry.DurationSeconds ?? 0)
            : '<span class="employee-activity-active">In progress</span>'}</div>
    </li>`;
}

function renderRecentEntryTime(time, showDate) {
    if (!Number.isFinite(time.getTime())) return '—';
    const clock = time.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const label = showDate
        ? `${time.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · ${clock}`
        : clock;
    return `<time datetime="${time.toISOString()}">${escapeHtml(label)}</time>`;
}

function renderRecentEntryNote(value) {
    const note = String(value ?? '').trim();
    if (!note) return '—';
    const preview = note.replace(/\s+/g, ' ');
    const characters = Array.from(preview);
    if (characters.length <= 48 && note === preview) return escapeHtml(note);
    const summary = characters.length > 48 ? `${characters.slice(0, 48).join('').trimEnd()}…` : preview;
    return `<details class="admin-recent-note"><summary>${escapeHtml(summary)}</summary><p>${escapeHtml(note)}</p></details>`;
}

function loadTimeEntries() {
    const appliedFilters = AppState.employeeTimeEntryFilters || null;
    const filterProject = document.getElementById('filterProject');
    if (filterProject) {
        const assignedIds = new Set(AppState.userProjects.filter(item => item.UserId === AppState.currentUser?.UserId && item.IsActive).map(item => item.ProjectId));
        const assignedProjects = AppState.projects.filter(project => assignedIds.has(project.ProjectId) && project.IsActive !== false);
        filterProject.innerHTML = '<option value="">All projects</option>' + assignedProjects.map(project => `<option value="${project.ProjectId}">${escapeHtml(project.ProjectName)}</option>`).join('');
    }
    if (appliedFilters) {
        const filterValues = {
            filterDateFrom: appliedFilters.from,
            filterDateTo: appliedFilters.to,
            filterProject: appliedFilters.project,
            filterStatus: appliedFilters.status
        };
        Object.entries(filterValues).forEach(([id, value]) => {
            const input = document.getElementById(id);
            if (input) input.value = value || '';
        });
    }
    const timeEntriesList = document.getElementById('timeEntriesList');
    if (timeEntriesList) {
        const entries = AppState.timeEntries.filter(te => te.UserId === AppState.currentUser?.UserId);
        
        const completed = entries.filter(entry => entry.DurationSeconds);
        const seconds = completed.reduce((total, entry) => total + Number(entry.DurationSeconds || 0), 0);
        const totalHours = document.getElementById('totalHours');
        const totalEntries = document.getElementById('totalEntries');
        const avgDuration = document.getElementById('avgDuration');
        if (totalHours) totalHours.textContent = formatDuration(seconds);
        if (totalEntries) totalEntries.textContent = entries.length;
        if (avgDuration) avgDuration.textContent = completed.length ? formatDuration(Math.round(seconds / completed.length)) : '0h 0m';

        timeEntriesList.innerHTML = entries.length ? entries.map(entry => {
            const project = entry.ProjectId ? AppState.projects.find(p => p.ProjectId === entry.ProjectId) : null;
            const clockIn = new Date(entry.ClockInAt);
            const clockOut = entry.ClockOutAt ? new Date(entry.ClockOutAt) : null;
            const duration = entry.DurationSeconds ? formatDuration(entry.DurationSeconds) : 'Active';
            const remarks = AppState.adminRemarks.filter(ar => ar.TimeEntryId === entry.TimeEntryId);
            
            return `
            <tr class="time-entry-row" id="timeEntry-${escapeHtml(entry.TimeEntryId)}" data-date="${clockIn.toISOString().slice(0, 10)}" data-project="${entry.ProjectId || ''}" data-status="${clockOut ? 'COMPLETED' : 'ACTIVE'}">
                    <td>${formatAppDate(entry.ClockInAt)}</td>
                    <td>${formatAppTime(entry.ClockInAt)}</td>
                    <td>${clockOut ? formatAppTime(entry.ClockOutAt) : 'Active'}</td>
                    <td>${duration}</td>
                    <td>${escapeHtml(project?.ProjectName || 'No project')}${activitySummaryMarkup(entry.Activities)}${window.ACEPlanningSummary?.(entry) || ''}</td>
                    <td>${escapeHtml(entry.FinalNote || 'No clock-out note')}</td>
                    <td><span class="badge ${clockOut ? 'badge-success' : 'badge-warning'}">${clockOut ? 'Completed' : 'Active'}</span></td>
                    <td>${remarks.length ? remarks.map(remark => `<div class="time-entry-remark"><strong>${escapeHtml(remark.AdminName)}</strong><br>${escapeHtml(remark.Remark)}</div>`).join('') : '—'}</td>
                    <td>
                        <button class="btn btn-sm btn-outline desktop-entry-view" data-time-entry-view="${escapeHtml(entry.TimeEntryId)}" type="button">View</button>
                        <button class="btn btn-sm btn-outline time-entry-details-toggle" type="button" aria-expanded="false">Details</button>
                    </td>
                </tr>
            `;
        }).join('') : `<tr class="table-empty-row"><td colspan="10">${emptyState('No time entries yet', 'Your tracked sessions will appear here. Start by clocking in.', 'Clock in', '#')}</td></tr>`;

        timeEntriesList.querySelectorAll('.time-entry-details-toggle').forEach(button => {
            button.addEventListener('click', () => {
                const row = button.closest('.time-entry-row');
                const expanded = row.classList.toggle('is-expanded');
                button.setAttribute('aria-expanded', String(expanded));
                button.textContent = expanded ? 'Hide details' : 'Details';
            });
        });
        // Use an explicit listener instead of an inline onclick handler. The
        // security policy correctly blocks inline script, which was preventing
        // the employee detail modal from opening.
        timeEntriesList.querySelectorAll('[data-time-entry-view]').forEach(button => {
            button.addEventListener('click', () => viewTimeEntry(button.dataset.timeEntryView));
        });
        const requestedEntryId = decodeURIComponent(location.hash.replace(/^#timeEntry-/, ''));
        const requestedRow = requestedEntryId && timeEntriesList.querySelector(`#timeEntry-${CSS.escape(requestedEntryId)}`);
        if (requestedRow && !timeEntriesList.dataset.searchTargetHandled) {
            timeEntriesList.dataset.searchTargetHandled = 'true';
            requestedRow.classList.add('search-target');
            requestAnimationFrame(() => requestedRow.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        }
    }
    if (appliedFilters) applyFilters({ announce: false });
}

function loadRemarksPage() {
    const list = document.getElementById('remarksPageList');
    if (!list) return;
    window.ACEClearLoadingRegion?.(list);
    const entryById = new Map(AppState.timeEntries.map(entry => [entry.TimeEntryId, entry]));
    const remarks = AppState.adminRemarks;
    const requestedRemarkId = new URLSearchParams(window.location.search).get('remark');
    list.innerHTML = remarks.length ? remarks.map(remark => {
        const entry = entryById.get(remark.TimeEntryId);
        const entryDate = entry ? new Date(entry.ClockInAt).toLocaleString() : 'Related time entry';
        const project = entry?.ProjectId ? AppState.projects.find(item => item.ProjectId === entry.ProjectId)?.ProjectName : null;
        const selected = String(remark.RemarkId) === requestedRemarkId;
        return `<article class="remark-item${selected ? ' remark-notification-target' : ''}"${selected ? ' tabindex="-1"' : ''}><strong>${escapeHtml(remark.AdminName)}</strong><p>${escapeHtml(remark.Remark)}</p><small>${escapeHtml(project || 'No project')} · Time entry: ${escapeHtml(entryDate)} · Added ${new Date(remark.CreatedAt).toLocaleString()}</small></article>`;
        }).join('') : emptyState('No administrator notes yet', 'Notes from your administrator will appear here.');
    if (requestedRemarkId) requestAnimationFrame(() => requestAnimationFrame(() => {
        const target = list.querySelector('.remark-notification-target');
        if (!target) return;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.focus({ preventScroll: true });
        window.setTimeout(() => target.classList.remove('remark-notification-target'), 2600);
    }));
}

// Employee SeenAt is a read receipt, not the administrator's notification state.
const reviewedAdminRemarks = new Map();
function getReviewedAdminRemarkIds() {
    const userId = AppState.currentUser?.UserId;
    if (AppState.currentUser?.Role !== 'ADMIN' || !userId) return new Set();
    if (!reviewedAdminRemarks.has(userId)) {
        let ids = [];
        try { const saved = JSON.parse(localStorage.getItem(`ace_reviewed_remarks_${userId}`) || '[]'); if (Array.isArray(saved)) ids = saved.filter(id => typeof id === 'string'); } catch {}
        reviewedAdminRemarks.set(userId, new Set(ids));
    }
    return reviewedAdminRemarks.get(userId);
}
function acknowledgeAdminRemarks(ids) {
    if (AppState.currentUser?.Role !== 'ADMIN' || !AppState.currentUser?.UserId) return;
    const reviewed = getReviewedAdminRemarkIds();
    ids.filter(Boolean).forEach(id => reviewed.add(String(id)));
    try { localStorage.setItem(`ace_reviewed_remarks_${AppState.currentUser.UserId}`, JSON.stringify([...reviewed])); } catch {}
    window.ACERenderNotifications?.();
}
window.ACEAcknowledgeAdminRemarks = acknowledgeAdminRemarks;

function updateRemarkNotificationBadge() {
    const unread = AppState.currentUser?.Role === 'ADMIN' ? 0 : AppState.adminRemarks.filter(remark => !remark.SeenAt).length;
    document.querySelectorAll('.shell-link[href="remarks.html"]').forEach(link => {
        let badge = link.querySelector('.shell-notification-badge');
        if (!unread) { badge?.remove(); return; }
        if (!badge) { badge = document.createElement('b'); badge.className = 'shell-notification-badge'; link.appendChild(badge); }
        badge.textContent = unread > 9 ? '9+' : unread;
        badge.setAttribute('aria-label', `${unread} new administrator remark${unread === 1 ? '' : 's'}`);
    });
}

async function markRemarksRead() {
    if (AppState.currentUser?.Role === 'ADMIN' || !AppState.adminRemarks.some(remark => !remark.SeenAt)) return;
    try {
        await window.ACEAuth.request('/v1/admin-remarks/mark-read', { method: 'POST' });
        const seenAt = new Date().toISOString();
        AppState.adminRemarks.forEach(remark => { if (!remark.SeenAt) remark.SeenAt = seenAt; });
        updateRemarkNotificationBadge();
        window.ACERenderNotifications?.();
    } catch (error) { console.warn('Could not mark administrator remarks as read.', error); }
}

function startRemarkNotifications() {
    // Workspace loading supplies the notification snapshot for this page.
    updateRemarkNotificationBadge();
    window.ACERenderNotifications?.();
}

let reportsPage = 1; const reportsPageSize = 25; let reportsTotal = 0;
async function loadReportsList() {
    const reportsList = document.getElementById('reportsList');
    if (reportsList && window.ACEAuth) {
        try { const response = await window.ACEAuth.request('/v1/reports?page=' + reportsPage + '&pageSize=' + reportsPageSize); AppState.reports = (response.items || response).map(reportRecord); reportsTotal = response.total ?? AppState.reports.length; }
        catch (error) { showToast(error.message || 'Could not load reports.', 'error'); return; }
    }
    if (reportsList) {
        reportsList.innerHTML = AppState.reports.length ? AppState.reports.map(report => {
            const user = AppState.users.find(u => u.UserId === report.CreatedByUserId);
            return `
                <tr data-type="${report.ReportType}" data-from="${report.DateFrom}" data-to="${report.DateTo}" data-user="${report.CreatedByUserId}" data-department="${report.Filters?.departmentId || ''}" data-project="${report.Filters?.projectId || ''}"${report.TotalRecords === 0 ? ' style="color: var(--ace-muted); opacity: .62"' : ''}>
                    <td>${formatReportType(report.ReportType)}</td>
                    <td>${reportDate(report.DateFrom)} to ${reportDate(report.DateTo)}</td>
                    <td>${escapeHtml(user?.FullName || 'Unknown')}</td>
                    <td>${formatAppDateTime(report.GeneratedAt)}</td>
                    <td>${report.TotalRecords}</td>
                    <td>
                        <button class="btn btn-sm btn-outline" type="button" data-report-action="export" data-report-id="${report.ReportId}" data-report-format="XLSX">Save Excel</button>
                        <button class="btn btn-sm btn-primary" type="button" data-report-action="export" data-report-id="${report.ReportId}" data-report-format="PDF">Save PDF</button>
                        <button class="btn btn-sm btn-danger" type="button" data-report-action="delete" data-report-id="${report.ReportId}">Delete</button>
                    </td>
                </tr>
            `;
        }).join('') : `<tr class="table-empty-row"><td colspan="6">${emptyState('No reports yet', 'Export filtered company time from Work → Time entries. Each export is saved here automatically.', 'Open time entries', 'admin-time-entries.html')}</td></tr>`;
        reportsList.querySelectorAll('[data-report-action]').forEach(button => {
            const reportId = button.dataset.reportId;
            if (button.dataset.reportAction === 'export') bindExportModeChoice(button, mode => exportReport(reportId, button.dataset.reportFormat, mode));
            else button.addEventListener('click', () => deleteReport(reportId));
        });
        const pager = document.getElementById('reportsPagination'); const pages = Math.max(1, Math.ceil(reportsTotal / reportsPageSize)); if (pager) { pager.innerHTML = reportsTotal > reportsPageSize ? `<span>Showing ${(reportsPage - 1) * reportsPageSize + 1}–${Math.min(reportsPage * reportsPageSize, reportsTotal)} of ${reportsTotal}</span><button type="button" data-report-page="${reportsPage - 1}" ${reportsPage === 1 ? 'disabled' : ''}>Previous</button><button type="button" data-report-page="${reportsPage + 1}" ${reportsPage === pages ? 'disabled' : ''}>Next</button>` : ''; pager.querySelectorAll('[data-report-page]').forEach(button => button.addEventListener('click', () => { reportsPage = Number(button.dataset.reportPage); loadReportsList(); })); }
        const requestedReportId = new URLSearchParams(location.search).get('report');
        if (requestedReportId && !reportsList.dataset.searchTargetHandled) {
            reportsList.dataset.searchTargetHandled = 'true';
            const requestedReport = AppState.reports.find(report => String(report.ReportId) === requestedReportId);
            if (requestedReport) requestAnimationFrame(() => viewReport(requestedReport.ReportId));
            else showToast('That saved report is no longer available.', 'warning');
        }
    }
}

function loadUserSettings() {
    if (AppState.currentUser) {
        const fullName = document.getElementById('fullName');
        
        if (fullName) fullName.value = AppState.currentUser.FullName;
    }
    try {
        const notifications = JSON.parse(localStorage.getItem('ace_notification_preferences') || '{}');
        Object.entries(notifications).forEach(([id, checked]) => {
            const input = document.getElementById(id);
            if (input) input.checked = Boolean(checked);
        });
        const appearance = JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
        const theme = document.querySelector(`input[name="theme"][value="${appearance.theme || 'light'}"]`);
        if (theme) theme.checked = true;
        if (appearance.fontSize && document.getElementById('fontSize')) document.getElementById('fontSize').value = appearance.fontSize;
        if (document.getElementById('compactMode')) document.getElementById('compactMode').checked = Boolean(appearance.compact);
    } catch (error) {
        console.warn('Could not restore saved settings', error);
    }
}

// Helper Functions
function populateDepartmentSelect(selectId) {
    const select = document.getElementById(selectId);
    if (select) {
        const placeholder = selectId.startsWith('filter') ? 'All departments' : 'Select department';
        select.innerHTML = `<option value="">${placeholder}</option>` +
            AppState.departments.map(d => `<option value="${d.DepartmentId}">${escapeHtml(d.DepartmentName)}</option>`).join('');
    }
}

function populateProjectSelect(selectId) {
    const select = document.getElementById(selectId);
    if (select) {
        let projects = AppState.projects.filter(project => project.IsActive !== false);
        if (AppState.currentUser?.Role === 'USER') {
            const assignedIds = new Set(AppState.userProjects
                .filter(item => String(item.UserId) === String(AppState.currentUser.UserId) && item.IsActive)
                .map(item => String(item.ProjectId)));
            projects = projects.filter(project => assignedIds.has(String(project.ProjectId)));
        }
        const activity = ['activityProject', 'finalActivityProject'].includes(selectId);
        if (activity) select.required = false;
        const placeholder = selectId.startsWith('filter') ? 'All projects' : 'No project';
        const requiresProject = selectId === 'clockInProject' && AppState.currentUser?.Role === 'USER' && projects.length > 0;
        if (selectId === 'clockInProject') {
            select.required = requiresProject;
            const label = document.querySelector?.('label[for="clockInProject"]');
            if (label) label.textContent = requiresProject ? 'Project' : 'Project (optional)';
        }
        select.innerHTML = (requiresProject ? '' : `<option value="">${placeholder}</option>`) + projects.map(p => `<option value="${p.ProjectId}">${escapeHtml(p.ProjectName)}</option>`).join('');
    }
}

function populateUserSelect(selectId) {
    const select = document.getElementById(selectId);
    if (select) {
        select.innerHTML = '<option value="">All Users</option>' + 
            AppState.users.map(u => `<option value="${u.UserId}">${escapeHtml(u.FullName)}</option>`).join('');
    }
}

function formatDuration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${hours}h ${minutes}m`;
}

function applyFilters(options = {}) {
    const announce = options?.announce !== false;
    const isReports = Boolean(document.getElementById('reportsList'));
    const rows = document.querySelectorAll(isReports ? '#reportsList tr' : '#timeEntriesList tr');
    const from = document.getElementById('filterDateFrom')?.value || '';
    const to = document.getElementById('filterDateTo')?.value || '';
    const project = document.getElementById('filterProject')?.value || '';
    const status = document.getElementById('filterStatus')?.value || '';
    const type = document.getElementById('filterReportType')?.value || '';
    const user = document.getElementById('filterUser')?.value || '';
    const department = document.getElementById('filterDepartment')?.value || '';
    if (!isReports && document.getElementById('timeEntriesList')) {
        AppState.employeeTimeEntryFilters = { from, to, project, status };
    }
    let visible = 0;
    rows.forEach(row => {
        const date = row.dataset.date || row.dataset.from || '';
        const matches = (!from || date >= from) && (!to || date <= to) &&
            (!project || row.dataset.project === project) && (!status || row.dataset.status === status) &&
            (!type || row.dataset.type === type) && (!user || row.dataset.user === user) &&
            (!department || row.dataset.department === department);
        row.hidden = !matches;
        if (matches) visible += 1;
    });
    if (announce) showToast(`${visible} result${visible === 1 ? '' : 's'} matched the selected filters.`, 'success');
}

function formatClockDuration(seconds) {
    const safeSeconds = Math.max(0, Number(seconds) || 0);
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const remainder = safeSeconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function clearFilters() {
    const filterInputs = document.querySelectorAll('.filters-section input, .filters-section select');
    filterInputs.forEach(input => {
        input.value = '';
    });
    if (document.getElementById('timeEntriesList')) AppState.employeeTimeEntryFilters = null;
    showToast('Filters cleared', 'info');
    document.querySelectorAll('#reportsList tr, #timeEntriesList tr').forEach(row => { row.hidden = false; });
}

// Report and time-entry actions are attached with event listeners so the
// frontend can keep a strict script CSP without inline event handlers.
function viewTimeEntry(entryId) {
    const entry = AppState.timeEntries.find(te => te.TimeEntryId === entryId);
    if (entry) {
        let detailsModal = document.getElementById('entryDetailsModal');
        if (!detailsModal) {
            detailsModal = document.createElement('div');
            detailsModal.id = 'entryDetailsModal';
            detailsModal.className = 'modal';
            detailsModal.innerHTML = '<div class="modal-content"><div class="modal-header"><h3 class="modal-title">Time entry details</h3><button class="modal-close" type="button" aria-label="Close">' + suppliedIconMarkup('x') + '</button></div><div class="modal-body"><div id="entryDetailsContent"></div><div id="adminRemarksList"></div></div></div>';
            document.body.appendChild(detailsModal);
            detailsModal.querySelector('.modal-close').addEventListener('click', () => closeModal('entryDetailsModal'));
            detailsModal.addEventListener('click', event => { if (event.target === detailsModal) closeModal('entryDetailsModal'); });
        }
        const entryDetails = document.getElementById('entryDetailsContent');
        if (entryDetails) {
            const user = AppState.users.find(u => u.UserId === entry.UserId);
            const project = entry.ProjectId ? AppState.projects.find(p => p.ProjectId === entry.ProjectId) : null;
            
            entryDetails.innerHTML = `
                <div class="entry-info">
                    <p><strong>User:</strong> ${escapeHtml(user?.FullName || 'Unknown')}</p>
                    <p><strong>Project:</strong> ${escapeHtml(project?.ProjectName || 'None')}</p>
                    <p><strong>Clock In:</strong> ${new Date(entry.ClockInAt).toLocaleString()}</p>
                    <p><strong>Clock Out:</strong> ${entry.ClockOutAt ? new Date(entry.ClockOutAt).toLocaleString() : 'Active'}</p>
                    <p><strong>Worked:</strong> ${entry.DurationSeconds ? formatDuration(entry.DurationSeconds) : 'Active'}</p>
                    <p><strong>Clock-out note:</strong> ${escapeHtml(entry.FinalNote || 'No clock-out note')}</p>${projectActivityMarkup(entry)}
                </div>
            `;
        }
        
        const adminRemarksList = document.getElementById('adminRemarksList');
        if (adminRemarksList) {
            const remarks = AppState.adminRemarks.filter(ar => ar.TimeEntryId === entryId);
            adminRemarksList.innerHTML = remarks.map(remark => {
                const admin = AppState.users.find(u => u.UserId === remark.AdminUserId);
                return `
                    <div class="remark-item">
                        <strong>${escapeHtml(remark.AdminName || admin?.FullName || 'Admin')}</strong>
                        <p>${escapeHtml(remark.Remark)}</p>
                        <small>${new Date(remark.CreatedAt).toLocaleString()}</small>
                    </div>
                `;
            }).join('') || '<p>No admin remarks</p>';
        }
        
        openModal('entryDetailsModal');
    }
}

function viewReport(reportId) {
    const report = AppState.reports.find(r => r.ReportId === reportId);
    if (report) renderGeneratedReport(report);
}

async function deleteReport(reportId) {
    const report = AppState.reports.find(item => item.ReportId === reportId);
    if (!report || !await window.ACEUI.confirm({ title: 'Delete generated report?', message: 'This removes the report from the ACE report library and cannot be undone.', confirmLabel: 'Delete report', danger: true })) return;
    try {
        await window.ACEAuth.request(`/v1/reports/${reportId}`, { method: 'DELETE' });
        AppState.reports = AppState.reports.filter(item => item.ReportId !== reportId);
        loadReportsList();
        showToast('Generated report deleted.', 'success');
    } catch (error) {
        showToast(error.message || 'Could not delete the generated report.', 'error');
    }
}

function loadExcelLibrary() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return Promise.reject(new Error('Excel export library did not load.'));
}
function reportWorkbookData(report) {
    report = { ...report, GeneratedAt: report.GeneratedAt || new Date().toISOString() };
    const entries = filterEntriesForReport(report);
    const exportZone=report.Filters?.exportTimeZone==='Asia/Jerusalem'?'Asia/Jerusalem':'Asia/Manila',zoneLabel=exportZone==='Asia/Jerusalem'?'Israel time':'Philippine time';
    const includeActivities = report.Filters?.exportMode !== 'DEFAULT';
    const includePlanning=entries.some(entry=>entry.Planning);
    const timeEntries = [['Employee', 'Project', 'Clock in ('+zoneLabel+')', 'Clock out ('+zoneLabel+')', 'Worked seconds', 'Worked time', 'Clock-out note', 'Status']];
    if (includeActivities) timeEntries[0].push('Project activity breakdown');
    if(includePlanning)timeEntries[0].push('Planned start ('+zoneLabel+')','Planned end ('+zoneLabel+')','Attendance','Worked minus planned (minutes)');
    entries.forEach(entry => {
        const user = AppState.users.find(item => item.UserId === entry.UserId);
        const project = entry.ProjectName || AppState.projects.find(item => item.ProjectId === entry.ProjectId)?.ProjectName || 'Unassigned';
        const workedSeconds = entryWorkedSeconds(entry, report.GeneratedAt);
        const row = [
            user?.FullName || 'Unknown', project, reportDateTime(entry.ClockInAt,exportZone),
            entry.ClockOutAt ? reportDateTime(entry.ClockOutAt,exportZone) : 'Active',
            workedSeconds, formatClockDuration(workedSeconds),
            entry.FinalNote || '', (entry.ClockOutAt ? 'Completed' : 'Active') + (entry.QueuedClockSyncedLate ? ' · Confirmed · Synced late' : '')
        ];
        if (includeActivities) row.push(projectActivityText(entry,exportZone));
        if(includePlanning){const plan=entry.Planning;row.push(plan?reportDateTime(plan.planned_start_at,exportZone):'',plan?reportDateTime(plan.planned_end_at,exportZone):'',plan?(plan.attendance_status==='LATE'?'Late':'On time'):'',plan?.difference_minutes??'');}
        timeEntries.push(row);
    });
    const totalSeconds = entries.reduce((sum, entry) => sum + entryWorkedSeconds(entry, report.GeneratedAt), 0);
    const total = ['Total worked', '', '', '', totalSeconds, formatClockDuration(totalSeconds), '', ''];
    if (includeActivities) total.push('');
    if(includePlanning)total.push('','','','');
    timeEntries.push(total);
    return timeEntries;
}
function bindExportModeChoice(button, run) {
    if (!button) return;
    button._exportModeRun = run;
    if (button.dataset.exportModesBound) return;
    button.dataset.exportModesBound = 'true';
    const id = 'export-mode-' + (++activityPopoverSequence);
    button.classList.add('export-mode-trigger');
    button.type = 'button';
    button.setAttribute('popovertarget', id);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded','false');
    const menu = document.createElement('div');
    menu.id = id;
    menu.className = 'entry-activity-popover export-mode-popover';
    menu.setAttribute('popover', 'auto');
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'Export content');
    menu.innerHTML = '<header><strong>Export options</strong><button type="button" class="entry-activity-close" data-close-export aria-label="Close export options">×</button></header><div class="export-timezone-choice"><span>Time zone</span><div role="group" aria-label="Export time zone"><button type="button" data-export-zone="Asia/Manila" aria-pressed="true">PH time</button><button type="button" data-export-zone="Asia/Jerusalem" aria-pressed="false">Israel time</button></div><small>Same entries and hours; timestamps use your chosen zone.</small></div><div class="export-mode-options"><button type="button" data-export-mode="ACTIVITY"><strong>Activity Based</strong><span>Activities, notes and time per activity</span></button><button type="button" data-export-mode="DEFAULT"><strong>Default Export</strong><span>Clock-in, clock-out and shift totals</span></button></div>';
    button.after(menu);
    const syncZone=()=>menu.querySelectorAll('[data-export-zone]').forEach(option=>option.setAttribute('aria-pressed',String(option.dataset.exportZone===(window.ACEExportTimeZone||'Asia/Manila'))));
    menu.addEventListener('toggle',()=>{const open=menu.matches(':popover-open');button.setAttribute('aria-expanded',String(open));if(open)syncZone();});
    menu.querySelector('[data-close-export]').addEventListener('click',()=>{menu.hidePopover();button.focus();});
    menu.querySelectorAll('[data-export-zone]').forEach(option=>option.addEventListener('click',()=>{window.ACEExportTimeZone=option.dataset.exportZone;syncZone();}));
    menu.querySelectorAll('[data-export-mode]').forEach(option => option.addEventListener('click', async () => {
        menu.hidePopover();
        button.focus();
        try { await button._exportModeRun(option.dataset.exportMode); }
        catch (error) { showToast(error.message || 'Could not export this report.', 'error'); }
    }));
    initializeActivityPopovers();
}
if (typeof window !== 'undefined') window.ACEBindExportModes = bindExportModeChoice;

function downloadTimeEntryCsv(report) {
    const escape = value => {
        const text = String(value ?? '');
        const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(text) ? "'" + text : text;
        return '"' + safe.replaceAll('"', '""') + '"';
    };
    const blob = new Blob(['\uFEFF' + reportWorkbookData(report).map(row => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'ace-time-entries-' + (report.Filters?.exportMode === 'DEFAULT' ? 'default' : 'activity') + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
}

async function exportExcelReport(reportId, exportMode) {
    const selected = reportId && typeof reportId === 'object' ? reportId : reportId ? AppState.reports.find(report => String(report.ReportId) === String(reportId)) : null;
    let report = selected || {
        ReportId: 'PREVIEW', CreatedByUserId: AppState.currentUser?.UserId || '', ReportType: 'CUSTOM',
        DateFrom: '', DateTo: '', Filters: {}, GeneratedAt: new Date().toISOString(), TotalRecords: AppState.timeEntries.length
    };
    if (exportMode) report = { ...report, Filters: { ...report.Filters, exportMode, exportTimeZone:window.ACEExportTimeZone||'Asia/Manila' } };
    try {
        const XLSX = await loadExcelLibrary();
        report = { ...report, GeneratedAt: new Date().toISOString() };
        const timeEntries = reportWorkbookData(report);
        const workbook = XLSX.utils.book_new();
        const entriesSheet = XLSX.utils.aoa_to_sheet(timeEntries);
        entriesSheet['!cols'] = timeEntries[0].map(label=>({wch:/breakdown/i.test(label)?70:/Clock in|Clock out|Planned/i.test(label)?34:/note/i.test(label)?45:24}));
        entriesSheet['!autofilter'] = { ref: XLSX.utils.encode_range({r:0,c:0},{r:Math.max(0,timeEntries.length-2),c:timeEntries[0].length-1}) };
        XLSX.utils.book_append_sheet(workbook, entriesSheet, 'Time Entries');
        const info=XLSX.utils.aoa_to_sheet([['ACE time entry report',''],['From (Philippine date)',report.DateFrom||'All available'],['To (Philippine date, inclusive)',report.DateTo||'Present'],['Generated at',reportDateTime(report.GeneratedAt,report.Filters?.exportTimeZone||'Asia/Manila')],['Time zone',report.Filters?.exportTimeZone||'Asia/Manila'],['Entries',timeEntries.length-2],['Duration format','HH:MM:SS; hours may exceed 24. Worked seconds are numeric.'],['Open shifts','Provisional as of generation time; imported open shifts may need review.']]);
        info['!cols']=[{wch:32},{wch:90}];XLSX.utils.book_append_sheet(workbook,info,'Report information');
        XLSX.writeFile(workbook, `ace-time-report-${String(report.ReportId).toLowerCase()}-${new Date().toISOString().slice(0, 10)}.xlsx`, { compression: true });
        showToast('Excel report downloaded.', 'success');
    } catch (error) { showToast(error.message || 'Could not create the Excel report.', 'error'); }
}
function exportReport(reportId, fileType, exportMode = 'ACTIVITY') {
    const original = reportId ? AppState.reports.find(report => report.ReportId === reportId) : null;
    const selected = original ? { ...original, Filters: { ...original.Filters, exportMode, exportTimeZone:window.ACEExportTimeZone||'Asia/Manila' } } : null;
    const reports = selected ? [selected] : AppState.reports;
    if (fileType === 'PDF') {
        const entries = AppState.timeEntries.filter(entry => entry.ClockInAt);
        const timestamps = entries.map(entry => new Date(entry.ClockInAt).getTime()).filter(Number.isFinite);
        const preview = selected || {
            ReportId: 'PREVIEW',
            CreatedByUserId: AppState.currentUser?.UserId || 1,
            ReportType: 'CUSTOM',
            DateFrom: timestamps.length ? new Date(Math.min(...timestamps)).toISOString().slice(0, 10) : '',
            DateTo: timestamps.length ? new Date(Math.max(...timestamps)).toISOString().slice(0, 10) : '',
            Filters: { exportMode, exportTimeZone:window.ACEExportTimeZone||'Asia/Manila' },
            GeneratedAt: new Date().toISOString(),
            TotalRecords: entries.length
        };
        renderGeneratedReport(preview, { printOnly: true });
        window.setTimeout(printGeneratedReport, 100);
        return;
    }
    if (fileType === 'CSV') return downloadTimeEntryCsv(selected || { Filters: { exportMode, exportTimeZone:window.ACEExportTimeZone||'Asia/Manila' } });
    if (fileType === 'XLSX') { exportExcelReport(reportId, exportMode); return; }
    showToast(`${fileType} export is unavailable.`, 'warning');
}
window.ACEReportActions = {
    preview({ dateFrom, dateTo, filters = {}, format = 'VIEW', exportMode }) {
        const report = { ReportId: '', CreatedByUserId: AppState.currentUser?.UserId || '', ReportType: 'INDIVIDUAL', DateFrom: dateFrom, DateTo: dateTo, Filters: { ...filters, exportTimeZone:filters.exportTimeZone||window.ACEExportTimeZone||'Asia/Manila', ...(exportMode ? { exportMode } : {}) }, GeneratedAt: new Date().toISOString(), TotalRecords: 0 };
        if (format === 'CSV') return downloadTimeEntryCsv(report);
        if (format === 'XLSX') return exportExcelReport(report);
        renderGeneratedReport(report);
        if (format === 'PDF') window.setTimeout(printGeneratedReport, 80);
        return report;
    },
    async generate({ reportType = 'CUSTOM', dateFrom, dateTo, filters = {}, format = 'PDF', exportMode = 'ACTIVITY' }) {
        const saved = await window.ACEAuth.request('/v1/reports', { method: 'POST', body: JSON.stringify({ reportType, dateFrom, dateTo, filters: { ...filters, exportMode } }) });
        const report = reportRecord(saved);
        AppState.reports.unshift(report);
        if (format === 'XLSX') {
            await exportExcelReport(report.ReportId);
            return report;
        }
        renderGeneratedReport(report, { printOnly: true });
        showToast('Your A4 report is ready. Choose “Save as PDF” in the print dialog.', 'success');
        window.setTimeout(printGeneratedReport, 120);
        return report;
    }
};

// Toast Notifications. A single global queue keeps acknowledgement useful
// instead of burying the page under a stack of transient messages.
const toastQueue = [];
let activeToastKey = null;
function getToastContainer() {
    let container = document.getElementById('toastContainer');
    if (!container && document.body) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    return container;
}
function renderNextToast() {
    if (activeToastKey || !toastQueue.length) return;
    const item = toastQueue.shift();
    const toastContainer = getToastContainer();
    if (!toastContainer) return;
    activeToastKey = item.key;
    const labels = { success: 'Success', error: 'Something went wrong', warning: 'Attention', info: 'Notice' };
    const toast = document.createElement('div');
    toast.className = `toast toast-${item.type}`;
    toast.setAttribute('role', item.type === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', item.type === 'error' ? 'assertive' : 'polite');
    toast.innerHTML = `<div class="toast-message"><strong>${labels[item.type] || labels.info}</strong><span>${escapeHtml(item.message)}</span></div><button class="toast-close" type="button" aria-label="Dismiss notification">${suppliedIconMarkup('x')}</button>`;
    toastContainer.replaceChildren(toast);
    let timer;
    const dismiss = () => {
        if (!toast.isConnected) return;
        window.clearTimeout(timer);
        toast.classList.add('is-leaving');
        window.setTimeout(() => {
            toast.remove();
            activeToastKey = null;
            renderNextToast();
        }, 180);
    };
    timer = window.setTimeout(dismiss, item.type === 'error' ? 6200 : 4200);
    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    toast.addEventListener('mouseenter', () => window.clearTimeout(timer));
    toast.addEventListener('mouseleave', () => { timer = window.setTimeout(dismiss, 1800); });
}
function showToast(message, type = 'info') {
    const safeMessage = String(message || 'Something happened.');
    const key = `${type}:${safeMessage}`;
    if (key === activeToastKey || toastQueue.some(item => item.key === key)) return;
    if (toastQueue.length >= 3) toastQueue.shift();
    toastQueue.push({ key, message: safeMessage, type });
    renderNextToast();
}

function viewProject(projectId) {
    const project = AppState.projects.find(item => item.ProjectId === projectId);
    const content = document.getElementById('projectDetailsContent');
    if (!project || !content) return;
    const assignment = AppState.userProjects.find(item => item.UserId === AppState.currentUser?.UserId && item.ProjectId === projectId);
    const entries = AppState.timeEntries.filter(item => item.UserId === AppState.currentUser?.UserId && item.ProjectId === projectId);
    const seconds = entries.reduce((total, entry) => total + Number(entry.DurationSeconds || 0), 0);
    content.innerHTML = `
        <p><strong>Project</strong>${escapeHtml(project.ProjectName)}</p>
        <p><strong>Status</strong>${project.IsActive ? 'Active' : 'Inactive'}</p>
        <p><strong>Assigned</strong>${assignment ? new Date(assignment.AssignedAt).toLocaleDateString() : 'Not assigned'}</p>
        <p><strong>Tracked time</strong>${formatDuration(seconds)}</p>
        <p class="detail-wide"><strong>Description</strong>${escapeHtml(project.Description || 'No description provided.')}</p>`;
    openModal('projectDetailsModal');
}

// Loading Spinner
function showSpinner() {
    const spinner = document.getElementById('loadingSpinner');
    if (spinner) spinner.style.display = 'flex';
}

function hideSpinner() {
    const spinner = document.getElementById('loadingSpinner');
    if (spinner) spinner.style.display = 'none';
}

// Start exactly once whether the script is parsed before or after DOM readiness.
// This prevents a cached navigation transition from skipping application-shell setup.
const startApp = () => {
    if(['planning','client'].includes(document.body.dataset.workspacePage))return;
    initApp().catch(error => {
        console.error('Application startup failed.', error);
        if (document.querySelector('.shell-startup-warmup:not(.is-startup-complete)')) { showStartupConnectionError(); return; }
        clearStartupWarmupNotice();
        document.body.classList.remove('app-shell-pending');
        const shell = document.querySelector('.app-shell-skeleton');
        if (!shell) return;
        shell.classList.add('is-startup-error');
        shell.setAttribute('aria-hidden', 'false');
        shell.innerHTML = '<main class="shell-skeleton-main"><section class="shell-startup-error" role="alert"><h1>Workspace could not load</h1><p>ACE could not load the workspace data. Please try again.</p><button class="btn btn-primary" type="button" data-startup-retry>Try again</button></section></main>';
        shell.querySelector('[data-startup-retry]')?.addEventListener('click', () => window.location.reload());
    });
};

installPageFadeNavigation();
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp, { once: true });
} else {
    startApp();
}

// Native cursor interaction adapted from Akio’s Ace Portal.
(() => {
    // Native cursor assets preserve accurate hotspots and work inside native dialogs.
    const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
    let clickTimer;
    const clear = () => {
      clearTimeout(clickTimer);
      document.documentElement.classList.remove('cursor-clicked');
    };
    document.addEventListener('pointerup', (event) => {
      if (!finePointer.matches || event.pointerType === 'touch' || event.button !== 0) return;
      const target = event.target.closest(
        'button,a[href],select,summary,[role="button"],[role="link"],input[type="checkbox"],input[type="radio"],input[type="submit"]',
      );
      if (!target || target.matches(':disabled,[aria-disabled="true"]')) return;
      clear();
      document.documentElement.classList.add('cursor-clicked');
      clickTimer = setTimeout(clear, 160);
    });
    document.addEventListener('pointerdown', clear);
    window.addEventListener('blur', clear);
    finePointer.addEventListener('change', clear);

    // Animate native cursor frames only while a visible load is pending. No overlay
    // follows the mouse, so text selection and native dialogs keep working normally.
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    let animation;
    let frame = 0;
    let scheduled = false;
    const visible = (element) =>
      !element.closest('[hidden]') &&
      (element.checkVisibility() || [...element.children].some((child) => child.checkVisibility()));
    const syncLoading = () => {
      scheduled = false;
      const busy = finePointer.matches && [...document.querySelectorAll('[aria-busy="true"]')].some(visible);
      const animate = busy && !reducedMotion.matches && !document.hidden;
      if (animate && !animation) {
        animation = setInterval(() => {
          frame = (frame + 1) % 8;
          root.dataset.cursorFrame = String(frame);
        }, 100);
      } else if (!animate) {
        clearInterval(animation);
        animation = undefined;
        frame = 0;
        delete root.dataset.cursorFrame;
      }
    };
    const scheduleLoading = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(syncLoading);
    };
    new MutationObserver(scheduleLoading).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-busy', 'hidden'],
    });
    document.addEventListener('visibilitychange', syncLoading);
    finePointer.addEventListener('change', syncLoading);
    reducedMotion.addEventListener('change', syncLoading);
    window.addEventListener('pagehide', () => {
      clearInterval(animation);
      animation = undefined;
    });
    window.addEventListener('pageshow', syncLoading);
    syncLoading();
})();

window.addEventListener('ace:projects-changed',async()=>{try{const projects=await window.ACEAuth.request('/v1/projects');AppState.projects=projects.map(projectRecord);}catch{/* Other views refresh their own data on navigation. */}});

// Planning loads its own scoped data and reuses the same verified workspace navigation.
window.ACEPreparePlanningShell=()=>{applyStoredAppearance();mountCachedDashboardShell();window.ACERestoreClientShellAccess?.();};
window.ACEMountPlanningShell = profile => {
 if(!profile||profile.status!=='ACTIVE')return false;
 AppState.currentUser=profileRecord(profile);window.ACEAkio?.mount(AppState.currentUser);AppState.isAuthenticated=true;AppState.users=[AppState.currentUser];try{localStorage.setItem('ace_current_user',JSON.stringify(AppState.currentUser));}catch{}
 applyStoredAppearance();const mounted=initializeAppShell();
 if(profile.role==='USER'){
  const clock=document.querySelector('[data-mobile-clock-action]');
  if(clock&&!clock.dataset.planningClockBound){clock.dataset.planningClockBound='true';clock.addEventListener('click',event=>{if(document.body.dataset.workspacePage!=='planning')return;event.preventDefault();event.stopImmediatePropagation();location.assign('/user-dashboard');},true);}
  window.ACEAuth.request('/v1/admin-remarks').then(rows=>{AppState.adminRemarks=rows.map(adminRemarkRecord);window.ACERenderNotifications?.();}).catch(()=>{});
 }
 document.body.classList.remove('app-shell-pending');window.ACERestoreClientShellAccess?.();window.ACEOnboarding?.initialize();return mounted;
};

window.ACEUpdateShiftUnread=count=>{if(AppState.currentUser?.Role!=='USER')return;AppState.currentUser.UnreadShiftUpdates=Math.max(0,Number(count)||0);try{localStorage.setItem('ace_current_user',JSON.stringify(AppState.currentUser));}catch{}window.ACERenderNotifications?.();};

function entryPlanningText(entry,timeZone){const plan=entry.Planning||entry.planning_comparison;if(!plan)return '';return 'Planned: '+reportDateTime(plan.planned_start_at,timeZone)+' – '+reportDateTime(plan.planned_end_at,timeZone)+' · '+(plan.attendance_status==='LATE'?'Late ('+Math.max(0,Number(plan.arrival_difference_minutes)||0)+' min)':'On time')+(plan.difference_minutes==null?'':' · Worked − planned: '+(plan.difference_minutes>0?'+':'')+plan.difference_minutes+' min');}
function entryPlanningSummary(entry){
 const plan=entry.Planning||entry.planning_comparison;if(!plan)return '';
 const late=plan.attendance_status==='LATE',difference=plan.difference_minutes,hasDifference=difference!=null&&Number.isFinite(Number(difference));
 const startDate=formatAppDate(plan.planned_start_at),endDate=formatAppDate(plan.planned_end_at),dateLabel=startDate+(startDate!==endDate?' → '+endDate:'');
 const differenceLabel=hasDifference?(Number(difference)>0?'+':'')+Number(difference)+' min':'In progress';
 return '<section class="entry-plan-comparison" aria-label="Planned shift comparison"><header class="entry-plan-heading"><span>Scheduled shift</span><span class="badge '+(late?'badge-warning':'badge-success')+'">'+(late?Math.max(0,Number(plan.arrival_difference_minutes)||0)+' min late':'On time')+'</span></header><div class="entry-plan-metrics"><div class="entry-plan-time"><img src="assets/icons/calendar-days.svg" width="16" height="16" alt=""><div><strong>'+escapeHtml(formatAppTime(plan.planned_start_at))+'–'+escapeHtml(formatAppTime(plan.planned_end_at))+'</strong><small>'+escapeHtml(dateLabel)+'</small></div></div><div class="entry-plan-difference"><span>Worked vs planned</span><strong>'+escapeHtml(differenceLabel)+'</strong></div></div></section>';
}
window.ACEPlanningSummary=entryPlanningSummary;window.ACEPlanningText=entryPlanningText;

// The client dashboard keeps its scoped data loader and shares the verified app shell.
window.ACEPrepareClientShell=()=>{
 applyStoredAppearance();
 try{const cached=JSON.parse(localStorage.getItem('ace_current_user')||'null');if(['CLIENT','USER'].includes(cached?.Role))mountCachedDashboardShell();}catch{}
 window.ACERestoreClientShellAccess?.();
};
window.ACEMountClientShell=profile=>window.ACEMountPlanningShell(profile);
// Remember presentation only. Fresh project checks and server-side permissions remain authoritative.
function renderClientPlanningNav(canPlan){
 document.querySelectorAll('.app-sidebar .shell-link[href^="shift-planning/"]').forEach(link=>{const group=link.closest('.shell-nav-group');if(group)group.hidden=!canPlan;});

}
window.ACERestoreClientShellAccess=()=>{
 if(AppState.currentUser?.Role!=='CLIENT')return;
 let known=false;try{known=sessionStorage.getItem('ace_client_plan_nav:'+AppState.currentUser.UserId)==='1';}catch{}
 renderClientPlanningNav(known);
};
window.ACEUpdateClientShellAccess=projects=>{
 if(AppState.currentUser?.Role!=='CLIENT')return;
 const canPlan=projects.some(p=>p.access_level==='VIEW_PLAN');
 renderClientPlanningNav(canPlan);
 try{if(AppState.currentUser.UserId)sessionStorage.setItem('ace_client_plan_nav:'+AppState.currentUser.UserId,canPlan?'1':'0');}catch{}
};
