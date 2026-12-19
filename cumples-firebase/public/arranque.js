// Si tras unos segundos la app no ha arrancado, explica qué revisar (el módulo principal puede haber fallado al cargar).
setTimeout(() => {
  const c = document.querySelector('#app .cargando');
  if (c) c.textContent = 'No se ha podido cargar la app. Comprueba tu conexión y que has rellenado public/firebase-config.js (pulsa F12 para ver el error en la consola).';
}, 8000);
