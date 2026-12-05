/* Paint the existing appearance preference before first render. No auth/session work. */
(() => {try {const p=JSON.parse(localStorage.getItem('ace_appearance_preferences')||'{}');const t=p.theme||'light';document.documentElement.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):t;} catch {document.documentElement.dataset.theme='light';}})();
