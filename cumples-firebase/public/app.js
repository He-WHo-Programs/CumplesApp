import {
  auth, db, emuladores, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, updateProfile,
  reauthenticateWithCredential, EmailAuthProvider, deleteUser, sendPasswordResetEmail, updatePassword,
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, where, writeBatch, serverTimestamp
} from './fb.js';
import { firebaseConfig } from './firebase-config.js';
import { administradores } from './administradores.js';
import { CATEGORIAS, COMPARAR } from './tiendas.js';

const $ = s => document.querySelector(s);
const app = $('#app');

let usuario;                 // undefined = comprobando, null = sin sesión, objeto = sesión iniciada
let listas = [];             // mis listas (índice privado)
let actual = null;           // lista abierta con sus personas y regalos
let vista = '';              // 'auth' | 'inicio' | 'lista'
let registrando = false, autoAbrir = true;
let desMis = null, subsLista = [];
const AVISO_REGLAS = 'No se pudo guardar. Si acabas de actualizar la app, falta publicar también las reglas de la base de datos (archivo firestore.rules).';
const catSel = {};            // tipo elegido (chips) para el próximo regalo de cada lista
const tiendasAbiertas = new Set(); // regalos cuyo panel de tiendas está desplegado
const OPCIONES_TIPO = [['', 'Sin tipo'], ...Object.entries(CATEGORIAS).map(([k, c]) => [k, `${c.icono} ${c.nombre}`])];
const borradores = {};       // texto a medias en "añadir regalo", para no perderlo al refrescar

// ---------- Utilidades ----------
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...hijos);
  return e;
}
const limpiar = (s, max = 80) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const nombreCompleto = p => [p.nombre, p.apellido1, p.apellido2].filter(Boolean).join(' ');
const nombreUsuario = () => limpiar(usuario.displayName || (usuario.email || 'Alguien').split('@')[0], 60);
const ultimoEmail = {
  get() { try { return localStorage.getItem('ultimoEmail') || ''; } catch { return ''; } },
  set(v) { try { localStorage.setItem('ultimoEmail', v); } catch {} }
};

const ayudaVista = {
  get() { try { return localStorage.getItem('ayudaVista') === '1'; } catch { return true; } },
  set() { try { localStorage.setItem('ayudaVista', '1'); } catch {} }
};
// Campo de contraseña con un botón (ojo) para verla mientras se escribe
function campoClave(input) {
  const ojo = el('button', { type: 'button', class: 'ojo', title: 'Mostrar contraseña', 'aria-label': 'Mostrar contraseña', 'aria-pressed': 'false', textContent: '👁' });
  ojo.onclick = () => {
    const ver = input.type === 'password';
    input.type = ver ? 'text' : 'password';
    ojo.textContent = ver ? '🙈' : '👁';
    const t = ver ? 'Ocultar contraseña' : 'Mostrar contraseña';
    ojo.title = t; ojo.setAttribute('aria-label', t); ojo.setAttribute('aria-pressed', String(ver));
    input.focus();
  };
  return el('div', { class: 'campo-clave' }, input, ojo);
}
function mostrarAyuda() {
  $('#ayudaCuerpo').replaceChildren(
    el('h3', { textContent: '🎈 ¿Cómo funciona?' }),
    el('ol', { class: 'guia' },
      el('li', {}, el('b', { textContent: 'Crea un grupo o únete a uno. ' }), 'Un grupo es el sitio donde compartís vuestras listas (por ejemplo, tu familia). Quien lo crea recibe un código para invitar a los demás.'),
      el('li', {}, el('b', { textContent: 'Crea tu lista de regalos. ' }), 'Dentro del grupo, pulsa «Nueva lista de regalos» y apunta lo que te gustaría recibir. Solo tú puedes añadirle regalos.'),
      el('li', {}, el('b', { textContent: 'Mira las listas de los demás. ' }), 'Cuando compres un regalo, pulsa «Quitar»: dejará de verse para el resto, así nadie lo repite.'),
      el('li', {}, el('b', { textContent: 'Tú lo ves todo. ' }), 'En tu propia lista siempre ves todos tus regalos, aunque otros los hayan quitado. ¡Así te llevas la sorpresa!'),
      el('li', {}, el('b', { textContent: 'Todo en directo. ' }), 'Los cambios aparecen al instante en el móvil o el ordenador de los demás.')),
    el('p', { class: 'nota', textContent: 'Consejo: en el móvil, abre el menú del navegador y elige «Añadir a pantalla de inicio» para tenerla como una app.' }));
  $('#ayuda').showModal();
}
$('#ayudaBtn').onclick = mostrarAyuda;
$('#ayudaCerrar').onclick = () => $('#ayuda').close();

function aviso(msg) {
  const a = $('#aviso'); a.textContent = msg; a.classList.add('ver');
  clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove('ver'), 3200);
}
function confeti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const iconos = ['🎉', '🎈', '✨', '🎊', '⭐', '💖'], capa = el('div', { class: 'confeti' });
  for (let i = 0; i < 20; i++) {
    const s = el('span', { textContent: iconos[i % iconos.length] });
    s.style.setProperty('--x', Math.random() * 95 + 'vw');
    s.style.setProperty('--d', 1 + Math.random() * 0.9 + 's');
    s.style.setProperty('--r', Math.random() * 720 - 360 + 'deg');
    s.style.animationDelay = Math.random() * 0.3 + 's';
    capa.append(s);
  }
  document.body.append(capa); setTimeout(() => capa.remove(), 2600);
}

const MENSAJES = {
  'auth/invalid-credential': 'Email o contraseña incorrectos', 'auth/wrong-password': 'Email o contraseña incorrectos',
  'auth/user-not-found': 'Email o contraseña incorrectos', 'auth/invalid-email': 'Email no válido',
  'auth/email-already-in-use': 'Ese email ya está registrado', 'auth/weak-password': 'La contraseña es demasiado débil',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.', 'auth/network-request-failed': 'Sin conexión con el servidor',
  'auth/requires-recent-login': 'Vuelve a entrar y repite la operación', 'auth/operation-not-allowed': 'El acceso con email no está activado en Firebase (mira el README)',
  'auth/user-disabled': 'Esta cuenta está desactivada', 'permission-denied': 'No tienes permiso para hacer eso',
  'unavailable': 'Sin conexión con el servidor', 'not-found': 'No encontrado'
};
const msgError = e => MENSAJES[e && e.code] || (e instanceof Error && !e.code ? e.message : 'Algo ha ido mal. Inténtalo de nuevo.');
const intentar = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); aviso(msgError(e)); } };

function cab({ titulo = '🎁 Mis Regalos', atras = false, salir = false } = {}) {
  $('#titulo').textContent = titulo; document.title = titulo;
  $('#atras').hidden = !atras; $('#salir').hidden = !salir; $('#estado').textContent = '';
}
function irA(h) { if ((location.hash || '#/') === h) route(); else location.hash = h; }
$('#atras').onclick = () => irA('#/');
$('#salir').onclick = intentar(async () => { await signOut(auth); irA('#/'); });
const estadoRed = () => { if (vista === 'lista') $('#estado').textContent = navigator.onLine ? '● En vivo' : '○ Sin conexión'; };
addEventListener('online', estadoRed); addEventListener('offline', estadoRed);

// ---------- Acceso ----------
function guardarEnNavegador(id, password, name) { // el gestor de contraseñas del navegador ofrece guardarlas; la app NO las guarda
  try {
    if (window.PasswordCredential && navigator.credentials) {
      const r = navigator.credentials.store(new PasswordCredential({ id, password, name }));
      if (r && r.catch) r.catch(() => {});
    }
  } catch {}
}
function pintarAuth(modo = 'entrar') {
  vista = 'auth';
  const reg = modo === 'registro';
  const err = el('p', { class: 'error' });
  const nombre = el('input', { name: 'name', 'aria-label': 'Tu nombre', placeholder: 'Tu nombre', autocomplete: 'name', maxLength: 60, required: true });
  const email = el('input', { type: 'email', name: 'username', 'aria-label': 'Email', placeholder: 'Email', autocomplete: 'username', maxLength: 254, required: true, value: ultimoEmail.get() });
  const clave = el('input', { type: 'password', name: 'password', 'aria-label': 'Contraseña', placeholder: reg ? 'Contraseña (mínimo 8 caracteres)' : 'Contraseña', autocomplete: reg ? 'new-password' : 'current-password', minLength: reg ? 8 : 1, maxLength: 200, required: true });
  const boton = el('button', { class: 'primario', type: 'submit', textContent: reg ? 'Crear cuenta' : 'Entrar' });
  const form = el('form', { class: 'tarjeta auth' },
    el('h2', { textContent: reg ? 'Crear cuenta' : 'Entrar' }),
    el('p', { class: 'nota', textContent: reg ? 'Crea tu cuenta para guardar tus listas y compartirlas con tu gente.' : 'Usa el email y la contraseña con los que te registraste.' }),
    ...(reg ? [nombre] : []), email, campoClave(clave), err, boton,
    el('button', { class: 'enlace', type: 'button', textContent: reg ? 'Ya tengo cuenta' : 'No tengo cuenta', onclick: () => pintarAuth(reg ? 'entrar' : 'registro') }),
    ...(reg ? [] : [el('button', { class: 'enlace', type: 'button', textContent: '¿Has olvidado tu contraseña?', onclick: () => recuperar(email.value) })]),
    el('p', { class: 'nota', textContent: 'Tu email solo se usa para iniciar sesión.' }));
  form.onsubmit = async e => {
    e.preventDefault(); err.textContent = ''; boton.disabled = true;
    const em = email.value.trim();
    try {
      if (reg) {
        if (clave.value.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres');
        registrando = true; // evita arrancar la app antes de guardar el nombre
        const cred = await createUserWithEmailAndPassword(auth, em, clave.value);
        await updateProfile(cred.user, { displayName: limpiar(nombre.value, 60) || em.split('@')[0] });
        usuario = auth.currentUser; registrando = false;
        ultimoEmail.set(em.toLowerCase()); guardarEnNavegador(em, clave.value, nombre.value);
        alEntrar();
      } else {
        await signInWithEmailAndPassword(auth, em, clave.value);
        ultimoEmail.set(em.toLowerCase()); guardarEnNavegador(em, clave.value, '');
      }
    } catch (x) { registrando = false; err.textContent = msgError(x); }
    finally { boton.disabled = false; }
  };
  cab();
  app.replaceChildren(el('div', { class: 'hero' }, el('div', { class: 'hero-emoji', textContent: '🎂' }),
    el('p', { class: 'hero-titulo', textContent: '¡Feliz cumple!' }),
    el('p', { textContent: 'Apunta lo que te gustaría recibir y compártelo con tu familia.' })),
    el('ol', { class: 'pasos' },
      el('li', {}, el('span', { class: 'paso-ico', textContent: '🎁' }), el('b', { textContent: 'Apunta' }), el('span', { textContent: 'Haz tu lista de regalos' })),
      el('li', {}, el('span', { class: 'paso-ico', textContent: '👥' }), el('b', { textContent: 'Comparte' }), el('span', { textContent: 'Invita a tu gente con un código' })),
      el('li', {}, el('span', { class: 'paso-ico', textContent: '🎉' }), el('b', { textContent: 'Sorpréndete' }), el('span', { textContent: 'Ellos eligen y tú lo ves todo' }))),
    form);
}

// Recuperar (olvidada) o reemplazar (cambiar estando dentro) la contraseña
function recuperar(emailActual) {
  dialogo('Recuperar contraseña', [['email', 'Escribe tu email y te enviaremos un enlace para elegir una contraseña nueva', emailActual, 'email', 'username']], async d => {
    const em = limpiar(d.email, 254); if (!em) throw new Error('Escribe tu email');
    try { await sendPasswordResetEmail(auth, em); }
    catch (e) { if (e.code !== 'auth/user-not-found') throw e; } // misma respuesta exista o no la cuenta
    aviso('Si hay una cuenta con ese email, te hemos enviado un enlace. Mira también el correo no deseado.');
  }, 'Te llegará un correo con un enlace para elegir una contraseña nueva.');
}
async function reautenticar(clave) {
  try { await reauthenticateWithCredential(usuario, EmailAuthProvider.credential(usuario.email, clave)); }
  catch (e) { if (e.code === 'auth/invalid-credential' || e.code === 'auth/wrong-password') throw new Error('La contraseña no es correcta'); throw e; }
}
function cambiarClave() {
  dialogo('Cambiar mi contraseña', [
    ['actual', 'Contraseña actual', '', 'password', 'current-password'],
    ['nueva', 'Contraseña nueva (mínimo 8 caracteres)', '', 'password', 'new-password'],
    ['repite', 'Repite la contraseña nueva', '', 'password', 'new-password']], async d => {
    if (d.nueva.length < 8) throw new Error('La contraseña nueva debe tener al menos 8 caracteres');
    if (d.nueva !== d.repite) throw new Error('Las contraseñas nuevas no coinciden');
    if (d.nueva === d.actual) throw new Error('La nueva contraseña debe ser distinta de la actual');
    await reautenticar(d.actual);
    await updatePassword(auth.currentUser, d.nueva);
    guardarEnNavegador(usuario.email, d.nueva, nombreUsuario());
    aviso('Contraseña cambiada ✔');
  }, 'Para cambiarla necesitamos tu contraseña actual. La nueva debe tener al menos 8 caracteres.');
}

// ---------- Rutas ----------
function cerrarLista() { subsLista.forEach(f => f()); subsLista = []; actual = null; if (vista === 'lista') vista = ''; }
function route() {
  cerrarLista();
  if (usuario === undefined) return;
  const h = location.hash.slice(1) || '/';
  const inv = /^\/unirse\/([A-Za-z0-9]+)/.exec(h);
  if (!usuario) return pintarAuth(); // el enlace de invitación sigue en la dirección: tras entrar se usa solo
  if (inv) { cab(); app.replaceChildren(el('p', { class: 'vacio', textContent: '🎈 Uniéndote a la lista…' })); return unirse(inv[1]); }
  const m = /^\/lista\/(\w+)/.exec(h);
  if (m) return abrirLista(m[1]);
  pintarInicio();
}
addEventListener('hashchange', route);

function alEntrar() { suscribirMisListas(); route(); }
const configurado = emuladores || !String(firebaseConfig.apiKey).startsWith('PEGA');
if (configurado) onAuthStateChanged(auth, u => {
  usuario = u;
  if (!u) { if (desMis) { desMis(); desMis = null; } listas = []; autoAbrir = true; return route(); }
  if (!registrando) alEntrar();
});

function suscribirMisListas() {
  if (desMis) desMis();
  desMis = onSnapshot(query(collection(db, 'usuarios', usuario.uid, 'misListas'), orderBy('creado')), snap => {
    listas = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const primera = autoAbrir; autoAbrir = false;
    if (vista !== 'inicio') return;
    if (primera && listas.length === 1 && !location.hash.slice(1).replace('/', '')) { location.hash = '#/lista/' + listas[0].id; return; }
    pintarInicio();
  }, e => { console.error(e); aviso(msgError(e)); });
}

// ---------- Listas: crear y unirse ----------
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I/L
function generarCodigo() {
  let c = '';
  while (c.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) { if (b < 248 && c.length < 8) c += ALFABETO[b % 31]; }
  return c;
}
async function crearLista(nombreCrudo) {
  const nombre = limpiar(nombreCrudo, 60);
  if (!nombre) throw new Error('Escribe un nombre para la lista');
  if (listas.length >= 20) throw new Error('Has alcanzado el máximo de listas');
  for (let intento = 0; intento < 5; intento++) {
    const codigo = generarCodigo(), lref = doc(collection(db, 'listas')), uid = usuario.uid;
    const lote = writeBatch(db);
    lote.set(lref, { nombre, codigo, creador: uid, creado: serverTimestamp() });
    lote.set(doc(db, 'codigos', codigo), { listaId: lref.id });
    lote.set(doc(db, 'listas', lref.id, 'miembros', uid), { nombre: nombreUsuario(), codigo, desde: serverTimestamp() });
    lote.set(doc(db, 'usuarios', uid, 'misListas', lref.id), { nombre, codigo, creado: serverTimestamp() });
    try { await lote.commit(); return { id: lref.id, nombre, codigo }; }
    catch (e) { if (e.code === 'permission-denied' && intento < 4) continue; throw e; } // código repetido: probar otro
  }
}
async function unirseConCodigo(crudo) {
  const codigo = String(crudo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (codigo.length !== 8) throw new Error('Código no válido');
  const c = await getDoc(doc(db, 'codigos', codigo)).catch(() => null);
  if (!c || !c.exists()) throw new Error('Código no válido');
  const listaId = c.data().listaId, uid = usuario.uid;
  const yo = await getDoc(doc(db, 'listas', listaId, 'miembros', uid));
  if (!yo.exists()) await setDoc(doc(db, 'listas', listaId, 'miembros', uid), { nombre: nombreUsuario(), codigo, desde: serverTimestamp() }).catch(e => {
    if (e.code === 'permission-denied') throw new Error('Código no válido'); throw e; });
  const l = await getDoc(doc(db, 'listas', listaId));
  const nombre = l.data().nombre;
  await setDoc(doc(db, 'usuarios', uid, 'misListas', listaId), { nombre, codigo, creado: serverTimestamp() });
  return { id: listaId, nombre };
}
async function unirse(codigo) {
  try {
    const l = await unirseConCodigo(codigo);
    aviso('Te has unido a "' + l.nombre + '"'); confeti();
    irA('#/lista/' + l.id);
  } catch (e) { console.error(e); aviso(msgError(e)); irA('#/'); }
}

// ---------- Inicio ----------
function formSimple(titulo, placeholder, boton, fn, ayuda) {
  const input = el('input', { placeholder, 'aria-label': titulo, maxLength: 60, required: true });
  const form = el('form', { class: 'simple' }, input, el('button', { class: 'primario', type: 'submit', textContent: boton }));
  form.onsubmit = intentar(async e => { e.preventDefault(); await fn(input.value); input.value = ''; });
  return el('div', { class: 'tarjeta' }, el('h3', { textContent: titulo }), ...(ayuda ? [el('p', { class: 'nota', textContent: ayuda })] : []), form);
}
function pintarInicio() {
  vista = 'inicio'; cab({ salir: true });
  const cont = el('div', {}, el('p', { class: 'saludo', textContent: `Hola, ${nombreUsuario()} 🎈` }));
  if (!ayudaVista.get()) cont.append(el('div', { class: 'aviso-ayuda' },
    el('span', { textContent: '👋 ¿Primera vez por aquí? Mira en un minuto cómo funciona.' }),
    el('button', { class: 'secundario', textContent: 'Ver cómo funciona', onclick: () => { ayudaVista.set(); pintarInicio(); mostrarAyuda(); } }),
    el('button', { class: 'icono', title: 'Ocultar este aviso', 'aria-label': 'Ocultar este aviso', textContent: '✕', onclick: () => { ayudaVista.set(); pintarInicio(); } })));
  cont.append(el('h2', { class: 'seccion', textContent: '👥 Tus grupos' }),
    el('p', { class: 'nota', textContent: 'Un grupo es el sitio donde compartís vuestras listas de regalos: por ejemplo, tu familia o tus amigos.' }));
  if (!listas.length) cont.append(el('p', { class: 'vacio', textContent: 'Aún no estás en ningún grupo. Crea uno o únete con el código que te hayan pasado.' }));
  for (const [i, l] of listas.entries()) cont.append(el('div', { class: 'tarjeta grupo c' + (i % 5) },
    el('button', { class: 'abrir-grupo', title: 'Abrir este grupo', onclick: () => { location.hash = '#/lista/' + l.id; } },
      el('strong', { textContent: l.nombre }), el('span', { class: 'suave', textContent: 'Abrir →' })),
    el('button', { class: 'secundario btn-salir-grupo-fila', title: 'Dejar de ver este grupo', 'aria-label': `Salir del grupo ${l.nombre}`, textContent: '🚪 Salir', onclick: intentar(() => salirDelGrupo(l.id, l.nombre)) })));
  cont.append(
    formSimple('Crear un grupo nuevo', 'Nombre del grupo (ej. Familia)', 'Crear', async v => { const l = await crearLista(v); confeti(); irA('#/lista/' + l.id); },
      'Tú lo creas y después invitas a los demás con un código.'),
    formSimple('Unirme a un grupo con un código', 'Código de 8 caracteres', 'Unirme', v => unirse(v),
      'Pídele el código (o el enlace) a quien creó el grupo.'),
    el('h2', { class: 'seccion', textContent: '⚙️ Tu cuenta' }),
    el('div', { class: 'barra' },
      el('button', { class: 'secundario', textContent: '🔑 Cambiar mi contraseña', title: 'Elige una contraseña nueva', onclick: cambiarClave }),
      el('button', { class: 'secundario', textContent: '📤 Compartir la app', title: 'Envía la dirección de la app a más gente', onclick: compartirApp }),
      el('button', { class: 'secundario', textContent: '❓ Cómo funciona', title: 'Ver la guía rápida', onclick: mostrarAyuda })),
    el('button', { class: 'enlace peligro', textContent: 'Borrar mi cuenta', title: 'Elimina tu cuenta y tus listas de regalos', onclick: borrarCuenta }));
  app.replaceChildren(cont);
}
function borrarCuenta() {
  if (!confirm('Se borrará tu cuenta y también TUS listas de regalos (con sus regalos). Las listas compartidas seguirán existiendo para los demás. ¿Continuar?')) return;
  dialogo('Borrar mi cuenta', [['clave', 'Escribe tu contraseña para confirmar', '', 'password']], async d => {
    await reautenticar(d.clave);
    const uid = usuario.uid;
    if (desMis) { desMis(); desMis = null; } cerrarLista();
    const snap = await getDocs(collection(db, 'usuarios', uid, 'misListas'));
    // 1) borrar mis listas de regalos (y sus regalos, públicos y privados) en cada lista compartida
    for (const m of snap.docs) {
      try {
        const [ps, rs, pv, ms] = await Promise.all([
          getDocs(query(collection(db, 'listas', m.id, 'personas'), where('creador', '==', uid))),
          getDocs(query(collection(db, 'listas', m.id, 'regalos'), where('duenoId', '==', uid))),
          getDocs(collection(db, 'listas', m.id, 'privados', uid, 'regalos')),
          getDocs(query(collection(db, 'listas', m.id, 'tiendasNo'), where('por', '==', uid))).catch(() => ({ docs: [] }))]);
        const docs = [...ps.docs, ...rs.docs, ...pv.docs, ...ms.docs];
        for (let i = 0; i < docs.length; i += 400) { const l = writeBatch(db); docs.slice(i, i + 400).forEach(d => l.delete(d.ref)); await l.commit(); }
      } catch (e) { console.error(e); }
    }
    // 2) dejar las listas y borrar el índice propio
    const lote = writeBatch(db);
    snap.docs.forEach(m => { lote.delete(doc(db, 'listas', m.id, 'miembros', uid)); lote.delete(m.ref); });
    await lote.commit();
    await deleteUser(auth.currentUser);
    irA('#/'); aviso('Cuenta borrada');
  }, 'Se borrará tu cuenta y tus listas de regalos. Esta acción no se puede deshacer.');
}

// ---------- Una lista ----------
const subcol = (lid, n) => collection(db, 'listas', lid, n);
function abrirLista(lid) {
  vista = 'lista';
  actual = { id: lid, nombre: '', codigo: '', miembros: 0, personas: [], regalos: [], privados: [], marcas: [], listo: false };
  cab({ titulo: '…', atras: true, salir: true });
  app.replaceChildren(el('p', { class: 'vacio', textContent: '🎈 Cargando la lista…' }));
  const mia = actual;
  const falla = e => { if (actual !== mia) return; console.error(e); aviso(e.code === 'permission-denied' ? 'No tienes acceso a esa lista' : msgError(e)); irA('#/'); };
  const solo = fn => snap => { if (actual === mia) fn(snap); };
  subsLista.push(
    onSnapshot(doc(db, 'listas', lid), solo(s => {
      if (!s.exists()) return falla({ code: 'not-found' });
      Object.assign(mia, { nombre: s.data().nombre, codigo: s.data().codigo, listo: true }); pintarLista();
    }), falla),
    onSnapshot(subcol(lid, 'miembros'), solo(s => { mia.miembros = s.size; pintarLista(); }), falla),
    onSnapshot(query(subcol(lid, 'personas'), orderBy('creado')), solo(s => { mia.personas = s.docs.map(d => ({ id: d.id, ...d.data() })); pintarLista(); }), falla),
    onSnapshot(query(subcol(lid, 'regalos'), orderBy('creado')), solo(s => { mia.regalos = s.docs.map(d => ({ id: d.id, ...d.data() })); pintarLista(); }), falla),
    // copia privada: los regalos de MIS listas, que nadie puede quitarme
    onSnapshot(query(collection(db, 'listas', lid, 'privados', usuario.uid, 'regalos'), orderBy('creado')), solo(s => { mia.privados = s.docs.map(d => ({ id: d.id, ...d.data() })); pintarLista(); }), falla),
    // marcas colaborativas "no está en esta tienda" (si las reglas nuevas aún no están publicadas, esta función no se activa, pero la app sigue funcionando)
    onSnapshot(subcol(lid, 'tiendasNo'), solo(s => { mia.marcas = s.docs.map(d => ({ id: d.id, ...d.data() })); pintarLista(); }), e => { if (e.code !== 'permission-denied') falla(e); }));
}
let pendientePintar = false;
function pintarLista() { // junta varios cambios seguidos en un solo dibujado
  if (pendientePintar) return; pendientePintar = true;
  queueMicrotask(() => { pendientePintar = false; if (vista === 'lista' && actual && actual.listo) dibujarLista(); });
}
function copiar(texto, msg = 'Enlace copiado') {
  if (navigator.clipboard) navigator.clipboard.writeText(texto).then(() => aviso(msg), () => aviso(texto));
  else aviso(texto);
}
const esAdmin = () => !!usuario && administradores.some(a => { const x = String(a).trim(); return x && (x.toLowerCase() === String(usuario.email || '').toLowerCase() || x === usuario.uid); });
// Sugerencias de tiendas: solo se enseñan a quien mira la lista, nunca a su dueño
async function marcarNoEsta(lid, r, t) {
  try {
    await setDoc(doc(db, 'listas', lid, 'tiendasNo', `${r.id}_${t.id}`), { regaloId: r.id, personaId: r.personaId || '', tienda: t.id, por: usuario.uid, nombre: nombreUsuario(), creado: serverTimestamp() });
  } catch (e) { throw e.code === 'permission-denied' ? new Error(AVISO_REGLAS) : e; }
  aviso(`Marcado: no está en ${t.nombre}. Cualquiera puede reactivarlo.`);
}
function panelTiendas(r, cat, lid, marcadas) {
  const q = encodeURIComponent(r.nombre);
  const enlace = (t, extra = '') => el('a', { class: 'tienda' + extra, href: t.url.replace('{q}', q), target: '_blank', rel: 'noopener noreferrer', textContent: t.nombre });
  const celdas = cat.tiendas.map(t => {
    const key = `${r.id}_${t.id}`, marca = marcadas.get(key);
    if (marca) return el('div', { class: 'tienda-celda' },   // marcada como "no está": sin enlace, no se puede usar
      el('span', { class: 'tienda off', role: 'link', 'aria-disabled': 'true', title: `${marca.nombre || 'Alguien'} ha marcado que no está en ${t.nombre}`, textContent: `${t.nombre} ✗` }),
      el('button', { class: 'mini', type: 'button', title: `Reactivar: sí que está en ${t.nombre}`, 'aria-label': `Reactivar ${t.nombre}`, textContent: '↩ Reactivar', onclick: intentar(() => deleteDoc(doc(db, 'listas', lid, 'tiendasNo', key))) }));
    return el('div', { class: 'tienda-celda' }, enlace(t),
      el('button', { class: 'mini', type: 'button', title: `Márcalo si ya has mirado y no está en ${t.nombre}: se desactivará para todos`, 'aria-label': `No está en ${t.nombre}`, textContent: '🚫 No está', onclick: intentar(() => marcarNoEsta(lid, r, t)) }));
  });
  const todas = cat.tiendas.every(t => marcadas.has(`${r.id}_${t.id}`));
  return el('div', { class: 'tiendas' },
    el('p', { class: 'nota', textContent: `Dónde conseguir «${r.nombre}»:` }),
    el('div', { class: 'tiendas-lista' }, ...celdas, enlace({ nombre: '🔎 Comparar precios', url: COMPARAR }, ' comparar')),
    ...(todas ? [el('p', { class: 'nota aviso-todas', textContent: 'Parece que no está en ninguna de estas tiendas. Prueba con «Comparar precios».' })] : []),
    el('p', { class: 'nota', textContent: 'Son búsquedas con el nombre del regalo. ¿Ya has mirado y no está? Pulsa «No está»: esa tienda se desactiva para todos y cualquiera puede reactivarla.' }));
}
async function compartirApp() {
  const url = location.origin + location.pathname;
  if (navigator.share) { try { await navigator.share({ title: 'Mis Regalos', text: 'Apunta tus regalos y compártelos con tu familia 🎁', url }); } catch {} return; }
  copiar(url, 'Enlace de la app copiado');
}
async function salirDelGrupo(lid, nombre) {
  if (!confirm(`¿Salir del grupo "${nombre}"?\n\nDejarás de ver este grupo. Tus listas de regalos se quedan en él y las recuperas si vuelves a unirte con el código.`)) return;
  const uid = usuario.uid; cerrarLista();
  const lote = writeBatch(db);
  lote.delete(doc(db, 'listas', lid, 'miembros', uid)); lote.delete(doc(db, 'usuarios', uid, 'misListas', lid));
  await lote.commit(); irA('#/');
}
async function importarTxt(texto, lid) { // formato de la versión Java: PERSONA|nombre|ap1|ap2 y REGALO|nombre
  const personas = []; let cur = null;
  for (const linea of texto.split(/\r?\n/)) {
    const [t, a, b, c] = linea.split('|');
    if (t === 'PERSONA' && limpiar(a)) { cur = { nombre: limpiar(a), apellido1: limpiar(b), apellido2: limpiar(c), regalos: [] }; personas.push(cur); }
    else if (t === 'REGALO' && cur && limpiar(a, 200)) cur.regalos.push(limpiar(a, 200));
  }
  if (!personas.length) throw new Error('No he encontrado personas en ese archivo');
  const ops = []; let t0 = Date.now();
  const yo = usuario.uid, yoNombre = nombreUsuario();
  for (const p of personas.slice(0, 200)) {
    const pref = doc(subcol(lid, 'personas'));
    ops.push([pref, { nombre: p.nombre, apellido1: p.apellido1, apellido2: p.apellido2, creador: yo, creadorNombre: yoNombre, creado: new Date(t0++) }]);
    for (const r of p.regalos.slice(0, 100)) {
      const rid = doc(subcol(lid, 'regalos')).id, creado = new Date(t0++);
      ops.push([doc(db, 'listas', lid, 'regalos', rid), { personaId: pref.id, nombre: r, duenoId: yo, creado }]);
      ops.push([doc(db, 'listas', lid, 'privados', yo, 'regalos', rid), { personaId: pref.id, nombre: r, creado }]);
    }
  }
  for (let i = 0; i < ops.length; i += 400) { const lote = writeBatch(db); ops.slice(i, i + 400).forEach(([ref, d]) => lote.set(ref, d)); await lote.commit(); }
  return Math.min(personas.length, 200);
}
function dibujarLista() {
  const l = actual, lid = l.id;
  const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.pid : null;
  cab({ titulo: l.nombre, atras: true, salir: true }); estadoRed();
  const enlace = `${location.origin}${location.pathname}#/unirse/${l.codigo}`;
  const cont = el('div', {},
    el('div', { class: 'tarjeta invitar' },
      el('h3', { textContent: '👥 Invita a tu gente' }),
      el('p', { class: 'suave', textContent: `Compartido con ${l.miembros} ${l.miembros === 1 ? 'persona' : 'personas'}. Quien tenga este código o enlace puede unirse al grupo y ver las listas.` }),
      el('div', { class: 'codigo', textContent: l.codigo }),
      el('div', { class: 'barra' },
        el('button', { class: 'secundario', textContent: '📋 Copiar enlace', title: 'Copia un enlace que lleva directo a este grupo', onclick: () => copiar(enlace) }),
        ...(navigator.share ? [el('button', { class: 'secundario', textContent: '📤 Compartir…', title: 'Envía el enlace por WhatsApp u otra aplicación', onclick: () => navigator.share({ title: 'Mis Regalos', text: `Únete a "${l.nombre}"`, url: enlace }).catch(() => {}) })] : []))),
    el('div', { class: 'barra' }, el('button', { class: 'primario', textContent: '＋ Nueva lista de regalos', title: 'Crea una lista de regalos en este grupo', onclick: () =>
      dialogo('Nueva lista de regalos', [['nombre', '¿De quién es la lista?', nombreUsuario()], ['apellido1', 'Apellido 1 (opcional)'], ['apellido2', 'Apellido 2 (opcional)']], async d => {
        const nombre = limpiar(d.nombre); if (!nombre) throw new Error('El nombre es obligatorio');
        if (l.personas.length >= 200) throw new Error('Límite de personas alcanzado');
        await addDoc(subcol(lid, 'personas'), { nombre, apellido1: limpiar(d.apellido1), apellido2: limpiar(d.apellido2), creador: usuario.uid, creadorNombre: nombreUsuario(), creado: serverTimestamp() }); }, 'Normalmente es la tuya. Serás su dueño: la única persona que podrá añadirle regalos.') })),
    el('p', { class: 'nota', textContent: 'Cada lista tiene un dueño: solo quien la crea puede añadirle regalos. Los demás podrán quitarlos cuando los compren.' }));
  cont.append(el('h2', { class: 'seccion', textContent: '🎁 Listas de regalos' }));
  if (!l.personas.length) cont.append(el('div', { class: 'tarjeta' }, el('h3', { textContent: 'Esto está vacío… ¡empieza aquí! 🎈' }),
    el('ol', { class: 'guia' },
      el('li', { textContent: 'Pulsa «Nueva lista de regalos» y crea la tuya.' }),
      el('li', { textContent: 'Añade los regalos que te gustaría recibir.' }),
      el('li', { textContent: 'Invita a tu gente con el código de arriba.' }))));
  const yo = usuario.uid;
  const marcadas = new Map(l.marcas.map(m => [m.regaloId + '_' + m.tienda, m]));
  for (const [i, p] of l.personas.entries()) {
    const esMia = p.creador === yo, sinDueno = !p.creador, dueno = p.creadorNombre || 'su dueño';
    // El dueño ve SIEMPRE todos sus regalos (copia privada); los demás solo los que nadie ha quitado.
    const regalos = (esMia ? l.privados : l.regalos).filter(r => r.personaId === p.id), ul = el('ul');
    if (!regalos.length) ul.append(el('li', { class: 'sin' }, el('span', { class: 'vacio', textContent: 'Sin regalos todavía' })));
    for (const r of regalos) {
      const cat = CATEGORIAS[r.categoria];
      const fila = el('li', {}, el('span', { textContent: r.nombre }), ...(cat ? [el('span', { class: 'cat', textContent: `${cat.icono} ${cat.nombre}` })] : []));
      if (esMia) fila.append(
        el('button', { class: 'icono btn-editar-regalo', title: 'Cambiar el nombre o el tipo de este regalo', 'aria-label': 'Editar regalo', textContent: '✎', onclick: () => dialogo('Editar regalo', [['nombre', 'Regalo', r.nombre], ['categoria', 'Tipo de regalo (opcional)', r.categoria || '', 'select', OPCIONES_TIPO]], async d => {
          const nombre = limpiar(d.nombre, 200); if (!nombre) throw new Error('Escribe el regalo');
          const categoria = CATEGORIAS[d.categoria] ? d.categoria : '';
          const cambio = { nombre }; if (categoria || r.categoria) cambio.categoria = categoria; // no tocar el campo si nunca hubo tipo
          const pub = doc(db, 'listas', lid, 'regalos', r.id), lote = writeBatch(db);
          lote.update(doc(db, 'listas', lid, 'privados', yo, 'regalos', r.id), cambio);
          if ((await getDoc(pub)).exists()) lote.update(pub, cambio); // si otro lo quitó, solo cambia tu copia
          try { await lote.commit(); } catch (e) { throw (e.code === 'permission-denied' && 'categoria' in cambio) ? new Error(AVISO_REGLAS) : e; } }, 'El tipo decide en qué tiendas se les sugiere el regalo a quienes miren tu lista (tú no ves esas sugerencias).') }),
        el('button', { class: 'icono peligro btn-borrar-regalo', title: 'Borrar este regalo para todos', 'aria-label': 'Eliminar regalo', textContent: '🗑', onclick: intentar(async () => {
          if (!confirm(`¿Eliminar "${r.nombre}" de tu lista? Se borrará para todos.`)) return;
          const lote = writeBatch(db);
          lote.delete(doc(db, 'listas', lid, 'regalos', r.id)); lote.delete(doc(db, 'listas', lid, 'privados', yo, 'regalos', r.id));
          l.marcas.filter(m => m.regaloId === r.id).forEach(m => lote.delete(doc(db, 'listas', lid, 'tiendasNo', m.id)));
          await lote.commit(); }) }));
      else {
        if (cat) fila.append(el('button', { class: 'comprar', title: 'Ver en qué tiendas conseguir este regalo', 'aria-expanded': String(tiendasAbiertas.has(r.id)), textContent: '🛒 Dónde comprarlo',
          onclick: () => { if (tiendasAbiertas.has(r.id)) tiendasAbiertas.delete(r.id); else tiendasAbiertas.add(r.id); dibujarLista(); } }));
        fila.append(el('button', { class: 'quita', title: 'Úsalo si ya lo has comprado o no hace falta: dejará de verse para todos menos para su dueño', 'aria-label': 'Quitar regalo', textContent: 'Quitar', onclick: intentar(async () => {
          if (!confirm(`¿Quitar "${r.nombre}"? Dejará de verse para todos menos para ${dueno}, que lo seguirá viendo (así no se estropea la sorpresa).`)) return;
          const lote = writeBatch(db); lote.delete(doc(db, 'listas', lid, 'regalos', r.id));
          l.marcas.filter(m => m.regaloId === r.id).forEach(m => lote.delete(doc(db, 'listas', lid, 'tiendasNo', m.id)));
          await lote.commit(); }) }));
        if (cat && tiendasAbiertas.has(r.id)) fila.append(panelTiendas(r, cat, lid, marcadas));
      }
      ul.append(fila);
    }
    let pie = null;
    if (esMia) {
      const input = el('input', { 'aria-label': 'Nuevo regalo para tu lista', placeholder: 'Ej.: zapatillas blancas, talla 38', maxLength: 200, value: borradores[p.id] || '' });
      input.dataset.pid = p.id;
      input.oninput = () => { borradores[p.id] = input.value; };
      const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Tipo de regalo' }, ...Object.entries(CATEGORIAS).map(([k, c]) =>
        el('button', { type: 'button', 'data-k': k, class: 'chip' + (catSel[p.id] === k ? ' on' : ''), 'aria-pressed': String(catSel[p.id] === k), textContent: `${c.icono} ${c.nombre}`, onclick: () => {
          catSel[p.id] = catSel[p.id] === k ? '' : k;
          chips.querySelectorAll('.chip').forEach(x => { const on = x.dataset.k === catSel[p.id]; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); } })));
      let enviando = false;
      const enviar = intentar(async () => {
        const nombre = limpiar(input.value, 200); if (!nombre || enviando) return;
        if (regalos.length >= 100) throw new Error('Límite de regalos alcanzado');
        const categoria = CATEGORIAS[catSel[p.id]] ? catSel[p.id] : '';
        const extra = categoria ? { categoria } : {}; // sin tipo, el regalo no lleva ese campo
        const rid = doc(subcol(lid, 'regalos')).id, lote = writeBatch(db);
        lote.set(doc(db, 'listas', lid, 'regalos', rid), { personaId: p.id, nombre, ...extra, duenoId: yo, creado: serverTimestamp() });
        lote.set(doc(db, 'listas', lid, 'privados', yo, 'regalos', rid), { personaId: p.id, nombre, ...extra, creado: serverTimestamp() });
        enviando = true;
        try { await lote.commit(); }
        catch (e) { throw (e.code === 'permission-denied' && categoria) ? new Error(AVISO_REGLAS) : e; } // si falla, lo escrito se conserva
        finally { enviando = false; }
        delete borradores[p.id]; input.value = ''; catSel[p.id] = ''; confeti();
      });
      input.onkeydown = e => { if (e.key === 'Enter') enviar(); };
      pie = el('div', {}, el('p', { class: 'pregunta', textContent: '¿Qué quieres de regalo?' }), chips,
        el('p', { class: 'nota', textContent: 'Elige un tipo (opcional) y escribe el regalo. Así, quienes miren tu lista verán en qué tiendas buscarlo.' }),
        el('div', { class: 'anadir' }, input, el('button', { class: 'primario', textContent: '＋ Añadir', title: 'Añade este regalo a tu lista', onclick: enviar })),
        el('p', { class: 'nota', textContent: 'Solo tú puedes añadir regalos a tu lista. Los demás podrán quitarlos cuando los compren, pero tú los verás todos.' }));
    } else pie = el('p', { class: 'nota', textContent: sinDueno
      ? 'Esta lista es de una versión anterior y no tiene dueño: nadie puede añadir regalos. Puedes eliminarla y crearla de nuevo.'
      : `Solo ${dueno} puede añadir regalos. Si ya lo has comprado o no hace falta, pulsa "Quitar".` });
    const subtitulo = esMia ? el('span', { class: 'etiqueta', textContent: 'Tu lista' })
      : el('span', { class: 'suave pequeno', textContent: sinDueno ? 'Lista antigua sin dueño' : `Lista de ${dueno}` });
    const botones = el('div', {});
    if (esMia) botones.append(el('button', { class: 'icono btn-editar-lista', title: 'Cambiar el nombre de esta lista', 'aria-label': 'Editar lista', textContent: '✎ Editar', onclick: () => dialogo('Editar persona', [['nombre', 'Nombre', p.nombre], ['apellido1', 'Apellido 1', p.apellido1], ['apellido2', 'Apellido 2', p.apellido2]], async d => {
      const nombre = limpiar(d.nombre); if (!nombre) throw new Error('El nombre es obligatorio');
      await updateDoc(doc(db, 'listas', lid, 'personas', p.id), { nombre, apellido1: limpiar(d.apellido1), apellido2: limpiar(d.apellido2) }); }) }));
    if (esMia || sinDueno) botones.append(el('button', { class: 'icono peligro btn-borrar-lista', title: 'Borrar esta lista y todos sus regalos', 'aria-label': 'Borrar lista', textContent: '🗑 Borrar', onclick: intentar(async () => {
      if (!confirm(`¿Eliminar a ${nombreCompleto(p)} y todos sus regalos?`)) return;
      const lote = writeBatch(db);
      l.regalos.filter(r => r.personaId === p.id).forEach(r => lote.delete(doc(db, 'listas', lid, 'regalos', r.id)));
      l.marcas.filter(m => m.personaId === p.id).forEach(m => lote.delete(doc(db, 'listas', lid, 'tiendasNo', m.id)));
      if (esMia) l.privados.filter(r => r.personaId === p.id).forEach(r => lote.delete(doc(db, 'listas', lid, 'privados', yo, 'regalos', r.id)));
      lote.delete(doc(db, 'listas', lid, 'personas', p.id)); await lote.commit(); }) }));
    cont.append(el('div', { class: 'tarjeta persona c' + (i % 5) },
      el('div', { class: 'cabecera' },
        el('div', { class: 'quien' }, el('span', { class: 'avatar', textContent: (p.nombre[0] || '?').toUpperCase() }),
          el('div', {}, el('h2', { textContent: nombreCompleto(p) }), subtitulo)), botones),
      ul, pie));
  }
  cont.append(el('h2', { class: 'seccion', textContent: '⚙️ Opciones del grupo' }),
    el('div', { class: 'tarjeta opciones' },
      el('h3', { textContent: '📤 Comparte la app' }),
      el('p', { class: 'nota', textContent: 'Envía la dirección de la app a más gente para que cree su cuenta. Para que entren en este grupo, mándales también el código de arriba.' }),
      el('button', { class: 'secundario btn-compartir-app', textContent: '📤 Compartir la app con más gente', onclick: compartirApp }),
      el('h3', { class: 'separado', textContent: '🚪 ¿Quieres irte?' }),
      el('p', { class: 'nota', textContent: 'Dejarás de ver este grupo. Tus listas de regalos se quedan en él y las recuperas si vuelves a unirte con el código.' }),
      el('button', { class: 'peligro-btn btn-salir-grupo', textContent: '🚪 Salir de este grupo', title: 'Dejas de ver este grupo; puedes volver a unirte con el código', onclick: intentar(() => salirDelGrupo(lid, l.nombre)) })));
  if (esAdmin()) cont.append(el('div', { class: 'tarjeta admin' },
    el('h3', { textContent: '🛠️ Herramientas de administrador' }),
    el('p', { class: 'nota', textContent: 'Solo las ves tú. Importar crea listas de regalos tuyas a partir de un archivo datos.txt de la versión Java.' }),
    el('button', { class: 'secundario btn-importar', textContent: '📥 Importar datos.txt', onclick: () => { $('#archivo').value = ''; $('#archivo').click(); } })));
  app.replaceChildren(cont);
  if (foco) { const i = app.querySelector(`input[data-pid="${foco}"]`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}
$('#archivo').onchange = intentar(async e => {
  const f = e.target.files[0]; if (!f || !actual || !esAdmin()) return;
  if (f.size > 200000) throw new Error('El archivo es demasiado grande');
  const n = await importarTxt(await f.text(), actual.id); aviso(`Importadas ${n} personas`); confeti();
});

// ---------- Diálogo genérico ----------
let alGuardar = null;
function dialogo(titulo, campos, callback, texto) {
  $('#dlgTitulo').textContent = titulo;
  const t = $('#dlgTexto'); t.textContent = texto || ''; t.hidden = !texto;
  const c = $('#dlgCampos'); c.replaceChildren();
  campos.forEach(([clave, etiqueta, valor, tipo, ac], i) => {
    if (tipo === 'select') {
      const sel = el('select', { id: 'dlg-' + clave, name: clave }, ...ac.map(([v, t]) => el('option', { value: v, textContent: t })));
      sel.value = valor || ''; c.append(el('label', { htmlFor: 'dlg-' + clave, textContent: etiqueta }), sel); return;
    }
    const input = el('input', { id: 'dlg-' + clave, name: clave, value: valor || '', type: tipo || 'text', maxLength: 200, autofocus: i === 0, ...(ac ? { autocomplete: ac } : {}) });
    c.append(el('label', { htmlFor: 'dlg-' + clave, textContent: etiqueta }), tipo === 'password' ? campoClave(input) : input);
  });
  alGuardar = callback; $('#dlg').showModal();
}
$('#dlgCancelar').onclick = () => $('#dlg').close();
$('#form').onsubmit = async e => {
  e.preventDefault();
  const datos = Object.fromEntries([...$('#dlgCampos').querySelectorAll('input, select')].map(i => [i.name, i.value]));
  try { await alGuardar(datos); $('#dlg').close(); } catch (x) { console.error(x); aviso(msgError(x)); }
};

// ---------- Arranque ----------
if (!configurado) {
  cab();
  app.replaceChildren(el('div', { class: 'tarjeta' }, el('h2', { textContent: 'Falta configurar Firebase' }),
    el('p', { textContent: 'Abre public/firebase-config.js y pega los datos de tu proyecto de Firebase. Los pasos están en el README.' })));
}
