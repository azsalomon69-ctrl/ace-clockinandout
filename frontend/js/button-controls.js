/* Shared button semantics. Does not register action handlers or alter permissions. */
(() => {
    const composites = '.client-kpi,.access-client-row,.project-card,.planning-shift,.planning-availability-row,.faq-question,.shell-account,.client-account-trigger,.shell-topbar-user-button,.employee-bottom-nav-item,.employee-bottom-nav-clock,.shell-global-result,.admin-details-drawer-backdrop,.help-bot-launcher,.ace-disabled-action,.shell-collapse,.shell-nav-group-toggle,.shell-nav-label,.shell-folded-group,.shell-topbar-icon-button,.shell-mobile-toggle,.entry-activity-trigger,.startup-mole-board button';
    const fields = '.ace-select-trigger,.client-date-trigger,.ace-time-trigger';
    const danger = '.btn-danger,.people-danger,.entry-danger,.is-danger,.admin-delete-entry,.admin-remove-user,.active-entry-stop,.admin-delete-section,.delete-schedule,.admin-delete-record,.permanent-delete-user,.permanent-delete-entry,.deleted-entry-permanent,.account-remove-project,.admin-unassign-project,.remove-selected-user,.admin-cancel-invitation,[data-delete-template],[data-holiday-bulk="archive"],[data-end-membership],[data-remove-manager],[data-unassign-user],button[type="submit"][value="rejected"],#availabilityDelete,#planningDeleteShift';
    const links = '.btn-link,.btn-text,.membership-text-button,.client-employee-link,.project-name-link,.account-inline-button,.schedule-assignment-count,.admin-details-drawer-link';
    const choices = '.client-date-presets,.client-tabs,.project-access-tabs,.workspace-page-tabs,.scheduling-area-tabs,.planning-view-switch,.access-directory-filters,.users-role-filters,.employee-report-formats,.ace-time-period,.ace-time-quick';
    const glyphNames = { x:'Close', 'chevron-left':'Previous', 'chevron-right':'Next', 'chevron-down':'Open options', 'chevrons-up-down':'Open options', ellipsis:'More actions', 'trash-2':'Delete', eye:'View details', 'square-pen':'Edit', pencil:'Edit', menu:'Open menu', sun:'Change appearance', moon:'Change appearance', bell:'Notifications' };
    const authored = new WeakMap();
    const variants = ['default','secondary','outline','destructive','ghost','link'];
    const sizes = ['default','xs','sm','lg','icon','icon-xs','icon-sm','icon-lg'];
    function inlineIconPosition(icon) {
        for (let node = icon.nextSibling; node; node = node.nextSibling) {
            if (node.textContent.trim()) return 'inline-start';
        }
        return 'inline-end';
    }
    function classify(button) {
        if (!(button instanceof HTMLElement)) return;
        if (!authored.has(button)) authored.set(button, { variant:variants.includes(button.dataset.variant) ? button.dataset.variant : null, size:sizes.includes(button.dataset.size) ? button.dataset.size : null });
        const explicit = authored.get(button);
        const text = button.textContent.replace(/[×✕✖]/g, '').trim();
        const image = button.querySelector('img[src],svg');
        const iconOnly = Boolean(explicit.size?.startsWith('icon')) || button.matches('.btn-icon,.modal-close,.planning-close,.entry-activity-close,.ace-time-close,.toast-close,.shell-collapse,.shell-topbar-icon-button,.help-bot-close,.report-preview-close,.deleted-entries-close') || (!text && Boolean(image));
        let kind = 'secondary';
        if (button.matches(composites)) kind = 'composite';
        else if (button.matches(fields)) kind = 'field';
        else if (button.matches('.client-calendar-day,.analytics-calendar-day,.calendar-day')) kind = 'calendar';
        else if (button.matches('.ace-select-option,.ace-autocomplete-option,[role="option"]')) kind = 'option';
        else if (button.matches('[role="tab"],.settings-tab,.shell-nav-group-toggle,.shell-nav-label,.shell-folded-group,.employee-report-format') || button.closest(choices)) kind = 'choice';
        else if (button.matches('.public-google,.btn-google')) kind = 'provider';
        else if (iconOnly) kind = 'icon';
        else if (button.matches(danger)) kind = 'danger';
        else if (button.matches(links)) kind = 'link';
        else if (button.matches('.btn-primary,.ace-action-confirm,.help-bot-send,.mobile-clock-action,button[type="submit"]:not(.btn-outline,.btn-secondary,.btn-text,.btn-ghost)')) kind = 'primary';
        else if (button.matches('.btn-outline')) kind = 'outline';
        else if (button.matches('.btn-ghost,.btn-tertiary,[role="menuitem"],.project-menu-action,.admin-row-action') || button.closest('[role="menu"],.admin-action-menu,.shell-account-menu,.shell-topbar-account-menu')) kind = 'ghost';
        if (kind === 'icon' && button.matches('.modal-close,.planning-close,.entry-activity-close,.ace-time-close,.toast-close,.help-bot-close,.report-preview-close,.deleted-entries-close') && /^[\s×✕✖]*$/.test(button.textContent) && !button.querySelector('img,svg')) {
            const closeIcon = document.createElement('img'); closeIcon.src = '/assets/icons/x.svg'; closeIcon.alt = ''; closeIcon.setAttribute('aria-hidden', 'true'); closeIcon.dataset.aceCloseIcon = '';
            const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT); let node;
            while ((node = walker.nextNode())) { if (/[×✕✖]/.test(node.textContent)) { node.replaceWith(closeIcon); break; } }
            if (!closeIcon.parentNode) button.append(closeIcon);
        }
        button.dataset.aceButton = kind;
        if (['composite','field'].includes(kind)) button.removeAttribute('data-ace-standard');
        else button.dataset.aceStandard = '';
        button.dataset.aceTone = button.matches(danger) ? 'danger' : button.matches('.btn-primary') ? 'primary' : 'neutral';
        const compact = button.matches('.btn-sm,.admin-row-action,.entry-activity-trigger') || Boolean(button.closest('td,.table-actions,.client-pagination,.membership-pager'));
        button.dataset.aceSize = compact ? 'compact' : button.matches('.btn-lg') ? 'large' : 'regular';
        // Official shadcn variant/size vocabulary; legacy classes remain for existing handlers.
        if (!['composite','field'].includes(kind)) {
            button.dataset.slot = 'button';
            button.dataset.variant = explicit.variant || (button.matches(danger) ? 'destructive' : kind === 'primary' || (kind === 'icon' && button.matches('.btn-primary')) ? 'default' : ['outline','secondary','ghost','link'].includes(kind) ? kind : kind === 'provider' ? 'outline' : 'ghost');
            button.dataset.size = explicit.size || (kind === 'icon' ? (compact ? 'icon-sm' : button.matches('.btn-lg') ? 'icon-lg' : 'icon') : compact ? 'sm' : button.matches('.btn-lg') ? 'lg' : 'default');
        }
        if (!['composite','field'].includes(kind) && !iconOnly) {
            for (const icon of button.querySelectorAll(':scope > img,:scope > svg,:scope > .btn-busy-spinner')) {
                if (!icon.hasAttribute('data-icon')) icon.dataset.icon = inlineIconPosition(icon);
            }
        }
        if (iconOnly && !button.getAttribute('aria-label') && !button.getAttribute('aria-labelledby')) {
            const file = button.querySelector('img')?.getAttribute('src')?.split('/').pop()?.replace('.svg','');
            const label = button.getAttribute('title') || (button.matches('.modal-close,.planning-close,.entry-activity-close,.ace-time-close,.toast-close,.help-bot-close,.report-preview-close,.deleted-entries-close') ? 'Close' : glyphNames[file]);
            if (label) button.setAttribute('aria-label', label);
        }
    }
    const selector = 'button,a.btn,input[type="button"],input[type="submit"],input[type="reset"],[role="button"]';
    function scan(root) { if (root.matches?.(selector)) classify(root); root.querySelectorAll?.(selector).forEach(classify); }
    scan(document);
    requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.aceButtonsReady = ''; }));
    new MutationObserver(records => {
        const buttons = new Set();
        for (const record of records) {
            if (record.type === 'childList') {
                record.addedNodes.forEach(node => { if (node.nodeType === Node.ELEMENT_NODE) scan(node); });
                const parent = record.target.closest?.(selector); if (parent) buttons.add(parent);
            } else if (record.target.matches(selector)) buttons.add(record.target);
        }
        buttons.forEach(classify);
    }).observe(document.documentElement, { subtree:true, childList:true, attributes:true, attributeFilter:['class','role','title','aria-label','aria-labelledby'] });
    window.ACEButtons = { refresh: scan };
})();
