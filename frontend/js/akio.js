/* Akio Part 2: authenticated UI only. Provider, microphone and messaging are not connected. */
(() => {
    if (window.ACEAkio) return;
    let mounted = null;
    const names = { idle:'Idle', connecting:'Connecting', ready:'Interface ready', listening:'Listening', transcribing:'Transcribing', thinking:'Thinking', speaking:'Speaking', muted:'Muted', ended:'Ended', error:'Connection unavailable' };
    const orb = '<span class="akio-orb" aria-hidden="true"><span class="akio-orb-flow"></span><span class="akio-orb-core"></span><span class="akio-orb-light"></span></span>';
    const icon = name => '<img src="/assets/icons/'+name+'.svg" width="18" height="18" alt="" aria-hidden="true">';
    const mic = '<svg class="akio-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M9 9V5a3 3 0 0 1 6 0v7M5 10v2a7 7 0 0 0 12 5M19 10v2M12 19v3M8 22h8M3 3l18 18"/></svg>';
    const sound = '<svg class="akio-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5ZM16 9l5 6M21 9l-5 6"/></svg>';
    function destroy() {
        if (!mounted) return;
        const current = mounted;
        mounted = null;
        current.controller.abort();
        current.unsubscribe();
        current.store.dispose();
        if (current.dialog.open) current.dialog.close();
        current.root.remove();
    }
    function mount(profile) {
        // Called only by the existing server-verified profile paths, never cached shell painting.
        const owner = profile?.UserId;
        if (!owner || profile.Status !== 'ACTIVE' || !['ADMIN','USER','CLIENT'].includes(profile.Role)) { destroy(); return null; }
        if (/^\/(?:index(?:\.html)?|login(?:\.html)?)?\/?$/.test(location.pathname)) { destroy(); return null; }
        if (mounted?.owner === owner && mounted.root.isConnected) return mounted.root;
        destroy();
        const controller = new AbortController(), store = window.ACEAkioState.create();
        const root = document.createElement('div');
        root.id = 'aceAkio'; root.className = 'akio'; root.dataset.state = 'idle';
        root.innerHTML = '<button type="button" class="akio-launcher" aria-label="Open Akio assistant" aria-haspopup="dialog" aria-expanded="false" aria-controls="akioDialog">'+orb+'<span class="akio-launcher-caption">Akio</span></button>'+
          '<dialog class="akio-dialog" id="akioDialog" aria-labelledby="akioTitle" aria-describedby="akioDisclosure"><header class="akio-heading"><div class="akio-wordmark"><span class="akio-brand-dot" aria-hidden="true"></span><h2 id="akioTitle">Akio</h2><span class="akio-preview-badge">Interface preview</span></div><button class="btn btn-ghost" type="button" data-akio-close aria-label="Close Akio">'+icon('x')+'</button></header>'+
          '<div class="akio-workspace"><section class="akio-call" aria-label="Voice assistant"><div class="akio-connection"><span aria-hidden="true"></span>Voice not connected</div><div class="akio-stage">'+orb+'<span class="akio-stage-ring" aria-hidden="true"></span></div><div class="akio-status" role="status" aria-live="polite"><h3 data-akio-status>Interface ready</h3><p data-akio-detail>Here when you need a little clarity.</p></div><p class="akio-disclosure" id="akioDisclosure">Voice and AI are not connected yet. Your microphone is off.</p><div class="akio-call-controls" role="group" aria-label="Call controls"><div><button class="btn btn-outline" type="button" disabled aria-label="Microphone unavailable" title="Microphone input is not connected in this preview">'+mic+'</button><span>Microphone off</span></div><div><button class="btn btn-outline" type="button" disabled aria-label="Mute unavailable" title="Audio output is not connected in this preview">'+sound+'</button><span>No audio</span></div><div><button class="btn btn-danger" type="button" data-akio-close aria-label="End and close Akio">'+icon('phone')+'</button><span>End preview</span></div></div></section>'+
          '<section class="akio-conversation" aria-labelledby="akioConversationTitle"><header><h3 id="akioConversationTitle">Conversation</h3><span>Text &amp; voice</span></header><div class="akio-transcript" role="log" aria-label="Conversation transcript" aria-live="polite"><div class="akio-empty">'+icon('message-circle-more')+'<h4>A space to think out loud.</h4><p>Your voice and text conversations will appear together here once Akio is connected.</p></div></div><form class="akio-composer"><label for="akioDraft">Message Akio</label><textarea id="akioDraft" rows="2" maxlength="4000" placeholder="Write a thought…" aria-describedby="akioDraftHint"></textarea><footer><small id="akioDraftHint">Draft only · nothing is sent or saved</small><button class="btn btn-outline" type="submit" disabled title="Messaging is not connected yet">Send</button></footer></form></section></div><footer class="akio-footer"><span class="akio-footer-mark" aria-hidden="true">A</span><span>A quieter way to find your next step.</span></footer></dialog>';
        document.body.appendChild(root);
        const launcher = root.querySelector('.akio-launcher'), dialog = root.querySelector('dialog');
        const listen = (target, event, callback) => target.addEventListener(event, callback, { signal: controller.signal });
        const render = snapshot => {
            root.dataset.state = snapshot.state;
            root.dataset.preview = String(snapshot.preview);
            launcher.setAttribute('aria-expanded', String(snapshot.open));
            root.querySelector('[data-akio-status]').textContent = (snapshot.preview ? 'Visual preview · ' : '') + names[snapshot.state];
            root.querySelector('[data-akio-detail]').textContent = snapshot.preview ? 'Animation demonstration only. No connection, microphone or audio is active.' : 'Here when you need a little clarity.';
        };
        const close = () => {
            store.close();
            if (dialog.open) dialog.close();
            if (launcher.isConnected) launcher.focus({ preventScroll: true });
        };
        const open = () => {
            if (dialog.open) return;
            store.open(); dialog.showModal();
            root.querySelector('[data-akio-close]').focus({ preventScroll: true });
        };
        listen(launcher, 'click', open);
        root.querySelectorAll('[data-akio-close]').forEach(button => listen(button, 'click', close));
        listen(dialog, 'cancel', event => { event.preventDefault(); close(); });
        listen(dialog, 'close', () => { if (store.get().open) store.close(); });
        listen(root.querySelector('form'), 'submit', event => event.preventDefault());
        listen(document, 'visibilitychange', () => root.classList.toggle('akio-paused', document.hidden));
        mounted = { root, owner, controller, store, dialog, unsubscribe: store.subscribe(render), open, close };
        return root;
    }
    window.addEventListener('ace:auth-account', event => {
        if (mounted && event.detail !== mounted.owner) destroy();
    });
    window.addEventListener('pagehide', event => { if (event.persisted) mounted?.close(); else destroy(); });
    window.ACEAkio = Object.freeze({
        mount, destroy,
        open() { mounted?.open(); },
        close() { mounted?.close(); },
        getState() { return mounted?.store.get() || null; },
        previewState(state) { if (!mounted) return; mounted.open(); mounted.store.preview(state); }
    });
})();
