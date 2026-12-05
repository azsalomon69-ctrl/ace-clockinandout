/* Magic UI Blur Fade behavior adapted to native WAAPI/IntersectionObserver.
 * MIT attribution: frontend/assets/licenses/magic-ui.txt. No React runtime required. */
(() => {
 const root=document.documentElement, body=document.body;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const theme=document.getElementById('marketingTheme');
 const syncTheme=()=>{const dark=root.dataset.theme==='dark';theme.setAttribute('aria-label',dark?'Switch to light theme':'Switch to dark theme');theme.querySelector('img').src='/assets/icons/'+(dark?'sun':'moon')+'.svg';};
 syncTheme();
 new MutationObserver(syncTheme).observe(root,{attributes:true,attributeFilter:['data-theme']});
 theme.addEventListener('click',()=>{const next=root.dataset.theme==='dark'?'light':'dark';try{const p=JSON.parse(localStorage.getItem('ace_appearance_preferences')||'{}');localStorage.setItem('ace_appearance_preferences',JSON.stringify({...p,theme:next}));}catch{}if(typeof window.applyTheme==='function')window.applyTheme(next);else root.dataset.theme=next;syncTheme();});
 const toggle=document.getElementById('marketingMenuToggle'), nav=document.getElementById('marketingNavigation');body.dataset.navReady='true';nav.dataset.open='false';
 const closeMenu=(restore=false)=>{nav.dataset.open='false';toggle.setAttribute('aria-expanded','false');if(restore)toggle.focus();};
 toggle.addEventListener('click',()=>{const open=nav.dataset.open!=='true';nav.dataset.open=String(open);toggle.setAttribute('aria-expanded',String(open));});
 nav.addEventListener('click',e=>{if(e.target.closest('a'))closeMenu();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.dataset.open==='true')closeMenu(true);});
 document.addEventListener('click',e=>{if(!nav.contains(e.target)&&!toggle.contains(e.target))closeMenu();});
 document.querySelectorAll('[data-open-help]').forEach(b=>b.addEventListener('click',()=>document.getElementById('navHelpBtn').click()));
 const tabs=[...document.querySelectorAll('.mk-demo-tabs [role="tab"]')];
 const select=(tab,update=false)=>{tabs.forEach(t=>{const active=t===tab;t.setAttribute('aria-selected',String(active));t.tabIndex=active?0:-1;document.getElementById(t.getAttribute('aria-controls')).hidden=!active;});if(update)history.replaceState(null,'','#'+tab.getAttribute('aria-controls'));};
 tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>select(tab,true));tab.addEventListener('keydown',e=>{const index=e.key==='ArrowRight'?(i+1)%tabs.length:e.key==='ArrowLeft'?(i-1+tabs.length)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1;if(index>=0){e.preventDefault();select(tabs[index],true);tabs[index].focus();}});});
 const linked=tabs.find(t=>'#'+t.getAttribute('aria-controls')===location.hash);if(linked)select(linked);
 const animations=new Set();
 const stop=()=>{if(reduce.matches)animations.forEach(a=>a.cancel());};reduce.addEventListener?.('change',stop);
 if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(!entry.isIntersecting)return;observer.unobserve(entry.target);if(reduce.matches||!entry.target.animate)return;const a=entry.target.animate([{opacity:0,transform:'translateY(6px)',filter:'blur(2px)'},{opacity:1,transform:'translateY(0)',filter:'blur(0)'}],{duration:380,easing:'ease-out'});animations.add(a);a.finished.catch(()=>{}).finally(()=>animations.delete(a));}),{rootMargin:'0px 0px -30px 0px',threshold:.08});document.querySelectorAll('[data-reveal]').forEach(e=>observer.observe(e));}
 document.getElementById('marketingYear').textContent=new Date().getFullYear();
})();
