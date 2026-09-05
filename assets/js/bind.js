/* ===== Guarda de listener delegado — liga uma vez só =====

   GOTCHA real, custou um bug no `parking/html`: o container `#page` sobrevive
   ao re-render, e as páginas redesenham a si mesmas a cada mutação da store e a
   cada troca de idioma. Se o `addEventListener` for religado dentro do render,
   cada render acumula mais um handler: no segundo clique o acordeão abre e
   fecha no mesmo toque, o modal abre e fecha, o item da aba pisca.

   `Bind.once(chave, fn)` executa `fn` uma vez só na vida da página. Todo
   listener delegado das páginas passa por aqui — inclusive os registrados no
   topo do script da página, para a intenção ficar explícita no código.

   Este arquivo carrega no <head>, antes do script de cada página, porque o
   `layout.js` (que reexporta isto como `UI.bindOnce`) só entra no fim do
   <body>. */
(function (global) {
  const done = {};

  function once(key, fn) {
    if (done[key]) return false;
    done[key] = true;
    fn();
    return true;
  }

  global.Bind = { once: once, has: (key) => !!done[key] };
})(window);
