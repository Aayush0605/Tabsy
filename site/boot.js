/* Keep the welcome screen independent from app initialisation so it can never trap the user. */
window.dismissTabsySplash = function(){
 const splash=document.getElementById('tabsySplash');
 if(!splash)return;
 splash.classList.add('is-leaving');
 window.setTimeout(function(){if(splash.parentNode)splash.parentNode.removeChild(splash)},600);
};
(function(){
 const splash=document.getElementById('tabsySplash');
 if(!splash)return;
 window.setTimeout(window.dismissTabsySplash,15000);
})();
for (const id of ['splashEnter', 'splashSkip']) document.getElementById(id)?.addEventListener('click', window.dismissTabsySplash);
(() => {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js').then(registration => {
    const check = () => registration.update().catch(() => {});
    check();
    window.setInterval(check, 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  }).catch(() => {});
})();
