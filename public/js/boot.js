// Escolhe a interface antes do CSS ser aplicado, para a tela não "pular".
// Prioridade: ?modo= no endereço > escolha salva em Ajustes > detecção da TV.
// Celular e computador usam a mesma interface 'web', que se adapta à largura.
(function () {
  var mode = new URLSearchParams(location.search).get('modo');
  var saved = null;
  try { saved = localStorage.getItem('gnztv:interface'); } catch (e) { /* bloqueado */ }
  var isTv = /Web0S|webOS|SMART-?TV|Tizen|GoogleTV|Android TV/i.test(navigator.userAgent);
  var ui = mode === 'tv' ? 'tv' : mode ? 'web' : saved || (isTv ? 'tv' : 'web');
  document.documentElement.dataset.ui = ui === 'tv' ? 'tv' : 'web';
  // Telas largas (TV e computador) usam o menu lateral e o destaque no topo.
  var large = matchMedia('(min-width: 1024px)');
  function apply() { document.documentElement.classList.toggle('wide', ui === 'tv' || large.matches); }
  large.addEventListener('change', apply);
  apply();
})();
