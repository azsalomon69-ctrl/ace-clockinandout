/* ACE Learning: sole onboarding coordinator. Legacy walkthrough UI has been retired. */
window.ACEOnboarding = (() => {
  let account, store, catalog = [], dialog, launcher, panel, initializing = false, identity = '', lastFocus, welcomeStep = 0, selection = [], goals = [], appearance = {}, starting = false;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\'': '&#39;'
  }[c]));
  const state = () => store?.state || {};
  const button = (text, action, variant = 'outline', attrs = '') => '<button class="btn btn-' + variant + '" type="button" data-learn="' + action + '" ' + attrs + '>' + text + '</button>';
  const save = patch => store.save(patch);
  function applyAppearance(value) {
    if (!Object.keys(value || {}).length) return;
    const old = JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
    localStorage.setItem('ace_appearance_preferences', JSON.stringify({
      ...old,
      ...value
    }));
    if (typeof applyStoredAppearance === 'function') applyStoredAppearance(); else {
      document.documentElement.dataset.theme = value.theme === 'system' ? matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light' : value.theme;
      document.documentElement.dataset.fontSize = value.fontSize || 'medium';
      document.body.classList.toggle('compact-mode', !!value.compact);
    }
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'ace_appearance_preferences',
      newValue: localStorage.getItem('ace_appearance_preferences')
    }));
  }
  function syncMessage() {
    return '<p class="learn-sync" role="status">' + (store.error ? 'Your changes are saved on this device but have not synced. ' + button('Retry sync', 'retry', 'ghost') : store.saving ? 'Saving to your account…' : 'Progress is saved to your account.') + '</p>';
  }
  function closeDialog() {
    if (dialog?.open) dialog.close();
    window.ACEWalkthrough?.stop();
    if (lastFocus?.isConnected) lastFocus.focus();
  }
  function shell(title, kicker, content, footer = '') {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'learn-dialog';
      dialog.setAttribute('aria-labelledby', 'learnTitle');
      dialog.addEventListener('click', handle);
      dialog.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        const controls = [ ...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]') ].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
        const first = controls[0], last = controls.at(-1);
        if (!first) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last || !dialog.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        }
      });
      dialog.addEventListener('cancel', () => {
        if (store && state().welcome === 'new') save({
          welcome: 'skipped',
          minimized: true
        });
      });
      dialog.addEventListener('close', () => {
        refreshChecklist();
        if (lastFocus?.isConnected) lastFocus.focus();
      });
      document.body.append(dialog);
    }
    dialog.innerHTML = '<header><div><p class="learn-kicker">' + esc(kicker) + '</p><h2 id="learnTitle">' + esc(title) + '</h2></div>' + button('×', 'close', 'ghost', 'aria-label="Close learning"') + '</header><div class="learn-content">' + content + '</div><footer>' + footer + '</footer>';
    if (!dialog.open) {
      const focused = document.activeElement;
      lastFocus = focused?.closest('.shell-topbar-account-menu') ? document.querySelector('.shell-topbar-user-button') : focused?.closest('.shell-account-menu') ? document.querySelector('.shell-account') : focused;
      dialog.showModal();
    }
    dialog.querySelector('[data-learn="close"]').focus();
  }
  function progress() {
    const ids = checklistIds(), done = ids.filter(id => state().checklist?.[id]).length;
    return {
      ids: ids,
      done: done
    };
  }
  function checklistIds() {
    const chosen = state().preferred?.length ? state().preferred : [ 'overview', 'preferences', catalog.find(t => ![ 'overview', 'preferences' ].includes(t.id))?.id ];
    return [ ...new Set([ 'overview', 'preferences', ...chosen ]) ].filter(id => catalog.some(t => t.id === id));
  }
  function refreshChecklist() {
    if (!store) return;
    if (!launcher) {
      launcher = document.createElement('button');
      launcher.className = 'btn btn-outline learn-launcher';
      launcher.type = 'button';
      launcher.addEventListener('click', () => {
        save({
          minimized: !state().minimized,
          dismissed: false
        });
        refreshChecklist();
      });
      document.body.append(launcher);
      panel = document.createElement('aside');
      panel.className = 'learn-checklist';
      panel.setAttribute('aria-label', 'Getting started');
      panel.addEventListener('click', handle);
      document.body.append(panel);
    }
    const {ids: ids, done: done} = progress();
    launcher.textContent = 'Getting started · ' + done + '/' + ids.length;
    launcher.hidden = !!state().dismissed;
    launcher.setAttribute('aria-expanded', String(!state().minimized));
    panel.hidden = !!state().minimized || !!state().dismissed || !!dialog?.open || window.ACEWalkthrough?.active;
    panel.innerHTML = '<header><h2>Getting started</h2>' + button('−', 'minimize', 'ghost', 'aria-label="Minimize getting started"') + '</header><p>' + done + ' of ' + ids.length + ' learning tasks complete</p><progress value="' + done + '" max="' + ids.length + '" aria-label="Getting started progress"></progress><ul>' + ids.map(id => {
      const t = catalog.find(t => t.id === id), completed = !!state().checklist?.[id];
      return '<li>' + button((completed ? '✓ ' : '○ ') + esc(t.title), 'start:' + id, 'ghost', 'class="learn-task"') + '</li>';
    }).join('') + '</ul><footer>' + button('All guides', 'center', 'ghost') + button('Dismiss', 'dismiss', 'ghost') + '</footer>' + syncMessage();
  }
  function recommended() {
    return catalog.filter(t => goals.includes(t.id) || t.id === 'preferences').map(t => t.id);
  }
  function welcome(step = 0) {
    welcomeStep = step;
    if (step === 0) {
      shell('Welcome aboard' + (account.FullName ? ', ' + account.FullName.split(' ')[0] : '') + '.', 'Welcome to ACE', '<p>Plan your day, record your work and find the hours that matter. Let’s set up a view that works for you.</p><p class="learn-muted">A few choices, then one short guide. Everything is optional.</p><progress value="1" max="4" aria-label="Setup step 1 of 4"></progress>', button('Skip for now', 'skip-welcome', 'ghost') + button('Make it yours', 'welcome:1', 'primary'));
      return;
    }
    if (step === 1) {
      const current = state().appearance;
      appearance = Object.keys(appearance).length ? appearance : Object.keys(current || {}).length ? current : JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
      shell('Make ACE comfortable.', 'Setup · 2 of 4', appearanceForm() + '<progress value="2" max="4" aria-label="Setup step 2 of 4"></progress>', button('Back', 'welcome:0') + button('Continue', 'appearance-next', 'primary'));
      bindAppearance();
      return;
    }
    if (step === 2) {
      shell('What would you like to do first?', 'Setup · 3 of 4', '<p>Choose what matters to you. You can pick more than one, or continue without choosing.</p><div class="learn-choices">' + catalog.filter(t => t.id !== 'preferences').map(t => '<label><input type="checkbox" name="learn-goal" value="' + t.id + '" ' + (goals.includes(t.id) ? 'checked' : '') + '><span><strong>' + esc(t.title) + '</strong><small>' + esc(t.outcome) + '</small></span></label>').join('') + '</div><progress value="3" max="4" aria-label="Setup step 3 of 4"></progress>', button('Back', 'welcome:1') + button('Choose guides', 'goals-next', 'primary'));
      return;
    }
    selection = state().preferred?.length ? [ ...state().preferred ] : recommended();
    if (!selection.length) selection = [ 'overview' ];
    shell('Your next useful step.', 'Setup · 4 of 4', '<p>Pick the short guides you want in your checklist. You can learn one now and return to the rest later.</p>' + button('Select all', 'select-all', 'ghost') + tutorialChoices(selection) + '<progress value="4" max="4" aria-label="Setup step 4 of 4"></progress>', button('Back', 'welcome:2') + button('Start learning', 'finish-welcome', 'primary') + button('Use ACE now', 'finish-later', 'ghost'));
  }
  function appearanceForm() {
    const a = {
      theme: 'system',
      fontSize: 'medium',
      compact: false,
      ...appearance
    };
    return '<div class="learn-theme-choices">' + [ 'light', 'dark', 'system' ].map(t => '<label class="learn-theme-preview is-' + t + '"><input type="radio" name="learn-theme" value="' + t + '" ' + (a.theme === t ? 'checked' : '') + '><span><i aria-hidden="true"></i>' + {
      light: 'Light',
      dark: 'Dark',
      system: 'Follow system'
    }[t] + '</span></label>').join('') + '</div><label class="learn-field">Text size<select id="learnFontSize" class="form-select">' + [ 'small', 'medium', 'large' ].map(t => '<option ' + (a.fontSize === t ? 'selected' : '') + ' value="' + t + '">' + t[0].toUpperCase() + t.slice(1) + '</option>').join('') + '</select></label><label class="learn-density"><input type="checkbox" id="learnCompact" ' + (a.compact ? 'checked' : '') + '> Compact spacing</label><p class="learn-muted">These are your actual ACE display settings. Changes apply and save immediately.</p>';
  }
  function bindAppearance() {
    const change = () => {
      appearance = {
        theme: dialog.querySelector('[name="learn-theme"]:checked').value,
        fontSize: dialog.querySelector('#learnFontSize').value,
        compact: dialog.querySelector('#learnCompact').checked
      };
      applyAppearance(appearance);
      save({
        appearance: appearance
      });
    };
    dialog.querySelectorAll('input,select').forEach(e => e.addEventListener('change', change));
  }
  function tutorialChoices(selected) {
    return '<div class="learn-choices">' + catalog.map(t => '<label><input type="checkbox" name="learn-guide" value="' + t.id + '" ' + (selected.includes(t.id) ? 'checked' : '') + '><span><strong>' + esc(t.title) + '</strong><small>' + esc(t.outcome) + ' · About ' + t.minutes + ' min</small></span></label>').join('') + '</div>';
  }
  function openLearning() {
    const focused = document.activeElement;
    const returnTo = focused?.closest('.shell-topbar-account-menu') ? document.querySelector('.shell-topbar-user-button') : focused?.closest('.shell-account-menu') ? document.querySelector('.shell-account') : focused;
    if (!store) {
      initialize(true);
      return;
    }
    window.ACEWalkthrough.stop();
    document.querySelectorAll('.shell-account-menu,.shell-topbar-account-menu').forEach(e => e.hidden = true);
    document.querySelectorAll('[aria-controls="shellAccountMenu"],[aria-controls="shellTopbarAccountMenu"]').forEach(e => e.setAttribute('aria-expanded', 'false'));
    const {ids: ids, done: done} = progress();
    shell('Learn at your pace.', 'Learning Center', '<p>Short guides for your ' + {
      ADMIN: 'administrator',
      USER: 'employee',
      CLIENT: 'client'
    }[account.Role] + ' workspace. ' + done + ' of ' + ids.length + ' checklist tasks complete.</p><div class="learn-center-actions">' + button('Personalize ACE', 'preferences') + button('Welcome & setup', 'welcome:0') + button('Show checklist', 'show-checklist') + '</div>' + [ ...new Set(catalog.map(t => t.category)) ].map(category => '<section><h3>' + esc(category) + '</h3><div class="learn-library">' + catalog.filter(t => t.category === category).map(t => {
      const p = state().tutorials?.[t.id];
      return '<article><div><h4>' + esc(t.title) + '</h4><p>' + esc(t.outcome) + '</p><small>' + (p?.status === 'completed' ? '✓ Completed' : p?.status === 'in_progress' ? 'In progress' : 'About ' + t.minutes + ' minute') + '</small></div>' + button(p?.status === 'completed' ? 'Replay' : p?.status === 'in_progress' ? 'Resume' : 'Start', 'start:' + t.id, p?.status === 'in_progress' ? 'primary' : 'outline') + '</article>';
    }).join('') + '</div></section>').join('') + syncMessage(), button('Close', 'close'));
    if (returnTo?.isConnected) lastFocus = returnTo;
    refreshChecklist();
  }
  function preferences() {
    appearance = {
      ...JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}'),
      ...state().appearance
    };
    shell('Your workspace, your way.', 'Appearance', appearanceForm() + syncMessage(), button('Save preferences', 'save-preferences', 'primary'));
    bindAppearance();
  }
  function currentPage() {
    return location.pathname.split('/').filter(Boolean).pop()?.replace(/\.html$/, '') || '';
  }
  async function start(id) {
    if (starting) return;
    const t = catalog.find(t => t.id === id);
    if (!t) return;
    if (id === 'preferences') {
      preferences();
      return;
    }
    starting = true;
    closeDialog();
    const p = state().tutorials?.[id], index = p?.status === 'in_progress' ? Math.min(p.step, t.steps.length - 1) : 0;
    const saved = save({
      tutorials: {
        [id]: {
          status: 'in_progress',
          step: index
        }
      }
    });
    if (currentPage() !== t.page.replace('.html', '')) {
      await Promise.race([ saved, new Promise(resolve => setTimeout(resolve, 1200)) ]);
      location.assign('/' + t.page + '?learn=' + encodeURIComponent(id));
      return;
    }
    starting = false;
    panel.hidden = true;
    window.ACEWalkthrough.start(t, index, {
      progress: step => save({
        tutorials: {
          [id]: {
            status: 'in_progress',
            step: step
          }
        }
      }),
      pause() {
        refreshChecklist();
      },
      skip() {
        save({
          tutorials: {
            [id]: {
              status: 'skipped',
              step: index
            }
          }
        });
        refreshChecklist();
      },
      complete() {
        save({
          tutorials: {
            [id]: {
              status: 'completed',
              step: t.steps.length
            }
          },
          checklist: {
            [id]: true
          }
        });
        shell('One more thing you know.', 'Guide complete', '<p>You’ve explored ' + esc(t.title.toLowerCase()) + '. Your checklist has been updated.</p>' + syncMessage(), button('Back to guides', 'center') + button('Continue working', 'close', 'primary'));
        refreshChecklist();
      }
    });
  }
  async function handle(event) {
    const action = event.target.closest('[data-learn]')?.dataset.learn;
    if (!action) return;
    if (action === 'close') {
      if (store && state().welcome === 'new') save({
        welcome: 'skipped',
        minimized: true
      });
      closeDialog();
      refreshChecklist();
      return;
    }
    if (action === 'center') {
      openLearning();
      return;
    }
    if (action === 'retry') {
      await store.retry();
      openLearning();
      return;
    }
    if (action === 'preferences') {
      preferences();
      return;
    }
    if (action.startsWith('welcome:')) {
      welcome(+action.split(':')[1]);
      return;
    }
    if (action === 'skip-welcome') {
      save({
        welcome: 'skipped',
        minimized: true
      });
      closeDialog();
      refreshChecklist();
      return;
    }
    if (action === 'appearance-next') {
      if (!Object.keys(appearance).length) appearance = {
        theme: 'system',
        fontSize: 'medium',
        compact: false
      };
      applyAppearance(appearance);
      save({
        appearance: appearance,
        checklist: {
          preferences: true
        },
        tutorials: {
          preferences: {
            status: 'completed',
            step: 0
          }
        }
      });
      welcome(2);
      return;
    }
    if (action === 'save-preferences') {
      save({
        appearance: appearance,
        checklist: {
          preferences: true
        },
        tutorials: {
          preferences: {
            status: 'completed',
            step: 0
          }
        }
      });
      openLearning();
      return;
    }
    if (action === 'goals-next') {
      goals = [ ...dialog.querySelectorAll('[name="learn-goal"]:checked') ].map(e => e.value);
      save({
        goals: goals
      });
      welcome(3);
      return;
    }
    if (action === 'select-all') {
      dialog.querySelectorAll('[name="learn-guide"]').forEach(e => e.checked = true);
      return;
    }
    if (action === 'finish-welcome' || action === 'finish-later') {
      selection = [ ...dialog.querySelectorAll('[name="learn-guide"]:checked') ].map(e => e.value);
      save({
        welcome: 'complete',
        preferred: selection,
        minimized: action === 'finish-welcome',
        dismissed: false
      });
      closeDialog();
      refreshChecklist();
      if (action === 'finish-welcome' && selection.length) start(selection.find(id => id !== 'preferences') || selection[0]);
      return;
    }
    if (action.startsWith('start:')) {
      start(action.split(':')[1]);
      return;
    }
    if (action === 'minimize' || action === 'dismiss') {
      save(action === 'dismiss' ? {
        dismissed: true,
        minimized: true
      } : {
        minimized: true
      });
      refreshChecklist();
      return;
    }
    if (action === 'show-checklist') {
      save({
        dismissed: false,
        minimized: false
      });
      closeDialog();
      refreshChecklist();
    }
  }
  function contextualHelp() {
    if (document.querySelector('.learn-context-trigger')) return;
    const target = document.querySelector(account.Role === 'ADMIN' ? '.dashboard-header-stats .stat-card:last-child .stat-info' : account.Role === 'USER' ? '#employeeWeekSummary' : '#clientFilterNotice');
    if (!target) return;
    document.getElementById('learnContextTip')?.remove();
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'btn btn-ghost learn-context-trigger';
    trigger.textContent = 'ⓘ';
    trigger.setAttribute('aria-label', account.Role === 'CLIENT' ? 'About attendance time zones' : 'About completed hours');
    const tip = document.createElement('div');
    tip.className = 'learn-context-tip';
    tip.popover = 'auto';
    tip.id = 'learnContextTip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = account.Role === 'CLIENT' ? 'Date filters use Philippine time. Display time changes how timestamps appear, not the records included.' : 'Completed time includes finished shifts. A shift that is still running is included after clock-out.';
    trigger.setAttribute('popovertarget', tip.id);
    trigger.setAttribute('aria-describedby', tip.id);
    trigger.addEventListener('click', () => {
      requestAnimationFrame(() => {
        const r = trigger.getBoundingClientRect();
        tip.style.left = Math.max(12, Math.min(innerWidth - tip.offsetWidth - 12, r.left)) + 'px';
        tip.style.top = Math.max(12, Math.min(innerHeight - tip.offsetHeight - 12, r.bottom + 8)) + 'px';
      });
    });
    target.append(trigger);
    document.body.append(tip);
  }
  async function initialize(open = false) {
    const user = window.AppState?.currentUser;
    if (!user || user.Status !== 'ACTIVE' || ![ 'ADMIN', 'USER', 'CLIENT' ].includes(user.Role)) return;
    const requestedSetup = new URLSearchParams(location.search).get('setup') === 'welcome';
    const key = user.UserId + ':' + user.Role;
    if (identity === key && store) {
      contextualHelp();
      if (open) openLearning();
      return;
    }
    if (initializing) return;
    initializing = true;
    try {
      window.ACEWalkthrough?.stop();
      if (identity && identity !== key) {
        dialog?.close();
        dialog?.remove();
        dialog = null;
        panel?.remove();
        panel = null;
        launcher?.remove();
        launcher = null;
        store = null;
        identity = '';
        document.querySelectorAll('.learn-context-trigger,.learn-context-tip').forEach(e => e.remove());
      }
      account = user;
      const candidate = window.ACELearningStore.create(user, () => {
        if (store) {
          refreshChecklist();
          if (dialog?.open) {
            const note = dialog.querySelector('.learn-sync');
            if (note) note.outerHTML = syncMessage();
          }
        }
      });
      await candidate.load();
      if (window.AppState.currentUser.UserId !== user.UserId || window.AppState.currentUser.Role !== user.Role) return;
      store = candidate;
      identity = key;
      catalog = window.ACELearningCatalog.forAccount(user.Role, store.permissions);
      goals = state().goals || [];
      contextualHelp();
      applyAppearance(state().appearance);
      refreshChecklist();
      const id = new URLSearchParams(location.search).get('learn');
      if (requestedSetup) {
        const url = new URL(location.href);url.searchParams.delete('setup');history.replaceState(null,'',url);welcome(0);
      } else if (id && catalog.some(t => t.id === id)) {
        const url = new URL(location.href);
        url.searchParams.delete('learn');
        history.replaceState(null, '', url);
        start(id);
      } else if (open) openLearning(); else if (state().welcome === 'new' && !document.querySelector('dialog[open],.modal.show,.modal.active')) welcome(0);
    } catch {
      if (open || requestedSetup) {
        shell('Learning is temporarily unavailable.', 'Learning Center', '<p>Your work is available as usual. Please try opening the Learning Center again when the connection returns.</p>', button('Close', 'close'));
      }
    } finally {
      initializing = false;
    }
  }
  window.addEventListener('ace:app-ready', () => initialize());
  window.addEventListener('ace:route-ready', () => initialize());
  window.addEventListener('online', () => store?.retry());
  window.addEventListener('ace:appearance-saved', () => {
    if (!store) return;
    const a = JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
    save({
      appearance: a,
      tutorials: {preferences: {status: 'completed', step: 0}},
      checklist: {
        preferences: true
      }
    });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initialize()); else setTimeout(() => initialize(), 0);
  return {
    initialize: initialize,
    openLearning: openLearning
  };
})();
