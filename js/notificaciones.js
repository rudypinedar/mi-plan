/*
 * Mi plan — notificaciones push en este teléfono.
 *
 * Suscribe el teléfono, guarda las preferencias en el script de Google y arma la
 * pantalla "Notificaciones". Los avisos los decide y los manda el script
 * (apps-script/Notificaciones.gs); los muestra sw.js.
 *
 * En iPhone solo funciona con la app instalada en la pantalla de inicio (iOS 16.4
 * o más nuevo), y el permiso solo se puede pedir después de tocar un botón.
 *
 * En el teléfono se guarda, sin nada personal: el id de la suscripción y las preferencias.
 */
(function (root) {
  const K = "miplan.avisos";
  const REVISAR_CADA = 60000, ESPERA_HORA = 900;

  // Grupos de la pantalla: [tipo, título, detalle, ¿tiene hora?]
  const GRUPOS = [
    ["Pagos", [
      ["pagos", "Pagos por vencer", "3 días antes, 1 día antes y ese día", true],
      ["dia20", "Día de pago del 20", "Para repartir el salario", true],
      ["dia30", "Día de pago del 30", "Para marcar honorarios", true],
    ]],
    ["Día a día", [
      ["sobres", "Sobre pasado", "Cuando gastás más de lo que tenía", false],
      ["cumples", "Cumpleaños", "2 días antes", true],
      ["resumen", "Resumen semanal", "Los domingos", true],
    ]],
    ["Privacidad", [
      ["ocultarMontos", "Ocultar montos en la pantalla bloqueada", "El aviso dice qué vence, sin la cifra", false],
    ]],
  ];

  const nav = root.navigator || {}, doc = root.document;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tiene = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const copia = x => (x ? JSON.parse(JSON.stringify(x)) : x);
  const leer = () => { try { return JSON.parse(root.localStorage.getItem(K) || "{}") || {}; } catch (_) { return {}; } };
  const guardar = cambios => { try { root.localStorage.setItem(K, JSON.stringify(Object.assign(leer(), cambios))); } catch (_) { /* sin espacio */ } };

  let pintar = null, repintarLuego = false;
  let prefs = copia(leer().prefs) || null, confirmadas = copia(prefs); // las que el script ya guardó
  let publica = "", telefonos = 0, suscrita = false;
  let ocupado = "", mensaje = "", esError = false, faltaPermiso = false, scriptViejo = false;
  let ultimaRevision = 0, revisando = null, guardandoPrefs = null, otraVez = false, timerHora = null, ediciones = 0;

  // ---------- qué permite este teléfono ----------
  const esIOS = () => /iphone|ipad|ipod/i.test(nav.userAgent || "") || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  const instalada = () => nav.standalone === true || !!(root.matchMedia && root.matchMedia("(display-mode: standalone)").matches);
  const soportado = () => !!nav.serviceWorker && "PushManager" in root && "Notification" in root;
  const permiso = () => ("Notification" in root ? root.Notification.permission : "default");
  const conectado = () => !!(root.Datos && root.Datos.conectado());

  // Qué pantalla toca: el primer problema que haya que resolver, o los ajustes
  function situacion() {
    if (!soportado()) return !esIOS() ? "no-soportado" : instalada() ? "ios-viejo" : "instalar";
    if (esIOS() && !instalada()) return "instalar";
    if (!conectado()) return "sin-conectar";
    if (permiso() === "denied") return "negado";
    return suscrita ? "activa" : "apagada";
  }

  function estado() {
    return {
      soporte: soportado(), instalada: instalada(), ios: esIOS(), permiso: permiso(), suscrita: suscrita && permiso() === "granted",
      situacion: situacion(), preferencias: copia(prefs), telefonos, faltaPermiso, scriptViejo, ocupado: !!ocupado,
    };
  }

  // ---------- hablar con el script ----------
  const SIN_SENAL = "No hay señal. Probá cuando vuelva la conexión.";
  async function llamar(accion, extra) {
    if (nav.onLine === false) throw new Error(SIN_SENAL);
    let r;
    try { r = await root.Datos.accion(accion, extra); }
    catch (e) {
      if (nav.onLine === false) throw new Error(SIN_SENAL);
      // Google contesta una página, no datos, cuando el script publicado está sin autorizar
      throw new Error(/no respondió bien/.test(e && e.message) ? "Tu Sheet no respondió bien. Si acabás de actualizar el script, revisá que esté autorizado." : "No se pudo hablar con tu Sheet. Probá en un momento.");
    }
    if (r && r.ok) {
      scriptViejo = false;
      if (typeof r.permiso === "boolean") faltaPermiso = !r.permiso;
      if (typeof r.telefonos === "number") telefonos = r.telefonos;
      return r;
    }
    if (r && r.sinPermiso) faltaPermiso = true;
    if (r && /^Acción desconocida/.test(r.error || "")) { scriptViejo = true; throw new Error("Tu script todavía no conoce los avisos."); }
    throw Object.assign(new Error((r && r.error) || "No se pudo completar."), { vencida: !!(r && r.vencida) });
  }

  // ---------- suscripción ----------
  const aBytes = t => { const b = root.atob(t.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (t.length % 4)) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  function mismaLlave(sub, clave) {
    const k = sub.options && sub.options.applicationServerKey; if (!k) return true; // el navegador no lo dice
    const a = new Uint8Array(k), b = aBytes(clave);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  // "ready" se queda esperando para siempre si no hay service worker (por ejemplo, en una copia local)
  const registro = () => new Promise((si, no) => {
    const t = setTimeout(() => no(new Error("La app todavía se está preparando. Cerrala, abrila y probá otra vez.")), 8000);
    nav.serviceWorker.ready.then(reg => { clearTimeout(t); si(reg); }, no);
  });

  // Suscribe el teléfono y lo registra en el script. El permiso ya tiene que estar dado.
  async function registrar() {
    const reg = await registro();
    let sub = await reg.pushManager.getSubscription();
    if (sub && !mismaLlave(sub, publica)) { await sub.unsubscribe(); sub = null; }
    if (!sub) {
      try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(publica) }); }
      catch (_) { throw new Error("El teléfono no pudo activar los avisos. Cerrá Mi plan, abrila y probá otra vez."); }
    }
    const r = await llamar("avisosSuscribir", { suscripcion: sub.toJSON(), anterior: leer().id || "", sitio: root.location.origin });
    recibirPrefs(r.preferencias);
    guardar({ id: r.id, fin: sub.endpoint.slice(-24) });
    suscrita = true;
    return r;
  }

  function recibirPrefs(p) { if (!p) return; prefs = copia(p); confirmadas = copia(p); guardar({ prefs: p }); }

  // Trae las preferencias y revisa que la suscripción siga viva. Si este teléfono tenía
  // avisos y el sistema los cambió o el script ya no lo conoce, se registra solo otra vez.
  function revisar() {
    ultimaRevision = Date.now();
    if (!revisando) revisando = (async () => {
      const mio = leer(), antes = ediciones;
      const r = await llamar("avisosEstado", { id: mio.id || "" });
      publica = r.publica;
      if (ediciones === antes && !timerHora && !guardandoPrefs) recibirPrefs(r.preferencias); // no pisar lo que se cambió mientras respondía
      if (!mio.id || permiso() !== "granted") { suscrita = false; return; }
      const sub = await (await registro()).pushManager.getSubscription();
      if (r.suscrito && sub && sub.endpoint.slice(-24) === mio.fin && mismaLlave(sub, publica)) suscrita = true;
      else { suscrita = false; await registrar(); }
    })().finally(() => { revisando = null; });
    return revisando;
  }

  // Al tocar "Activar". El permiso se pide antes que cualquier otra espera: el iPhone
  // solo lo acepta como respuesta directa al toque.
  async function activar() {
    const p = permiso() === "granted" ? "granted" : await root.Notification.requestPermission();
    if (p === "denied") return; // la pantalla explica cómo darlo
    if (p !== "granted") throw new Error("Para avisarte hace falta que aceptés el permiso.");
    if (!publica) publica = (await llamar("avisosEstado", {})).publica;
    const r = await registrar();
    decir(r.quitado ? "Listo. Llegaste al tope de teléfonos: dejamos de avisar en el que lleva más tiempo sin abrir la app." : "Listo. Mandate uno de prueba para ver cómo llega.");
  }

  // Apaga los avisos en este teléfono. Si no hay señal igual quedan apagados: el script
  // borra la suscripción cuando el servicio le contesta que ya no existe.
  async function desactivar() {
    const id = leer().id;
    suscrita = false; guardar({ id: "", fin: "" });
    try { const sub = await (await registro()).pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (_) { /* ya no había */ }
    if (id && conectado()) { try { await llamar("avisosQuitar", { id }); } catch (_) { /* lo limpia el script */ } }
  }

  async function probar() {
    try { await llamar("avisosPrueba", { id: leer().id }); decir("Va en camino: tiene que llegar en unos segundos."); }
    catch (e) { if (e.vencida) { suscrita = false; guardar({ id: "", fin: "" }); } throw e; }
  }

  // ---------- preferencias ----------
  function guardarPrefs() {
    clearTimeout(timerHora); timerHora = null;
    if (guardandoPrefs) { otraVez = true; return guardandoPrefs; }
    guardandoPrefs = (async () => {
      try {
        do {
          otraVez = false; const enviadas = JSON.stringify(prefs);
          const r = await llamar("avisosPreferencias", { preferencias: prefs });
          if (JSON.stringify(prefs) === enviadas) recibirPrefs(r.preferencias); else { confirmadas = copia(r.preferencias); otraVez = true; }
        } while (otraVez);
        decir("Guardado.");
      } catch (e) { prefs = copia(confirmadas); decir(e.message + " Ese cambio no se guardó.", true); }
      finally { guardandoPrefs = null; repintar(); }
    })();
    return guardandoPrefs;
  }

  function cambiarTipo(tipo, on) {
    if (!tiene(prefs, tipo)) return;
    ediciones++;
    if (tipo === "ocultarMontos") prefs[tipo] = typeof on === "boolean" ? on : !prefs[tipo]; else prefs[tipo].on = typeof on === "boolean" ? on : !prefs[tipo].on;
    // El interruptor ya se movió solo: repintar aquí le cortaría la animación
    decir("");
    return guardarPrefs();
  }

  // El selector de hora del iPhone avisa con cada giro de la rueda: se guarda al parar
  function cambiarHora(tipo, valor) {
    if (!tiene(prefs, tipo) || !prefs[tipo].hora || !/^\d{2}:\d{2}$/.test(valor || "") || valor === prefs[tipo].hora) return;
    ediciones++; prefs[tipo].hora = valor;
    clearTimeout(timerHora); timerHora = setTimeout(guardarPrefs, ESPERA_HORA);
  }

  // ---------- pantalla ----------
  function decir(t, error) { mensaje = t || ""; esError = !!error; }

  function repintar() {
    const a = doc && doc.activeElement;
    // Con el selector de hora abierto no se repinta (lo cerraría): se hace al salir de él
    if (a && a.matches && a.matches('[data-act="notif-hora"]')) { repintarLuego = true; return; }
    const id = a && /^nt-/.test(a.id || "") ? a.id : "";
    if (pintar) pintar();
    if (id) { const el = doc.getElementById(id); if (el && el !== doc.activeElement) el.focus({ preventScroll: true }); } // no perder el lugar con VoiceOver o teclado
  }

  const caja = (titulo, texto, extra = "") => `<section class="nt-caja"><h2 class="nt-titulo">${esc(titulo)}</h2><p class="nt-texto">${esc(texto)}</p>${extra}</section>`;
  const pasos = l => `<ol class="nt-pasos">${l.map(x => `<li>${esc(x)}</li>`).join("")}</ol>`;
  const boton = (act, texto, clase = "") => `<button type="button" class="btn ${clase} nt-btn" id="nt-${act}" data-act="notif-${act}"${ocupado ? " disabled" : ""}>${esc(ocupado === act ? "Un momento…" : texto)}</button>`;

  function filaHTML([tipo, titulo, detalle, conHora]) {
    const on = tipo === "ocultarMontos" ? prefs[tipo] : prefs[tipo].on;
    return `<div class="nt-fila"><div class="nt-txt"><p class="nt-t" id="nt-t-${tipo}">${esc(titulo)}</p><p class="nt-s" id="nt-s-${tipo}">${esc(detalle)}</p></div><div class="nt-der">`
      + (conHora ? `<label class="nt-oculto" for="nt-h-${tipo}">Hora de ${esc(titulo.toLowerCase())}</label><input class="nt-hora" type="time" id="nt-h-${tipo}" data-act="notif-hora" data-tipo="${tipo}" value="${esc(prefs[tipo].hora)}" max="23:30" required>` : "")
      + `<input type="checkbox" switch role="switch" class="inter" id="nt-sw-${tipo}"${on ? " checked" : ""} aria-labelledby="nt-t-${tipo}" aria-describedby="nt-s-${tipo}" data-act="notif-tipo" data-tipo="${tipo}"></div></div>`;
  }

  function ajustesHTML() {
    if (!prefs) return "";
    return GRUPOS.map(([nombre, filas]) => `<section class="nt-grupo"><h2 class="nt-titulo">${esc(nombre)}</h2><div class="nt-lista">${filas.map(filaHTML).join("")}</div></section>`).join("")
      + (telefonos > 1 ? `<p class="nt-nota">Estos ajustes valen para tus ${esc(telefonos)} teléfonos.</p>` : "");
  }

  function html() {
    const s = situacion();
    if (s === "no-soportado") return caja("Este navegador no recibe avisos", "Abrí Mi plan en Chrome, o en un iPhone con la app instalada.");
    if (s === "ios-viejo") return caja("Falta actualizar el iPhone", "Los avisos funcionan desde iOS 16.4. Buscá la actualización en Ajustes > General > Actualización de software.");
    if (s === "instalar") return caja("Primero instalá Mi plan", "En iPhone los avisos solo llegan con la app en la pantalla de inicio.",
      pasos(["Abrí esta página en Safari y tocá Compartir.", "Elegí Agregar a pantalla de inicio.", "Abrí Mi plan desde el ícono nuevo y volvé a esta pantalla."]));
    if (s === "sin-conectar") return caja("Primero conectá tu Sheet", "Los avisos salen de tu plan. Conectá este teléfono y volvé a esta pantalla.");
    if (s === "negado") return caja("Los avisos están bloqueados", "Este teléfono no le da permiso a Mi plan para avisarte.",
      pasos(esIOS() ? ["Abrí Ajustes > Notificaciones.", "Buscá Mi plan.", "Encendé Permitir notificaciones y volvé acá."] : ["Abrí los permisos del sitio en tu navegador.", "Permití las notificaciones de Mi plan.", "Volvé acá y recargá la página."]));

    // Al abrir la pantalla se revisa con el script (en segundo plano; al terminar se repinta)
    if (Date.now() - ultimaRevision > REVISAR_CADA && nav.onLine !== false) {
      ultimaRevision = Date.now();
      Promise.resolve().then(revisar).catch(e => { if (!scriptViejo) decir(e.message, true); }).then(repintar);
    }
    let h = "";
    if (nav.onLine === false) h += `<p class="nt-nota">Estás sin señal. Para cambiar algo necesitás conexión.</p>`;
    if (scriptViejo) h += caja("Falta actualizar el script", "Tu script de Google todavía no conoce los avisos. Hay que publicar su versión nueva.");
    else if (faltaPermiso) h += caja("Falta un permiso en tu script", "Mientras no lo aceptés, no sale ningún aviso.",
      pasos(["En la computadora, abrí el editor de Apps Script de tu Sheet.", "Elegí la función autorizar y tocá Ejecutar.", "Aceptá los permisos, con todas las casillas marcadas."]));
    if (s === "apagada" && !scriptViejo) h += caja("Que Mi plan te avise", "Pagos por vencer, días de pago y sobres pasados, a la hora que elijás. Pocos avisos, y los apagás cuando querás.", `<div class="nt-acciones">${boton("activar", "Activar avisos", "primary")}</div>`);
    h += `<p class="nt-msg${esError ? " nt-error" : ""}" role="status">${esc(mensaje)}</p>`;
    if (s === "activa") h += (prefs ? ajustesHTML() : `<p class="nt-nota">Cargando tus ajustes…</p>`)
      + `<div class="nt-acciones">${boton("prueba", "Enviar una de prueba")}${boton("apagar", "Apagar en este teléfono")}</div>`;
    return h;
  }

  // ---------- acciones de la pantalla ----------
  async function conOcupado(nombre, fn) {
    if (ocupado) return;
    ocupado = nombre; decir("");
    const p = fn(); // sin esperar nada antes: así el permiso sigue siendo respuesta al toque
    repintar();
    try { await p; } catch (e) { decir((e && e.message) || "No se pudo completar.", true); }
    finally { ocupado = ""; repintar(); }
  }

  // Atiende los data-act "notif-…". Nunca lanza.
  async function accion(nombre, el) {
    const d = (el && el.dataset) || {};
    if (nombre === "notif-activar") return conOcupado("activar", activar);
    if (nombre === "notif-apagar") return conOcupado("apagar", async () => { await desactivar(); decir("Listo: este teléfono ya no recibe avisos."); });
    if (nombre === "notif-prueba") return conOcupado("prueba", probar);
    if (nombre === "notif-tipo") return cambiarTipo(d.tipo, el && el.checked);
    if (nombre === "notif-hora") return cambiarHora(d.tipo, el && el.value);
  }

  // Al abrir la app (ya sin candado): si este teléfono tenía avisos, revisa que sigan vivos
  async function iniciar() {
    if (!leer().id || !soportado() || permiso() !== "granted" || !conectado()) return;
    suscrita = true;
    try { await revisar(); } catch (_) { /* se intenta la próxima vez */ }
  }

  // Lo que se ve al abrir la app ya no está "sin ver": contador en cero y avisos fuera
  async function marcarVisto() {
    try { if (nav.clearAppBadge) await nav.clearAppBadge(); } catch (_) { /* es un extra */ }
    try { const reg = await nav.serviceWorker.getRegistration(); for (const n of await reg.getNotifications()) n.close(); } catch (_) { /* es un extra */ }
  }
  // Si se desconectó el teléfono (o se borró el candado), que no le sigan llegando avisos del plan
  function soltarSiDesconectado() {
    const c = root.Candado;
    if (leer().id && soportado() && !conectado() && (!c || c.abierto())) return desactivar();
  }

  if (doc) {
    suscrita = !!leer().id && permiso() === "granted";
    const alVer = () => { if (doc.visibilityState === "visible") { marcarVisto(); soltarSiDesconectado(); } else if (timerHora) guardarPrefs(); };
    alVer();
    doc.addEventListener("visibilitychange", alVer);
    const esHora = t => !!(t && t.matches && t.matches('[data-act="notif-hora"]'));
    doc.addEventListener("change", e => { if (esHora(e.target)) accion("notif-hora", e.target); });
    // El respiro deja terminar el toque que sacó el foco (si no, se repinta debajo del dedo)
    doc.addEventListener("focusout", e => { if (repintarLuego && esHora(e.target)) setTimeout(() => { repintarLuego = false; repintar(); }, 300); });
  }

  root.Notificaciones = { estado, html, accion, alCambiar(fn) { pintar = typeof fn === "function" ? fn : null; }, iniciar, desactivar };
  if (typeof module !== "undefined" && module.exports) module.exports = root.Notificaciones;
})(typeof self !== "undefined" ? self : this);
