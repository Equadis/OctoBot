/* One-time import of browser-local data (saved builds, outfits, preferences) from the old GitHub Pages origin.
   Runs only on equadis.dev, once per browser, and never overwrites anything that already exists here.
   Covers localStorage (octobot-* / octosim.*) and the Gear Planner build library (IndexedDB octosim-build-library). */
(function(){
  if(location.hostname!=='equadis.dev')return;
  var SOURCE='https://equadis.github.io',DONE='octobot-migrated-from-pages',DB='octosim-build-library';
  try{if(localStorage.getItem(DONE))return;}catch(e){return;}
  var frame=document.createElement('iframe'),timer;
  frame.hidden=true;frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
  function finish(){clearTimeout(timer);window.removeEventListener('message',onMessage);frame.remove();}

  /* Same schema the Gear Planner creates (sim/core/build-library.mjs, version 2). Existing ids and meta keys are kept. */
  function importLibrary(idb){
    return new Promise(function(resolve){
      if(!idb||!Array.isArray(idb.builds)||!idb.builds.length||!window.indexedDB)return resolve(0);
      var open=indexedDB.open(DB,2);
      open.onupgradeneeded=function(ev){
        if(ev.oldVersion!==0)return; /* an existing database is the app's to upgrade */
        var db=open.result,store=db.createObjectStore('builds',{keyPath:'id'});store.createIndex('classId','classId');db.createObjectStore('meta');
      };
      open.onerror=open.onblocked=function(){resolve(0);};
      open.onsuccess=function(){
        var db=open.result,added=0;
        try{
          var tx=db.transaction(['builds','meta'],'readwrite'),builds=tx.objectStore('builds'),meta=tx.objectStore('meta');
          idb.builds.forEach(function(r){
            if(!r||typeof r.id!=='string'||typeof r.classId!=='string')return;
            var req=builds.add(r);req.onsuccess=function(){added++;};req.onerror=function(ev){ev.preventDefault();};
          });
          (idb.meta||[]).forEach(function(p){
            if(!Array.isArray(p)||typeof p[0]!=='string')return;
            var req=meta.add(p[1],p[0]);req.onerror=function(ev){ev.preventDefault();};
          });
          tx.oncomplete=function(){db.close();resolve(added);};
          tx.onerror=tx.onabort=function(){db.close();resolve(0);};
        }catch(err){db.close();resolve(0);}
      };
    });
  }

  function onMessage(e){
    if(e.origin!==SOURCE||e.source!==frame.contentWindow||!e.data||e.data.type!=='octobot-migrate-data')return;
    var imported=0,entries=e.data.entries||{};
    try{
      Object.keys(entries).forEach(function(k){
        if(!/^(octobot-|octosim\.)/.test(k)||typeof entries[k]!=='string'||localStorage.getItem(k)!==null)return;
        localStorage.setItem(k,entries[k]);imported++;
      });
    }catch(err){finish();return;}
    importLibrary(e.data.idb).then(function(added){
      try{localStorage.setItem(DONE,String(Date.now()));}catch(err){}
      finish();
      if(imported+added>0)location.reload();
    });
  }
  window.addEventListener('message',onMessage);
  frame.addEventListener('load',function(){frame.contentWindow.postMessage({type:'octobot-migrate-request'},SOURCE);});
  frame.src=SOURCE+'/OctoBot/storage-bridge.html';
  timer=setTimeout(finish,15000);
  function attach(){document.body.appendChild(frame);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach);else attach();
})();
