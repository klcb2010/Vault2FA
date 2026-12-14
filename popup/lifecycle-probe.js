(function(){
  var startedAt = Date.now();
  var buffered = [];
  var shown = document.visibilityState === 'visible';
  function record(stage, extra){
    var entry = Object.assign({
      stage: stage,
      atMs: Math.round(performance.now()),
      nowMs: Date.now(),
      readyState: document.readyState,
      visibility: document.visibilityState,
      width: window.innerWidth,
      height: window.innerHeight,
      href: location.href,
      timeOrigin: Math.round(performance.timeOrigin || 0),
    }, extra || {});
    buffered.push(entry);
    try { console.info('[POPUP-LIFECYCLE]', stage, entry); } catch(_) {}
  }
  function flush(){
    if(!buffered.length) return;
    var payload = { entries: buffered, startedAt: startedAt };
    buffered = [];
    try {
      if(window.browser && browser.runtime && browser.runtime.sendMessage){
        browser.runtime.sendMessage({ action: 'logPopupLifecycle', payload: payload }).catch(function(){});
      }
    } catch(_) {}
  }
  record('document-start', {});
  window.addEventListener('pageshow', function(e){ record('pageshow', { persisted: !!e.persisted }); flush(); });
  window.addEventListener('pagehide', function(e){ record('pagehide', { persisted: !!e.persisted }); flush(); });
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState === 'visible') shown = true;
    record('visibilitychange', {});
    if(document.visibilityState !== 'visible') flush();
  });
  window.addEventListener('error', function(e){
    record('error', { message: String(e.message || ''), filename: String(e.filename || ''), lineno: e.lineno || 0 });
    flush();
  });
  window.addEventListener('unhandledrejection', function(e){
    record('unhandledrejection', { reason: String(e.reason) });
    flush();
  });
  window.setTimeout(function(){
    if(shown){
      record('panel-visible', { firstPaintMs: Math.round(performance.now()) });
    } else {
      // The popup document exists but the Firefox panel never became visible.
      record('panel-never-shown', { firstPaintMs: Math.round(performance.now()) });
    }
    flush();
  }, 700);
})();
