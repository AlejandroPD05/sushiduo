// Se ejecuta antes del primer fotograma. Quien no tiene cuenta abierta en este
// teléfono llega a la portada, que es de noche: así no hay un destello claro antes.
// La entrada animada solo se marca la primera vez de cada sesión.
;(function () {
  var root = document.documentElement
  try {
    if (localStorage.getItem('sushiduo:cuenta')) return
    root.setAttribute('data-night', '')
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!calm && !sessionStorage.getItem('sushiduo:entrada')) root.setAttribute('data-intro', '')
  } catch {
    root.setAttribute('data-night', '')
  }
})()
