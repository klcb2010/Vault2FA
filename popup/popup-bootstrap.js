(function(){
  // Load the heavy popup scripts only after the document fired `load`.
  // Firefox shows the browser-action panel after `load` (or a 200ms grace
  // period), so a cheap initial load makes the first toolbar click reveal the
  // panel immediately instead of finishing only on a second click.
  var files = ['../third-party/polyfill.min.js', '../locales/i18n.js', 'popup.js'];
  function loadNext(index){
    if(index >= files.length) return;
    var script = document.createElement('script');
    script.src = files[index];
    script.onload = function(){ loadNext(index + 1); };
    script.onerror = function(){ loadNext(index + 1); };
    document.body.appendChild(script);
  }
  function start(){ loadNext(0); }
  if(document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
})();
