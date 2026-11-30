/* One-time import of browser-local data (saved builds, outfits, preferences) from the old GitHub Pages origin.
   Runs only on equadis.dev, once per browser, and never overwrites a key that already exists here. */
(function(){
  if(location.hostname!=='equadis.dev')return;
  var SOURCE='https://equadis.github.io',DONE='octobot-migrated-from-pages';
  try{if(localStorage.getItem(DONE))return;}catch(e){return;}
  var frame=document.createElement('iframe'),timer;
  frame.hidden=true;frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
  function finish(){clearTimeout(timer);window.removeEventListener('message',onMessage);frame.remove();}
  function onMessage(e){
    if(e.origin!==SOURCE||e.source!==frame.contentWindow||!e.data||e.data.type!=='octobot-migrate-data')return;
    var imported=0,entries=e.data.entries||{};
    try{
      Object.keys(entries).forEach(function(k){
        if(!/^(octobot-|octosim\.)/.test(k)||typeof entries[k]!=='string'||localStorage.getItem(k)!==null)return;
        localStorage.setItem(k,entries[k]);imported++;
      });
      localStorage.setItem(DONE,String(Date.now()));
    }catch(err){finish();return;}
    finish();
    if(imported>0)location.reload();
  }
  window.addEventListener('message',onMessage);
  frame.addEventListener('load',function(){frame.contentWindow.postMessage({type:'octobot-migrate-request'},SOURCE);});
  frame.src=SOURCE+'/OctoBot/storage-bridge.html';
  timer=setTimeout(finish,10000);
  document.addEventListener('DOMContentLoaded',function(){document.body.appendChild(frame);});
  if(document.readyState!=='loading')document.body.appendChild(frame);
})();
