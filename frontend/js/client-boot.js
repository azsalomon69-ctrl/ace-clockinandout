// Apply appearance before styles paint; this contains no attendance data or permissions.
(() => {
 try {
  const preferences=JSON.parse(localStorage.getItem('ace_appearance_preferences')||'{}');
  const theme=preferences.theme||'light';
  document.documentElement.dataset.theme=theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):theme;
  document.documentElement.dataset.fontSize=preferences.fontSize||'medium';
  document.documentElement.dataset.clientRail=localStorage.getItem('ace_sidebar_collapsed')==='1'?'collapsed':'expanded';
 } catch { document.documentElement.dataset.theme='light'; }
})();
