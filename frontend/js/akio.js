/* Akio: text-only help with predefined answers and owner-scoped history. */
(() => {
    if (window.ACEAkio) return;
    function createReplyReveal({schedule=setTimeout,clear=clearTimeout,now=()=>Date.now()}={}) {
        let timer=null,job=null;
        const cancel=()=>{if(timer!==null)clear(timer);timer=null;job=null;};
        const finish=()=>{if(!job)return;const current=job;cancel();current.frame(current.text);current.done();};
        return {cancel,finish,start(text,frame,done){
            cancel();const characters=Array.from(text),duration=Math.min(5200,Math.max(600,characters.length*20));
            job={text,frame,done};const started=now();frame('');
            const tick=()=>{if(!job)return;const elapsed=now()-started-450;if(elapsed>=duration){finish();return;}frame(characters.slice(0,Math.max(0,Math.floor(characters.length*elapsed/duration))).join(''));timer=schedule(tick,32);};
            timer=schedule(tick,32);
        }};
    }
    let mounted = null;
    const icon = name => '<img src="/assets/icons/'+name+'.svg" width="18" height="18" alt="" aria-hidden="true">';
    function destroy() {
        if (!mounted) return;
        const current = mounted;
        mounted = null;
        current.cancelReveal?.();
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
          '<dialog class="akio-dialog" id="akioDialog" aria-labelledby="akioTitle" aria-describedby="akioDisclosure"><header class="akio-heading"><span class="akio-brand-avatar"><img src="/assets/images/ace-mark.svg" alt=""></span><div class="akio-heading-copy"><h2 id="akioTitle">Akio</h2><p id="akioDisclosure">ACE Clock In/Out Assistant</p></div><button class="akio-window-control" type="button" data-akio-close aria-label="Minimize Akio"><span aria-hidden="true">−</span></button><button class="btn btn-ghost" type="button" data-akio-close aria-label="Close Akio">'+icon('x')+'</button></header>'+
          '<div class="akio-workspace"><section class="akio-conversation" aria-label="Chat"><details class="akio-saved"><summary>Saved chats</summary><div class="akio-history-toolbar"><label for="akioHistorySelect">Your conversations</label><select class="form-select" id="akioHistorySelect"><option value="">No conversations yet</option></select><div><button class="btn btn-outline btn-sm" type="button" id="akioNew">New</button><button class="btn btn-outline btn-sm" type="button" id="akioArchive" disabled>Archive</button><button class="btn btn-outline btn-sm" type="button" id="akioMoreConversations" hidden>More</button></div><label><input type="checkbox" id="akioShowArchived"> Show archived</label><div class="akio-rename"><input class="form-input" id="akioTitleInput" aria-label="Conversation title" maxlength="120" placeholder="Conversation title" disabled><button class="btn btn-outline btn-sm" type="button" id="akioRename" disabled>Save title</button></div></div></details><p id="akioHistoryError" role="alert" hidden></p><button class="btn btn-outline btn-sm" id="akioRetryHistory" type="button" hidden>Retry</button><span id="akioHistoryStatus" class="akio-history-status" role="status"></span><div class="akio-transcript" role="log" aria-label="Conversation transcript" aria-live="off"></div><span class="akio-sr-only akio-announcement" role="status" aria-live="polite"></span><div class="akio-suggestions" aria-label="Suggested questions"><button type="button" class="btn btn-outline btn-sm" data-akio-question="How do I clock in?">Clock in</button><button type="button" class="btn btn-outline btn-sm" data-akio-question="Where are my time entries?">Time entries</button><button type="button" class="btn btn-outline btn-sm" data-akio-question="How do I change my profile photo?">Profile photo</button></div><form class="akio-composer"><label class="akio-sr-only" for="akioDraft">Message Akio</label><div class="akio-compose-row"><textarea id="akioDraft" rows="1" maxlength="4000" placeholder="Type a message…" aria-describedby="akioDraftHint"></textarea><button class="btn btn-primary akio-send" type="submit" aria-label="Send message" disabled><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m21 3-7 18-4-7-7-4 18-7Z M10 14 21 3"/></svg></button></div><small id="akioDraftHint">Predefined answers · Text messages are saved</small></form></section></div></dialog>';
        document.body.appendChild(root);
        const launcher = root.querySelector('.akio-launcher'), dialog = root.querySelector('dialog');
        const history=window.ACEAkioHistory.create((path,options={})=>window.ACEAuth.request(path,{...options,signal:controller.signal,expectedUserId:owner}));
        const listen = (target, event, callback) => target.addEventListener(event, callback, { signal: controller.signal });
        const render = snapshot => {
            root.dataset.state = snapshot.state;
            launcher.setAttribute('aria-expanded', String(snapshot.open));
        };
        let pendingReply=null,reveal=null;const animator=createReplyReveal();
        const motion=window.matchMedia?.('(prefers-reduced-motion: reduce)'),reduced=()=>Boolean(motion?.matches);
        if(motion?.addEventListener)listen(motion,'change',event=>{if(event.matches)animator.finish();});
        const close = () => {
            animator.finish();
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
            const uiBusy=snapshot.busy||Boolean(reveal);store.set(snapshot.error?'error':uiBusy?'thinking':'ready');
            root.querySelectorAll('[data-akio-question]').forEach(button=>{button.disabled=uiBusy||Boolean(snapshot.conversation?.archived);});
            const select=find('akioHistorySelect');select.replaceChildren();
            const option=(value,text)=>{const node=document.createElement('option');node.value=value;node.textContent=text;select.appendChild(node);};
            option('',snapshot.busy&&!snapshot.loaded?'Loading conversations…':snapshot.list.length?'Choose a conversation':'No conversations yet');
            snapshot.list.forEach(item=>option(item.id,item.title));select.value=snapshot.conversation?.id||'';
            select.disabled=uiBusy;
            for(const id of ['akioNew','akioShowArchived'])find(id).disabled=uiBusy;
            for(const id of ['akioArchive','akioRename','akioTitleInput'])find(id).disabled=uiBusy||!snapshot.conversation;
            find('akioArchive').textContent=snapshot.conversation?.archived?'Restore':'Archive';
            find('akioShowArchived').checked=snapshot.archived;
            if(document.activeElement!==find('akioTitleInput'))find('akioTitleInput').value=snapshot.conversation?.title||'';
            find('akioMoreConversations').hidden=!snapshot.nextPage;find('akioMoreConversations').disabled=uiBusy;
            find('akioHistoryError').hidden=!snapshot.error;find('akioHistoryError').textContent=snapshot.error;
            find('akioRetryHistory').hidden=!snapshot.error;find('akioRetryHistory').disabled=uiBusy;
            find('akioHistoryStatus').textContent=snapshot.busy?'Loading or saving conversation…':snapshot.error?'':snapshot.conversation?'Saved chat · Predefined answers':'Start a conversation when you are ready.';
            const transcript=root.querySelector('.akio-transcript'),follow=transcript.scrollHeight-transcript.scrollTop-transcript.clientHeight<80;
            let beginReveal=false;
            if(pendingReply){const next=snapshot.messages.find(m=>m.role==='assistant'&&!pendingReply.ids.has(m.id));if(next){pendingReply=null;if(dialog.open&&!reduced()){reveal={id:next.id,content:next.content,visible:''};beginReveal=true;}else root.querySelector('.akio-announcement').textContent='Akio: '+next.content;}}
            transcript.setAttribute('aria-busy',String(snapshot.busy||Boolean(reveal)));transcript.replaceChildren();
            const messageRow=(message,temporary=false)=>{
                const user=message.role==='user',article=document.createElement('article');article.className='akio-message '+(user?'is-user':'is-assistant');
                const avatar=document.createElement('span');avatar.className='akio-message-avatar';avatar.setAttribute('aria-hidden','true');
                if(user)avatar.textContent=(profile.FullName||'You').trim().slice(0,1).toUpperCase();else avatar.innerHTML='<img src="/assets/images/ace-mark.svg" alt="">';
                const body=document.createElement('div');body.className='akio-message-body';const content=document.createElement('p');
                if(reveal&&reveal.id===message.id){const full=document.createElement('span');full.className='akio-sr-only';full.textContent=message.content;const visual=document.createElement('span');visual.className='akio-reveal';visual.setAttribute('aria-hidden','true');visual.textContent=reveal.visible||'…';content.append(full,visual);}else content.textContent=message.content;
                const stamp=document.createElement('time');stamp.dateTime=message.created_at;stamp.textContent=temporary?'Sending…':new Date(message.created_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',hour12:true});
                stamp.setAttribute('aria-label',(user?'You':'Akio')+' · '+stamp.textContent);body.append(content,stamp);article.append(avatar,body);transcript.appendChild(article);
            };
            if(!snapshot.messages.length&&!pendingReply)messageRow({role:'assistant',content:snapshot.busy?'Loading your saved conversation…':"Hello! I'm Akio.\nHow can I help you with ACE?",created_at:new Date().toISOString()});
            snapshot.messages.forEach(message=>messageRow(message));
            if(pendingReply&&!snapshot.messages.some(m=>m.role==='user'&&!pendingReply.ids.has(m.id)))messageRow({role:'user',content:pendingReply.content,created_at:new Date().toISOString()},true);
            if(pendingReply&&snapshot.busy){const typing=document.createElement('div');typing.className='akio-typing';typing.setAttribute('role','status');typing.innerHTML='<span class="akio-sr-only">Akio is typing</span><i></i><i></i><i></i>';transcript.appendChild(typing);}
            if(follow||pendingReply)transcript.scrollTop=transcript.scrollHeight;
            if(beginReveal){const current=reveal;animator.start(current.content,text=>{if(reveal!==current)return;current.visible=text;const node=root.querySelector('.akio-reveal');if(node)node.textContent=text||'…';if(follow)transcript.scrollTop=transcript.scrollHeight;},()=>{if(reveal!==current)return;reveal=null;root.querySelector('.akio-announcement').textContent='Akio: '+current.content;renderHistory(history.get());});}
            if(snapshot.nextAfter){const more=document.createElement('button');more.type='button';more.className='btn btn-outline btn-sm';more.textContent='Load more messages';more.disabled=snapshot.busy;more.addEventListener('click',()=>void history.moreMessages(),{once:true});transcript.appendChild(more);}
            draft.disabled=snapshot.busy||Boolean(snapshot.conversation?.archived);
            const send=form.querySelector('[type="submit"]');send.disabled=draft.disabled||Boolean(reveal)||!draft.value.trim()||Boolean(snapshot.nextAfter);
        };
        listen(form,'submit',async event=>{event.preventDefault();if(form.querySelector('[type="submit"]').disabled)return;const content=draft.value;pendingReply={content,ids:new Set(history.get().messages.map(m=>m.id))};if(await history.ask(content)){if(draft.value===content)draft.value='';}pendingReply=null;renderHistory(history.get());});
        listen(root,'click',event=>{const button=event.target?.closest?.('[data-akio-question]');if(!button||reveal||history.get().busy||history.get().conversation?.archived)return;draft.value=button.getAttribute('data-akio-question');renderSend();draft.focus();});
        listen(draft,'input',()=>renderSend());
        listen(draft,'keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!form.querySelector('[type="submit"]').disabled)form.requestSubmit();}});
        const renderSend=()=>{const snapshot=history.get();form.querySelector('[type="submit"]').disabled=snapshot.busy||Boolean(reveal)||Boolean(snapshot.conversation?.archived)||!draft.value.trim()||Boolean(snapshot.nextAfter);};
        listen(find('akioNew'),'click',()=>void history.newConversation());
        listen(find('akioHistorySelect'),'change',event=>{if(event.target.value)void history.select(event.target.value);});
        listen(find('akioShowArchived'),'change',event=>void history.load(event.target.checked));
        listen(find('akioRename'),'click',()=>void history.rename(find('akioTitleInput').value));
        listen(find('akioArchive'),'click',()=>void history.archive());
        listen(find('akioMoreConversations'),'click',()=>void history.moreConversations());
        listen(find('akioRetryHistory'),'click',()=>void history.load(history.get().archived));
        listen(document, 'visibilitychange', () => {root.classList.toggle('akio-paused',document.hidden);if(document.hidden)animator.finish();});
        mounted = { cancelReveal:()=>animator.cancel(),root, owner, controller, store, dialog, unsubscribe: store.subscribe(render), history, unsubscribeHistory: history.subscribe(renderHistory), open, close };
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
