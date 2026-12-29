/* Client interaction helpers: presentation only; existing handlers own requests and access. */
(() => {
    const $ = id => document.getElementById(id);
    const form = $('clientFilters');
    if (!form) return;
    const media = matchMedia('(max-width: 600px)');
    const icon = name => `<img src="assets/icons/${name}.svg" width="16" height="16" alt="">`;

    // Keep dates and projects visible. Secondary filters can fold away on a phone.
    const secondary = ['clientEmployee', 'clientAttendanceStatus', 'clientSort'].map(id => $(id)?.closest('label')).filter(Boolean);
    const toggle = document.createElement('button');
    toggle.type = 'button'; toggle.className = 'client-more-filters';
    toggle.setAttribute('aria-expanded', 'false');
    secondary.forEach((label, index) => { label.classList.add('client-secondary-filter'); label.id ||= `clientSecondaryFilter${index}`; });
    toggle.setAttribute('aria-controls', secondary.map(label => label.id).join(' '));
    form.insertBefore(toggle, form.querySelector('.client-filter-actions'));
    let expanded = false;
    function updateSecondary() {
        const count = Number(Boolean($('clientEmployee')?.value)) + Number(Boolean($('clientAttendanceStatus')?.value)) + Number(!['latest', 'name_asc'].includes($('clientSort')?.value));
        form.dataset.secondaryOpen = String(expanded || !media.matches);
        toggle.hidden = document.body.dataset.clientView === 'employees';
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.innerHTML = icon('settings') + `<span>${expanded ? 'Fewer filters' : 'More filters'}${count ? ` (${count} active)` : ''}</span>`;
        secondary.forEach(label => { label.inert = media.matches && !expanded; });
    }
    toggle.addEventListener('click', () => { expanded = !expanded; updateSecondary(); });
    media.addEventListener('change', () => { if (secondary.some(label => label.contains(document.activeElement)) && media.matches && !expanded) toggle.focus(); updateSecondary(); });
    form.addEventListener('change', updateSecondary);
    updateSecondary();

    // Search only the projects already granted to this account; never fetch extra data.
    const picker = $('clientProjectPicker'), choices = $('clientProjectChoices');
    const searchLabel = document.createElement('label'); searchLabel.className = 'client-project-search';
    searchLabel.innerHTML = '<span>Find a project</span><input type="search" class="form-input" placeholder="Search projects" aria-label="Search your projects" autocomplete="off">';
    const search = searchLabel.querySelector('input');
    picker.querySelector('.client-project-options').prepend(searchLabel);
    const noMatches = document.createElement('p'); noMatches.className = 'client-project-search-empty'; noMatches.hidden = true; noMatches.setAttribute('role', 'status'); noMatches.textContent = 'No matching projects. Try another name.';
    choices.after(noMatches);
    const filterProjects = () => {
        const term = search.value.trim().toLocaleLowerCase(); let matches = 0;
        choices.querySelectorAll('label').forEach(label => { label.hidden = !label.textContent.toLocaleLowerCase().includes(term); if (!label.hidden) matches++; });
        noMatches.hidden = !term || matches > 0;
    };
    search.addEventListener('input', filterProjects);
    new MutationObserver(filterProjects).observe(choices, { childList: true });
    // Avoid native summary type-ahead swallowing a space while typing in search.
    picker.addEventListener('toggle', () => { $('clientProjectLabel').setAttribute('aria-expanded', String(picker.open)); if (!picker.open) { search.value = ''; filterProjects(); } });

    // Recognition over recall: date shortcuts stage the existing controls, then Apply.
    const period = $('clientPeriod');
    const presets = document.createElement('div'); presets.className = 'client-date-presets'; presets.setAttribute('role', 'group'); presets.setAttribute('aria-label', 'Quick date ranges');
    presets.dataset.history = '';
    for (const [value, label] of [['today', 'Today'], ['week', 'This week'], ['month', 'This month']]) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.dataset.period = value;
        button.addEventListener('click', () => { period.value = value; period._aceSelectRefresh?.(); period.dispatchEvent(new Event('change', { bubbles: true })); });
        presets.append(button);
    }
    const placePresets = () => { const focused = presets.contains(document.activeElement) ? document.activeElement : null; if (media.matches) form.insertBefore(presets, $('clientFrom').closest('label')); else form.after(presets); focused?.focus({ preventScroll: true }); };
    media.addEventListener('change', placePresets); placePresets();
    function updatePresets() { presets.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.period === period.value))); }
    form.addEventListener('change', updatePresets); updatePresets();

    // Refresh has immediate, local feedback without a toast on every filter request.
    const refresh = $('clientRefresh'), label = document.createElement('span'); label.textContent = 'Refresh';
    [...refresh.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).forEach(node => node.remove()); refresh.append(label);
    function refreshFeedback() { const loading = refresh.disabled; label.textContent = loading ? 'Refreshing…' : 'Refresh'; refresh.setAttribute('aria-busy', String(loading)); refresh.classList.toggle('client-is-working', loading); }
    new MutationObserver(refreshFeedback).observe(refresh, { attributes: true, attributeFilter: ['disabled'] }); refreshFeedback();

    const exportFeedback = document.createElement('p'); exportFeedback.className = 'client-export-feedback'; exportFeedback.hidden = true; exportFeedback.setAttribute('role', 'status');
    $('clientResults').querySelector('.client-table-head').after(exportFeedback);
    window.ACEClientInteractions = { exportReady(format) { exportFeedback.textContent = format === 'PDF' ? 'PDF report prepared.' : (format === 'XLSX' ? 'Excel' : format) + ' download started.'; exportFeedback.hidden = false; } };

    // Contextual hints are available without changing navigation or page structure.
    const notice = $('clientFilterNotice');
    notice.textContent = 'Filters changed. Choose Apply changes to update the results, or Reset to clear them.';
    const results = $('clientResults');
    const observer = new MutationObserver(() => {
        updateSecondary(); updatePresets();
        const loading = results.getAttribute('aria-busy') === 'true';
        if (loading) exportFeedback.hidden = true;
        if (!loading && !matchMedia('(prefers-reduced-motion: reduce)').matches) results.animate?.([{ opacity: .8 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    });
    observer.observe(results, { attributes: true, attributeFilter: ['aria-busy'] });
})();
