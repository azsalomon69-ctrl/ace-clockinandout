// Akio <3: Project source maintained by Akio Zaki Salomon.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const configSource = readFileSync(new URL('../../frontend/js/onboarding-config.js', import.meta.url), 'utf8');
const engineSource = readFileSync(new URL('../../frontend/js/onboarding.js', import.meta.url), 'utf8');
const shellSource = readFileSync(new URL('../../frontend/js/script.js', import.meta.url), 'utf8');

function engineHarness() {
  const listeners = {};
  const window = { addEventListener(name, listener) { listeners[name] = listener; } };
  vm.runInNewContext(engineSource, { window, console, localStorage: {}, location: {} });
  return window.ACETutorial;
}

test('every tutorial step has editable required content and a valid selector', () => {
  const context = { window: {} };
  vm.runInNewContext(configSource, context);
  for (const [role, tutorial] of Object.entries(context.window.ACETutorialConfig)) {
    assert.ok(['USER', 'ADMIN'].includes(role));
    assert.ok(Number.isInteger(tutorial.version) && tutorial.version >= 1);
    assert.ok(Array.isArray(tutorial.steps) && tutorial.steps.length > 0);
    for (const step of tutorial.steps) {
      assert.match(step.page, /^[a-z0-9-]+\.html$/);
      assert.equal(typeof step.title, 'string'); assert.ok(step.title.trim());
      assert.equal(typeof step.body, 'string'); assert.ok(step.body.trim());
      assert.equal(typeof step.target, 'string'); assert.ok(step.target.trim());
      if (step.navigation) {
        assert.equal(typeof step.navigation.group, 'string'); assert.ok(step.navigation.group.trim());
        assert.equal(typeof step.navigation.label, 'string'); assert.ok(step.navigation.label.trim());
      }
      // Keep editable targets to one stable ID or class. Both are valid CSS
      // selectors without requiring a browser DOM in this unit test.
      assert.match(step.target, /^(?:#[A-Za-z][A-Za-z0-9_-]*|\.[A-Za-z][A-Za-z0-9_-]*)$/, `${role}: ${step.target}`);
    }
  }
});

test('administrator tutorial covers every primary administration workflow', () => {
  const context = { window: {} };
  vm.runInNewContext(configSource, context);
  const steps = context.window.ACETutorialConfig.ADMIN.steps;
  const pages = new Set(steps.map(step => step.page));
  for (const page of [
    'admin-dashboard.html', 'users.html',
    'departments.html', 'projects.html', 'schedule-flex.html', 'admin-time-entries.html',
    'reports.html', 'individual-reports.html',
    'audit-logs.html', 'settings.html'
  ]) assert.ok(pages.has(page), `Admin tutorial should cover ${page}`);
  assert.ok(steps.some(step => step.page === 'users.html' && /invitation/i.test(step.title)), 'Admin tutorial should explain invitation management from Users');
  assert.ok(steps.some(step => step.page === 'admin-time-entries.html' && /deleted/i.test(step.title)), 'Admin tutorial should explain deleted-entry recovery from Time entries');
  assert.ok(steps.length >= 18, 'Admin tutorial should be detailed enough to explain its distinct tools');
});

test('every administrator tutorial target exists on its configured page', () => {
  const context = { window: {} };
  vm.runInNewContext(configSource, context);
  const dynamicTargets = new Map([
    ['#tutorialUserActions', 'admin-user-actions-toggle'],
    ['#adminSectionTabs', 'adminSectionTabs'],
    ['#activeEntriesPanel', 'activeEntriesPanel'],
    ['#tutorialEntryActions', 'admin-entry-actions-toggle'],
    ['#tutorialAuditEvent', 'admin-audit-details-open'],
    ['#deletedTimeEntriesButton', "deletedTimeEntriesButton"]
  ]);
  for (const step of context.window.ACETutorialConfig.ADMIN.steps) {
    assert.match(step.target, /^#[A-Za-z][A-Za-z0-9_-]*$/, 'Admin steps should use durable ID targets');
    const markup = readFileSync(new URL(`../../frontend/${step.page}`, import.meta.url), 'utf8');
    const dynamicTarget = dynamicTargets.get(step.target);
    assert.ok(markup.includes(`id="${step.target.slice(1)}"`) || (dynamicTarget && readFileSync(new URL('../../frontend/js/admin-sections.js', import.meta.url), 'utf8').includes(dynamicTarget)), `${step.target} should exist in ${step.page}`);
  }
});

test('every employee tutorial target exists on its configured page', () => {
  const context = { window: {} };
  vm.runInNewContext(configSource, context);
  for (const step of context.window.ACETutorialConfig.USER.steps) {
    assert.match(step.target, /^[#.][A-Za-z][A-Za-z0-9_-]*$/, 'Employee steps should use durable selectors');
    const markup = readFileSync(new URL(`../../frontend/${step.page}`, import.meta.url), 'utf8');
    const dynamic = ['#employeeScheduleNotice'].includes(step.target);
    assert.ok(markup.includes(`id="${step.target.slice(1)}"`) || (dynamic && shellSource.includes(step.target.slice(1))), `${step.target} should exist in ${step.page} or its dynamic renderer`);
  }
});

test('tutorial launch rules welcome, resume, or stay quiet as appropriate', () => {
  const tutorial = engineHarness();
  const config = { version: 1, steps: [{}] };
  const user = { Status: 'ACTIVE' };
  assert.equal(tutorial.launchMode(user, config, { status: 'NOT_STARTED' }), 'WELCOME');
  assert.equal(tutorial.launchMode(user, config, { status: 'IN_PROGRESS' }), 'RESUME');
  assert.equal(tutorial.launchMode(user, config, { status: 'COMPLETED' }), 'NONE');
  assert.equal(tutorial.launchMode(user, config, { status: 'SKIPPED' }), 'NONE');
  assert.equal(tutorial.launchMode({ Status: 'PENDING' }, config, { status: 'NOT_STARTED' }), 'NONE');
  assert.equal(tutorial.launchMode({ Status: 'DENIED' }, config, { status: 'IN_PROGRESS' }), 'NONE');
});

test('tutorial updates preserve a prior skip or completion choice', () => {
  assert.match(engineSource, /\['SKIPPED', 'COMPLETED'\]\.includes\(state\.status\)/, 'A tutorial update must respect an existing skip or completion choice');
  assert.match(engineSource, /await queuePersist\(\{ status: state\.status, step: state\.step \}\)/, 'A skipped or completed tutorial should be silently updated to the current version');
  assert.match(engineSource, /let persistenceQueue = Promise\.resolve\(\)/, 'Tutorial saves should be serialized without blocking guide controls');
  assert.match(engineSource, /async function go\(stepIndex\)/, 'Tutorial controls should route through a single step-advance function');
});

test('tutorial automatically navigates between pages without losing progress', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  assert.match(engineSource, /async function navigateToStep\(stepIndex, step\)/, 'Tutorial should own cross-page navigation while it is active');
  assert.match(engineSource, /if \(!step\.navigation\) return new URL\(step\.page, window\.location\.href\)\.href;/, 'Cross-page lessons without a sidebar label must still return to their configured page');
  assert.match(engineSource, /await queuePersist\(\{ status: 'IN_PROGRESS', step: stepIndex \}\);\s*window\.location\.assign\(destination\)/, 'Tutorial must save the destination step before loading its page');
  assert.match(engineSource, /if \(await navigateToStep\(stepIndex, step\)\) return;/, 'A resumed tutorial should return directly to its current page');
  assert.match(engineSource, /showNavigationStep/, 'Manual sidebar guidance should remain available as a fallback');
  assert.match(engineSource, /ace:route-ready/, 'Tutorial should resume after shell navigation');
  assert.match(engineSource, /shell-mobile-open/, 'Tutorial should detect a closed mobile sidebar');
  assert.match(engineSource, /shell-collapsed/, 'Tutorial should detect a collapsed desktop sidebar');
  assert.match(engineSource, /aria-label="Expand sidebar"/, 'Tutorial should recognize an icon-only desktop sidebar from its expand control');
  assert.match(engineSource, /prepareNavigationTarget/, 'Tutorial should prepare and visibly point to the destination instead of leaving navigation abstract');
  assert.match(engineSource, /\.shell-collapse/, 'Tutorial should highlight the collapsed sidebar control before a destination link');
  assert.match(engineSource, /document\.querySelector\('\.shell-collapse'\)\?\.click\(\)/, 'Tutorial should reveal a collapsed desktop sidebar before pointing to a destination');
  assert.match(engineSource, /document\.querySelector\('\.shell-mobile-toggle'\)\?\.click\(\)/, 'Tutorial should reveal the mobile sidebar before pointing to a destination');
  assert.match(engineSource, /groupToggle\.click\(\)/, 'Tutorial should reveal a closed navigation group before pointing to a destination');
  assert.match(engineSource, /MutationObserver/, 'Tutorial should refresh only after the shell has actually changed its sidebar state');
  assert.match(engineSource, /ace:sidebar-state-change/, 'Tutorial should react to every state update emitted by the real sidebar controls');
  assert.match(engineSource, /shell-account-menu \[role="menuitem"\]/, 'Tutorial should adapt after the account menu is opened');
  assert.match(engineSource, /step\.navigation\?\.group === 'Account'/, 'Tutorial should detect account-menu destinations before choosing a target');
  assert.match(engineSource, /accountButton\.click\(\)/, 'Tutorial should open the account menu before highlighting Profile & settings');
  assert.match(engineSource, /target === accountToggle/, 'Tutorial should update its highlight after the account menu opens');
  assert.match(engineSource, /return showNavigationStep\(stepIndex, roleConfig\.steps\[stepIndex\]\)/, 'Mobile navigation should reopen the guide and highlight the requested destination after opening the sidebar');
  assert.match(engineSource, /mobileSidebarOpen/, 'Mobile navigation should remove the open-sidebar action after the drawer is visible');
  assert.match(engineSource, /Math\.min\(235, availableHeight - afterScroll\.height - 12\)/, 'Mobile target positioning should avoid unnecessary scrolling');
  assert.match(engineSource, /ace-tutorial-mobile-top-card/, 'Mobile account guidance should keep bottom account controls visible above the tutorial card');
  assert.match(engineSource, /card\.dataset\.placement = 'below'/, 'Mobile bottom-sheet guidance should point upward at its target');
  assert.match(engineSource, /card\.dataset\.placement = 'above'/, 'Mobile top-card guidance should point downward at its target');
  assert.match(styles, /\.ace-tutorial-card\.ace-tutorial-mobile-top-card/, 'Mobile account tutorial cards should render at the top of the screen');
  assert.match(styles, /\.ace-tutorial-card\[data-placement="below"\]::after/, 'Mobile tutorial cards should display a directional pointer arrow');
  assert.match(engineSource, /target\.matches\('\.shell-collapse'\)/, 'Sidebar-edge control should receive dedicated pointer placement');
  assert.match(engineSource, /card\.dataset\.placement = 'right'/, 'Sidebar-edge tutorial card should point left at the real control');
  assert.match(engineSource, /const overlapsTarget = position =>/, 'Tutorial placement should detect when a coachmark would cover its target');
  assert.match(engineSource, /Clamp each candidate first and rank it by whether it overlaps the/, 'Edge targets should use collision-aware placement instead of a top-clamped fallback');
  assert.match(engineSource, /overlapDifference/, 'Tutorial placement should prefer an unobstructed target over the first nominal placement');
  assert.match(styles, /\.ace-tutorial-target\.shell-collapse/, 'Tutorial should keep the actual sidebar expand control visible while highlighting it');
  assert.match(styles, /\.ace-tutorial-target\.shell-collapse \{ position: fixed !important;/, 'Highlighting must preserve the real edge control position');
  assert.match(engineSource, /shell-nav-group-items/, 'Tutorial should detect a closed sidebar group');
  assert.match(engineSource, /navigationTarget/, 'Tutorial should identify the exact sidebar control to use');
  assert.match(engineSource, /ace-tutorial-navigation-overlay/, 'Tutorial navigation overlay should allow sidebar interaction');
  assert.match(styles, /\.ace-tutorial-overlay \{[^}]*pointer-events: none;/, 'Tutorial overlay should never trap the rest of the workspace');
  assert.match(styles, /\.ace-tutorial-card \{ pointer-events: auto; \}/, 'Tutorial controls must remain usable while the workspace stays clickable');
  assert.match(engineSource, /target instanceof HTMLAnchorElement && target\.href/, 'Tutorial navigation links must be recognized before the page unloads');
  assert.match(engineSource, /await queuePersist\(\{ status: 'IN_PROGRESS', step: stepIndex \}\);\s*window\.location\.assign\(target\.href\)/, 'Tutorial must persist the current navigation step before following a page link');
  assert.doesNotMatch(engineSource, /\$\{isMobile\(\) \? 'Open sidebar' : 'Use sidebar'\}/, 'Desktop navigation should not show a redundant Use sidebar button');
  assert.match(engineSource, /if \(isMobile\(\) && !document\.body\.classList\.contains\('shell-mobile-open'\)\)/, 'Tutorial should reveal the mobile sidebar before teaching a destination');
  assert.match(engineSource, /const needsReveal = mobile \|\| !isVisible/, 'Every phone step should scroll its taught control into the clear area above the guide');
  assert.match(engineSource, /hideMobileGuide/, 'Phone users should be able to hide the guide without abandoning the tutorial');
  assert.match(styles, /\.ace-tutorial-mobile-hide \{ display: block; \}/, 'The hide-guide control should be available on phones only');
});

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

test('employee time-entry navigation matches the visible sidebar label', () => {
    const context = { window: {} };
    vm.runInNewContext(configSource, context);
    const timeEntries = context.window.ACETutorialConfig.USER.steps.find(step => step.page === 'time-entries.html');
    assert.equal(timeEntries.navigation.label, 'My time entries');
    assert.equal(timeEntries.navigation.group, 'Work');
    assert.match(shellSource, /aria-label="\$\{groupLabel\}" data-group-label="\$\{groupLabel\}"/, 'Every employee sidebar group must expose its label so tutorial navigation can target the requested destination');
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
  const buttons = readFileSync(new URL('../../frontend/css/buttons.css', import.meta.url), 'utf8');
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
  const buttons = readFileSync(new URL('../../frontend/css/buttons.css', import.meta.url), 'utf8');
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

test('restarting a tutorial teaches users how to return to the dashboard first', () => {
  const context = { window: {} };
  vm.runInNewContext(configSource, context);
  for (const tutorial of Object.values(context.window.ACETutorialConfig)) {
    const firstStep = tutorial.steps[0];
    assert.equal(firstStep.navigation.label, 'Dashboard');
    assert.equal(firstStep.navigation.group, 'Workspace');
  }
});


test('Every application page loads neutral theme tokens before component styles', () => {
  const root = new URL('../../frontend/', import.meta.url);
  for (const file of readdirSync(root).filter(name => name.endsWith('.html'))) {
    const html = readFileSync(new URL(file, root), 'utf8');
    if (!/href="\/?css\/app\.css/.test(html)) continue;
    const theme = html.indexOf('/css/theme.css');
    assert.ok(theme >= 0 && theme < html.search(/href="\/?css\/app\.css/), file + ' must load the shared theme before component CSS');
  }
  for (const font of ['Geist-Sans-Variable.woff2', 'Geist-Mono-Variable.woff2']) {
    const bytes = readFileSync(new URL('assets/fonts/geist/' + font, root));
    assert.equal(bytes.subarray(0, 4).toString(), 'wOF2', font + ' must be a valid WOFF2 font');
  }
});


test('Theme palette aliases do not overwrite sidebar layout dimensions', () => {
  const styles = readFileSync(new URL('../../frontend/css/app.css', import.meta.url), 'utf8');
  const dimensions = [...styles.matchAll(/--ace-sidebar(?:-small)?:\s*([^;}]+)/g)];
  assert.ok(dimensions.length >= 2);
  for (const match of dimensions) assert.match(match[1].trim(), /^\d+(?:\.\d+)?(?:px|rem)$/, 'Sidebar dimensions must remain lengths, never color tokens');
});
