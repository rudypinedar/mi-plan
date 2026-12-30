/*
 * Mi plan — interfaz. Portada de la app original (claude.ai) sin datos personales.
 * Usa js/motor.js (ENG) para los cálculos y js/datos.js (Datos) para guardar.
 */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Números del plan que van al HTML: solo dígitos (lo que no sea número queda vacío)
const nro = v => { const x = Number(v); return Number.isFinite(x) ? String(x) : ""; };
const fmt = n => { n = ENG.r2(n || 0); const neg = n < -0.004; return (neg ? "−" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const money = n => { const s = fmt(n); const m = s.match(/^(−?)\$([\d,]+)\.(\d\d)$/); return m ? `${m[1]}<span class="cur">$</span>${m[2]}<span class="dec">.${m[3]}</span>` : s; };
const fmt0 = n => { const r = Math.round(n || 0); return (r < 0 ? "−" : "") + "$" + Math.abs(r).toLocaleString("en-US"); };
const num = v => { const x = parseFloat(String(v ?? "").replace(/[$,\s]/g, "")); return isFinite(x) ? x : 0; };
const clone = o => JSON.parse(JSON.stringify(o));
const ICONO_OK = /^[a-z0-9_]{1,40}$/;
// Íconos de Material Symbols: solo nombres válidos (los nombres pueden venir del Sheet)
const ms = (n, cls = "") => `<span class="ms ${esc(cls)}" aria-hidden="true">${ICONO_OK.test(String(n)) ? n : "help"}</span>`;
const ICON = { check: ms("check"), left: ms("chevron_left"), right: ms("chevron_right"), up: ms("keyboard_arrow_up"), down: ms("keyboard_arrow_down") };
const MESC = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const mesCorto = k => k ? `${MESC[+String(k).slice(5, 7) - 1]} ${String(k).slice(0, 4)}` : "";
const CAT_ORDER = ["Préstamos","Tarjetas","Cuotas 0%","Hogar","Movilidad","Familia","Educación","Suscripciones","Gustos","Navidad","Fondos","Abonos","Otros"];
const CATS = ["Hogar","Movilidad","Familia","Educación","Suscripciones","Gustos","Navidad","Préstamos","Tarjetas","Fondos","Abonos","Otros"];
const KIND = { card: "Tarjeta", loan: "Préstamo", person: "Persona o familia", installment: "Cuota 0%" };

let S = null, view = "mes", viewMonth = null;
const cap = { sample: null, downloads: true, images: false }; // el asistente y las fotos eran de claude.ai
const undoStack = [];
// cargo: el cargo del banco que se está clasificando, para devolverlo a la bandeja si se deshace
function will(label, cargo) {
  undoStack.push({ label, s: clone(S), viewMonth, cargo }); if (undoStack.length > 25) undoStack.shift();
  S.log = (S.log || []).concat([{ at: Date.now(), t: label }]).slice(-150);
  lastLabel = label;
}
let lastLabel = "";
function undo() {
  const u = undoStack.pop(); if (!u) { toast("No hay nada que deshacer"); return; }
  S = u.s; viewMonth = S.months[u.viewMonth] && !soloMesActual() ? u.viewMonth : S.current; if (u.cargo) Datos.reabrirCargo(u.cargo);
  S.log = (S.log || []).concat([{ at: Date.now(), t: "Deshecho: " + u.label }]).slice(-150);
  changed(...Object.keys(S.months)); render(); toast("Se deshizo: " + u.label);
}
// Avisos y Clasificar siempre hablan del mes en curso, aunque antes estuvieras viendo otro
const soloMesActual = () => view === "avisos" || view === "clasificar";
let proj = null, projKey = "";
function getProj() { const key = JSON.stringify([S.current, S.debts.map(d => [d.balance, d.closed, d.start, d.cuota, d.rate, d.cap]), S.funds.map(f => f.balance), S.order, S.recurring.length, S.oneoffs.length, S.months[S.current].items.map(i => [i.amount, i.paid, i.paidAmount])]); if (key !== projKey) { proj = ENG.project(S); projKey = key; } return proj; }


// ---------- guardado: copia en el teléfono + Google Sheet (js/datos.js) ----------
function setSave(st, txt) { document.querySelectorAll(".save").forEach(el => { el.className = "save " + (st || ""); el.querySelector("span").textContent = txt; }); }
function changed() { if (S) Datos.cambio(S); }
function descargar(nombre, blob) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
// Si llega un plan más nuevo (otro teléfono o un ajuste) y estabas viendo el mes en curso,
// pasa al nuevo mes en curso: si no, la app se queda en el mes que ya se cerró.
function seguirMesActual(nuevo) { if (!S || viewMonth === S.current || !nuevo.months[viewMonth]) viewMonth = nuevo.current; }
function prepararPlan() {
  if (!S.months[S.current]) S.current = Object.keys(S.months).sort().at(-1);
  if (!viewMonth || !S.months[viewMonth]) viewMonth = S.current;
}

// Primera vez en este teléfono: pegar el código de conexión
function pantallaConexion(msg) {
  document.body.classList.add("sin-plan");
  $("#main").innerHTML = `<section class="conectar">
    <div class="conectar-ico">${ms("lock", "fill")}</div>
    <h2>Conectá tu plan</h2>
    <p class="muted">Pegá el <b>código de conexión</b> que guardaste en Bitwarden (nota "Mi plan · claves"). Solo se guarda en este teléfono.</p>
    <form id="fConectar" autocomplete="off">
      <div class="fld"><label for="f_codigo">Código de conexión</label><textarea id="f_codigo" name="codigo" rows="3" placeholder="miplan1:…" autocapitalize="off" autocorrect="off" spellcheck="false" required></textarea></div>
      <p class="conectar-msg" role="alert">${esc(msg || "")}</p>
      <button class="btn primary wide" type="submit">${ms("link")}Conectar</button>
    </form></section>`;
  $("#fConectar").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target, b = f.querySelector("button"), out = f.querySelector(".conectar-msg");
    b.disabled = true; out.textContent = "Conectando con tu Sheet…";
    try { S = await Datos.conectar(f.elements.codigo.value); document.body.classList.remove("sin-plan"); prepararPlan(); render(); toast("¡Listo! Tu plan está conectado", false); setSave("", "Al día con tu Sheet"); }
    catch (err) { out.textContent = err.message; b.disabled = false; }
  });
}

function avisarConflicto(remoto, version) {
  const d = dlg();
  d.innerHTML = `<form class="dlg" method="dialog"><h3>Tu plan cambió en otro dispositivo</h3>
    <p class="hint">Mientras usabas este teléfono, se guardó otra versión en tu Sheet. ¿Con cuál te quedás?</p>
    <div class="actions"><button class="btn" value="remoto">Usar la del Sheet</button><button class="btn primary" value="este">Quedarme con la de este teléfono</button></div></form>`;
  d.querySelector("form").addEventListener("submit", e => {
    e.preventDefault(); const v = e.submitter && e.submitter.value; d.close();
    if (v === "remoto") { seguirMesActual(remoto); S = remoto; prepararPlan(); Datos.usarRemoto(remoto, version); render(); toast("Cargaste la versión del Sheet"); }
    else { Datos.quedarmeConEste(); toast("Se guardó la versión de este teléfono"); }
  });
  mostrarDlg(d);
}

// ---------- instalar como app (Android: Chrome ofrece instalar; iPhone: Compartir) ----------
let promptInstalar = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; if (S && view === "ajustes") render(); });
window.addEventListener("appinstalled", () => { promptInstalar = null; toast("¡Listo! Mi plan quedó instalada"); if (S && view === "ajustes") render(); });
const instalada = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function instalarHTML() {
  if (instalada()) return "";
  const cuerpo = promptInstalar
    ? `<div class="row"><div class="main"><span class="t">${gIco("install_mobile")}Instalá Mi plan en este teléfono</span><span class="m">Se abre como app, sin barra del navegador, y funciona sin señal.</span></div></div>`
    : esIOS()
      ? `<div class="row"><div class="main"><span class="t">${gIco("ios_share")}Instalala desde Safari</span><span class="m">Tocá Compartir y luego "Agregar a pantalla de inicio".</span></div></div>`
      : `<div class="row"><div class="main"><span class="t">${gIco("install_mobile")}Instalala desde el navegador</span><span class="m">En Chrome (Android): menú ⋮ y luego "Instalar app" o "Agregar a la pantalla principal".</span></div></div>`;
  return `<section class="block"><h2>Instalar en tu teléfono</h2><div class="list">${cuerpo}</div>${promptInstalar ? '<div class="actions"><button class="btn primary" data-act="instalar"><span class="ms" aria-hidden="true">install_mobile</span>Instalar app</button></div>' : ""}</section>`;
}
// Accesos directos del ícono (?accion=gasto | bandeja) y lo que abre una notificación (?ver=avisos | dinero, ?pago=id)
function abrirAccesoDirecto() {
  const q = new URLSearchParams(location.search), a = q.get("accion"), v = q.get("ver"), pago = q.get("pago"); if (!S || !(a || v || pago)) return;
  history.replaceState(null, "", location.pathname);
  viewMonth = S.current; view = "mes"; soltarPila();
  if (a === "bandeja") irA("clasificar");
  else if (v && (TITULOS[v] || v === "mes")) irA(v);
  else render();
  if (a === "gasto") dlgSpend(S.current);
  if (pago) verPago(pago);
}

// ---------- candado: huella o código (js/candado.js) ----------
const hayCandado = () => typeof Candado !== "undefined";
// En iPhone y iPad se desbloquea con Face ID (o Touch ID); en Android, con la huella
const ES_APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const BIO = ES_APPLE ? "Face ID" : "tu huella", BIO_ICO = ES_APPLE ? "face" : "fingerprint";
function pantallaCandado() {
  return new Promise(resolve => {
    document.body.classList.add("bloqueada");
    const huella = Candado.conHuella();
    const el = document.createElement("div"); el.id = "candado"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Mi plan está bloqueada");
    el.innerHTML = `<div class="candado-caja"><div class="conectar-ico">${ms("lock", "fill")}</div><h2>Mi plan está bloqueada</h2>
      <p class="muted">${huella ? `Usá ${BIO} para entrar.` : "Escribí tu código para entrar."}</p>
      ${huella ? `<button class="btn primary wide" id="cHuella" type="button">${ms(BIO_ICO)}Desbloquear con ${BIO}</button>` : ""}
      <form id="cPin" ${huella ? "hidden" : ""}><div class="fld"><label for="f_pin">Código</label><input id="f_pin" class="codigo" name="pin" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" spellcheck="false" maxlength="6" required></div><button class="btn ${huella ? "" : "primary"} wide" type="submit">Entrar</button></form>
      ${huella ? '<button class="link" id="cUsarPin" type="button">Usar mi código</button>' : ""}
      <p class="conectar-msg" role="alert" id="cMsg"></p>
      <button class="link tenue" id="cOlvide" type="button">Olvidé mi código</button></div>`;
    document.body.appendChild(el);
    const msg = t => { el.querySelector("#cMsg").textContent = t || ""; };
    const abrir = () => { el.remove(); document.body.classList.remove("bloqueada"); resolve(); };
    const btn = el.querySelector("#cHuella");
    const probarHuella = async auto => { msg(""); btn.disabled = true; const r = await Candado.conHuellaAhora(); btn.disabled = false; if (r.ok) abrir(); else if (!auto) msg(r.error); };
    if (btn) {
      btn.onclick = () => probarHuella(false);
      el.querySelector("#cUsarPin").onclick = e => { e.currentTarget.remove(); el.querySelector("#cPin").hidden = false; el.querySelector("#f_pin").focus(); };
      probarHuella(true); // se pide sola al abrir (si el navegador lo permite sin tocar)
    } else el.querySelector("#f_pin").focus();
    el.querySelector("#cPin").onsubmit = async e => {
      e.preventDefault(); const f = e.target, b = f.querySelector("button");
      b.disabled = true; msg("Revisando…");
      const r = await Candado.conPin(f.elements.pin.value); b.disabled = false;
      if (r.ok) abrir(); else { msg(r.error); f.elements.pin.value = ""; }
    };
    el.querySelector("#cOlvide").onclick = () => {
      if (confirm("Se borrará de este teléfono la copia de tu plan y la conexión. Tus datos siguen seguros en tu Google Sheet: después vuelves a conectar con el código de Bitwarden. ¿Continuar?")) { Candado.borrarTodo(); location.reload(); }
    };
  });
}
// Se vuelve a bloquear si la app pasó más de N minutos en segundo plano
let ocultaDesde = 0;
document.addEventListener("visibilitychange", () => {
  if (!hayCandado() || !Candado.activo()) return;
  if (document.visibilityState === "hidden") ocultaDesde = Date.now();
  else if (ocultaDesde && Date.now() - ocultaDesde > Candado.minutos() * 60000) Candado.listo().then(() => location.reload());
});
function seguridadHTML() {
  if (!hayCandado()) return "";
  if (!Candado.activo()) return `<section class="block"><h2>Seguridad</h2><div class="list"><div class="row"><div class="main"><span class="t">${gIco(BIO_ICO)}Bloqueo con ${BIO}</span><span class="m">Pide ${BIO} para abrir la app y cifra tus datos en este teléfono.</span></div></div></div>
    <div class="actions"><button class="btn primary" data-act="candado-activar"><span class="ms" aria-hidden="true">lock</span>Activar bloqueo</button></div></section>`;
  return `<section class="block"><h2>Seguridad</h2><div class="list"><div class="row"><div class="main"><span class="t">${gIco("verified_user")}Bloqueo activado</span><span class="m">${Candado.conHuella() ? `Se abre con ${BIO}; tu código sirve de respaldo.` : `Por ahora se abre solo con tu código.`} Tus datos en este teléfono están cifrados. Se bloquea sola tras ${Candado.minutos()} minutos sin usarla.</span>${errorBio && !Candado.conHuella() ? `<span class="m aviso-bio" role="status">${esc(errorBio)}</span>` : ""}</div></div></div>
    <div class="actions">${Candado.conHuella() ? "" : `<button class="btn primary" data-act="candado-huella"><span class="ms" aria-hidden="true">${BIO_ICO}</span>Agregar ${BIO}</button>`}<button class="btn" data-act="candado-bloquear"><span class="ms" aria-hidden="true">lock</span>Bloquear ahora</button><button class="btn danger" data-act="candado-desactivar"><span class="ms" aria-hidden="true">lock_open</span>Desactivar bloqueo</button></div></section>`;
}
function dlgActivarCandado() {
  // Al crearlo, los números se ven: tapados, el iPhone lo toma por contraseña y ofrece crear una "segura" o guardarla
  const pinFld = (lbl, n) => fld(lbl, n, "", "text", 'inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" spellcheck="false" required');
  openDlg(`<h3>Activar bloqueo</h3><p class="hint">Primero creá un código de 4 a 6 números: sirve si ${BIO} falla. Luego el teléfono te pedirá ${BIO}.</p>
    ${pinFld("Código nuevo", "pin1")}${pinFld("Repetí el código", "pin2")}
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Continuar</button></div>`, f => {
    const a = g(f, "pin1"), b = g(f, "pin2");
    if (!Candado.pinValido(a)) { toast("El código debe tener de 4 a 6 números"); return false; }
    if (a !== b) { toast("Los dos códigos no coinciden"); return false; }
    activarCandado(a);
  });
}
async function activarCandado(pin) {
  const prf = await pedirBio();
  try { const r = await Candado.activar({ pin, prf }); render(); toast(r.conHuella ? `Listo: la app se abre con ${BIO}` : `Se activó solo con tu código: falta ${BIO}`); }
  catch (e) { toast(e.message || "No se pudo activar el bloqueo"); }
}
// Pide el rostro o la huella. Si no se puede, el motivo queda escrito en Seguridad (un aviso que pasa rápido no se alcanza a leer)
let errorBio = "";
async function pedirBio() {
  errorBio = "";
  if (!await Candado.soportaHuella()) { errorBio = `El teléfono dice que ${BIO} no está disponible para la app.`; return null; }
  try {
    const prf = await Candado.registrarHuella(); if (prf.salida) return prf;
    errorBio = `El teléfono registró ${BIO}, pero no entregó la llave para cifrar.`;
  } catch (e) { errorBio = e && e.name === "NotAllowedError" ? `No se agregó ${BIO}: se canceló o el teléfono no lo reconoció. Probá de nuevo.` : `No se pudo agregar ${BIO} (${(e && e.name) || "error"}). Probá de nuevo.`; }
  return null;
}
async function agregarBio() {
  const prf = await pedirBio();
  try { if (prf) { await Candado.agregarHuella(prf); toast(`Listo: la app se abre con ${BIO}`); } } catch (e) { errorBio = e.message || `No se pudo agregar ${BIO}.`; }
  render();
}

// Si el plan nuevo llegó con una ventana abierta, la pantalla se vuelve a dibujar al cerrarla
let porPintar = false;
document.addEventListener("close", e => { if (porPintar && e.target.id === "dlg") { porPintar = false; render(); } }, true);

async function boot() {
  render();
  if (hayCandado() && Candado.activo() && !Candado.abierto()) await pantallaCandado();
  Datos.iniciar({
    alEstado: setSave,
    alRemoto: plan => { const habia = !!S; seguirMesActual(plan); S = plan; prepararPlan(); if (document.querySelector("#dlg[open]")) porPintar = true; else render(); if (habia) toast("Actualizado desde tu Sheet"); },
    alConflicto: avisarConflicto,
    alBandeja: () => { if (S && !document.querySelector("#dlg[open]")) render(); },
  });
  if (!Datos.conectado()) { pantallaConexion(); return; }
  if (hayAvisosPush()) Notificaciones.alCambiar(() => { if (S && view === "notificaciones" && !document.querySelector("#dlg[open]")) render(); });
  const loc = Datos.local();
  if (loc && loc.plan && loc.plan.months) { S = loc.plan; prepararPlan(); setSave(loc.pendiente ? "busy" : "", loc.pendiente ? "Cambios por subir" : "Copia del teléfono"); render(); abrirAccesoDirecto(); }
  await Datos.sincronizar();
  if (!S) { pantallaConexion("No se pudo cargar tu plan. Revisá tu señal o volvé a pegar el código."); return; }
  abrirAccesoDirecto();
  if (hayAvisosPush()) Notificaciones.iniciar();
}
const hayAvisosPush = () => typeof Notificaciones !== "undefined";
// Antes de borrar la clave, el script deja de avisarle a este teléfono. Sin señal no se espera más de 4 segundos
async function desconectarTelefono() {
  if (hayAvisosPush()) await Promise.race([Notificaciones.desactivar().catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
  Datos.desconectar(); location.reload();
}

// Service worker: abre sin señal (solo en la página publicada)
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
// ---------- utilidades de mes ----------
const monthKeys = () => Object.keys(S.months).sort();
function dueDate(k, day) { if (!day) return null; const [y, m] = k.split("-").map(Number); return day >= 20 ? { m, d: day } : { m: m === 12 ? 1 : m + 1, d: day }; }
function fechasRaw(k) {
  const [y, m] = k.split("-").map(Number); const n = m === 12 ? 1 : m + 1;
  return (S.fechas || []).filter(f => (f.m === m && f.d >= 20) || (f.m === n && f.d < 20)).sort((a, b) => ((a.m - m + 12) % 12) * 40 + a.d - (((b.m - m + 12) % 12) * 40 + b.d));
}
function toast(t, withUndo) {
  const el = $("#toast"); el.innerHTML = ""; const sp = document.createElement("span"); sp.textContent = t; el.appendChild(sp);
  if (withUndo && undoStack.length) { const b = document.createElement("button"); b.textContent = "Deshacer"; b.className = "tbtn"; b.onclick = () => { el.classList.remove("on"); undo(); }; el.appendChild(b); el.style.pointerEvents = "auto"; } else el.style.pointerEvents = "none";
  el.classList.add("on"); clearTimeout(el._t); el._t = setTimeout(() => { el.classList.remove("on"); el.style.pointerEvents = "none"; }, withUndo ? 5000 : 2400);
}

// ---------- acciones ----------
function balSnap() { return { d: Object.fromEntries(S.debts.map(x => [x.id, x.balance])), f: Object.fromEntries(S.funds.map(x => [x.id, x.balance])) }; }
function celebrate(before) {
  const hits = S.debts.filter(d => d.kind !== "installment" && !d.closed && (before.d[d.id] ?? 0) > 0.5 && d.balance <= 0.5);
  const fh = S.funds.filter(f => f.target && (before.f[f.id] ?? 0) < f.target - 0.01 && f.balance >= f.target - 0.01);
  if (!hits.length && !fh.length) return;
  const nextId = S.order.find(id => id.startsWith("fund:") ? (() => { const f = ENG.fundById(S, id.slice(5)); return f && ENG.recibeSobra(f, S.current) && !(f.target && f.balance >= f.target - 0.01); })() : (() => { const d = ENG.debtById(S, id); return d && !d.closed && d.balance > 0.5 && d.start <= S.current; })());
  const nextName = nextId ? (nextId.startsWith("fund:") ? ENG.fundById(S, nextId.slice(5)).name : ENG.debtById(S, nextId).name) : null;
  const left = S.debts.filter(d => d.kind !== "installment" && !d.closed && d.balance > 0.5).length;
  const t = hits.length ? `¡${hits.map(h => h.name).join(" y ")} en cero!` : `¡${fh.map(f => f.name).join(" y ")} completo!`;
  const msg = hits.length ? `Ya no le debés nada${hits.length > 1 ? "" : ` a ${hits[0].kind === "card" ? "esa tarjeta" : hits[0].name.toLowerCase()}`}.${nextName ? ` Desde el próximo mes, lo que pagabas ahí se va a ${nextName}.` : ""} ${left ? `Te ${left === 1 ? "queda 1 deuda" : `quedan ${left} deudas`}.` : "¡No te queda ninguna deuda!"}` : `Llegaste a la meta de tu fondo. Desde ahora ese dinero va a lo siguiente de tu plan.`;
  const libre = ENG.r2(hits.reduce((a, d) => a + (d.kind === "card" ? 0 : d.cuota || 0), 0));
  const d = dlg();
  d.innerHTML = `<div class="dlg celeb"><div class="confetti" aria-hidden="true">${Array.from({ length: 36 }, (_, i) => `<i data-x="${(i * 61 + (i % 5) * 7) % 100}%" data-d="${((i * 7) % 11) * 0.08}s" data-c="${["var(--c-brand)", "var(--c-money)", "var(--c-bar)", "var(--c-brand)"][i % 4]}"></i>`).join("")}</div>
    <div class="big-emoji" aria-hidden="true">${ms(hits.length ? "celebration" : "emoji_events")}</div><h3>${esc(t)}</h3>${libre > 0 ? `<p class="libre"><b class="num">${fmt(libre)}</b> libres cada mes</p>` : ""}<p class="hint">${esc(msg)}</p>
    <div class="actions u-center"><button class="btn primary" id="celok">¡Seguimos!</button></div></div>`;
  $("#celok").onclick = () => d.close(); mostrarDlg(d);
  S.log = (S.log || []).concat([{ at: Date.now(), t: "Liquidado: " + t }]).slice(-150);
}
function togglePaid(it) {
  const before = balSnap();
  will((it.paid ? "Desmarcaste " : "Marcaste ") + it.name);
  if (it.paid) { ENG.marcar(S, it, false); delete it.paidAt; }
  else { ENG.marcar(S, it, true); it.paidAt = hoyISO(); }
  changed(); render(); toast(it.paid ? (it.source === "income" ? "Recibido: " : "Pagado: ") + it.name : "Desmarcado: " + it.name, true); celebrate(before);
}
function startNext() {
  const last = monthKeys().at(-1); const t = ENG.totals(S.months[last]); const nk = ENG.keyAdd(last, 1);
  confirmDlg(`Iniciar ${mesCorto(nk)}`, t.nPending ? `En ${mesCorto(last)} quedan ${t.nPending} pagos sin marcar. Se quedan ahí para que los marques después. El nuevo mes se arma con tus saldos reales de hoy.` : `El nuevo mes se arma con tus saldos reales de hoy.`, `Iniciar ${mesCorto(nk)}`, () => {
    will(`Iniciaste ${mesCorto(nk)}`);
    ENG.iniciarSiguiente(S); viewMonth = nk; changed(last, nk); render(); toast(`${mesCorto(nk)} listo`, true);
  });
}
function recalc(k) {
  confirmDlg("Recalcular el mes", "Se vuelven a calcular los pagos y abonos con tus saldos actuales. Lo que ya marcaste como pagado se conserva.", "Recalcular", () => {
    will(`Recalculaste ${mesCorto(k)}`);
    ENG.recalcular(S, k); changed(k); render(); toast("Mes recalculado", true);
  });
}

// ---------- render ----------
const MORE = {}; let moreSeq = 0;
function moreBtn(title, html, n, sub) { const key = "m" + (++moreSeq); MORE[key] = { title, html, sub }; return `<button type="button" class="morebtn" data-act="more" data-key="${esc(key)}">Ver ${n} más<span class="ms" aria-hidden="true">expand_more</span></button>`; }
function limitList(arr, n, title, sub) { if (arr.length <= n + 1) return arr.join(""); return arr.slice(0, n).join("") + moreBtn(title, arr.join(""), arr.length - n, sub); }
const VISTAS = { mes: () => vMes(), avisos: () => vAvisos(), dinero: () => vDinero(), deben: () => vDeben(), clasificar: () => vClasificar(), plan: () => vPlan(), deudas: () => vDeudas(), fondos: () => vFondos(), ajustes: () => vAjustes(), notificaciones: () => vNotificaciones(), deuda: () => vDeuda(), fondo: () => vFondo(), sobre: () => vSobre(), movimientos: () => vMovimientos(), gastos: () => vGastos(), estados: () => vEstados(), meses: () => vMeses() };
// El punto que separa datos se queda al final del renglón, nunca solo al principio del siguiente
// Solo toca el texto que se lee (lo que va entre etiquetas): nunca lo que hay dentro de un campo, porque eso se guarda
const unePuntos = h => h.replace(/>[^<]+/g, t => t.replace(/ · /g, "\u00a0· ").replace(/\b(en|hace) (\d)/g, "$1\u00a0$2").replace(/(\d) (pagos?|mes|meses|días?|cuotas?|sobres?)(?![\wáéíóú])/g, "$1\u00a0$2"));
function render() {
  moreSeq = 0; for (const key in MORE) delete MORE[key]; cacheAvisos = null;
  if (!VISTAS[view]) view = "mes";
  const main = $("#main"), semana = main.querySelector(".semana"), corrida = semana ? semana.scrollLeft : 0, tab = MADRE[view] || view;
  document.querySelectorAll("nav.tabs button[data-view]").forEach((b, i) => { if (b.dataset.view === tab) { b.setAttribute("aria-current", "page"); const n = b.parentElement; n.style.setProperty("--i", i); n.style.setProperty("--s", i > 1 ? 1 : 0); n.dataset.tab = tab; } else b.removeAttribute("aria-current"); });
  if (!S) { pintarEncabezado(); main.innerHTML = '<p class="empty">Cargando tu plan…</p>'; return; }
  main.innerHTML = unePuntos(VISTAS[view]()); pintarEncabezado();
  if (view === "plan") wireSim();
  const s2 = main.querySelector(".semana"); if (s2 && corrida) s2.scrollLeft = corrida;
  main.querySelectorAll(".pest").forEach(p => { const b = p.querySelector('[aria-pressed="true"]'); if (b) p.scrollLeft = b.offsetLeft - (p.clientWidth - b.offsetWidth) / 2; });
  animarPantalla(main);
}
const EMOJI = { super: "shopping_cart", gas: "local_gas_station", gustos: "redeem", ropa: "checkroom", imprev: "handyman", renta: "receipt_long", grad: "school", iphone: "smartphone", emerg: "health_and_safety", colchon: "umbrella", contador: "calculate", f07: "account_balance" };
// Lo que se agrega a mano no trae ícono: se busca por el nombre
const ICONO_NOMBRE = [[/\b(beb[eé]|cuna)/i, "child_care"], [/\b(parto|embarazo|prenatal)\b/i, "pregnant_woman"], [/\breloj\b/i, "watch"], [/\b(casa|hogar)\b/i, "home"], [/\b(cena|almuerzo|desayuno|comida|restaurante)\b/i, "restaurant"], [/\btel[eé]fono|celular\b/i, "smartphone"], [/\b(luz|energ[ií]a|electricidad)\b/i, "bolt"], [/\bagua\b/i, "water_drop"], [/\binternet\b/i, "wifi"], [/\b(regalo|cumplea)/i, "redeem"], [/\b(médic|medic|farmacia|doctor)/i, "medical_services"], [/\b(viaje|vuelo|hotel)\b/i, "luggage"], [/\b(carro|taller|llantas)\b/i, "directions_car"]];
const iconOf = o => { if (!o) return ""; const v = o.icon || EMOJI[o.recId] || EMOJI[o.id]; if (v) return v; const n = ICONO_NOMBRE.find(([re]) => re.test(o.name || "")); return n ? n[1] : ""; };
const icoHtml = o => { const v = iconOf(o); return !v ? "" : ICONO_OK.test(v) ? ms(v) : esc(v); };
// Cómo se ve cada forma de pago (nombre, color del banco, ícono): viene del Sheet (config "etiquetas")
const etq = k => (S && S.etiquetas && S.etiquetas.pagos && S.etiquetas.pagos[k]) || {};
const bankOf = pw => { const b = !pw ? "" : String(etq(pw).banco || ""); return /^[a-z0-9_]{1,20}$/.test(b) ? b : ""; };
const CAT_ICON = { Hogar: "home", Movilidad: "directions_car", Suscripciones: "subscriptions", "Educación": "school", Gustos: "redeem", Familia: "family_restroom", Otros: "receipt_long", Ingresos: "payments", Tarjetas: "credit_card", "Préstamos": "account_balance", "Cuotas 0%": "shopping_bag", Fondos: "savings", Navidad: "park", Abonos: "trending_down" };
function grpIcon(key) { if (key === "__auto" || key === "Planilla") return "badge"; const e = etq(key); if (e.icono) return e.icono; if (key === "Débito") return "account_balance_wallet"; if (key === "Cuenta de ahorro") return "savings"; if (key === "Transferencia") return "swap_horiz"; if (e.banco === "fam") return "family_restroom"; if (e.banco) return "credit_card"; return "payments"; }
function debtIcon(d) { if (d.icon) return d.icon; if (d.kind === "card") return "credit_card"; if (d.kind === "installment") return "shopping_bag"; if (etq(d.payWith).banco === "fam") return "family_restroom"; return "account_balance"; }
// Personas (nombre e iniciales viven en el Sheet, config "personas")
function personaDe(pw, nombre) {
  const ps = (S && S.personas) || [];
  return ps.find(p => pw && (p.pagos || []).includes(pw)) || (nombre && ps.find(p => (p.alias || []).some(a => new RegExp(`(^|[^\\p{L}])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu").test(nombre)))) || null;
}
const avatar = (p, cls = "") => `<span class="avatar ${cls}" title="${esc(p.nombre)}" aria-hidden="true">${esc(String(p.ini || "").slice(0, 3))}</span>`;
const gIco = (n, pw) => { const p = pw && personaDe(pw); return p ? avatar(p, "gi") : `<span class="gi bkc-${bankOf(pw) || "x"}" aria-hidden="true">${ms(n)}</span>`; };
// Día en que se paga cada cosa: el suyo, el de su destino (config "diasPago") o el de la tarjeta con que se paga
function dueDe(it) {
  if (it.due) return it.due;
  const dp = (S && S.diasPago) || {};
  if (dp.pagos && dp.pagos[it.payWith]) return dp.pagos[it.payWith];
  for (const [re, d] of dp.nombres || []) { try { if (new RegExp(re, "i").test(it.name)) return d; } catch (e) { /* patrón malo: se ignora */ } }
  const t = S.debts.find(d => d.kind === "card" && !d.closed && d.payWith === it.payWith && d.due);
  return t ? t.due : null;
}
// Cuándo conviene pagar: al recibir el dinero, sin apuro hasta la fecha, o esperar a cierto día
function llegadaDe(f, k) { const { start } = periodDates(k); return f === "30" ? new Date(start.getFullYear(), start.getMonth() + 1, 0) : start; }
function yaLlegó(f, m) {
  const inc = m.items.filter(x => x.source === "income");
  if (f === "20") return inc.some(x => x.kind === "income" && !x.incId && x.name === (S.salaryName || "Salario líquido") && x.paid);
  return inc.some(x => /^Honorarios/.test(x.name) && x.paid) || m.items.some(x => x.tag === "mine" && x.paid);
}
const fechaTxt = d => `${d.getDate()} ${MESC[d.getMonth()]}`;
// La tarjeta con que se paga algo: la propia (pago o cuota dentro de la tarjeta) o la de su forma de pago
function tarjetaDePago(it) {
  const d = it.debtId && ENG.debtById(S, it.debtId);
  if (d && d.kind === "card") return d;
  if (d && d.parent) { const p = ENG.debtById(S, d.parent); if (p && p.kind === "card") return p; }
  return S.debts.find(x => x.kind === "card" && !x.closed && x.payWith === it.payWith) || null;
}
// Corte del estado de cuenta que se paga en la fecha "due": el último día de corte antes de esa fecha
function corteAntesDe(card, due) {
  if (!card || !card.cut || !due) return null;
  let c = new Date(due.getFullYear(), due.getMonth(), card.cut);
  if (c >= due) c = new Date(due.getFullYear(), due.getMonth() - 1, card.cut);
  return c;
}
// Cuándo pagar algo, en una ventana: desde que se puede (llega el dinero y, si es tarjeta, ya pasó el corte)
// hasta el último día. Las tarjetas de otro banco se pagan por transferencia, que tarda: su último día es 2 antes.
// Recibe días desde hoy y las fechas ya escritas. Devuelve { c, t }.
function textoVence(dIni, dFin, dDue, ini, fin, due) {
  if (dDue < 0) return { c: "late", t: `Venció el ${due}` };
  if (dFin <= 0) return { c: "now", t: "Pagá hoy" };
  if (dIni <= 0) return { c: "now", t: `Pagá entre hoy y el ${fin}` };
  return { c: "later", t: ini === fin ? `Pagá el ${fin}` : `Pagá entre el ${ini} y el ${fin}` };
}
function cuandoDe(it, k, m) {
  if (it.paid || !esPago(it) || !(it.amount > 0)) return null;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const due = venceDe(it, k);
  if (!due) return { c: "free", t: "Sin fecha" };
  const mas = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const dias = d => Math.round((d - hoy) / 864e5);
  const t = tarjetaDePago(it), otroBanco = !!(t && !/cuscatl/i.test(t.bank || ""));
  const fin = otroBanco ? mas(due, -2) : due;
  let ini = llegadaDe(fuenteDe(it), k);
  const corte = corteAntesDe(t, due); if (corte && mas(corte, 1) > ini) ini = mas(corte, 1);
  if (it.noAntes) { const [y, mo, d] = String(it.noAntes).split("-").map(Number); const na = new Date(y, mo - 1, d); if (na > ini) ini = na; }
  if (ini > fin) ini = fin;
  const r = textoVence(dias(ini), dias(fin), dias(due), fechaTxt(ini), fechaTxt(fin), fechaTxt(due));
  r.ya = r.c === "now" || r.c === "late";
  return r;
}
const esPago = it => it.source === "salary" && !it.envelope && !it.autoPaid && it.payWith !== "Cuenta de impuestos";
const isoDe = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoyISO = () => isoDe(new Date());
const recIcon = r => { const v = iconOf(r); return /^[a-z0-9_]+$/.test(v) ? v : CAT_ICON[r.cat] || "receipt_long"; };
function periodDates(k) { const [y, m] = k.split("-").map(Number); return { start: new Date(y, m - 1, 20), end: new Date(m === 12 ? y + 1 : y, m % 12, 19) }; }
function daysLeft(k) { const { start, end } = periodDates(k); const t = new Date(); t.setHours(0, 0, 0, 0); if (t > end) return null; const from = t < start ? start : t; return Math.round((end - from) / 864e5) + 1; }
const QI = { plus: ms("add"), check: ms("task_alt"), move: ms("swap_horiz"), ask: ms("forum"), more: ms("more_horiz") };
const PAY_LABEL = { "Débito": "Desde tu cuenta", "Cuenta de ahorro": "A tu cuenta de ahorro", "Cuenta de impuestos": "Cuenta de impuestos" };
const payLabel = k => etq(k).nombre || PAY_LABEL[k] || k || "Otros";
const MONTHS_LONG = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
function dueAbs(k, day) { if (!day) return null; const [y, m] = k.split("-").map(Number); const dd = dueDate(k, day); return new Date(dd.m < m ? y + 1 : y, dd.m - 1, dd.d); }
// Fecha en que vence un pago: la suya (it.vence, compras que entran en el corte siguiente) o su día de pago en el mes del plan
function venceDe(it, k) {
  if (!it.vence && it.tag === "reponer") {
    const gs = S.months[k] ? S.months[k].items.filter(e => e.envelope).flatMap(e => (e.spent || []).filter(g => g.repuesto === it.id)) : [];
    if (gs.length) return venceGastos(ENG.debtById(S, it.debtId), gs, k);
  }
  return deISO(it.vence) || dueAbs(k, dueDe(it));
}
const deISO = f => { const v = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f || ""); return v ? new Date(+v[1], +v[2] - 1, +v[3]) : null; };
// Lo del día a día hecho con tarjeta vence según el corte en que entró cada compra, no en el próximo día de pago. Manda la que vence primero
function venceGastos(d, gastos, k) {
  if (!d) return null;
  return deISO(gastos.map(g => ENG.venceCompra(d, CALC.fechaGasto(g))).filter(Boolean).sort()[0]) || dueAbs(k, d.due);
}
function dueTxt(date) {
  const t = new Date(); t.setHours(0, 0, 0, 0); const n = Math.round((date - t) / 864e5);
  const base = `${date.getDate()} ${MESC[date.getMonth()]}`;
  if (n < 0) return { t: `venció el ${base}`, c: "late" };
  if (n === 0) return { t: "vence hoy", c: "late" };
  if (n === 1) return { t: "vence mañana", c: "soon" };
  return { t: `vence ${base} · en ${n} días`, c: n <= 5 ? "soon" : "" };
}
function shortName(x, group) {
  if (x.kind === "card") return x.note && x.note.includes("abono") ? "Pago de la tarjeta + abono" : "Pago de la tarjeta";
  if (x.kind === "loan") { const n = x.name.replace(/ — cuota$/, "").replace(/ \(.*\)/, ""); return n === group ? "Cuota" : n + " (cuota)"; }
  if (x.kind === "installment") return x.name.replace("Cuota 0% ", "Cuota 0% · ");
  return x.name.replace(/^Fondo /, "Fondo de ").replace("Fondo de fondo", "Fondo");
}
function rowItem(it, k, group, o = {}) {
  const val = it.paid ? it.paidAmount : it.amount;
  const label = group ? shortName(it, group) : it.name;
  let bds = "";
  if (esPago(it) && it.amount > 0) {
    const f = fuenteDe(it);
    if (!o.sinFuente) bds += `<span class="bd f${f}" title="Sale del pago del ${f}">Del ${f}</span>`;
    if (it.paid) { if (it.paidAt) bds += `<span class="bd ok">Pagado el ${esc(fechaCorta(it.paidAt))}</span>`; }
    else if (k && S.months[k]) { const c = cuandoDe(it, k, S.months[k]); if (c) bds += `<span class="bd q-${c.c}">${esc(c.t)}</span>`; }
  } else if (it.source === "income" && it.paid && it.paidAt) bds += `<span class="bd ok">Recibido el ${esc(fechaCorta(it.paidAt))}</span>`;
  const per = null;
  const sub = group ? (it.autoPaid ? "Se descuenta de tu salario" : it.note && !/^Mínimo/.test(it.note) && it.kind !== "card" ? it.note : "") : [it.note].filter(Boolean).join("");
  const diff = it.paid && Math.abs(it.paidAmount - it.amount) > 0.004 ? `<s>${fmt(it.amount)}</s>` : "";
  const isInc = it.source === "income";
  return `<div class="row ${it.paid ? "paid" : ""} ${it.autoPaid ? "auto" : ""}">
    <button class="chk" data-act="toggle" data-id="${esc(it.id)}" aria-label="${it.paid ? "Desmarcar" : isInc ? "Marcar como recibido" : "Marcar como pagado"}: ${esc(label)}" aria-pressed="${it.paid}"><span>${ICON.check}</span></button>
    <button class="main" data-act="item" data-id="${esc(it.id)}"><span class="t">${per ? avatar(per, "mini") : ""}${esc(label)}</span>${sub ? `<span class="m">${esc(sub)}</span>` : ""}${bds ? `<span class="bds">${bds}</span>` : ""}</button>
    <div class="amt num">${fmt(val)}${diff}</div></div>`;
}
let prevCache = { key: "", m: null };
function previewMonth(k) {
  const lastK = monthKeys().at(-1);
  const key = JSON.stringify([k, S.debts.map(d => [d.balance, d.closed, d.cuota, d.rate]), S.funds.map(f => f.balance), S.months[lastK].items.map(i => [i.amount, i.paid, i.paidAmount]), S.recurring.map(r => r.schedule), S.oneoffs.length, S.order, S.income]);
  if (prevCache.key === key) return prevCache.m;
  const s = clone(S); const last = s.months[lastK];
  for (const it of last.items) if (!it.paid) { it.paid = true; it.paidAmount = it.amount; ENG.effect(s, it, 1); }
  s.months = {}; let kk = lastK, m = null;
  while (kk < k) { kk = ENG.keyAdd(kk, 1); m = ENG.generate(s, kk); if (kk < k) for (const it of m.items) if (!it.paid) { it.paid = true; it.paidAmount = it.amount; ENG.effect(s, it, 1); } }
  prevCache = { key, m }; return m;
}
// ---------- cargos por clasificar (alertas del banco por correo o SMS) ----------
const tarjetaDe = ult4 => ult4 ? S.debts.find(d => d.kind === "card" && String(d.digits || "") === String(ult4)) : null;
function fechaCargo(f) { const m = String(f || "").match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/); if (!m) return ""; return `${+m[3]} ${MESC[+m[2] - 1]}${m[4] && m[4] + m[5] !== "0000" ? ` · ${+m[4]}:${m[5]}` : ""}`; }
// ---------- estados de cuenta (llegan por correo) ----------
function ultimoEstado(d) {
  if (!d || !d.digits) return null;
  return Datos.estadosCuenta().filter(e => String(e.tarjeta) === String(d.digits) && e.fecha_corte).sort((a, b) => String(a.fecha_corte) < String(b.fecha_corte) ? -1 : 1).pop() || null;
}
// Mes del plan al que pertenece una fecha de pago (del 20 al 19)
function mesDeFecha(f) { const [y, m, d] = String(f).split("-").map(Number); return d >= 20 ? `${y}-${String(m).padStart(2, "0")}` : ENG.keyAdd(`${y}-${String(m).padStart(2, "0")}`, -1); }
// Lo que se repone de compras hechas después del corte no cuenta para ese estado de cuenta: se paga con el siguiente
function soloDeEseCorte(p, d, e, k) {
  const limite = deISO(String(e.fecha_pago).slice(0, 10)), luego = S.months[k].items.filter(i => i.tag === "reponer" && !i.paid && !i.vence && i.debtId === d.id && venceDe(i, k) > limite).reduce((a, i) => a + i.amount, 0);
  return luego ? { pagado: p.pagado, pendiente: ENG.r2(p.pendiente - luego), total: ENG.r2(p.total - luego) } : p;
}
// Avisos: para no pagar intereses hay que pagar el "pago de contado" del estado. Se restan los pagos hechos
// desde el corte (aunque sean del mes anterior); si con lo que queda en el plan no alcanza, avisar.
function avisosContado(k) {
  const out = [], hoy = hoyISO();
  for (const d of S.debts.filter(x => x.kind === "card" && !x.closed)) {
    const e = ultimoEstado(d); if (!e || !(num(e.pago_contado) > 0) || !e.fecha_pago || String(e.fecha_pago) < hoy) continue;
    if (mesDeFecha(e.fecha_pago) !== k || !S.months[k]) continue;
    const p = soloDeEseCorte(ENG.pagosDeTarjeta(S, d, e.fecha_corte, k, e.fecha_pago), d, e, k), falta = ENG.r2(num(e.pago_contado) - p.total);
    if (falta > 0.5) out.push({ d, e, p, falta });
  }
  return out;
}
// Avisos: el banco pide un mínimo mayor que lo que ya se pagó desde el corte más lo que queda en el plan
function avisosMinimo(k) {
  const out = [];
  for (const d of S.debts.filter(x => x.kind === "card" && !x.closed)) {
    const e = ultimoEstado(d); if (!e || !(num(e.pago_minimo) > 0) || !e.fecha_pago) continue;
    if (mesDeFecha(e.fecha_pago) !== k || !S.months[k]) continue;
    const p = soloDeEseCorte(ENG.pagosDeTarjeta(S, d, e.fecha_corte, k, e.fecha_pago), d, e, k);
    if (p.total + 0.009 < num(e.pago_minimo)) out.push({ d, e, p });
  }
  return out;
}
// "Ya le pagaste $X desde el corte y en tu plan quedan $Y"
const textoPagado = p => p.pagado > 0.004 ? `Ya le pagaste ${fmt(p.pagado)} desde el corte y en tu plan quedan ${fmt(p.pendiente)}` : `Tu plan le paga ${fmt(p.pendiente)}`;
function fechaCorta(f) { const [y, m, d] = String(f).split("-").map(Number); return d ? `${d} ${MESC[m - 1]}` : ""; }

// Sugerencias: a dónde mandó Rudy cada comercio la última vez (se guarda en el plan)
function normComercio(c) { return String(c || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z. &]+/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(w => w.length > 1).slice(0, 3).join(" "); }
function sugerencia(x) { const k = normComercio(x.comercio); return k && S.sugerencias ? S.sugerencias[k] || null : null; }
function textoSugerencia(dest) {
  if (!dest) return "";
  if (dest === "card") return "solo a la tarjeta";
  if (dest === "skip") return "no va en el plan";
  const env = S.months[S.current].items.find(i => i.envelope && "env:" + (i.recId || i.id) === dest);
  return env ? env.name.replace(/ \(.*\)/, "") : "";
}

function dlgClasificar(id) {
  const x = Datos.bandeja().find(y => y.id === id); if (!x) return;
  const m = S.months[S.current], envs = m.items.filter(i => i.envelope), t = tarjetaDe(x.tarjeta), monto = ENG.r2(num(x.monto));
  const sug = sugerencia(x), envSug = sug && sug.startsWith("env:") ? envs.find(e => "env:" + (e.recId || e.id) === sug) : null;
  const marcado = envSug ? "env:" + envSug.id : sug === "card" && t ? "card" : sug === "skip" ? "skip" : envs.length ? "env:" + envs[0].id : t ? "card" : "skip";
  const opciones = envs.map((e, i) => { const left = ENG.r2(e.amount - ENG.spentOf(e)); return `<label><input type="radio" name="dest" value="env:${esc(e.id)}" ${marcado === "env:" + e.id ? "checked" : ""}><span><b>${icoHtml(e)} ${esc(corto(e))}</b><em class="num">${left < -0.5 ? `te pasaste ${fmt0(-left)}` : `quedan ${fmt0(Math.max(0, left))}`}</em></span></label>`; })
    .concat(t ? [`<label><input type="radio" name="dest" value="card" ${marcado === "card" ? "checked" : ""}><span><b>${ms("credit_card")} Solo a la tarjeta</b><em>compra aparte, sin sobre</em></span></label>`] : [])
    .concat([`<label><input type="radio" name="dest" value="skip" ${marcado === "skip" ? "checked" : ""}><span><b>${ms("block")} No va en el plan</b><em>ya lo anoté o no es mío</em></span></label>`]);
  openDlg(`<h3>${esc(x.comercio || "Cargo del banco")}</h3>
    <p class="hint">${esc([monto ? fmt(monto) : "", t ? t.name : x.tarjeta ? "tarjeta ··" + x.tarjeta : "", fechaCargo(x.fecha)].filter(Boolean).join(" · "))}${t ? ". Al asignarlo sube el saldo de la tarjeta." : ""}${sug && textoSugerencia(sug) ? ` La última vez lo mandaste a <b>${esc(textoSugerencia(sug))}</b>.` : ""}</p>
    ${monto ? "" : fld("Monto", "amount", "", "number", 'required placeholder="$0.00"')}
    <fieldset class="seg"><legend>¿A dónde va?</legend>${opciones.join("")}</fieldset>
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Listo</button></div>`,
    f => {
      const dest = (f.querySelector('input[name="dest"]:checked') || {}).value || "skip";
      const amt = monto || ENG.r2(num(g(f, "amount")));
      if (dest !== "skip" && !amt) { toast("Escribí el monto"); return false; }
      return anotarCargo(x, dest, amt);
    });
}

const VERSION_APP = "2026-12-30 · 29";

// ---------- lo que entra y a dónde va ----------
// Cada entrada de dinero con los pagos que se hacen con ese dinero debajo.
// El origen de un movimiento aparte es lo que va antes de la flecha: "Adelanto de Ana → Pricesmart".
function origenDe(it) { const i = String(it.name).indexOf(" → "); return i > 0 ? it.name.slice(0, i).trim() : null; }
// De qué ingreso sale cada pago: "20" (salario) o "30" (honorarios).
// Lo que elige Rudy queda en el ítem y como preferencia del plan (S.fuentesPref),
// así el mes siguiente ya viene igual. Por defecto salen del 20 la casa, lo de tu mamá
// y lo que vence antes del 30; lo demás, y el día a día (sobres), sale de los honorarios.
const DIA_HONORARIOS = 30, SOBRES = "__sobres";
const claveFuente = it => it.recId || it.debtId || it.name;
function fuenteDe(it) {
  if (it.fuente) return it.fuente;
  const pref = S.fuentesPref && S.fuentesPref[claveFuente(it)]; if (pref) return pref;
  const d = dueDe(it);
  return it.recId === "casa" || it.payWith === "MAMÁ" || (d >= 20 && d < DIA_HONORARIOS) ? "20" : "30";
}
const fuenteSobres = m => m.fuenteSobres || (S.fuentesPref && S.fuentesPref[SOBRES]) || "30";
const pagosConFuente = m => m.items.filter(x => x.source === "salary" && !x.envelope && !x.autoPaid && x.payWith !== "Cuenta de impuestos" && x.amount > 0);
// Lo del día a día que se pagó con tarjeta y todavía no se repone, por tarjeta
function porReponer(m) {
  const out = new Map();
  for (const e of m.items.filter(x => x.envelope)) for (const g of (e.spent || [])) {
    if (!g.cardId || g.repuesto) continue;
    const t = out.get(g.cardId) || { cardId: g.cardId, total: 0, n: 0, gastos: [] }; t.total = ENG.r2(t.total + g.amount); t.n++; t.gastos.push(g); out.set(g.cardId, t);
  }
  return [...out.values()].filter(t => t.total > 0.004);
}
// Lo mismo, separado por la fecha en que vence: compras de cortes distintos se pagan en fechas distintas
function reponerPorFecha(m, k) {
  const out = [];
  for (const r of porReponer(m)) {
    const d = ENG.debtById(S, r.cardId); if (!d) continue; const fechas = new Map();
    for (const g of r.gastos) { const vence = venceGastos(d, [g], k), f = vence ? isoDe(vence) : ""; (fechas.get(f) || fechas.set(f, { d, cardId: r.cardId, vence, f, gastos: [] }).get(f)).gastos.push(g); }
    for (const x of fechas.values()) out.push(Object.assign(x, { n: x.gastos.length, total: ENG.r2(x.gastos.reduce((a, g) => a + g.amount, 0)) }));
  }
  return out.filter(x => x.total > 0.004);
}
function anotarReposicion(m, cardId, gastos) {
  const d = ENG.debtById(S, cardId); if (!d) return 0;
  const total = ENG.r2(gastos.reduce((a, g) => a + g.amount, 0)); if (total <= 0) return 0;
  const it = { id: ENG.uid(), kind: "manual", source: "extra", tag: "reponer", porApp: true, cat: "Tarjetas", name: `Reponer ${d.name}`, payWith: d.payWith, amount: total, debtId: d.id, debtSign: -1, paid: true, paidAmount: total, paidAt: hoyISO(), note: `${gastos.length} ${gastos.length === 1 ? "gasto" : "gastos"} del día a día pagados con la tarjeta` };
  m.items.push(it); ENG.effect(S, it, 1);
  for (const g of gastos) g.repuesto = it.id;
  return total;
}
// f: solo lo que vence ese día ("AAAA-MM-DD"); sin f, todo lo de esa tarjeta
function reponerTarjeta(m, k, cardId, f) {
  const d = ENG.debtById(S, cardId), r = f == null ? porReponer(m).find(x => x.cardId === cardId) : reponerPorFecha(m, k).find(x => x.cardId === cardId && x.f === f); if (!d || !r) return;
  will(`Repusiste ${fmt(r.total)} a ${d.name}`); anotarReposicion(m, cardId, r.gastos);
  changed(); render(); toast(`Listo: repusiste ${fmt(r.total)} a ${d.name}`, true);
}
// "Ya pagué todo": marca lo del grupo y también lo del día a día que había que reponerle a esa tarjeta
// dia: el que estaba elegido en la lista al dibujar ese botón; un aviso no lleva día y marca su grupo completo
function pagarGrupo(m, k, key, dia) {
  const gr = gruposPago(m, k, dia || null).find(x => x.key === key); if (!gr || !gr.n) return;
  const before = balSnap(); will(`Pagaste ${gr.nombre}`);
  for (const it of gr.items) { ENG.marcar(S, it, true); it.paidAt = hoyISO(); }
  for (const x of gr.rep) anotarReposicion(m, x.cardId, x.gastos);
  changed(); render(); toast(`${gr.n === 1 ? "Pagado" : `${gr.n} pagos marcados`} · ${fmt(gr.total)}`, true); celebrate(before);
}
// Marca (o desmarca) que llegó un ingreso completo: honorarios e IVA van juntos
function marcarIngreso(m, id) {
  const f = dineroDe(m).fuentes.find(x => x.id === id); if (!f) return;
  will(`${f.ok ? "Desmarcaste" : "Llegó"}: ${f.nombre}`);
  for (const it of f.xs) { if (f.ok) { ENG.marcar(S, it, false); delete it.paidAt; } else if (!it.paid) { ENG.marcar(S, it, true); it.paidAt = hoyISO(); } }
  changed(); render(); toast(f.ok ? `Desmarcado: ${f.nombre}` : `¡Llegó! ${f.nombre}: ${fmt(f.total)}`, true);
}
// Abre la tarjeta de un pago en Mes: por destino o por el id del pago (así llega desde una notificación)
function verPago(id) {
  // Si el pago ya no existe (se marcó o el mes se recalculó), los avisos dicen cómo va todo
  viewMonth = S.current; diaSel = null; const m = S.months[S.current], gr = gruposPago(m, S.current).find(x => x.key === id || x.pw === id || x.items.some(i => i.id === id));
  if (!gr) { irA("avisos"); return; }
  abiertos.add("pg:" + gr.key); abiertos.add("pagos:mas"); if (view !== "mes") { view = "mes"; soltarPila(); } render();
  const el = [...document.querySelectorAll("details.pago")].find(x => x.dataset.mem === "pg:" + gr.key); if (el) el.scrollIntoView({ block: "center" });
}
// Las reposiciones que creó la app se quitan al desmarcarlas; las que ya venían en el plan solo vuelven a quedar pendientes
const reposicionDeLaApp = it => it.porApp === true || (it.kind === "manual" && /^\d+ gastos? del día a día pagados? con la tarjeta/.test(it.note || ""));
function deshacerReponer(m, it) {
  will(`Desmarcaste ${it.name}`);
  ENG.effect(S, it, -1); m.items.splice(m.items.indexOf(it), 1);
  for (const e of m.items.filter(x => x.envelope)) for (const g of (e.spent || [])) if (g.repuesto === it.id) delete g.repuesto;
  changed(); render(); toast("Desmarcado: lo de la tarjeta vuelve a estar por reponer");
}

function dlgClose(k, andNext) {
  const m = S.months[k], r = ENG.resumenCierre(S, k), nk = r.nk;
  const { planned, diff, unpaid, carryable, leftover, incPending } = r, t = { total: r.real };
  const overs = m.items.filter(i => i.source === "salary").map(i => ({ n: i.name, d: ENG.r2((i.envelope ? Math.max(i.amount, ENG.spentOf(i)) : i.paid ? i.paidAmount : i.amount) - i.amount) })).filter(x => Math.abs(x.d) > 0.5);
  const dEnd = r.debtEnd, dStart = r.debtStart;
  openDlg(`<h3>Cerrar ${mesCorto(k)}</h3><p class="hint">Un resumen de cómo te fue. Podés reabrirlo después.</p>
    <div class="sumgrid">
      <div><span>Planeado</span><b class="num">${fmt(planned)}</b></div><div><span>Real</span><b class="num">${fmt(t.total)}</b></div>
      <div><span>Diferencia</span><b class="num ${diff > 0.5 ? "u-debt" : "u-jade"}">${diff > 0 ? "+" : ""}${fmt(diff)}</b></div>
      <div><span>Deuda al cierre</span><b class="num">${fmt(dEnd)}</b>${dStart != null ? `<em>bajó ${fmt(dStart - dEnd)}</em>` : ""}</div>
    </div>
    ${overs.length ? `<p class="small u-sub"><b>Donde cambió</b></p><ul class="small u-ul">${overs.map(o => `<li>${esc(o.n)}: ${o.d > 0 ? "+" : ""}${fmt(o.d)}</li>`).join("")}</ul>` : ""}
    ${unpaid.length ? `<p class="small u-sub"><b>Quedaron sin marcar (${unpaid.length})</b></p><ul class="small u-ul">${unpaid.map(i => `<li>${esc(i.name)}: ${fmt(i.amount)}${i.debtId || i.fundId ? " · si ya lo pagaste, marcalo antes de cerrar para que el saldo quede bien" : ""}</li>`).join("")}</ul>` : ""}
    ${carryable.length ? `<div class="fld"><label><input type="checkbox" switch class="inter" name="carry" ${r.sugerido.pasarPendientes ? "checked" : ""}> Pasar ${carryable.length === 1 ? "el gasto pendiente" : "los gastos pendientes"} a ${mesCorto(nk)} (${fmt(carryable.reduce((a, i) => a + i.amount, 0))})</label></div>` : ""}
    ${incPending.length ? `<p class="small u-sub u-debt"><b>Faltan ingresos por marcar (${incPending.length}):</b> ${incPending.map(i => esc(i.name)).join(", ")}. Marcalos antes de cerrar para que el sobrante sea real.</p>` : ""}
    ${leftover > 0.5 ? `<div class="fld"><label><input type="checkbox" switch class="inter" name="left" ${r.sugerido.mandarSobrante ? "checked" : ""}> Mandar el sobrante (${fmt(leftover)}) a ${mesCorto(nk)} para abonar a tu deuda</label></div>` : ""}
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">${andNext ? `Cerrar y empezar ${MONTHS_LONG[+nk.slice(5) - 1]}` : "Cerrar mes"}</button></div>`,
    f => {
      will(andNext ? `Pasaste a ${mesCorto(nk)}` : `Cerraste ${mesCorto(k)}`);
      const doCarry = f.elements.carry && f.elements.carry.checked, doLeft = f.elements.left && f.elements.left.checked;
      const c = ENG.cerrarMes(S, k, { pasarPendientes: !!doCarry, mandarSobrante: !!doLeft, iniciarSiguiente: !!andNext });
      if (c.recalcular) toast(`Tocá Recalcular en ${mesCorto(nk)} para aplicarlo`);
      if (c.siguiente) { viewMonth = nk; changed(k, nk); render(); window.scrollTo({ top: 0 }); toast(`Listo: ${ENG.longLabel(nk)} armado con tus saldos reales`, true); return; }
      changed(k); render(); if (!S.months[nk] || !(doCarry || doLeft)) toast(`${mesCorto(k)} cerrado`, true);
    });
}
function dlgSpend(k, envId) {
  const m = S.months[k]; const envs = m.items.filter(i => i.envelope);
  if (!envs.length) { toast("Este mes no tiene gastos del día a día"); return; }
  const payOpts = [["", "Débito o efectivo"]].concat(S.debts.filter(d => d.kind === "card" && !d.closed).map(d => [d.id, d.name + " (sube la deuda)"]));
  const otroMes = k !== S.current ? ` Va en <b>${ENG.longLabel(k)}</b>${m.closed ? ", que ya está cerrado" : ""}.` : "";
  openDlg(`<h3>Anotar un gasto</h3><p class="hint">Se resta de lo que te queda en ese rubro.${otroMes}</p>
    ${fld("Monto", "amount", "", "number", 'required placeholder="$0.00"')}
    <fieldset class="seg"><legend>Rubro</legend>${envs.slice().sort((x, y) => (y.recId === "super") - (x.recId === "super")).map((e, i) => { const sel0 = envId ? e.id === envId : i === 0; const left = ENG.r2(e.amount - ENG.spentOf(e)); return `<label><input type="radio" name="env" value="${esc(e.id)}" ${sel0 ? "checked" : ""}><span><b>${icoHtml(e)} ${esc(corto(e))}</b><em class="num">${left < -0.5 ? `te pasaste ${fmt0(-left)}` : `quedan ${fmt0(Math.max(0, left))}`}</em></span></label>`; }).join("")}</fieldset>
    ${fld("¿Qué fue?", "note", "", "text", 'placeholder="Súper Selectos, gasolinera, regalo…"')}
    ${sel("Pagado con", "card", "", payOpts)}
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Anotar</button></div>`,
    f => {
      const amt = ENG.r2(num(g(f, "amount"))); if (!amt) { toast("Escribí el monto"); return false; }
      const ev = f.querySelector('input[name="env"]:checked'), it = ev && mismoSobre(k, m, ev.value); if (!it) { toast("Ese rubro ya no está en tu plan. Elegí otro"); return false; }
      will(`Gasto de ${fmt(amt)} en ${it.name}`);
      const e = { id: ENG.uid(), at: new Date().toISOString(), amount: amt, note: g(f, "note") };
      const cid = g(f, "card"); if (cid) { e.cardId = cid; const d = ENG.debtById(S, cid); if (d) d.balance = ENG.r2(d.balance + amt); }
      (it.spent = it.spent || []).push(e); changed(k); render();
      const left = ENG.r2(it.amount - ENG.spentOf(it)); toast(left >= 0 ? `Anotado. Te quedan ${fmt(left)} en ${it.name.replace(/ \(.*\)/, "").toLowerCase()}` : `Anotado. Te pasaste ${fmt(-left)}`, true);
    }, null, { vivo: true });
}
// El sobre como está ahora: el plan pudo actualizarse con la ventana abierta, y ahí los pagos pueden traer otro id
function mismoSobre(k, antes, id) {
  const xs = ((S.months[k] || {}).items || []).filter(i => i.envelope), o = antes.items.find(i => i.id === id);
  return xs.find(i => i.id === id) || (o && xs.find(i => o.recId ? i.recId === o.recId : i.name === o.name)) || null;
}
function dlgMove(k, toId) {
  const m = S.months[k];
  if (!toId) { const envs = m.items.filter(i => i.envelope); if (envs.length < 2) { toast("Necesitás al menos dos rubros para mover dinero"); return; } const ov = envs.find(i => ENG.spentOf(i) > i.amount + 0.004); toId = (ov || envs.slice().sort((x, y) => (x.amount - ENG.spentOf(x)) - (y.amount - ENG.spentOf(y)))[0]).id; }
  const to = m.items.find(i => i.id === toId); if (!to) return;
  const froms = m.items.filter(i => i.envelope && i.id !== toId).map(i => ({ i, left: ENG.r2(i.amount - ENG.spentOf(i)) })).filter(x => x.left > 0.004);
  if (!froms.length) { toast("Ningún otro rubro tiene dinero disponible"); return; }
  const over = ENG.r2(ENG.spentOf(to) - to.amount);
  const n = x => x.name.replace(/ \(.*\)/, "");
  openDlg(`<h3>Mover dinero a ${esc(n(to).toLowerCase())}</h3><p class="hint">${over > 0 ? `Te pasaste ${fmt(over)}. Tomalo de otro rubro para que el mes siga cuadrando.` : "Pasá presupuesto de un rubro a otro. El total del mes no cambia."}</p>
    <fieldset class="seg"><legend>Tomarlo de</legend>${froms.map((x, j) => `<label><input type="radio" name="from" value="${esc(x.i.id)}" ${j === 0 ? "checked" : ""}><span><b>${icoHtml(x.i)} ${esc(n(x.i))}</b><em class="num">disponible ${fmt0(x.left)}</em></span></label>`).join("")}</fieldset>
    ${fld("Monto", "amount", over > 0 ? Math.min(over, froms[0].left).toFixed(2) : "", "number", "required")}
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Mover</button></div>`,
    f => {
      const fr = m.items.find(i => i.id === (f.querySelector('input[name="from"]:checked') || {}).value); const amt = ENG.r2(num(g(f, "amount")));
      if (!fr || !amt) { toast("Elegí el rubro y el monto"); return false; }
      const avail = ENG.r2(fr.amount - ENG.spentOf(fr)); if (amt > avail + 0.004) { toast(`${n(fr)} solo tiene ${fmt(avail)} disponibles`); return false; }
      will(`Moviste ${fmt(amt)} de ${n(fr)} a ${n(to)}`); fr.amount = ENG.r2(fr.amount - amt); to.amount = ENG.r2(to.amount + amt);
      changed(k); render(); toast(`Listo: ${fmt(amt)} de ${n(fr).toLowerCase()} a ${n(to).toLowerCase()}`, true);
    });
}
// ---------- buscador ----------
function dlgBuscar() {
  openDlg(`<h3>Buscar</h3>${fld("Pago, gasto o comercio", "q", "", "search", 'autocomplete="off" enterkeyhint="search"')}<div id="bres" class="bres"><p class="hint">Escribí al menos 2 letras. Busca en todos los meses.</p></div><div class="actions"><button class="btn ghost" value="cancel">Cerrar</button></div>`, () => false);
  const q = document.getElementById("f_q"), out = document.getElementById("bres");
  const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  q.addEventListener("input", () => {
    const t = norm(q.value.trim());
    if (t.length < 2) { out.innerHTML = '<p class="hint">Escribí al menos 2 letras. Busca en todos los meses.</p>'; return; }
    const res = [];
    for (const k of monthKeys().slice().reverse()) {
      for (const it of S.months[k].items) {
        if (norm(`${it.name} ${it.note || ""} ${it.payWith ? payLabel(it.payWith) : ""}`).includes(t)) res.push({ k, t: it.name, s: it.paid ? (it.source === "income" ? "Recibido" : "Pagado") : "Pendiente", a: it.paid ? it.paidAmount : it.amount });
        for (const g of it.spent || []) if (norm(g.note).includes(t)) res.push({ k, t: g.note || it.name, s: it.name.replace(/ \(.*\)/, "") + (g.at ? " · " + fechaCorta(String(g.at).slice(0, 10)) : ""), a: g.amount });
      }
      if (res.length >= 80) break;
    }
    out.innerHTML = res.length ? `<div class="list">${res.slice(0, 80).map(r => `<button type="button" class="row bres-r" data-act="ir-mes" data-k="${esc(r.k)}"><span class="main"><span class="t">${esc(r.t)}</span><span class="m">${esc(mesCorto(r.k))} · ${esc(r.s)}</span></span><span class="amt num">${fmt(r.a)}</span></button>`).join("")}</div>` : '<p class="hint">No encontré nada con eso.</p>';
  });
}

// ---------- diálogos ----------
const dlg = () => $("#dlg");
// Abre la ventana desde arriba y con el foco en el título: si no, el navegador salta al primer enlace o campo
// "campo": si la ventana es para escribir, el foco va directo ahí en el mismo toque; así el iPhone sí saca el teclado
function mostrarDlg(d, campo) { const h = d.querySelector("h3"); if (h) { h.tabIndex = -1; h.autofocus = !campo; } if (campo) campo.autofocus = true; d.showModal(); const x = campo || h; if (x && document.activeElement !== x) x.focus({ preventScroll: true }); d.scrollTop = 0; }
// Una ventana abierta guarda sobre el plan que tenía al abrirse. Si mientras tanto llegó otro, guardar ahí se perdería
function sigueIgual(plan) { if (S === plan) return true; dlg().close(); toast("Tu plan se actualizó mientras tenías esto abierto. Abrilo de nuevo"); return false; }
function openDlg(html, onSubmit, onExtra, o = {}) {
  const plan = S, d = dlg(); d.innerHTML = `<form class="dlg" method="dialog">${unePuntos(html)}</form>`;
  const f = d.querySelector("form");
  f.querySelectorAll('button[value]:not([value="ok"])').forEach(b => { b.formNoValidate = true; });
  f.addEventListener("submit", e => { e.preventDefault(); const btn = e.submitter && e.submitter.value; if (btn === "cancel") { d.close(); return; } if ((onSubmit || onExtra) && !o.vivo && !sigueIgual(plan)) return; if (btn && btn !== "ok" && onExtra) { onExtra(btn, f); } else if (onSubmit) { if (onSubmit(f) === false) return; } d.close(); });
  // "Listo" en el teclado guarda: si no, el navegador toca el primer botón, que es Cancelar
  f.addEventListener("keydown", e => { if (e.key !== "Enter" || e.isComposing || !e.target.matches("input")) return; e.preventDefault(); const ok = f.querySelector('.actions button[value="ok"]'); if (ok) f.requestSubmit(ok); else e.target.blur(); });
  const first = f.querySelector("input,select"); mostrarDlg(d, first && (window.matchMedia("(min-width:600px)").matches || f.querySelector("fieldset.seg") || first.type === "search") ? first : null);
}
function confirmDlg(title, text, okTxt, fn, danger) {
  openDlg(`<h3>${esc(title)}</h3><p class="hint">${esc(text)}</p><div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn ${danger ? "danger" : "primary"}" value="ok">${esc(okTxt)}</button></div>`, () => fn());
}
const fld = (lbl, name, val, type = "text", extra = "") => `<div class="fld"><label for="f_${name}">${lbl}</label><input id="f_${name}" name="${name}" type="${type}" value="${esc(val ?? "")}" ${type === "number" ? 'inputmode="decimal" step="0.01"' : ""} ${/autocomplete=/.test(extra) ? "" : 'autocomplete="off"'} ${/enterkeyhint=/.test(extra) ? "" : 'enterkeyhint="done"'} ${extra}></div>`;
const sel = (lbl, name, val, opts) => `<div class="fld"><label for="f_${name}">${lbl}</label><select id="f_${name}" name="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(val) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div>`;
const futureMonths = () => { const out = []; let k = S.startKey; for (let i = 0; i < 48; i++) { out.push([k, mesCorto(k)]); k = ENG.keyAdd(k, 1); } return out; };
const g = (f, n) => f.elements[n] ? f.elements[n].value : "";

function dlgItem(it, k) {
  const linked = it.debtId ? ENG.debtById(S, it.debtId) : null; const lf = it.fundId ? ENG.fundById(S, it.fundId) : null;
  const eff = linked ? `Al marcarlo ${it.debtSign === 1 ? "sube" : "baja"} el saldo de ${linked.name}.` : lf ? `Al marcarlo sube el ${lf.name.toLowerCase()}.` : "";
  openDlg(`<h3>${esc(it.name)}</h3><p class="hint">${esc(eff || (it.source === "income" ? "Ingreso del mes." : "Gasto del mes."))}</p>
    ${fld("Nombre", "name", it.name)}
    <div class="grid2">${fld("Monto previsto", "amount", it.amount, "number")}${fld("Monto real pagado", "paid", it.paid ? it.paidAmount : "", "number", 'placeholder="Igual al previsto"')}</div>
    ${fld("Se paga con", "payWith", it.payWith || "")}${fld("Nota", "note", it.note || "")}
    ${esPago(it) ? `<div class="grid2">${sel("Sale del", "fuente", fuenteDe(it), [["20", "Pago del 20 (salario)"], ["30", "Pago del 30 (honorarios)"]])}${fld("No pagar antes de", "noAntes", it.noAntes || "", "date")}</div>${fld("Vence el (solo si no es el día de siempre)", "vence", it.vence || "", "date")}` : ""}
    <div class="actions"><button class="btn danger" value="del">Eliminar</button><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">${it.paid ? "Guardar" : "Guardar"}</button></div>`,
    f => {
      const before = balSnap(); setTimeout(() => celebrate(before), 50);
      will(`Editaste ${it.name}`);
      if (it.paid) ENG.effect(S, it, -1);
      it.name = g(f, "name") || it.name; it.amount = ENG.r2(num(g(f, "amount"))); it.payWith = g(f, "payWith"); it.note = g(f, "note");
      if (f.elements.fuente) { const a = g(f, "fuente") === "20" ? "20" : "30"; if (a !== fuenteDe(it)) { it.fuente = a; S.fuentesPref = Object.assign({}, S.fuentesPref || {}, { [claveFuente(it)]: a }); } }
      if (f.elements.noAntes) { const na = g(f, "noAntes"); if (/^\d{4}-\d{2}-\d{2}$/.test(na)) it.noAntes = na; else delete it.noAntes; }
      if (f.elements.vence) { const ve = g(f, "vence"); if (/^\d{4}-\d{2}-\d{2}$/.test(ve)) it.vence = ve; else delete it.vence; }
      const p = g(f, "paid").trim();
      if (p !== "") { if (!it.paid) it.paidAt = hoyISO(); it.paid = true; it.paidAmount = ENG.r2(num(p)); } else if (it.paid) it.paidAmount = it.amount;
      if (it.paid) ENG.effect(S, it, 1);
      changed(); render();
    },
    btn => { if (btn === "del") { will(`Eliminaste ${it.name}`); const m = S.months[k]; if (it.paid) ENG.effect(S, it, -1); m.items = m.items.filter(x => x !== it); changed(); render(); toast("Eliminado"); } });
}
function dlgAddItem(k) {
  const dopts = [["", "No"]].concat(S.debts.filter(d => !d.closed).map(d => [d.id, d.name])).concat(S.funds.map(f => ["fund:" + f.id, "Fondo: " + f.name]));
  openDlg(`<h3>Agregar al mes</h3><p class="hint">Un gasto o ingreso solo de ${mesCorto(k)}.</p>
    ${fld("Nombre", "name", "", "text", "required")}
    <div class="grid2">${fld("Monto", "amount", "", "number", "required")}${sel("Tipo", "type", "salary", [["salary", "Gasto del salario"], ["income", "Ingreso extra"], ["extra", "Pago con dinero extra"]])}</div>
    <div class="grid2">${sel("Categoría", "cat", "Otros", CATS.map(c => [c, c]))}${fld("Se paga con", "payWith", "Débito")}</div>
    ${sel("¿Baja una deuda o sube un fondo?", "link", "", dopts)}
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Agregar</button></div>`,
    f => {
      const amt = ENG.r2(num(g(f, "amount"))); if (!g(f, "name") || !amt) { toast("Escribí nombre y monto"); return false; }
      const type = g(f, "type"), link = g(f, "link"); will(`Agregaste ${g(f, "name")}`);
      const it = { id: ENG.uid(), kind: "manual", name: g(f, "name"), cat: type === "income" ? "Ingresos" : type === "extra" ? "Dinero extra" : g(f, "cat"), payWith: g(f, "payWith"), amount: amt, paid: false, paidAmount: null, source: type };
      if (link.startsWith("fund:")) it.fundId = link.slice(5); else if (link) it.debtId = link;
      S.months[k].items.push(it); changed(); render(); toast("Agregado");
    });
}
function baseOf(d) {
  if (d.closed || d.balance <= 0.5 || d.kind === "card" || d.kind === "person") return null;
  const pay = d.portion != null ? d.portion : d.cuota; if (!pay) return null;
  let k = d.start > S.current ? d.start : S.current;
  const cm = S.months[S.current]; if (k === S.current && cm && cm.items.some(i => i.debtId === d.id && i.paid && i.source !== "income")) k = ENG.keyAdd(k, 1);
  let bal = d.balance, I = 0, n = 0; const r = (d.rate || 0) / 12;
  while (bal > 0.005 && n < 600) { const i = bal * r; I += i; bal = ENG.r2(bal + i - Math.min(pay, bal + i)); n++; if (bal > 0.005) k = ENG.keyAdd(k, 1); }
  return { end: k, int: ENG.r2(I), months: n };
}
function durTxt(mb) { const y = Math.floor(mb / 12), m = mb % 12; return [y ? `${y} ${y === 1 ? "año" : "años"}` : "", m ? `${m} ${m === 1 ? "mes" : "meses"}` : ""].filter(Boolean).join(" y "); }
function planVsBase(p) {
  let bInt = 0, bEnd = null, n = 0;
  for (const d of S.debts) { const b = baseOf(d); if (!b) continue; n++; bInt += b.int; if (!bEnd || b.end > bEnd) bEnd = b.end; }
  if (!n || !p.debtFree) return "";
  const save = Math.max(0, bInt - p.interest), mb = Math.max(0, monthsBetween(p.debtFree, bEnd));
  return `<section class="block"><h2>Tu plan vs. pagar solo las cuotas</h2><div class="cmp2"><div><span>Solo las cuotas</span><b class="num">${mesCorto(bEnd)}</b><em class="num">${fmt0(bInt)} de intereses</em></div><div class="on"><span>Con tu plan</span><b class="num">${mesCorto(p.debtFree)}</b><em class="num">${fmt0(p.interest)} de intereses</em></div></div><p class="saveline">${ms("savings")}<span>Ahorrás <b class="num">${fmt0(save)}</b> de intereses y quedás libre <b>${durTxt(mb)} antes</b></span></p><p class="small muted">"Solo las cuotas" = pagar cada préstamo con su cuota normal, sin abonos extra, y las tarjetas a tiempo. Tocá una deuda para ver su detalle.</p></section>`;
}
function dlgDebt(d) {
  const isNew = !d; d = d || { id: ENG.uid(), name: "", kind: "card", balance: 0, initial: 0, rate: 0, cuota: 0, portion: null, minPct: 0.038, extra: 25, extraFrom: S.current, payWith: "", due: null, start: S.current, auto: false, cap: null, parent: null, liquidate: false, closed: false, note: "" };
  const cards = [["", "Ninguna"]].concat(S.debts.filter(x => x.kind === "card").map(x => [x.id, x.name]));
  openDlg(`<h3>${isNew ? "Nueva deuda" : esc(d.name)}</h3><p class="hint">${isNew ? "Se agrega al final de tu orden de ataque." : "Ajusta el saldo cuando veas tu banca en línea."}</p>
    ${fld("Nombre", "name", d.name, "text", "required")}
    <div class="grid2">${sel("Tipo", "kind", d.kind, Object.entries(KIND))}${fld("Saldo actual", "balance", d.balance, "number")}</div>
    <div class="grid2">${fld("Interés anual (%)", "rate", ENG.r2(d.rate * 100), "number")}${fld("Cuota mensual", "cuota", d.cuota || "", "number", 'placeholder="Préstamos y cuotas"')}</div>
    <div class="grid2">${fld("Pago mínimo (%)", "minPct", ENG.r2(d.minPct * 100), "number", 'placeholder="Tarjetas"')}${fld("Extra fijo al mínimo", "extra", d.extra || "", "number", 'placeholder="Tarjetas"')}</div>
    <div class="grid2">${fld("Parte de la cuota que baja el saldo", "portion", d.portion ?? "", "number", 'placeholder="Si incluye seguros"')}${fld("Tope de abono extra al mes", "cap", d.cap ?? "", "number", 'placeholder="Sin tope"')}</div>
    <div class="grid2">${fld("Se paga con", "payWith", d.payWith)}${fld("Día de vencimiento", "due", d.due ?? "", "number", 'min="1" max="31"')}</div>
    ${fld("Últimos 4 dígitos (para leer fotos)", "digits", d.digits || "", "text", 'inputmode="numeric" maxlength="4"')}
    <div class="grid2">${sel("Empieza en", "start", d.start, futureMonths())}${sel("Tarjeta asociada (cuota 0%)", "parent", d.parent || "", cards)}</div>
    <div class="fld"><label><input type="checkbox" switch class="inter" name="auto" ${d.auto ? "checked" : ""}> Se descuenta solo (planilla)</label></div>
    <div class="fld"><label><input type="checkbox" switch class="inter" name="liquidate" ${d.liquidate ? "checked" : ""}> Liquidar las cuotas cuando la tarjeta quede en cero</label></div>
    <details class="more" ${isNew ? "" : "open"}><summary>Datos del producto</summary>
      <div class="grid2">${fld("Banco o acreedor", "bank", d.bank || "")}${fld("Producto", "product", d.product || "")}</div>
      <div class="grid2">${fld("Límite de crédito", "limit", d.limit ?? "", "number", 'placeholder="Tarjetas"')}${fld("Día de corte", "cut", d.cut ?? "", "number", 'min="1" max="31"')}</div>
      <div class="grid2">${fld("Número de crédito u operación", "ref", d.ref || "")}${fld("Plazo (meses o cuotas)", "term", d.term ?? "", "number")}</div>
      <div class="grid2">${fld("Termina según contrato", "ends", d.ends || "", "text", 'placeholder="10/09/2034"')}${fld("Teléfono", "phone", d.phone || "", "tel")}</div>
      ${fld("Detalle", "extraInfo", d.extraInfo || "")}
    </details>
    ${fld("Nota", "note", d.note || "")}
    <div class="actions">${isNew ? "" : `<button class="btn danger" value="del">Eliminar</button><button class="btn" value="close">${d.closed ? "Reabrir" : "Marcar como pagada"}</button>`}<button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>`,
    f => {
      if (!g(f, "name")) { toast("Escribí un nombre"); return false; }
      const bal = ENG.r2(num(g(f, "balance"))); will(isNew ? `Agregaste la deuda ${g(f, "name")}` : `Editaste ${d.name}`);
      Object.assign(d, { name: g(f, "name"), kind: g(f, "kind"), balance: bal, rate: num(g(f, "rate")) / 100, cuota: ENG.r2(num(g(f, "cuota"))), minPct: (num(g(f, "minPct")) || 3.8) / 100, extra: ENG.r2(num(g(f, "extra"))), portion: g(f, "portion").trim() === "" ? null : ENG.r2(num(g(f, "portion"))), cap: g(f, "cap").trim() === "" ? null : ENG.r2(num(g(f, "cap"))), payWith: g(f, "payWith"), due: num(g(f, "due")) || null, start: g(f, "start"), parent: g(f, "parent") || null, auto: f.elements.auto.checked, liquidate: f.elements.liquidate.checked, note: g(f, "note"), digits: g(f, "digits").trim(), bank: g(f, "bank").trim(), product: g(f, "product").trim(), limit: g(f, "limit").trim() === "" ? null : ENG.r2(num(g(f, "limit"))), cut: num(g(f, "cut")) || null, ref: g(f, "ref").trim(), term: num(g(f, "term")) || null, ends: g(f, "ends").trim(), phone: g(f, "phone").trim(), extraInfo: g(f, "extraInfo").trim() });
      if (isNew) { d.initial = bal; S.debts.push(d); if (d.kind !== "installment") S.order.push(d.id); }
      if (!d.initial || d.initial < bal) d.initial = bal;
      changed(); render(); toast(isNew ? "Deuda agregada" : "Deuda actualizada");
    },
    btn => {
      if (btn === "close" || btn === "del") will(btn === "close" ? `${d.closed ? "Reabriste" : "Marcaste como pagada"} ${d.name}` : `Eliminaste la deuda ${d.name}`);
      if (btn === "close") { d.closed = !d.closed; if (d.closed) d.balance = 0; changed(); render(); toast(d.closed ? "Deuda marcada como pagada" : "Deuda reabierta"); }
      if (btn === "del") { S.debts = S.debts.filter(x => x !== d); S.order = S.order.filter(x => x !== d.id); changed(); render(); toast("Deuda eliminada"); }
    });
}
function dlgFund(f) {
  const isNew = !f; f = f || { id: ENG.uid(), name: "", balance: 0, target: null, schedule: [] };
  const inW = S.order.includes("fund:" + f.id);
  openDlg(`<h3>${isNew ? "Nuevo fondo" : esc(f.name)}</h3><p class="hint">El aporte mensual aplica desde ${mesCorto(S.current)}.</p>
    <div class="grid2">${fld("Nombre", "name", f.name, "text", "required")}${fld("Ícono (opcional)", "icon", iconOf(f), "text", 'maxlength="40" placeholder="savings"')}</div>
    <div class="grid2">${fld("Saldo actual", "balance", f.balance, "number")}${fld("Meta", "target", f.target ?? "", "number", 'placeholder="Sin meta"')}</div>
    <div class="grid2">${fld("Aporte mensual fijo", "monthly", ENG.sched(f.schedule, S.current) || "", "number", 'placeholder="0 si solo recibe lo que sobra"')}${fld("¿Para cuándo?", "fechaMeta", f.fechaMeta || "", "date")}</div>
    <div class="fld"><label><input type="checkbox" switch class="inter" name="inW" ${inW ? "checked" : ""}> Recibe lo que sobra del mes, según el orden de ataque</label></div>
    <div class="actions">${isNew ? "" : '<button class="btn danger" value="del">Eliminar</button>'}<button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>`,
    fm => {
      if (!g(fm, "name")) { toast("Escribí un nombre"); return false; }
      will(isNew ? `Creaste el fondo ${g(fm, "name")}` : `Editaste ${f.name}`); f.name = g(fm, "name"); f.icon = g(fm, "icon").trim(); f.balance = ENG.r2(num(g(fm, "balance"))); f.target = g(fm, "target").trim() === "" ? null : ENG.r2(num(g(fm, "target")));
      if (g(fm, "fechaMeta")) f.fechaMeta = g(fm, "fechaMeta"); else delete f.fechaMeta;
      const mo = ENG.r2(num(g(fm, "monthly"))); if (mo !== ENG.sched(f.schedule, S.current)) { f.schedule = f.schedule.filter(e => e.from < S.current).concat([{ from: S.current, amount: mo }]); }
      if (isNew) S.funds.push(f);
      const want = fm.elements.inW.checked; if (want && !S.order.includes("fund:" + f.id)) { if (!f.target) { toast("Ponele una meta para que reciba lo que sobra"); } else S.order.push("fund:" + f.id); } if (!want) S.order = S.order.filter(x => x !== "fund:" + f.id);
      changed(); render(); toast("Fondo guardado");
    },
    btn => { if (btn === "del") setTimeout(() => confirmDlg(`¿Eliminar "${f.name}"?`, "El fondo se quita del plan y deja de recibir aportes. Si fue un error, podés deshacerlo.", "Sí, eliminar", () => { will(`Eliminaste el fondo ${f.name}`); S.funds = S.funds.filter(x => x !== f); S.order = S.order.filter(x => x !== "fund:" + f.id); changed(); render(); toast("Fondo eliminado", true); }, true), 30); });
}
function dlgWithdraw(f) {
  openDlg(`<h3>Usar dinero de ${esc(f.name.toLowerCase())}</h3><p class="hint">Tenés ${fmt(f.balance)} en este fondo.</p>
    ${fld("Monto", "amount", "", "number", "required")}${fld("¿Para qué?", "note", "")}
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Usar</button></div>`,
    fm => { const a = ENG.r2(num(g(fm, "amount"))); if (!a) return false; will(`Usaste ${fmt(a)} de ${f.name}`); f.balance = ENG.r2(Math.max(0, f.balance - a)); (f.history = f.history || []).push({ at: new Date().toISOString(), amount: -a, note: g(fm, "note") }); changed(); render(); toast(`Usaste ${fmt(a)}`); });
}
function dlgRec(r) {
  const isNew = !r; r = r || { id: ENG.uid(), name: "", cat: "Hogar", payWith: "Débito", schedule: [] };
  openDlg(`<h3>${isNew ? "Nuevo gasto fijo" : esc(r.name)}</h3><p class="hint">El monto aplica desde ${mesCorto(S.current)}. Los meses anteriores no cambian.</p>
    ${fld("Nombre", "name", r.name, "text", "required")}
    <div class="grid2">${fld("Monto mensual", "amount", ENG.sched(r.schedule, S.current), "number")}${sel("Categoría", "cat", r.cat, CATS.map(c => [c, c]))}</div>
    ${fld("Se paga con", "payWith", r.payWith)}
    <div class="actions">${isNew ? "" : '<button class="btn danger" value="del">Eliminar</button>'}<button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>`,
    f => {
      if (!g(f, "name")) { toast("Escribí un nombre"); return false; }
      will(isNew ? `Agregaste el gasto fijo ${g(f, "name")}` : `Editaste ${r.name}`); r.name = g(f, "name"); r.cat = g(f, "cat"); r.payWith = g(f, "payWith");
      const a = ENG.r2(num(g(f, "amount"))); if (a !== ENG.sched(r.schedule, S.current)) r.schedule = r.schedule.filter(e => e.from < S.current).concat([{ from: S.current, amount: a }]);
      if (isNew) S.recurring.push(r); changed(); render(); toast("Gasto fijo guardado. Tocá Recalcular en el mes para aplicarlo ya.");
    },
    btn => { if (btn === "del") { will(`Eliminaste el gasto fijo ${r.name}`); S.recurring = S.recurring.filter(x => x !== r); changed(); render(); toast("Gasto fijo eliminado"); } });
}
function dlgSalary() {
  openDlg(`<h3>Salario líquido</h3><p class="hint">Aplica desde ${mesCorto(S.current)}. Si este mes ya está armado, tocá Recalcular.</p>
    ${fld("Monto", "amount", ENG.sched(S.income, S.current), "number")}
    <div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>`,
    f => { will("Cambiaste el salario"); const a = ENG.r2(num(g(f, "amount"))); S.income = S.income.filter(e => e.from < S.current).concat([{ from: S.current, amount: a }]); changed(); render(); toast("Salario actualizado"); });
}

function dlgFecha(f) {
  const isNew = !f; f = f || { id: ENG.uid(), name: "", m: 1, d: 1, amount: 10 };
  const MS = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  openDlg(`<h3>${isNew ? "Nueva fecha" : esc(f.name)}</h3><p class="hint">Aparece como recordatorio en el mes que toque.</p>
    ${fld("Persona u ocasión", "name", f.name, "text", "required")}
    <div class="grid2">${fld("Día", "d", f.d, "number", 'min="1" max="31"')}${sel("Mes", "m", f.m, MS.map((x, i) => [i + 1, x]))}</div>
    ${fld("Monto sugerido", "amount", f.amount || "", "number")}
    <div class="actions">${isNew ? "" : '<button class="btn danger" value="del">Eliminar</button>'}<button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>`,
    fm => { if (!g(fm, "name")) { toast("Escribí un nombre"); return false; } will(isNew ? `Agregaste la fecha ${g(fm, "name")}` : `Editaste la fecha ${f.name}`); f.name = g(fm, "name"); f.d = Math.min(31, Math.max(1, num(g(fm, "d")) || 1)); f.m = +g(fm, "m"); f.amount = ENG.r2(num(g(fm, "amount"))); if (isNew) S.fechas.push(f); changed(S.current); render(); toast("Fecha guardada"); },
    btn => { if (btn === "del") { will(`Eliminaste la fecha ${f.name}`); S.fechas = S.fechas.filter(x => x !== f); changed(S.current); render(); toast("Fecha eliminada"); } });
}
// ---------- Excel ----------
function loadXLSX() { return new Promise((res, rej) => { if (window.XLSX) return res(window.XLSX); const s = document.createElement("script"); s.src = "js/vendor/xlsx.full.min.js"; /* SheetJS 0.20.3, dentro del repo (sin CDN) */ s.onload = () => res(window.XLSX); s.onerror = rej; document.head.appendChild(s); }); }
async function exportXlsx() {
  try {
    toast("Preparando tu Excel…"); const X = await loadXLSX(); const wb = X.utils.book_new(); const ks = monthKeys();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Salario de", "Ingresos", "Gastos", "Pagado", "Pendiente", "Libre"]].concat(ks.map(k => { const t = ENG.totals(S.months[k]); return [mesCorto(k), t.inc, t.total, t.paid, t.pending, t.free]; }))), "Resumen");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Deuda", "Tipo", "Saldo", "Interés anual", "Cuota", "Se paga con", "Estado"]].concat(S.debts.map(d => [d.name, KIND[d.kind], d.balance, d.rate, d.cuota || "", d.payWith, d.closed ? "Cerrada" : d.balance <= 0.5 ? "En cero" : "Activa"]))), "Deudas");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Fondo", "Saldo", "Meta"]].concat(S.funds.map(f => [f.name, f.balance, f.target || ""]))), "Fondos");
    const p = getProj(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Salario de", "Deuda total", "Abonos extra", "Fondo emergencia"]].concat(p.rows.slice(1).map(r => [mesCorto(r.k), r.debt, r.extra, r.funds.emerg || 0]))), "Proyección");
    for (const k of ks) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Descripción", "Categoría", "Se paga con", "Previsto", "Estado", "Real"]].concat(S.months[k].items.map(i => [i.name, i.cat, i.payWith || "", i.amount, i.paid ? (i.source === "income" ? "RECIBIDO" : "PAGADO") : "PENDIENTE", i.paid ? i.paidAmount : ""]))), mesCorto(k));
    const buf = X.write(wb, { type: "array", bookType: "xlsx" });
    descargar("Mi-plan-" + new Date().toISOString().slice(0, 10) + ".xlsx", new Blob([buf]));
    toast("Excel listo");
  } catch (e) { if (e && e.code === "declined") return; toast(e && e.code === "unavailable" ? "La descarga no está disponible aquí" : "No se pudo crear el Excel"); }
}
// Valores que dependen de los datos (ancho de barras, colores): se aplican por código,
// así el HTML no lleva estilos y la CSP no necesita 'unsafe-inline'.
function aplicarEstilos(raiz) {
  const els = raiz.querySelectorAll ? [raiz, ...raiz.querySelectorAll("[data-w],[data-bg],[data-x]")] : [];
  for (const el of els) {
    if (!el.dataset) continue;
    if (el.dataset.w != null) el.style.width = Math.max(0, Math.min(100, +el.dataset.w || 0)) + "%";
    if (el.dataset.bg) el.style.background = el.dataset.bg;
    if (el.dataset.x) { el.style.setProperty("--x", el.dataset.x); el.style.setProperty("--d", el.dataset.d || "0s"); el.style.setProperty("--c", el.dataset.c || "var(--c-brand)"); }
  }
}
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) aplicarEstilos(n); }).observe(document.documentElement, { childList: true, subtree: true });
// ---------- eventos ----------
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act], [data-ir], [data-view]"); if (b && S && !b.matches(".inter,select")) atender(b);
});
// Interruptores y menús del sistema: avisan cuando ya cambiaron
document.addEventListener("change", e => { if (S && e.target.matches && e.target.matches(".inter[data-act],select[data-act]")) atender(e.target); });
function atender(b) {
  if (b.dataset.view) { diaSel = null; soltarPila(); if (b.dataset.view === "mes" && view === "mes") viewMonth = S.current; if (b.dataset.view !== view) entrar("sube"); view = b.dataset.view; render(); window.scrollTo({ top: 0 }); return; }
  if (b.dataset.ir) { if (dlg().open) dlg().close(); irA(b.dataset.ir); return; }
  const a = b.dataset.act, id = b.dataset.id, k = S.months[b.dataset.k] ? b.dataset.k : soloMesActual() ? S.current : viewMonth, m = S.months[k];
  const findItem = () => m.items.find(x => x.id === id);
  if (/^notif-/.test(a)) { Notificaciones.accion(a, b); return; }
  switch (a) {
    case "volver": volver(); break;
    case "meses": dlgMeses(); break;
    case "ver-sobres": verSobres = !verSobres; render(); break;
    case "dia": diaSel = diaSel === b.dataset.dia ? null : b.dataset.dia; render(); break;
    case "pagar-grupo": pagarGrupo(m, k, b.dataset.key, b.dataset.dia); break;
    case "ver-pago": verPago(b.dataset.key); break;
    case "llego": marcarIngreso(m, b.dataset.key); break;
    case "cubrir": dlgMove(k, id); break;
    case "semana": dlgSemana(); break;
    case "cargo": { const x = Datos.bandeja().find(y => y.id === id); if (!x) break; if (b.dataset.dest !== "skip" && !(num(x.monto) > 0)) { dlgClasificar(id); break; } anotarCargo(x, b.dataset.dest, ENG.r2(num(x.monto))); break; }
    case "cargo-saltar": saltados.add(id); render(); window.scrollTo({ top: 0 }); break;
    case "es-mismo": cargoRepetido(id, true); break;
    case "son-dos": cargoRepetido(id, false); break;
    case "debe": dlgDebe(id); break;
    case "debe-nuevo": dlgDebe(null); break;
    case "debe-plan": { const x = CALC.posiblesMeDeben(S)[+b.dataset.i]; if (x) dlgDebe(null, x); break; }
    case "debe-pago": pagoCompleto(id); break;
    case "debe-parte": pagoParcial(id); break;
    case "toggle": { const it = findItem(); if (it && it.tag === "reponer" && it.paid && reposicionDeLaApp(it)) { deshacerReponer(m, it); break; } if (it) togglePaid(it); break; }
    case "item": { const it = findItem(); if (it) dlgItem(it, k); break; }
    case "go-current": viewMonth = S.current; render(); window.scrollTo({ top: 0 }); break;
    case "ro": toast("Es una vista previa: podrás marcar y anotar cuando inicies ese mes"); break;
    case "add-item": dlgAddItem(k); break;
    case "recalc": recalc(k); break;
    case "debt": irA("deuda", { deuda: id, tab: "resumen", modo: "plan", movN: 40 }); break;
    case "edit-debt": dlgDebt(ENG.debtById(S, id)); break;
    case "deu-tab": foco.tab = b.dataset.v; foco.movN = 40; render(); break;
    case "deu-modo": foco.modo = b.dataset.v; render(); break;
    case "ver-fondo": irA("fondo", { fondo: id, movN: 40 }); break;
    case "mov-tipo": foco.movTipo = b.dataset.v; foco.movN = 40; render(); break;
    case "mov-mas": foco.movN += 60; render(); break;
    case "movs-mes": irA("movimientos", { movMes: k, movTipo: "todo", movQ: "", movN: 40 }); break;
    case "gastos-mes": irA("gastos", { gasMes: k }); break;
    case "gasto-en": dlgSpend(k, id); break;
    case "gasto-borrar": { const it = findItem(); if (it) borrarGasto(k, it, b.dataset.g); break; }
    case "sobre-monto": { const it = findItem(); if (it) dlgSobreMonto(k, it); break; }
    case "add-debt": dlgDebt(null); break;
    case "up": case "down": { const i = +b.dataset.i, j = a === "up" ? i - 1 : i + 1; if (j < 0 || j >= S.order.length) break; will("Cambiaste el orden de ataque"); [S.order[i], S.order[j]] = [S.order[j], S.order[i]]; changed(); render(); break; }
    case "fund": dlgFund(ENG.fundById(S, id)); break;
    case "add-fund": dlgFund(null); break;
    case "withdraw": dlgWithdraw(ENG.fundById(S, id)); break;
    case "rec": dlgRec(S.recurring.find(x => x.id === id)); break;
    case "add-rec": dlgRec(null); break;
    case "salary": dlgSalary(); break;
    case "incx": { const x = (S.incomeExtra || []).find(z => z.id === id); if (!x) break; openDlg(`<h3>${esc(x.name)}</h3><p class="hint">Aplica desde ${mesCorto(S.current)}. Si este mes ya está armado, tocá Recalcular.</p>${fld("Monto", "amount", ENG.sched(x.schedule, S.current), "number")}<div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>`, f => { will("Cambiaste " + x.name); const am = ENG.r2(num(g(f, "amount"))); x.schedule = x.schedule.filter(e => e.from < S.current).concat([{ from: S.current, amount: am }]); changed(); render(); toast("Ingreso actualizado", true); }); break; }
    case "theme": ponerTema(b.value); break;
    case "discreet": toggleDiscreet(); break;
    case "more": { const x = MORE[b.dataset.key]; if (!x) break; openDlg(`<h3>${esc(x.title)}</h3>${x.sub ? `<p class="hint">${esc(x.sub)}</p>` : ""}<div class="morelist">${x.html.replace(/<button(?![^>]*type=)/g, '<button type="button"')}</div><div class="actions"><button class="btn primary" value="cancel">Cerrar</button></div>`); const f = dlg().querySelector("form"); if (f) f.addEventListener("click", ev => { if (ev.target.closest('[data-act="toggle"]')) setTimeout(() => { if (dlg().open) dlg().close(); }, 0); }); break; }
    case "spend": if (view === "mes" && !S.months[viewMonth]) { viewMonth = S.current; render(); } dlgSpend(view === "mes" ? viewMonth : S.current); break;
    case "flujo": if (abiertos.has("flujo")) abiertos.delete("flujo"); else abiertos.add("flujo"); render(); break;
    case "move-any": dlgMove(k); break;
    case "pass-next": if (m.closed) startNext(); else dlgClose(k, true); break;
    case "order-mode": orderMode = !orderMode; render(); break;
    case "env": irA("sobre", { sobre: id, sobreMes: k }); break;
    case "close-month": dlgClose(k); break;
    case "reopen": will(`Reabriste ${mesCorto(k)}`); ENG.reabrirMes(S, k); changed(k); render(); toast("Mes reabierto", true); break;

    case "undo": undo(); break;
    case "cancelada": { const d = ENG.debtById(S, id); if (!d) break; confirmDlg(`¿Ya cancelaste la ${d.name.replace(/^Tarjeta /, "")}?`, "Queda como cerrada en tu plan y deja de aparecer en los pagos.", "Sí, ya la cancelé", () => { will(`Cancelaste ${d.name}`); d.closed = true; d.balance = 0; changed(); render(); toast("Tarjeta cancelada", true); }); break; }
    case "fecha": dlgFecha((S.fechas || []).find(x => x.id === id)); break;
    case "add-fecha": dlgFecha(null); break;

    case "xlsx": exportXlsx(); break;
    case "export": { const txt = JSON.stringify(S); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast("Respaldo copiado")).catch(() => toast("No se pudo copiar")); break; }
    case "sync-now": Datos.sincronizar(true); break;
    case "bloqueado": toast(b.dataset.msg || "Primero marcá que recibiste ese dinero"); break;
    case "reponer": reponerTarjeta(m, k, b.dataset.card, b.dataset.f); break;
    case "foto-quitar": if (S.perfil) { will("Quitaste tu foto"); S.perfil = Object.assign({}, S.perfil, { foto: "" }); changed(); render(); toast("Foto quitada", true); } break;
    case "buscar": dlgBuscar(); break;
    case "ir-mes": viewMonth = b.dataset.k; view = "mes"; dlg().close(); render(); window.scrollTo({ top: 0 }); break;
    case "fuente": {
      const a = b.dataset.a === "20" ? "20" : "30";
      if (id === SOBRES) { will(`El día a día ahora sale del pago del ${a}`); m.fuenteSobres = a; S.fuentesPref = Object.assign({}, S.fuentesPref || {}, { [SOBRES]: a }); changed(); render(); toast(`Listo: el día a día sale del pago del ${a}`, true); break; }
      const it = findItem(); if (!it) break;
      will(`${it.name}: ahora sale del pago del ${a}`);
      it.fuente = a; S.fuentesPref = Object.assign({}, S.fuentesPref || {}, { [claveFuente(it)]: a });
      changed(); render(); toast(`Listo: ${it.name} sale del pago del ${a}`, true); break;
    }
    case "recibido": {
      const o = b.dataset.key; if (!o) break;
      if (b.dataset.fijo) { toast("Ya marcaste pagos con este dinero: desmarcalos primero"); break; }
      m.recibidos = Object.assign({}, m.recibidos || {});
      if (m.recibidos[o]) { will(`Desmarcaste que recibiste ${o}`); delete m.recibidos[o]; }
      else { will(`Recibiste ${o}`); m.recibidos[o] = new Date().toISOString(); }
      changed(k); render(); toast(m.recibidos[o] ? `Listo: ya podés marcar los pagos de ${o}` : "Desmarcado", true); break;
    }
    case "candado-activar": dlgActivarCandado(); break;
    case "candado-huella": agregarBio(); break;
    case "candado-bloquear": Candado.listo().then(() => location.reload()); break;
    case "candado-desactivar": confirmDlg("Desactivar el bloqueo", `La app ya no pedirá ${BIO} ni código, y tus datos en este teléfono quedarán sin cifrar.`, "Desactivar", async () => { await Candado.desactivar(); render(); toast("Bloqueo desactivado"); }, true); break;
    case "instalar": if (promptInstalar) { promptInstalar.prompt(); promptInstalar.userChoice.finally(() => { promptInstalar = null; render(); }); } break;
    case "recordatorios": toast("Actualizando tus recordatorios…"); Datos.accion("recordatorios").then(r => toast(r.ok ? `Listo: ${r.tareas} ${r.tareas === 1 ? "recordatorio" : "recordatorios"} en Google Tasks ("Mi plan · pagos")` : (r.error || "No se pudo actualizar"))).catch(() => toast("Sin señal: inténtalo después")); break;
    case "desconectar": confirmDlg("Desconectar este teléfono", "Se borra de este teléfono la copia de tu plan y la clave. Tus datos siguen seguros en tu Google Sheet.", "Desconectar", desconectarTelefono, true); break;
  }
}
// ---------- modo de color ----------
const THEMES = ["system", "light", "dark"];
const THEME_TXT = { system: "Automático", light: "Claro", dark: "Oscuro" };
function getTheme() { try { const t = localStorage.getItem("miplan.theme"); return THEMES.includes(t) ? t : "system"; } catch (_) { return "system"; } }
function applyTheme(t) {
  if (t === "system") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t);
}
function ponerTema(t) { if (!THEMES.includes(t)) return; try { localStorage.setItem("miplan.theme", t); } catch (_) {} applyTheme(t); }
applyTheme(getTheme());
function applyDiscreet(on) { document.documentElement.classList.toggle("discreet", on); document.querySelectorAll('.inter[data-act="discreet"]').forEach(x => { x.checked = on; }); }
function toggleDiscreet() { const on = !document.documentElement.classList.contains("discreet"); try { localStorage.setItem("miplan.discreet", on ? "1" : "0"); } catch (_) {} applyDiscreet(on); if (S) setTimeout(render, view === "ajustes" ? 280 : 0); toast(on ? "Modo discreto: montos ocultos" : "Montos visibles"); }
applyDiscreet(document.documentElement.classList.contains("discreet"));
let wideNow = null; window.addEventListener("resize", () => { const w = window.matchMedia("(min-width:1024px)").matches; if (wideNow !== null && w !== wideNow && S) render(); wideNow = w; });
wideNow = window.matchMedia("(min-width:1024px)").matches;

// Arranca cuando ya cargaron js/pantallas.js y js/secciones.js
document.addEventListener("DOMContentLoaded", boot);
