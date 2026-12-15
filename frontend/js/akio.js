/* Akio Part 3: saved user conversations. AI responses, microphone and audio are not connected. */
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
        current.unsubscribeHistory();
        current.history.dispose();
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
          '<dialog class="akio-dialog" id="akioDialog" aria-labelledby="akioTitle" aria-describedby="akioDisclosure"><header class="akio-heading"><div class="akio-wordmark"><span class="akio-brand-dot" aria-hidden="true"></span><h2 id="akioTitle">Akio</h2><span class="akio-preview-badge">AI not connected</span></div><button class="btn btn-ghost" type="button" data-akio-close aria-label="Close Akio">'+icon('x')+'</button></header>'+
          '<div class="akio-workspace"><section class="akio-call" aria-label="Voice assistant"><div class="akio-connection"><span aria-hidden="true"></span>Voice not connected</div><div class="akio-stage">'+orb+'<span class="akio-stage-ring" aria-hidden="true"></span></div><div class="akio-status" role="status" aria-live="polite"><h3 data-akio-status>Interface ready</h3><p data-akio-detail>Here when you need a little clarity.</p></div><p class="akio-disclosure" id="akioDisclosure">Voice and AI are not connected yet. Your microphone is off.</p><div class="akio-call-controls" role="group" aria-label="Call controls"><div><button class="btn btn-outline" type="button" disabled aria-label="Microphone unavailable" title="Microphone input is not connected in this preview">'+mic+'</button><span>Microphone off</span></div><div><button class="btn btn-outline" type="button" disabled aria-label="Mute unavailable" title="Audio output is not connected in this preview">'+sound+'</button><span>No audio</span></div><div><button class="btn btn-danger" type="button" data-akio-close aria-label="End and close Akio">'+icon('phone')+'</button><span>End preview</span></div></div></section>'+
          '<section class="akio-conversation" aria-labelledby="akioConversationTitle"><header><h3 id="akioConversationTitle">Conversation</h3><span>Saved history</span></header><div class="akio-history-toolbar"><label for="akioHistorySelect">Your conversations</label><select class="form-select" id="akioHistorySelect"><option value="">No conversations yet</option></select><div><button class="btn btn-outline btn-sm" type="button" id="akioNew">New</button><button class="btn btn-outline btn-sm" type="button" id="akioArchive" disabled>Archive</button><button class="btn btn-outline btn-sm" type="button" id="akioMoreConversations" hidden>More</button></div><label class="akio-archive-toggle"><input type="checkbox" id="akioShowArchived"> Show archived conversations</label><div class="akio-rename"><input class="form-input" id="akioTitleInput" aria-label="Conversation title" maxlength="120" placeholder="Conversation title" disabled><button class="btn btn-outline btn-sm" type="button" id="akioRename" disabled>Save title</button></div><p id="akioHistoryError" role="alert" hidden></p><button class="btn btn-outline btn-sm" id="akioRetryHistory" type="button" hidden>Retry history</button><span class="akio-history-status" id="akioHistoryStatus" role="status" aria-live="polite"></span></div><div class="akio-transcript" role="log" aria-label="Conversation transcript" aria-live="polite"><div class="akio-empty">'+icon('message-circle-more')+'<h4>A space to think out loud.</h4><p>Start a conversation to save your messages. Akio cannot answer yet.</p></div></div><form class="akio-composer"><label for="akioDraft">Message Akio</label><textarea id="akioDraft" rows="2" maxlength="4000" placeholder="Write a thought…" aria-describedby="akioDraftHint"></textarea><footer><small id="akioDraftHint">Messages are saved · AI replies are not connected</small><button class="btn btn-outline" type="submit" disabled title="Save your message; AI replies are not connected">Send</button></footer></form></section></div><footer class="akio-footer"><span class="akio-footer-mark" aria-hidden="true">A</span><span>A quieter way to find your next step.</span></footer></dialog>';
        document.body.appendChild(root);
        const launcher = root.querySelector('.akio-launcher'), dialog = root.querySelector('dialog');
        const history=window.ACEAkioHistory.create((path,options={})=>window.ACEAuth.request(path,{...options,signal:controller.signal,expectedUserId:owner}));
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
            if(!history.get().loaded)void history.load();
            root.querySelector('[data-akio-close]').focus({ preventScroll: true });
        };
        listen(launcher, 'click', open);
        root.querySelectorAll('[data-akio-close]').forEach(button => listen(button, 'click', close));
        listen(dialog, 'cancel', event => { event.preventDefault(); close(); });
        listen(dialog, 'close', () => { if (store.get().open) store.close(); });
        const find=id=>root.querySelector('#'+id),draft=find('akioDraft'),form=root.querySelector('form');
        const renderHistory=snapshot=>{
            if(!root.isConnected)return;
            const select=find('akioHistorySelect');select.replaceChildren();
            const option=(value,text)=>{const node=document.createElement('option');node.value=value;node.textContent=text;select.appendChild(node);};
            option('',snapshot.busy&&!snapshot.loaded?'Loading conversations…':snapshot.list.length?'Choose a conversation':'No conversations yet');
            snapshot.list.forEach(item=>option(item.id,item.title));select.value=snapshot.conversation?.id||'';
            select.disabled=snapshot.busy;
            for(const id of ['akioNew','akioShowArchived'])find(id).disabled=snapshot.busy;
            for(const id of ['akioArchive','akioRename','akioTitleInput'])find(id).disabled=snapshot.busy||!snapshot.conversation;
            find('akioArchive').textContent=snapshot.conversation?.archived?'Restore':'Archive';
            find('akioShowArchived').checked=snapshot.archived;
            if(document.activeElement!==find('akioTitleInput'))find('akioTitleInput').value=snapshot.conversation?.title||'';
            find('akioMoreConversations').hidden=!snapshot.nextPage;find('akioMoreConversations').disabled=snapshot.busy;
            find('akioHistoryError').hidden=!snapshot.error;find('akioHistoryError').textContent=snapshot.error;
            find('akioRetryHistory').hidden=!snapshot.error;find('akioRetryHistory').disabled=snapshot.busy;
            find('akioHistoryStatus').textContent=snapshot.busy?'Loading or saving conversation…':snapshot.error?'':snapshot.conversation?'Saved conversation · AI replies are not connected.':'Start a conversation when you are ready.';
            const transcript=root.querySelector('.akio-transcript');transcript.setAttribute('aria-busy',String(snapshot.busy));transcript.replaceChildren();
            if(!snapshot.messages.length){const empty=document.createElement('p');empty.className='akio-empty';empty.textContent=snapshot.busy?'Loading history…':'No messages yet. Saved user messages will appear here; Akio cannot reply yet.';transcript.appendChild(empty);}
            for(const message of snapshot.messages){const article=document.createElement('article');article.className='akio-message';const label=document.createElement('small');label.textContent=(message.role==='user'?'You · Saved message':'Assistant · Saved message')+' · '+new Date(message.created_at).toLocaleString();const content=document.createElement('p');content.textContent=message.content;article.append(label,content);transcript.appendChild(article);}
            if(snapshot.nextAfter){const more=document.createElement('button');more.type='button';more.className='btn btn-outline btn-sm';more.textContent='Load more messages';more.disabled=snapshot.busy;more.addEventListener('click',()=>void history.moreMessages(),{once:true});transcript.appendChild(more);}
            draft.disabled=snapshot.busy||Boolean(snapshot.conversation?.archived);
            const send=form.querySelector('[type="submit"]');send.disabled=draft.disabled||!draft.value.trim()||Boolean(snapshot.nextAfter);
        };
        listen(form,'submit',async event=>{event.preventDefault();const content=draft.value;if(await history.send(content)){if(draft.value===content)draft.value='';renderHistory(history.get());}});
        listen(draft,'input',()=>renderSend());
        const renderSend=()=>{const snapshot=history.get();form.querySelector('[type="submit"]').disabled=snapshot.busy||Boolean(snapshot.conversation?.archived)||!draft.value.trim()||Boolean(snapshot.nextAfter);};
        listen(find('akioNew'),'click',()=>void history.newConversation());
        listen(find('akioHistorySelect'),'change',event=>{if(event.target.value)void history.select(event.target.value);});
        listen(find('akioShowArchived'),'change',event=>void history.load(event.target.checked));
        listen(find('akioRename'),'click',()=>void history.rename(find('akioTitleInput').value));
        listen(find('akioArchive'),'click',()=>void history.archive());
        listen(find('akioMoreConversations'),'click',()=>void history.moreConversations());
        listen(find('akioRetryHistory'),'click',()=>void history.load(history.get().archived));
        listen(document, 'visibilitychange', () => root.classList.toggle('akio-paused', document.hidden));
        mounted = { root, owner, controller, store, dialog, unsubscribe: store.subscribe(render), history, unsubscribeHistory: history.subscribe(renderHistory), open, close };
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
