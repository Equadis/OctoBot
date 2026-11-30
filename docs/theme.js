/* Shared Equadis theme loader. Blocking by design: it runs in <head> before first paint, so there is no flash.
   Stored in localStorage "equadis-theme" (bubbles | dark | light), shared by equadis.dev and OctoBot. */
(function(){
  var KEY='equadis-theme',THEMES=['bubbles','dark','light'],LABELS={bubbles:'Bubbles',dark:'Dark',light:'Light'};
  function read(){try{var v=localStorage.getItem(KEY);return THEMES.indexOf(v)>-1?v:'bubbles';}catch(e){return 'bubbles';}}
  function apply(t){document.documentElement.setAttribute('data-theme',t);}
  apply(read());
  function mount(){
    if(document.querySelector('.eq-theme-select'))return;
    var wrap=document.createElement('div');wrap.className='eq-theme-select';
    var select=document.createElement('select');select.setAttribute('aria-label','Theme');
    THEMES.forEach(function(t){var o=document.createElement('option');o.value=t;o.textContent=LABELS[t];select.appendChild(o);});
    select.value=read();
    select.addEventListener('change',function(){var t=select.value;apply(t);try{localStorage.setItem(KEY,t);}catch(e){}});
    window.addEventListener('storage',function(e){if(e.key===KEY){var t=read();apply(t);select.value=t;}});
    wrap.appendChild(select);document.body.appendChild(wrap);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
  window.EquadisTheme={THEMES:THEMES,get:read,set:function(t){if(THEMES.indexOf(t)>-1){apply(t);try{localStorage.setItem(KEY,t);}catch(e){}}}};
})();
