// Akio <3: Project source maintained by Akio Zaki Salomon.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const shellSource = readFileSync(new URL('../../frontend/js/script.js', import.meta.url), 'utf8');

test('the bell notification button owns its menu handler and the theme toggle stays desktop-only', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  assert.match(shellSource, /suppliedIconMarkup\('bell', 'shell-icon'\)/, 'Notifications should use a bell icon');
  assert.match(shellSource, /topbar\.querySelector\('\.shell-topbar-notification-wrap \.shell-topbar-icon-button'\)/, 'Notification behavior must bind to the envelope button inside its own wrapper');
  assert.doesNotMatch(shellSource, /const notificationButton = topbar\.querySelector\('\.shell-topbar-icon-button'\)/, 'Notification behavior must not bind to the first top-bar icon');
  assert.match(shellSource, /themeToggle\.addEventListener\('click'/, 'The desktop theme control should switch the saved theme preference');
  assert.match(styles, /@media \(max-width: 900px\) \{\s*\.shell-theme-toggle \{ display: none; \}/, 'The theme control must remain hidden on mobile');
  assert.match(shellSource, /notificationButton\.addEventListener\('click'/, 'The bell button must open and close its notification panel');
});

test('every application page references the same shell-script version', () => {
  const pages = [
    'admin-dashboard.html', 'admin-time-entries.html', 'audit-logs.html',
    'deleted-time-entries.html', 'deleted-users.html', 'departments.html',
    'employee-profile.html', 'index.html', 'individual-reports.html', 'invitations.html', 'login.html',
    'projects.html', 'remarks.html', 'reports.html', 'schedule-flex.html', 'settings.html',
    'time-entries.html', 'time-entry-details.html', 'user-dashboard.html', 'users.html'
  ];
  const versions = new Set(pages.map(page => {
    const markup = readFileSync(new URL(`../../frontend/${page}`, import.meta.url), 'utf8');
    return markup.match(/js\/script\.js\?v=([^'"\s]+)/)?.[1];
  }));
  assert.equal(versions.size, 1, 'Every page must request the same shell script revision');
  assert.ok([...versions][0], 'Pages must include a cache-busted shell script revision');
});

test('schedule notices stay factual and time-entry alerts retain dark-theme treatment', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  assert.match(shellSource, /notice\.classList\.remove\('is-late'\)/, 'The dashboard should clear stale late-warning styling');
  assert.doesNotMatch(shellSource, /You are late for/, 'The current clock must not declare an employee late');
  assert.match(styles, /html\[data-theme="dark"\] \.admin-dashboard #reviewAlertsSection/, 'The time-entry alert banner needs its own dark-theme surface');
  assert.match(styles, /html\[data-theme="dark"\] \.review-alert-card/, 'Time-entry alert cards need a distinct dark-theme surface');
  assert.match(styles, /html\[data-theme="dark"\] \.review-alert-icon \.ui-icon/, 'Alert-card icons must remain visible in dark mode');
});

test('a collapsed desktop rail does not hide mobile admin dropdowns', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  assert.match(styles, /@media \(max-width: 1180px\) \{[\s\S]*?\.shell-collapsed \.shell-nav-label \{ display: block; \}[\s\S]*?\.shell-collapsed \.shell-nav-group-toggle \{ display: flex; \}/, 'A saved desktop collapse preference must not hide mobile admin dropdown triggers');
});

test('dashboard analytics render activity columns and scaled project bars', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  assert.match(shellSource, /<rect class="activity-column/);
  assert.match(shellSource, /<path class="activity-gridline"/);
  assert.match(shellSource, /class="project-bar-chart"/, 'Project allocation should render as a chart container');
  assert.match(shellSource, /class="project-bar-fill" style="width:\$\{width\}%"/, 'Project values should scale each bar to the largest selected project');
  assert.match(styles, /\.admin-dashboard \.project-allocation-card \.project-allocation \{ display: grid; grid-template-columns: minmax\(0,1fr\);/, 'The allocation chart must span the full card width instead of inheriting a legacy two-column grid');
  assert.match(styles, /\.project-bar-track \{[\s\S]*?repeating-linear-gradient/, 'Project bars should show a shared grid scale');
  assert.ok(styles.includes(".hours-bar-chart .activity-gridline { stroke: var(--ace-border)"));
});

test('admin dashboard keeps its compact operations hierarchy across screen sizes', () => {
  const dashboard = readFileSync(new URL('../../frontend/admin-dashboard.html', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  assert.match(dashboard, /<section class="dashboard-command-center" id="adminDashboardHeader" aria-labelledby="operationsTitle">[\s\S]*?<time [^>]*id="currentDate"[^>]*aria-live="polite"/);
  assert.match(dashboard, /class="dashboard-overview"[^>]*aria-label="Current workspace status"/);
  assert.match(styles, /\.admin-dashboard \.dashboard-command-center \{[^}]*grid-template-columns: minmax\(180px,1fr\) auto/);
  assert.match(styles, /@media \(max-width: 720px\) \{\s*\.admin-dashboard \.dashboard-overview \.dashboard-header-stats \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 145px\), 1fr\)\);/);
});

test('employee dashboard presents weekly time, responsive actions, and a shared dark surface', () => {
  const dashboard = readFileSync(new URL('../../frontend/user-dashboard.html', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  assert.match(dashboard, /id="employeeWeekChart"/, 'Employees need a weekly time visual on their dashboard');
  assert.match(dashboard, /class="employee-quick-action-list"/, 'Employees need direct shortcuts for common actions');
  assert.match(shellSource, /const dailySeconds = Array\.from\(\{ length: 7 \}/, 'The weekly visual should derive all seven days from recorded time');
  assert.match(styles, /\.user-dashboard \{\s*--employee-card:/, 'Employee card colors should be centralized for theme consistency');
  assert.match(styles, /\.user-dashboard \.employee-status-panel \{[\s\S]*?analytics-mountain-banner-v1\.png/, 'The employee work-status surface should retain its scenic background treatment');
  assert.match(styles, /@media \(max-width: 760px\) \{[\s\S]*?\.user-dashboard \.employee-dashboard-hero-grid \{ grid-template-columns: 1fr;/, 'Mobile must use a dedicated single-column employee dashboard layout');
});

test('dark navigation is flat and action colors come from the shared button palette', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8').replace(/:where\(:not\(\.client-portal, \.client-portal \*\)\)(?=\s*\{)/g, ' ').replaceAll(':where(:not([data-ace-standard], [data-ace-standard] *))', ' ');
  assert.match(styles, /html\[data-theme="dark"\] :is\(\.app-sidebar,\.shell-brand,\.shell-account-wrap\) \{[\s\S]*?background-image: none!important;/, 'Dark sidebar surfaces must not use gradients');
  assert.match(styles, /html\[data-theme="dark"\] :is\(\.shell-link \.shell-icon,\.shell-nav-group-toggle \.shell-icon,[\s\S]*?filter: brightness\(0\) invert\(1\)!important;/, 'Dark sidebar navigation icons should be white');
  const buttons = readFileSync(new URL('../../frontend/css/components.css', import.meta.url), 'utf8');
  assert.match(buttons, /html\[data-theme="dark"\]\s*\{[^}]*--ace-action-primary:oklch\(0.922 0 0\)/, 'Dark action colors should use the approved shared palette');
});

test('marketing supports its scoped blue theme and sign-in retains readable system surfaces', () => {
  const styles = readFileSync(new URL('../../frontend/css/public.css', import.meta.url), 'utf8').replaceAll(':where(:not([data-ace-standard], [data-ace-standard] *))', ' ');
  const home = readFileSync(new URL('../../frontend/index.html', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../../frontend/login.html', import.meta.url), 'utf8');
  assert.match(home, /class="marketing-theme marketing-dark-only" data-theme="dark"/);
  assert.doesNotMatch(home, /id="marketingTheme"|Your team’s working day, connected|Illustrative data/);
  const boot = readFileSync(new URL('../../frontend/js/landing-boot.js', import.meta.url), 'utf8');
  assert.match(boot, /dataset.theme='dark'/);
  assert.doesNotMatch(boot, /localStorage.setItem/);
  assert.match(home, /css\/landing\.css/);
  const landing = readFileSync(new URL('../../frontend/css/landing.css', import.meta.url), 'utf8');
  assert.match(landing, /html\.marketing-theme\[data-theme="dark"\]/);
  assert.match(login, /class="public-system-theme"/);
  assert.match(styles, /:root\.public-light-theme \{[^}]*color-scheme: light;[^}]*--ace-text-primary: #213247;[^}]*background: #f5f8fc;/);
  assert.match(styles, /@media \(prefers-color-scheme: dark\) \{\s*:root\.public-system-theme \{[^}]*--ace-surface: #111111;[^}]*--ace-text-primary: #ededed;/);
  assert.match(styles, /\.public-login \.public-signin \{[^}]*background: var\(--signin-card\);/);
  assert.match(styles, /\.public-signin-brand \.public-brand > img \{[^}]*width: 32px;/);
});

test('action buttons retain visible icons after dynamic page content is added', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  const buttons = readFileSync(new URL('../../frontend/css/components.css', import.meta.url), 'utf8');
  assert.match(shellSource, /const addActionButtonIcon = button =>/, 'Button icon insertion should be reusable for later page content');
  assert.match(shellSource, /window\.aceActionButtonIconObserver = new MutationObserver/, 'Dynamically rendered action buttons should receive icons');
  assert.match(shellSource, /document\.querySelectorAll\(selector\)\.forEach\(addActionButtonIcon\)/, 'Existing action buttons should receive icons on first render');
  assert.match(shellSource, /button\.insertAdjacentHTML\('afterbegin', suppliedIconMarkup\(name\)\);/, 'Dynamically rendered action buttons should receive a real image icon');
  assert.doesNotMatch(shellSource, /(?:dataset\.aceButtonIcon\s*=|--ace-button-icon)/, 'Button icons must not depend on mask-only state');
  assert.match(buttons, /filter:var\(--action-image\)/, 'Shared action icons should inherit the semantic variant color');
  assert.match(buttons, /--ace-action-neutral-icon:brightness\(0\) invert\(\.98\)/, 'Dark neutral action icons should remain visible');
  assert.doesNotMatch(styles, /html\[data-theme="dark"\] :is\([^)]*\.btn-primary \.ui-icon[^)]*\) \{[\s\S]*?--ace-icon-strong-filter/, 'A more-specific dark-theme rule must not override primary button icon contrast');
  assert.doesNotMatch(styles, /\.btn\[data-ace-button-icon\][^{]*?(?:::before)?[^{]*\{[\s\S]*?(?:-webkit-)?mask:/, 'Action icons must not use a CSS mask replacement');
  assert.doesNotMatch(styles, /\.btn\[data-ace-button-icon\]\s*>\s*\.ui-icon\s*\{\s*display:\s*none/i, 'Button image icons must remain visible');
});

test('Every application page loads neutral theme tokens before component styles', () => {
  const root = new URL('../../frontend/', import.meta.url);
  for (const file of readdirSync(root).filter(name => name.endsWith('.html'))) {
    const html = readFileSync(new URL(file, root), 'utf8');
    if (!/href="\/?css\/app\.css/.test(html)) continue;
    const theme = html.indexOf('/css/foundation.css');
    assert.ok(theme >= 0 && theme < html.search(/href="\/?css\/app\.css/), file + ' must load the shared theme before component CSS');
  }
  for (const font of ['Geist-Sans-Variable.woff2', 'Geist-Mono-Variable.woff2']) {
    const bytes = readFileSync(new URL('assets/fonts/geist/' + font, root));
    assert.equal(bytes.subarray(0, 4).toString(), 'wOF2', font + ' must be a valid WOFF2 font');
  }
});


test('Theme palette aliases do not overwrite sidebar layout dimensions', () => {
  const styles = readFileSync(new URL('../../frontend/css/foundation.css', import.meta.url), 'utf8') + readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  const dimensions = [...styles.matchAll(/--ace-sidebar(?:-small)?:\s*([^;}]+)/g)];
  assert.ok(dimensions.length >= 2);
  for (const match of dimensions) assert.match(match[1].trim(), /^\d+(?:\.\d+)?(?:px|rem)$/, 'Sidebar dimensions must remain lengths, never color tokens');
});
