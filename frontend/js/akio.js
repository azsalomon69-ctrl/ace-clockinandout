/* Akio: text-only help with predefined answers and owner-scoped history. */
(() => {
    if (window.ACEAkio) return;
    let mounted = null;
    const icon = name => '<img src="/assets/icons/'+name+'.svg" width="18" height="18" alt="" aria-hidden="true">';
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
        root.innerHTML = '<button type="button" class="akio-launcher" aria-label="Open Akio chatbot" aria-haspopup="dialog" aria-expanded="false" aria-controls="akioDialog">'+icon('message-circle-more')+'<span>Akio</span></button>'+
          '<dialog class="akio-dialog" id="akioDialog" aria-labelledby="akioTitle" aria-describedby="akioDisclosure"><header class="akio-heading"><div><h2 id="akioTitle">Akio</h2><p id="akioDisclosure">ACE help · Predefined answers</p></div><button class="btn btn-ghost" type="button" data-akio-close aria-label="Close Akio">'+icon('x')+'</button></header>'+
          '<div class="akio-workspace"><section class="akio-conversation" aria-label="Chat"><details class="akio-saved"><summary>Saved chats</summary><div class="akio-history-toolbar"><label for="akioHistorySelect">Your conversations</label><select class="form-select" id="akioHistorySelect"><option value="">No conversations yet</option></select><div><button class="btn btn-outline btn-sm" type="button" id="akioNew">New</button><button class="btn btn-outline btn-sm" type="button" id="akioArchive" disabled>Archive</button><button class="btn btn-outline btn-sm" type="button" id="akioMoreConversations" hidden>More</button></div><label><input type="checkbox" id="akioShowArchived"> Show archived</label><div class="akio-rename"><input class="form-input" id="akioTitleInput" aria-label="Conversation title" maxlength="120" placeholder="Conversation title" disabled><button class="btn btn-outline btn-sm" type="button" id="akioRename" disabled>Save title</button></div></div></details><p id="akioHistoryError" role="alert" hidden></p><button class="btn btn-outline btn-sm" id="akioRetryHistory" type="button" hidden>Retry</button><span id="akioHistoryStatus" class="akio-history-status" role="status"></span><div class="akio-transcript" role="log" aria-label="Conversation transcript" aria-live="polite"></div><div class="akio-suggestions" aria-label="Suggested questions"><button type="button" class="btn btn-outline btn-sm" data-akio-question="How do I clock in?">Clock in</button><button type="button" class="btn btn-outline btn-sm" data-akio-question="Where are my time entries?">Time entries</button><button type="button" class="btn btn-outline btn-sm" data-akio-question="How do I change my profile photo?">Profile photo</button></div><form class="akio-composer"><label for="akioDraft">Message Akio</label><textarea id="akioDraft" rows="2" maxlength="4000" placeholder="Ask about ACE…" aria-describedby="akioDraftHint"></textarea><footer><small id="akioDraftHint">Predefined help · Text messages are saved</small><button class="btn btn-primary" type="submit" disabled>Send</button></footer></form></section></div></dialog>';
        document.body.appendChild(root);
        const launcher = root.querySelector('.akio-launcher'), dialog = root.querySelector('dialog');
        const history=window.ACEAkioHistory.create((path,options={})=>window.ACEAuth.request(path,{...options,signal:controller.signal,expectedUserId:owner}));
        const listen = (target, event, callback) => target.addEventListener(event, callback, { signal: controller.signal });
        const render = snapshot => {
            root.dataset.state = snapshot.state;
            launcher.setAttribute('aria-expanded', String(snapshot.open));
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
            store.set(snapshot.error?'error':snapshot.busy?'thinking':'ready');
            root.querySelectorAll('[data-akio-question]').forEach(button=>{button.disabled=snapshot.busy||Boolean(snapshot.conversation?.archived);});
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
            find('akioHistoryStatus').textContent=snapshot.busy?'Loading or saving conversation…':snapshot.error?'':snapshot.conversation?'Saved chat · Predefined answers':'Start a conversation when you are ready.';
            const transcript=root.querySelector('.akio-transcript');transcript.setAttribute('aria-busy',String(snapshot.busy));transcript.replaceChildren();
            if(!snapshot.messages.length){const empty=document.createElement('p');empty.className='akio-empty';empty.textContent=snapshot.busy?'Loading history…':'Hi! Choose a suggested question or ask about ACE.';transcript.appendChild(empty);}
            for(const message of snapshot.messages){const article=document.createElement('article');article.className='akio-message';const label=document.createElement('small');label.textContent=(message.role==='user'?'You · Saved message':'Assistant · Saved message')+' · '+new Date(message.created_at).toLocaleString();const content=document.createElement('p');content.textContent=message.content;article.append(label,content);transcript.appendChild(article);}
            if(snapshot.nextAfter){const more=document.createElement('button');more.type='button';more.className='btn btn-outline btn-sm';more.textContent='Load more messages';more.disabled=snapshot.busy;more.addEventListener('click',()=>void history.moreMessages(),{once:true});transcript.appendChild(more);}
            draft.disabled=snapshot.busy||Boolean(snapshot.conversation?.archived);
            const send=form.querySelector('[type="submit"]');send.disabled=draft.disabled||!draft.value.trim()||Boolean(snapshot.nextAfter);
        };
        listen(form,'submit',async event=>{event.preventDefault();if(form.querySelector('[type="submit"]').disabled)return;const content=draft.value;if(await history.ask(content)){if(draft.value===content)draft.value='';renderHistory(history.get());}});
        listen(root,'click',event=>{const button=event.target?.closest?.('[data-akio-question]');if(!button||history.get().busy||history.get().conversation?.archived)return;draft.value=button.getAttribute('data-akio-question');renderSend();draft.focus();});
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
        getState() { return mounted?.store.get() || null; }
    });
})();
