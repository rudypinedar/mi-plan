/*
 * Mi plan — pantallas del mes: Mes, Avisos, Dinero del mes, Me deben y Clasificar.
 * Se carga después de js/app.js (usa sus utilidades y diálogos) y de js/calculos.js (CALC).
 */

// ---------- piezas que se repiten ----------
const DIAC = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"], DIAL = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const Mayus = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);
// "Mascota (tu parte): vacunas, comida" → "Mascota"
const corto = x => String(x.name).replace(/ \(.*?\)/g, "").replace(/: .*/, "");
const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const diasHasta = d => Math.round((d - hoy0()) / 864e5);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const icoC = (n, tono = "") => `<span class="ico ${tono}" aria-hidden="true">${ms(n)}</span>`;
const icoPago = (n, pw, tono = "") => { const p = pw && personaDe(pw); return p ? `<span class="ico ${tono}" aria-hidden="true">${avatar(p)}</span>` : icoC(n, tono); };
const sec = (t, der = "") => `<div class="sec"><h2>${t}</h2>${der}</div>`;
const enlace = (t, atrib) => `<button class="enlace" ${atrib}>${t}${ms("chevron_right")}</button>`;
const barra = (pct, tono = "") => `<span class="barra ${tono}"><i data-w="${Math.max(0, Math.min(100, pct))}"></i></span>`;
// Lo que se abre y se cierra se acuerda de cómo estaba aunque la pantalla se vuelva a dibujar
const abiertos = new Set();
document.addEventListener("toggle", e => { const id = e.target.dataset && e.target.dataset.mem; if (!id) return; if (e.target.open) abiertos.add(id); else abiertos.delete(id); }, true);
const plegable = (id, resumen, dentro, cls = "pago") => `<details class="${cls}" data-mem="${esc(id)}" ${abiertos.has(id) ? "open" : ""}><summary>${resumen}</summary>${dentro}</details>`;
// "Mar 29 dic" y qué tan cerca está
function fechaPago(d) {
  const n = diasHasta(d), base = `${Mayus(DIAC[d.getDay()])} ${fechaTxt(d)}`;
  if (n < 0) return { n, tono: "danger", t: `Venció el ${fechaTxt(d)}` };
  if (n === 0) return { n, tono: "danger", t: "Vence hoy" };
  if (n === 1) return { n, tono: "warn", t: "Vence mañana" };
  if (n <= 5) return { n, tono: "warn", t: `${base} · en ${n} días` };
  return { n, tono: "", t: base };
}

// ---------- sobres ----------
const sobresDe = m => m.items.filter(x => x.envelope && x.source === "salary");
const quedaDe = x => ENG.r2(x.amount - ENG.spentOf(x));
// "Te queda" cuenta los sobres que se repiten cada mes. Los de una sola vez (una cena, unos regalos) ya tienen su dinero apartado
function resumenSobres(m) {
  const todos = sobresDe(m), fijos = todos.filter(x => CALC.esSemanal(S, x)), xs = fijos.length ? fijos : todos, pres = ENG.r2(xs.reduce((a, x) => a + x.amount, 0)), gast = ENG.r2(xs.reduce((a, x) => a + ENG.spentOf(x), 0));
  return { xs, pres, gast, queda: ENG.r2(pres - gast), aparte: todos.filter(x => !xs.includes(x)) };
}
let verSobres = false;
function filaSobre(x, aparte) {
  const sp = ENG.spentOf(x), queda = quedaDe(x), pasado = queda < -0.004, pct = x.amount > 0 ? sp / x.amount * 100 : sp > 0 ? 100 : 0;
  const tono = pasado ? "danger" : pct >= 80 ? "warn" : "";
  return `<button class="sobre" data-act="env" data-id="${esc(x.id)}">${icoC(iconOf(x) || "wallet", pasado ? "danger" : "")}<span class="t">${esc(corto(x))}</span><span class="m num ${pasado ? "t-danger" : ""}"><small>${pasado ? "Te pasaste" : "Quedan"}</small>${fmt(Math.abs(queda))}</span>${barra(pct, tono)}${aparte ? `<span class="s col">Va aparte: es de una sola vez</span>` : ""}</button>`;
}
function sobresHTML(m, k) {
  const r = resumenSobres(m); if (!r.xs.length) return "";
  // Primero los pasados, después los que van más gastados
  const pct = x => x.amount > 0 ? ENG.spentOf(x) / x.amount : 1;
  const orden = r.xs.slice().sort((a, b) => (quedaDe(b) < -0.004) - (quedaDe(a) < -0.004) || pct(b) - pct(a)).concat(r.aparte);
  const N = 4, lista = verSobres || orden.length <= N + 1 ? orden : orden.slice(0, N);
  return sec("Sobres", `<span class="nota">Gastaste <span class="num">${fmt(r.gast)}</span> de <span class="num">${fmt0(r.pres)}</span></span>`) +
    `<div class="grupo">${semanaSobres(k)}${lista.map(x => filaSobre(x, r.aparte.includes(x))).join("")}${orden.length > N + 1 ? `<button class="fila-mas" data-act="ver-sobres" aria-expanded="${verSobres}">${verSobres ? "Ver menos" : `Ver los ${orden.length} sobres`}${ms(verSobres ? "expand_less" : "expand_more")}</button>` : ""}</div>`;
}

// ---------- pagos por hacer ----------
// Un grupo por destino y fecha: así cada total es lo que toca pagar ese día, y "Ya pagué todo" no marca algo que vence después.
// El total incluye lo del día a día que hay que reponerle a la tarjeta. dia: solo lo que vence ese día.
function gruposPago(m, k, dia) {
  const map = new Map(), esTarjeta = pw => S.debts.some(d => d.kind === "card" && d.payWith === pw);
  const clave = (pw, f) => !f ? pw : esTarjeta(pw) ? `${pw}|${f.getFullYear()}-${f.getMonth() + 1}` : `${pw}|${isoDe(f)}`;
  const de = (pw, f) => { const key = clave(pw, f); return map.get(key) || map.set(key, { key, pw, dia: dia || "", items: [], rep: [], aparte: [] }).get(key); };
  const cabe = d => !dia || (!!d && d.toDateString() === dia);
  for (const x of m.items) {
    if (x.paid || x.envelope || !(x.amount > 0)) continue;
    if (x.source !== "salary" && !(x.source === "extra" && x.tag === "reponer")) continue;
    const f = venceDe(x, k); if (cabe(f)) de(x.autoPaid ? "__auto" : x.payWith || "Otros", f).items.push(x);
  }
  for (const r of reponerPorFecha(m, k)) if (cabe(r.vence)) de(r.d.payWith || "Otros", r.vence).rep.push(r);
  const gs = [...map.values()].map(g => {
    const fechas = g.items.map(x => venceDe(x, k)).concat(g.rep.map(r => r.vence)).filter(Boolean).sort((a, b) => a - b);
    const n = g.items.length + g.rep.length, uno = n === 1 && g.items[0];
    g.items.sort((a, b) => (venceDe(a, k) || 9e15) - (venceDe(b, k) || 9e15));
    const destino = g.pw === "__auto" ? "Descuento de planilla" : payLabel(g.pw);
    return Object.assign(g, { n, destino, due: fechas[0] || null, nombre: uno && !esTarjeta(g.pw) ? corto({ name: shortName(uno, "") }) : destino,
      total: ENG.r2(g.items.reduce((a, x) => a + x.amount, 0) + g.rep.reduce((a, r) => a + r.total, 0)) });
  });
  const ahorro = g => g.items.length > 0 && g.items.every(x => x.fundId || x.kind === "fund" || x.cat === "Fondos");
  const peso = g => g.due ? g.due.getTime() : ahorro(g) ? 9.2e15 : 9e15;
  gs.sort((a, b) => peso(a) - peso(b) || b.total - a.total);
  // Lo que se paga con dinero de otra persona no suma, pero hay que mandarlo: va una sola vez, en el primer pago de ese destino
  for (const x of m.items) {
    if (x.source !== "extra" || x.tag === "reponer" || x.paid || !x.payWith || !x.debtId || (x.debtSign ?? -1) === 1) continue;
    let g = gs.find(y => y.pw === x.payWith);
    if (!g && !dia) gs.push(g = { key: x.payWith + "|aparte", pw: x.payWith, dia: "", items: [], rep: [], aparte: [], n: 0, total: 0, due: null, destino: payLabel(x.payWith), nombre: payLabel(x.payWith) });
    if (g) g.aparte.push(x);
  }
  return gs;
}
function filaReponer(r) {
  return `<div class="row"><button class="chk" data-act="reponer" data-card="${esc(r.cardId)}"${r.f == null ? "" : ` data-f="${esc(r.f)}"`} aria-pressed="false" aria-label="Marcar como repuesto: ${esc(r.d.name)}"><span>${ICON.check}</span></button><div class="main"><span class="t">Reponer lo del día a día</span><span class="m">${plural(r.n, "gasto pagado", "gastos pagados")} con esta tarjeta</span></div><div class="amt num">${fmt(r.total)}</div></div>`;
}
// Nombre de un pago sin repetir el de su tarjeta
function nombrePago(x, g) {
  const tarjeta = g.destino.replace(/^Tarjeta /, "");
  if (x.tag === "reponer") return "Reponer lo del día a día";
  const n = shortName(x, g.destino).replace(` (${tarjeta})`, "");
  return n.startsWith(tarjeta + " · ") ? Mayus(n.slice(tarjeta.length + 3)) : n === `${g.destino} — abono extra` ? "Abono extra" : n;
}
// Dentro de una tarjeta, cada pago va corto: lo que se repite (cuándo y con qué dinero) se dice una vez arriba
function filaPago(x, k, g) {
  const n = nombrePago(x, g), nota = x.autoPaid ? "Se descuenta de tu salario" : x.note && !/^(Mínimo|Va dentro)/.test(x.note) && x.kind !== "card" ? x.note : "";
  const d = venceDe(x, k), otra = d && g.due && d.getTime() !== g.due.getTime() ? `Vence el ${fechaTxt(d)}` : "";
  return `<div class="row"><button class="chk" data-act="toggle" data-id="${esc(x.id)}" aria-pressed="false" aria-label="Marcar como pagado: ${esc(n)}"><span>${ICON.check}</span></button><button class="main" data-act="item" data-id="${esc(x.id)}"><span class="t">${esc(n)}</span>${otra ? `<span class="m t-warn">${otra}</span>` : ""}${nota ? `<span class="m corta">${esc(nota)}</span>` : ""}</button><div class="amt num">${fmt(x.amount)}</div></div>`;
}
// "Pagá entre el 31 dic y el 3 ene · con lo del 30"
function cuandoGrupo(g, m, k) {
  const ps = g.items.filter(x => esPago(x)), c = ps.length && S.months[k] ? cuandoDe(ps[0], k, m) : null, fs = new Set(ps.map(fuenteDe));
  return [c && c.t !== "Sin fecha" ? c.t : "", fs.size === 1 ? `con lo del ${[...fs][0]}` : fs.size > 1 ? "con lo del 20 y lo del 30" : ""].filter(Boolean).join(" · ");
}
// Un pago sin fecha se hace cuando cae el dinero con que se paga: eso es lo que sirve saber
function conQue(g) {
  const fs = new Set(g.items.map(fuenteDe)); if (g.pw === "Cuenta de impuestos" || (fs.size === 1 && fs.has("30"))) return "Cuando lleguen los honorarios";
  return fs.size === 1 && fs.has("20") ? "Con tu salario" : fs.has("20") && fs.has("30") ? "Con el salario y los honorarios" : "Sin fecha fija";
}
function grupoHTML(g, m, k) {
  const f = g.due ? fechaPago(g.due) : null;
  const sumaAp = ENG.r2(g.aparte.reduce((a, x) => a + x.amount, 0));
  const sub = !g.n ? "Aparte, con dinero que te devuelven" : [f ? f.t : conQue(g), g.n > 1 ? `${g.n} pagos` : g.nombre !== g.destino ? g.destino : g.items[0] ? nombrePago(g.items[0], g) : ""].filter(Boolean).join(" · ");
  const uno = g.n === 1 && g.items[0], ico = uno && !personaDe(g.pw) && !bankOf(g.pw) ? recIcon(uno) : grpIcon(g.pw);
  const ap = g.aparte;
  const cuando = cuandoGrupo(g, m, k), dentro = `<div class="dentro">${cuando ? `<p class="subt">${esc(Mayus(cuando))}</p>` : ""}${g.items.map(x => filaPago(x, k, g)).join("")}${g.rep.map(filaReponer).join("")}
    ${ap.length ? `<p class="subt">Aparte, con dinero que te devuelven. No suma arriba</p>${ap.map(x => filaPago(x, k, g)).join("")}` : ""}
    ${g.n ? `<div class="hecho"><button class="btn primary wide" data-act="pagar-grupo" data-key="${esc(g.key)}"${g.dia ? ` data-dia="${esc(g.dia)}"` : ""}>${ms(g.n > 1 ? "done_all" : "check")}${g.n > 1 ? `Ya pagué los ${g.n}` : "Ya lo pagué"} · <span class="num">${fmt(g.total)}</span></button></div>` : ""}</div>`;
  return plegable("pg:" + g.key, `<div class="fila">${icoPago(ico, g.pw, f && f.tono)}<div><span class="t">${esc(g.nombre)}</span><span class="s ${f && f.tono ? "t-" + f.tono : ""}">${esc(sub)}</span></div><span class="der"><span class="m num">${fmt(g.n ? g.total : sumaAp)}</span><span class="ms chev" aria-hidden="true">expand_more</span></span></div>`, dentro);
}
let diaSel = null;
function semanaHTML(m, k) {
  const { start, end } = periodDates(k), hoy = hoy0(), dias = new Map(), cumple = new Map();
  const anotar = (d, falta) => { if (!d) return; const o = dias.get(d.toDateString()) || { pend: 0, total: 0 }; if (falta) { o.pend++; o.total += falta; } dias.set(d.toDateString(), o); };
  for (const x of m.items) {
    if (x.envelope || !(x.amount > 0) || (x.source !== "salary" && x.tag !== "reponer")) continue;
    anotar(venceDe(x, k), x.paid ? 0 : x.amount);
  }
  for (const r of reponerPorFecha(m, k)) anotar(r.vence, r.total);
  const [y, mo] = k.split("-").map(Number);
  for (const f of S.fechas || []) { const c = new Date(f.m < mo ? y + 1 : y, f.m - 1, f.d).toDateString(); cumple.set(c, (cumple.get(c) || []).concat(f.name)); }
  let h = `<div class="semana" role="group" aria-label="Días del mes: tocá uno para ver qué se paga">`;
  for (let d = new Date(hoy > start && hoy <= end ? hoy : start); d <= end; d.setDate(d.getDate() + 1)) {
    const c = d.toDateString(), o = dias.get(c), n = diasHasta(d), esHoy = n === 0, sel = diaSel === c;
    const marca = o ? (o.pend ? (n < 0 ? "late" : n <= 5 ? "soon" : "pend") : "ok") : "";
    const dice = [o && o.pend ? `${plural(o.pend, "pago", "pagos")}, ${fmt(o.total)}` : o ? "pagado" : "nada que pagar", cumple.has(c) ? `cumpleaños: ${cumple.get(c).join(", ")}` : ""].filter(Boolean).join("; ");
    h += `<button class="dia ${esHoy ? "hoy" : ""} ${sel ? "sel" : ""}" data-act="dia" data-dia="${c}" aria-pressed="${sel}" aria-label="${esHoy ? "Hoy, " : ""}${DIAL[d.getDay()]} ${d.getDate()} de ${MONTHS_LONG[d.getMonth()]}: ${esc(dice)}"><span>${esHoy ? "hoy" : DIAC[d.getDay()]}</span><b>${d.getDate()}</b><u>${marca ? `<i class="${marca}"></i>` : ""}${cumple.has(c) ? '<i class="cumple"></i>' : ""}</u></button>`;
  }
  return h + "</div>";
}
function pagosMes(m, k) {
  const todos = gruposPago(m, k), total = ENG.r2(todos.reduce((a, g) => a + g.total, 0));
  const gs = diaSel ? gruposPago(m, k, diaSel) : todos, d = diaSel && new Date(diaSel);
  const hechos = m.items.filter(x => x.paid && !x.envelope && (x.paidAmount || 0) > 0 && (x.source === "salary" || x.tag === "reponer")).sort((a, b) => String(b.paidAt || "").localeCompare(String(a.paidAt || "")));
  const N = d || gs.length <= 5 ? gs.length : 4, luego = gs.slice(N);
  const cab = d ? `<div class="fila-mas"><span>${Mayus(DIAL[d.getDay()])} ${d.getDate()} de ${MONTHS_LONG[d.getMonth()]}</span><button class="enlace" data-act="dia" data-dia="${esc(diaSel)}">Ver todos</button></div>` : "";
  const cumple = d ? (S.fechas || []).filter(f => f.m === d.getMonth() + 1 && f.d === d.getDate()) : [];
  const extra = cumple.map(f => `<div class="fila">${icoC("cake", "brand")}<div><span class="t">Cumpleaños de ${esc(f.name)}</span></div><span class="m num">${f.amount ? fmt(f.amount) : ""}</span></div>`).join("");
  const vacio = d ? (extra ? "" : `<p class="empty">Nada que pagar este día.</p>`) : `<div class="vacio">${ms("task_alt")}No te queda ningún pago este mes.</div>`;
  const pagados = !d && hechos.length ? plegable("hechos", `<div class="fila-mas"><span class="der t-ok">${ms("check_circle")}${plural(hechos.length, "pagado", "pagados")} · <span class="num">${fmt(hechos.reduce((a, x) => a + x.paidAmount, 0))}</span></span><span class="ms chev" aria-hidden="true">expand_more</span></div>`, `<div class="dentro">${hechos.map(x => rowItem(x, k)).join("")}</div>`) : "";
  return `<div id="pagos">${sec("Pagos por hacer", total > 0.004 ? `<span class="nota">Faltan <span class="num">${fmt(total)}</span></span>` : "")}${semanaHTML(m, k)}<div class="grupo">${cab}${extra}${gs.slice(0, N).map(g => grupoHTML(g, m, k)).join("") || vacio}${luego.length ? plegable("pagos:mas", `<div class="fila-mas"><span>Ver ${luego.length} pagos más · <span class="num">${fmt(luego.reduce((a, g) => a + g.total, 0))}</span></span>${ms("expand_more", "chev")}</div>`, luego.map(g => grupoHTML(g, m, k)).join(""), "pago mas") : ""}${pagados}</div></div>`;
}

// ---------- Mes ----------
function heroMes(m, k, previa) {
  const r = resumenSobres(m), dl = k === S.current && !previa ? daysLeft(k) : null;
  if (!r.xs.length) { const t = ENG.totals(m); return `<div class="hero"><p class="lbl">${t.pending > 0.004 ? "Te falta pagar" : "Este mes"}</p><p class="cifra num">${t.pending > 0.004 ? money(t.pending) : "Todo pagado"}</p></div>`; }
  if (r.queda < -0.004) return `<div class="hero"><p class="lbl">Te pasaste del día a día</p><p class="cifra num t-danger">${money(-r.queda)}</p><p class="sub">Llevás <b>${fmt(r.gast)}</b> de ${fmt(r.pres)}${dl ? ` · faltan ${plural(dl, "día", "días")}` : ""}</p></div>`;
  const sub = dl ? `Son <b class="resalte">${fmt(r.queda / dl)} por día</b> · ${dl === 1 ? "último día" : `faltan ${dl} días`}` : previa ? `Repartidos en ${plural(r.xs.length, "sobre", "sobres")}` : `Gastaste <b>${fmt(r.gast)}</b> de ${fmt(r.pres)}`;
  const pct = r.pres > 0 ? r.gast / r.pres * 100 : 0;
  return `<div class="hero ${previa ? "" : "con-anillo"}"><div><p class="lbl">${previa ? "Tendrás para el día a día" : dl ? "Te queda para el día a día" : "Quedó del día a día"}</p><p class="cifra num">${money(r.queda)}</p><p class="sub">${sub}</p></div>${previa ? "" : anillo(pct, `<b class="num">${Math.round(pct)}%</b><small>gastado</small>`, pct >= 90 ? "warn" : "", "grande")}</div>`;
}
function dineroLinea(m) {
  const d = dineroDe(m), t = ENG.totals(m), falta = ENG.r2(d.entran - d.llego), sig = d.fuentes.filter(f => !f.ok && f.cuando).sort((a, b) => a.orden - b.orden)[0], deben = debenTotal();
  const s = falta > 0.004 ? `Faltan ${fmt(falta)}${sig ? ` · ${sig.cuando.replace(": llegan", ",").replace(": llega", ",")}` : ""}` : "Ya llegó todo lo de este mes";
  return sec("A dónde va tu dinero", enlace("Ver detalle", 'data-ir="dinero"')) + `<div class="grupo">${tortaDinero(d, true)}<button class="fila" data-ir="dinero">${icoC("payments", "brand")}<div><span class="t">Ya tenés <span class="num">${fmt(d.llego)}</span> de <span class="num">${fmt(d.entran)}</span></span><span class="s">${esc(s)}</span></div>${chev("chevron_right")}</button>${Math.abs(t.free) < 0.5 ? "" : `<button class="fila" data-ir="dinero">${icoC(t.free > 0 ? "savings" : "priority_high", t.free > 0 ? "warn" : "danger")}<div><span class="t">${t.free > 0 ? `Tenés ${fmt(t.free)} sin destino` : `Te faltan ${fmt(-t.free)}`}</span></div>${chev("chevron_right")}</button>`}
    ${deben.total > 0.004 ? `<button class="fila" data-ir="deben">${icoC("handshake", "brand")}<div><span class="t">Te deben</span><span class="s">${esc(deben.nombres)}</span></div><span class="der"><span class="m num">${fmt(deben.total)}</span>${chev("chevron_right")}</span></button>` : ""}</div>`;
}
function masDelMes(m, k) {
  const ult = k === monthKeys().at(-1), sig = MONTHS_LONG[+ENG.keyAdd(k, 1).slice(5) - 1];
  const f = (ico, t, s, act) => `<button class="fila" data-act="${act}">${icoC(ico)}<div><span class="t">${t}</span>${s ? `<span class="s">${s}</span>` : ""}</div><span class="ms chev" aria-hidden="true">chevron_right</span></button>`;
  const otras = [m.closed ? "" : f("swap_horiz", "Mover dinero entre sobres", "", "move-any"),
    ult && !m.closed ? f("refresh", "Recalcular el mes", "Rehace los pagos con tus saldos de hoy", "recalc") : "",
    m.closed ? f("lock_open", "Reabrir el mes", "", "reopen") : ult ? "" : f("event_available", "Cerrar este mes", "", "close-month"),
    ult ? f("arrow_forward", `Pasar a ${sig}`, `Cuando recibás tu salario del 20 de ${MONTHS_LONG[periodDates(k).end.getMonth()]}`, "pass-next") : ""].join("");
  return sec("Más de este mes") + `<div class="grupo">
    ${f("donut_small", "En qué se te va", "Comparado con el mes anterior", "gastos-mes")}
    ${f("receipt_long", "Movimientos", "Cada gasto, pago e ingreso", "movs-mes")}
    ${f("add", "Agregar un pago o ingreso", "", "add-item")}
    ${otras ? plegable("mes:mas", `<div class="fila-mas"><span>Más opciones</span>${ms("expand_more", "chev")}</div>`, otras, "pago mas") : ""}</div>`;
}
function vMes() {
  const lastK = monthKeys().at(-1), maxK = ENG.keyAdd(lastK, 24);
  if (!S.months[viewMonth] && !(viewMonth > lastK && viewMonth <= maxK)) viewMonth = S.current;
  const k = viewMonth, previa = !S.months[k], m = previa ? previewMonth(k) : S.months[k], actual = k === S.current && !previa;
  const nom = Mayus(MONTHS_LONG[+k.slice(5) - 1]);
  if (diaSel) { const { start, end } = periodDates(k), d = new Date(diaSel); if (d < start || d > end) diaSel = null; }
  let av = "";
  if (previa) av = `<div class="banda">${ms("visibility")}<span><b>Así se vería ${nom.toLowerCase()}</b> si seguís el plan. Se ajusta con tus saldos reales cuando pasés a ese mes.</span><button class="btn chico" data-act="go-current">Volver a hoy</button></div>`;
  else if (!actual) av = `<div class="banda">${ms(m.closed ? "event_available" : "history")}<span>${m.closed ? textoCierre(m) : `Estás viendo <b>${nom.toLowerCase()}</b>.`}</span><button class="btn chico" data-act="go-current">Volver a hoy</button></div>`;
  else {
    const xs = avisos(), n = xs.filter(a => a.nivel < 2).length, a = xs[0];
    av = a ? sec("Lo siguiente", xs.length > 1 ? enlace(n > 1 ? `Ver los ${n} avisos` : "Ver avisos", 'data-ir="avisos"') : "") + `<div class="grupo">${avisoHTML(a, true)}</div>` : "";
  }
  let h = `<div class="cols"><div>${heroMes(m, k, previa)}${av}${sobresHTML(m, k)}</div><div>${pagosMes(m, k)}${dineroLinea(m)}${previa ? "" : masDelMes(m, k)}</div></div>`;
  // En la vista previa todo se puede leer y nada se puede marcar
  if (previa) h = h.replace(/data-act="(toggle|item|pagar-grupo|reponer|env)"/g, 'data-act="ro"').replace(/data-ir="dinero"/g, 'data-act="ro"');
  return h;
}
function textoCierre(m) {
  const s = m.summary || {};
  return `<b>Mes cerrado.</b> ${s.debtStart != null ? `La deuda bajó ${fmt(s.debtStart - s.debtEnd)}. ` : ""}${s.diff > 0.5 ? `Gastaste ${fmt(s.diff)} más de lo planeado.` : s.diff < -0.5 ? `Gastaste ${fmt(-s.diff)} menos de lo planeado.` : "Gastaste justo lo planeado."}${s.carried ? ` Pasaste ${fmt(s.carried)} al mes siguiente.` : ""}`;
}
// Elegir otro mes: los que ya existen y los próximos como vista previa
function dlgMeses() {
  const ks = monthKeys(), ult = ks.at(-1), prox = Array.from({ length: 24 }, (_, i) => ENG.keyAdd(ult, i + 1));
  const fila = (k, s) => { const { start, end } = periodDates(k); return `<button type="button" class="fila" data-act="ir-mes" data-k="${esc(k)}">${icoC(k === S.current ? "today" : k > ult ? "visibility" : "event_available", k === viewMonth ? "dinero" : "")}<div><span class="t">${Mayus(ENG.longLabel(k))}</span><span class="s">Del ${fechaTxt(start)} al ${fechaTxt(end)}${s ? " · " + s : ""}</span></div><span class="ms chev" aria-hidden="true">chevron_right</span></button>`; };
  const lista = (xs, s, mas) => xs.slice(0, 6).map(k => fila(k, s(k))).join("") + (xs.length > 6 ? `<details><summary class="fila-mas">${mas}${ms("expand_more")}</summary>${xs.slice(6).map(k => fila(k, s(k))).join("")}</details>` : "");
  openDlg(`<h3>Elegí el mes</h3><div class="grupo">${lista(ks.slice().reverse(), k => k === S.current ? "mes en curso" : S.months[k].closed ? "cerrado" : "", "Ver meses anteriores")}</div>
    <p class="dsec">Lo que viene <small>· vista previa</small></p><div class="grupo">${lista(prox, () => "", "Ver más meses")}</div><div class="actions"><button class="btn" value="cancel">Cerrar</button></div>`);
}

// ---------- avisos ----------
// Todo lo que necesita atención, en orden: 0 lo más urgente · 1 esta semana · 2 más adelante
const atr = o => Object.entries(o || {}).map(([c, v]) => `data-${c}="${esc(v)}"`).join(" ");
let cacheAvisos = null;
function avisos() {
  if (cacheAvisos) return cacheAvisos;
  const k = S.current, m = S.months[k], out = [], hoy = hoy0(), dia = hoy.getDate();
  const pon = a => out.push(Object.assign({ nivel: 1, tono: "", peso: 50 }, a));
  if (!m || m.closed) return cacheAvisos = out;
  const { end } = periodDates(k), t = ENG.totals(m), inc = m.items.filter(x => x.source === "income" && !x.paid && x.amount > 0);
  const sig = MONTHS_LONG[+ENG.keyAdd(k, 1).slice(5) - 1];
  if (hoy > end) pon({ id: "fin", nivel: 0, peso: 0, tono: "brand", ico: "arrow_forward", t: `Ya podés pasar a ${sig}`, s: "Cerrás este mes y se arma el siguiente con tus saldos reales", btn: `Pasar a ${sig}`, acc: { act: "pass-next" } });
  // Pagos con fecha
  for (const g of gruposPago(m, k)) {
    if (!g.due || !g.n) continue; const f = fechaPago(g.due); if (f.n > 7) continue;
    pon({ id: "pago:" + g.key, nivel: f.n <= 2 ? 0 : 1, peso: 10 + f.n, tono: f.tono, ico: grpIcon(g.pw), pw: g.pw, t: g.nombre, s: (f.n <= 1 ? f.t : `Vence el ${DIAL[g.due.getDay()]} · en ${f.n} días`) + (g.n > 1 ? ` · ${g.n} pagos` : ""), m: g.total, btn: g.n > 1 ? "Ya pagué todo" : "Ya lo pagué", acc: { act: "pagar-grupo", key: g.key }, ir: { act: "ver-pago", key: g.key } });
  }
  // Sobres pasados
  for (const x of sobresDe(m)) { const q = quedaDe(x); if (q < -0.5) pon({ id: "sobre:" + x.id, nivel: t.free < -0.5 ? 0 : 2, peso: (t.free < -0.5 ? 20 : 56) - Math.min(5, -q / 20), tono: t.free < -0.5 ? "danger" : "", ico: iconOf(x) || "wallet", t: `Gastaste de más en ${corto(x)}`, s: t.free < -0.5 ? `Son ${fmt(-q)} sin cubrir` : `${fmt(-q)} más de lo previsto. Ya está cubierto: el mes sigue en $0`, btn: t.free < -0.5 ? "Cubrir con otro sobre" : "", acc: { act: "cubrir", id: x.id }, ir: { act: "env", id: x.id } }); }
  // El dinero que tiene que llegar
  const d = dineroDe(m), sal = d.fuentes.find(f => f.id === "sal"), hon = d.fuentes.find(f => f.id === "hon");
  if (sal && !sal.ok && dia >= 20 && dia <= 27) pon({ id: "sal", nivel: 0, peso: 5, tono: "brand", ico: "payments", t: "¿Ya cayó tu salario?", s: "Marcalo para empezar a pagar", m: sal.total, btn: "Ya cayó", acc: { act: "llego", key: "sal" }, ir: { ir: "dinero" } });
  if (hon && !hon.ok && (dia >= 28 || dia <= 10)) {
    const iva = hon.xs.filter(x => /^IVA cobrado/.test(x.name)).reduce((a, x) => a + x.amount, 0);
    const aun = diasHasta(llegadaDe("30", k)) > 0;
    pon({ id: "hon", nivel: aun ? 1 : 0, peso: aun ? 30 : 6, tono: "brand", ico: "payments", t: aun ? "Pronto llegan los honorarios" : "¿Ya llegaron los honorarios?", s: `${aun ? "Cerca del 30. " : ""}De ahí, ${fmt(iva)} son de IVA`, m: hon.total, btn: "Ya llegaron", acc: { act: "llego", key: "hon" }, ir: { ir: "dinero" } });
  }
  if (t.free < -0.5) pon({ id: "falta", nivel: 0, peso: 4, tono: "danger", ico: "priority_high", t: `Te faltan ${fmt(-t.free)} para cubrir el mes`, s: "Bajá un gasto o agregá un ingreso y recalculá", btn: "Recalcular", acc: { act: "recalc" }, ir: { ir: "dinero" } });
  else if (t.free > 0.5) pon({ id: "libre", peso: 40, tono: "brand", ico: "savings", t: `Tenés ${fmt(t.free)} sin repartir`, s: "Al recalcular se van a lo siguiente de tu plan", btn: "Recalcular", acc: { act: "recalc" }, ir: { ir: "dinero" } });
  // Lo que dicen los estados de cuenta
  for (const a of avisosMinimo(k)) pon({ id: "min:" + a.d.id, nivel: 0, peso: 8, tono: "danger", ico: "credit_card", t: `${a.d.name}: falta para el mínimo`, s: `El banco pide ${fmt(num(a.e.pago_minimo))} antes del ${fechaCorta(a.e.fecha_pago)}. ${textoPagado(a.p)}.`, ir: { act: "debt", id: a.d.id } });
  for (const a of avisosContado(k)) pon({ id: "cont:" + a.d.id, nivel: diasHasta(new Date(a.e.fecha_pago + "T00:00")) <= 3 ? 0 : 1, peso: 25, tono: "warn", ico: "credit_card", t: `${a.d.name}: faltan ${fmt(a.falta)}`, s: `Para no pagar intereses: ${fmt(num(a.e.pago_contado))} antes del ${fechaCorta(a.e.fecha_pago)}. ${textoPagado(a.p)}.`, ir: { act: "debt", id: a.d.id } });
  // Cargos del banco
  const caja = Datos.bandeja();
  if (caja.length) pon({ id: "caja", peso: 28, tono: "brand", ico: "sell", t: plural(caja.length, "cargo sin clasificar", "cargos sin clasificar"), s: `Suman ${fmt(caja.reduce((a, x) => a + num(x.monto), 0))}`, btn: "Clasificar", acc: { ir: "clasificar" }, ir: { ir: "clasificar" } });
  const rep = repetidos().length;
  if (rep) pon({ id: "rep", peso: 27, tono: "warn", ico: "content_copy", t: rep === 1 ? "Un cargo parece repetido" : `${rep} cargos parecen repetidos`, s: "Decime si es el mismo o si son dos", btn: "Revisar", acc: { ir: "clasificar" }, ir: { ir: "clasificar" } });
  // Límite de la semana, o el sobre que va más rápido
  const sem = semanaDe(k), envs = sobresDe(m).filter(x => x.amount > 0 && quedaDe(x) > 0);
  if (sem && sem.queda < -0.5) pon({ id: "sem", peso: 32, tono: "warn", ico: "speed", t: "Te pasaste del límite de la semana", s: `Llevás ${fmt(sem.gastado)} de ${fmt(sem.limite)}. Lo de más baja el de las próximas semanas.`, ir: { act: "semana" } });
  else { const { start } = periodDates(k), va = Math.min(1, (hoy - start) / (end - start + 864e5)), r = envs.map(x => ({ x, p: ENG.spentOf(x) / x.amount })).filter(o => va > 0.05 && o.p > va + 0.2).sort((a, b) => b.p - a.p)[0];
    if (r) pon({ id: "rap", peso: 45, tono: "warn", ico: "speed", t: `Cuidá el sobre ${corto(r.x)}`, s: `Ya usaste el ${Math.round(r.p * 100)}%. Quedan ${fmt(quedaDe(r.x))} para ${plural(Math.max(1, daysLeft(k)), "día", "días")}`, ir: { act: "env", id: r.x.id } }); }
  // Cortes de tarjeta en los próximos 3 días
  for (const c of S.debts.filter(x => x.kind === "card" && !x.closed && x.cut && !x.cancelar)) {
    let f = new Date(hoy.getFullYear(), hoy.getMonth(), c.cut); if (f < hoy) f = new Date(hoy.getFullYear(), hoy.getMonth() + 1, c.cut);
    const n = diasHasta(f); if (n <= 3) pon({ id: "corte:" + c.id, peso: 42 + n, ico: "event_repeat", t: `Corte de ${c.name.replace(/^Tarjeta /, "")}`, s: `${n === 0 ? "Hoy" : n === 1 ? "Mañana" : Mayus(DIAL[f.getDay()]) + " " + f.getDate()} · lo grande, mejor después`, ir: { act: "debt", id: c.id } });
  }
  // Cumpleaños de las próximas dos semanas
  for (const f of S.fechas || []) {
    let c = new Date(hoy.getFullYear(), f.m - 1, f.d); if (c < hoy) c = new Date(hoy.getFullYear() + 1, f.m - 1, f.d);
    const n = diasHasta(c); if (n > 14) continue;
    pon({ id: "cumple:" + f.id, nivel: n <= 7 ? 1 : 2, peso: 46 + n, tono: "brand", ico: "cake", t: `Cumpleaños de ${f.name}`, s: `${n === 0 ? "Hoy" : n === 1 ? "Mañana" : `${Mayus(DIAL[c.getDay()])} ${c.getDate()} de ${MONTHS_LONG[c.getMonth()]}`}${f.amount ? ` · regalo ${fmt(f.amount)}` : ""}`, ir: { act: "fecha", id: f.id } });
  }
  // Más adelante
  const deben = debenTotal(); if (deben.total > 0.004) pon({ id: "deben", nivel: 2, peso: 60, tono: "brand", ico: "handshake", t: `Te deben ${fmt(deben.total)}`, s: deben.nombres, ir: { ir: "deben" } });
  for (const c of ENG.porCancelar(S, k).filter(c => c.lista)) pon({ id: "canc:" + c.d.id, nivel: 2, peso: 62, ico: "credit_card_off", t: `Ya podés cancelar la ${c.d.name.replace(/^Tarjeta /, "")}`, s: `Está en cero. Llamá a ${c.d.bank || "tu banco"}${c.d.phone ? ` (${c.d.phone})` : ""} y pedí constancia de saldo cero.`, btn: "Ya la cancelé", acc: { act: "cancelada", id: c.d.id }, ir: { act: "debt", id: c.d.id } });
  for (const x of metasEnRiesgo()) pon({ id: "meta:" + x.f.id, nivel: 2, peso: 58, tono: "warn", ico: "flag", t: `${x.f.name}: en riesgo`, s: x.txt, ir: { act: "fund", id: x.f.id } });
  const p = getProj(), nx = p.milestones.find(x => x.type === "debt"), nd = nx && S.debts.find(x => x.name === nx.t), nm = nx && monthsBetween(k, nx.k);
  if (nd && nm <= 3) pon({ id: "cero", nivel: 2, peso: 70, tono: "ok", ico: "flag", t: `${nd.name} queda en cero en ${ENG.longLabel(nx.k)}`, s: `Te faltan ${fmt(nd.balance)}`, ir: { act: "debt", id: nd.id } });
  out.sort((a, b) => a.nivel - b.nivel || a.peso - b.peso);
  return cacheAvisos = out;
}
const avisosUrgentes = () => avisos().filter(a => a.nivel < 2).length;
function avisoHTML(a, breve) {
  const tono = a.tono === "danger" || a.tono === "warn" ? "t-" + a.tono : "";
  const der = `<span class="der">${a.m ? `<span class="m num">${fmt(a.m)}</span>` : ""}<span class="ms chev" aria-hidden="true">chevron_right</span></span>`;
  return `<button class="fila ${a.btn && !breve ? "con-acc" : ""}" ${atr(a.ir)}>${icoPago(a.ico, a.pw, a.tono)}<div><span class="t">${esc(a.t)}</span><span class="s ${tono}">${esc(a.s || "")}</span></div>${der}</button>${a.btn && (!breve || a.nivel === 0) ? `<div class="acciones"><button class="btn chico ${a.nivel === 0 ? "primary" : "suave"}" ${atr(a.acc)}>${esc(a.btn)}</button></div>` : ""}`;
}
function vAvisos() {
  const xs = avisos();
  if (!xs.length) return `<div class="una"><div class="vacio">${ms("task_alt")}Todo en orden. No hay nada que atender.</div></div>`;
  return `<div class="una">${[["Lo más urgente", 0], ["Esta semana", 1], ["Más adelante", 2]].map(([t, n]) => { const g = xs.filter(a => a.nivel === n); return g.length ? sec(t, `<span class="nota">${g.length}</span>`) + `<div class="grupo">${g.map(a => avisoHTML(a)).join("")}</div>` : ""; }).join("")}
    <div class="sec"></div><div class="grupo"><button class="fila-mas" data-ir="notificaciones">Elegir qué avisos llegan al teléfono${ms("chevron_right")}</button></div></div>`;
}

// ---------- dinero del mes ----------
// Lo que te devuelven otras personas no es ingreso: cubre algo que ya está en los pagos, así que se resta de los dos lados
const esDevolucion = x => x.source === "income" && (x.devolucion === true || /\bte (paga|repone|devuelve|debe)n?\b|\bsu parte\b|\bcuota \d+ de \d+\b/i.test(x.name));
const valDe = x => x.paid ? x.paidAmount : x.amount;
// Los cuatro grupos en que se reparte todo lo que sale. Cada uno tiene siempre el mismo color, en todas las pantallas
const GRUPOS = [{ id: "deu", c: 1, nombre: "Deudas y tarjetas" }, { id: "dia", c: 2, nombre: "Día a día" }, { id: "casa", c: 3, nombre: "Casa y pagos fijos" }, { id: "aho", c: 4, nombre: "Ahorro" }];
const grupoGasto = x => x.envelope ? "dia" : x.kind === "fund" || x.fundId || x.cat === "Fondos" ? "aho" : x.kind === "waterfall" || /^(Préstamos|Abonos|Tarjetas|Cuotas 0%)$/.test(x.cat || "") ? "deu" : "casa";
const tortaDinero = (d, leyenda) => torta({ partes: d.destinos.map(x => ({ nombre: x.nombre, v: x.total, c: x.c })), centro: ["Este mes", fmt0(d.va)], leyenda, dice: "A dónde va el dinero del mes." });
function dineroDe(m) {
  const inc = m.items.filter(x => x.source === "income" && valDe(x) > 0), suma = xs => ENG.r2(xs.reduce((a, x) => a + valDe(x), 0));
  const esSal = x => x.kind === "income" && !x.incId && x.name === (S.salaryName || "Salario líquido"), esHon = x => /^Honorarios|^IVA cobrado/.test(x.name);
  const vuelve = inc.filter(x => !esSal(x) && !esHon(x) && esDevolucion(x)), otros = inc.filter(x => !esSal(x) && !esHon(x) && !vuelve.includes(x));
  const f = (id, nombre, ico, xs, orden, cuando) => ({ id, nombre, ico, xs, orden, total: suma(xs), llego: suma(xs.filter(x => x.paid)), ok: xs.every(x => x.paid), cuando });
  const fuentes = [];
  if (inc.some(esSal)) fuentes.push(f("sal", "Salario", "work", inc.filter(esSal), 1, "salario: llega el 20"));
  if (inc.some(esHon)) fuentes.push(f("hon", "Honorarios", "receipt_long", inc.filter(esHon), 2, "honorarios: llegan cerca del 30"));
  for (const x of otros) fuentes.push(f(x.id, x.kind === "carry" ? "Sobrante del mes anterior" : Mayus(corto(x).replace(/^Apoyo de la /, "")), x.kind === "carry" ? "history" : "add_card", [x], 3, ""));
  const gasto = m.items.filter(x => x.source === "salary" && (x.envelope ? x.amount > 0 : valDe(x) > 0));
  const v = x => x.envelope ? Math.max(x.amount, ENG.spentOf(x)) : valDe(x), tot = xs => ENG.r2(xs.reduce((a, x) => a + v(x), 0));
  const dev = suma(vuelve), pasado = ENG.r2(gasto.filter(x => x.envelope).reduce((a, x) => a + Math.max(0, ENG.spentOf(x) - x.amount), 0));
  const destinos = GRUPOS.map(g => { const xs = gasto.filter(x => grupoGasto(x) === g.id); return Object.assign({ xs, total: tot(xs), nota: "" }, g); });
  const de = id => destinos.find(x => x.id === id), casa = de("casa"), deu = de("deu"), quita = Math.min(dev, casa.total);
  // Lo que te devuelven ya está pagado dentro de estos grupos: se resta para no contarlo como gasto tuyo
  casa.total = ENG.r2(casa.total - quita); deu.total = ENG.r2(deu.total - (dev - quita));
  if (dev > 0.004) (casa.total > 0.004 ? casa : deu).nota = `Sin contar ${fmt(dev)} que te devuelven`;
  if (pasado > 0.004) de("dia").nota = `Incluye ${fmt(pasado)} que gastaste de más`;
  return { fuentes, vuelve, dev, destinos: destinos.filter(x => Math.abs(x.total) > 0.004), entran: ENG.r2(suma(inc) - dev), llego: ENG.r2(suma(inc.filter(x => x.paid)) - suma(vuelve.filter(x => x.paid))), va: ENG.r2(destinos.reduce((a, x) => a + x.total, 0)), traspasos: m.items.filter(x => x.source === "extra" && x.tag === "mine") };
}
function vDinero() {
  const k = S.months[viewMonth] ? viewMonth : S.current, m = S.months[k], d = dineroDe(m), falta = ENG.r2(d.entran - d.llego), sobra = ENG.r2(d.entran - d.va);
  const chip = Math.abs(sobra) < 0.5 ? `<span class="chip ok">${ms("check")}Cada dólar ya tiene destino</span>` : sobra > 0 ? `<span class="chip warn">${ms("info")}Sin destino: ${fmt(sobra)}</span>` : `<span class="chip danger">${ms("priority_high")}Te faltan ${fmt(-sobra)}</span>`;
  const fuente = f => {
    const n = f.xs.length, x = f.xs[0], cuando = f.ok ? (x.kind === "carry" ? "Te quedó del mes pasado" : x.yaTengo ? "Ya lo tenés" : x.paidAt ? `Llegó el ${fechaCorta(x.paidAt)}` : "Ya llegó") : Mayus(f.cuando.replace(/^[^:]+: /, "")) || "Todavía no llega";
    const iva = f.id === "hon" ? f.xs.filter(y => /^IVA cobrado/.test(y.name)).reduce((a, y) => a + valDe(y), 0) : 0;
    return `<div class="row"><button class="chk" ${n > 1 ? `data-act="llego" data-key="${esc(f.id)}"` : `data-act="toggle" data-id="${esc(x.id)}"`} aria-pressed="${f.ok}" aria-label="${f.ok ? "Desmarcar" : "Marcar que llegó"}: ${esc(f.nombre)}"><span>${ICON.check}</span></button><button class="main" data-act="item" data-id="${esc(x.id)}"><span class="t">${esc(f.nombre)}</span><span class="m">${esc(cuando)}${iva ? ` · incluye ${fmt(iva)} de IVA` : ""}</span></button><div class="amt num">${fmt(f.total)}</div></div>`;
  };
  const destino = x => plegable("va:" + x.id, `<div class="fila clave"><i class="k gk${x.c}"></i><div><span class="t">${x.nombre}</span><span class="s">${esc([`${Math.round(x.total / Math.max(d.va, 1) * 100)}% de tu dinero`, x.nota].filter(Boolean).join(" · "))}</span></div><span class="der"><span class="m num">${fmt(x.total)}</span>${chev()}</span></div>`, `<div class="dentro">${x.xs.map(y => y.envelope ? `<div class="row"><button class="main" data-act="env" data-id="${esc(y.id)}"><span class="t">${esc(corto(y))}</span></button><div class="amt num">${fmt(Math.max(y.amount, ENG.spentOf(y)))}</div></div>` : rowItem(y, k)).join("")}</div>`);
  // Primero lo que falta por llegar, que es lo único que hay que marcar; lo que ya tenés queda guardado en una fila
  const faltan = d.fuentes.filter(f => !f.ok), ya = d.fuentes.filter(f => f.ok), junta = ya.length > 2 && faltan.length > 0;
  const listo = junta ? plegable("din:ya", `<div class="fila">${icoC("check", "ok")}<div><span class="t">Ya lo tenés</span><span class="s">${plural(ya.length, "ingreso", "ingresos")} de este mes</span></div><span class="der"><span class="m num">${fmt(ya.reduce((a, f) => a + f.total, 0))}</span>${chev()}</span></div>`, `<div class="dentro">${ya.map(fuente).join("")}</div>`) : ya.map(fuente).join("");
  const honT = (d.fuentes.find(f => f.id === "hon") || { total: 0 }).total, banco = (S.nombres && S.nombres.cuentaImpuestos) || "la cuenta de impuestos";
  const paso = x => `<div class="row"><button class="chk" data-act="toggle" data-id="${esc(x.id)}" aria-pressed="${!!x.paid}" aria-label="${x.paid ? "Desmarcar" : "Marcar como hecho"}: ${esc(x.name)}"><span>${ICON.check}</span></button><button class="main" data-act="item" data-id="${esc(x.id)}"><span class="t">Pasar de ${esc(banco)} a tu cuenta</span><span class="m">${honT > x.amount ? `Dejá ${fmt(honT - x.amount)} allá para impuestos` : "Es dinero tuyo: solo cambia de cuenta"}</span></button><div class="amt num">${fmt(x.amount)}</div></div>`;
  return `<div class="una"><div class="hero"><p class="lbl">${k === S.current ? "Este mes entran" : `En ${ENG.longLabel(k)} entraron`}</p><p class="cifra num">${money(d.entran)}</p><p class="sub">${falta > 0.004 ? `Ya tenés <b>${fmt(d.llego)}</b> · faltan ${fmt(falta)}` : "Ya llegó todo"}</p><p class="chips">${chip}</p></div>
    ${sec("A dónde va")}<div class="grupo">${tortaDinero(d, false)}${d.destinos.map(destino).join("")}</div>
    ${sec("De dónde viene")}<div class="grupo">${faltan.map(fuente).join("")}${listo}</div>
    ${sec("Te van a devolver", d.vuelve.length ? `<span class="nota">Lo pusiste vos</span>` : "")}<div class="grupo">${d.vuelve.map(x => fuente({ id: x.id, nombre: corto(x), xs: [x], ok: x.paid, total: valDe(x), cuando: "" })).join("")}${filaIr("handshake", "Quién te debe", "Tu libreta de préstamos a otros", 'data-ir="deben"')}</div>
    ${d.traspasos.length ? sec("Pasar entre tus cuentas") + `<div class="grupo">${d.traspasos.map(paso).join("")}</div>` : ""}
    <div class="sec"></div><div class="grupo"><button class="fila sin-ico" data-act="flujo" aria-expanded="${abiertos.has("flujo")}"><div><span class="t">Qué se paga con cada ingreso</span><span class="s">Con el salario del 20 y con los honorarios del 30</span></div><span class="ms chev" aria-hidden="true">${abiertos.has("flujo") ? "expand_less" : "expand_more"}</span></button></div>${abiertos.has("flujo") ? `<div class="sec"></div>${flujoHTML(m, k)}` : ""}</div>`;
}

// ---------- lo que entra y a dónde va, ingreso por ingreso ----------
function flujoHTML(m, k) {
  const inc = m.items.filter(x => x.source === "income"), ext = m.items.filter(x => x.source === "extra" && x.tag !== "reponer");
  const repuestos = m.items.filter(x => x.source === "extra" && x.tag === "reponer");
  const sal = inc.find(x => x.kind === "income" && !x.incId && x.name === (S.salaryName || "Salario líquido"));
  const hon = inc.filter(x => /^Honorarios|^IVA cobrado/.test(x.name));
  const imp = m.items.filter(x => x.source === "salary" && x.payWith === "Cuenta de impuestos");
  const mover = ext.filter(x => x.tag === "mine");
  const tarjeta = ext.filter(x => (x.debtSign ?? -1) === 1);
  const grupos = new Map(), sueltos = [];
  for (const x of ext) { if (mover.includes(x) || tarjeta.includes(x)) continue; const o = origenDe(x); if (o) (grupos.get(o) || grupos.set(o, []).get(o)).push(x); else sueltos.push(x); }
  const otros = inc.filter(x => x !== sal && !hon.includes(x) && x.amount > 0);
  const val = x => x.paid ? x.paidAmount : x.amount, suma = xs => xs.reduce((a, x) => a + val(x), 0);
  const hijo = x => { const o = origenDe(x); return rowItem(o ? Object.assign({}, x, { name: "→ " + x.name.slice(x.name.indexOf(" → ") + 3) }) : x, k); };
  // Mientras no se marque que llegó el dinero, sus pagos se ven pero no se pueden marcar
  const bloquear = (html, motivo) => html.replace(/class="row /g, 'class="row bloq ').replace(/data-act="toggle"/g, `data-act="bloqueado" data-msg="${esc(motivo)}"`);
  const recibidos = m.recibidos || {};
  const llegó = (o, xs) => !!recibidos[o] || xs.some(x => x.paid);
  const filaRecibido = (o, xs) => { const ok = llegó(o, xs), fijo = xs.some(x => x.paid);
    return `<div class="row fl-recibido ${ok ? "paid" : ""}"><button class="chk" data-act="recibido" data-key="${esc(o)}" aria-pressed="${ok}" aria-label="${ok ? "Desmarcar" : "Marcar"} que recibiste: ${esc(o)}"${fijo ? ' data-fijo="1"' : ""}><span>${ICON.check}</span></button><div class="main"><span class="t">${ok ? "Recibido" : "Marcá cuando te llegue"}</span><span class="m">${ok ? (recibidos[o] ? "El " + new Date(recibidos[o]).toLocaleDateString("es-SV", { day: "numeric", month: "short" }) : "Ya usaste parte de este dinero") : "Así se habilitan los pagos de abajo"}</span></div><div class="amt num">${fmt(suma(xs))}</div></div>`; };
  const tarjetaDe = (titulo, sub, total, cabeza, hijos, cls) => `<div class="fl-card ${cls || ""}"><div class="fl-head"><div><b>${esc(titulo)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</div>${total != null ? `<strong class="num">${fmt(total)}</strong>` : ""}</div>${cabeza ? `<div class="list fl-cab">${cabeza}</div>` : ""}${hijos.length ? `<div class="fl-hijos">${hijos.join("")}</div>` : ""}</div>`;
  const cards = [];
  // Pago del 20 / pago del 30: cada pago sale de uno de los dos ingresos
  const desde20 = d => d ? (d >= 20 ? d - 20 : d + 11) : 99;
  const ordenar = xs => xs.slice().sort((a, b) => desde20(a.due) - desde20(b.due) || a.name.localeCompare(b.name));
  const pagos = pagosConFuente(m), p20 = ordenar(pagos.filter(x => fuenteDe(x) === "20")), p30 = ordenar(pagos.filter(x => fuenteDe(x) === "30"));
  const conMover = (x, a) => rowItem(x, k, null, { sinFuente: true }).replace(/<\/div>\s*$/, `<button class="fl-mover" data-act="fuente" data-id="${esc(x.id)}" data-a="${a}" aria-label="${x.source === "income" ? "Contar" : "Pagar"} ${esc(x.name)} con el pago del ${a}">al ${a}</button></div>`);
  const resta = (txt, monto, sub, subFalta) => { const falta = monto < -0.005;
    return `<div class="row fl-resta ${falta ? "falta" : ""}"><div class="main"><span class="t">${esc(falta ? "Te faltan " + fmt(-monto) : txt)}</span><span class="m">${esc(falta ? subFalta || "Pasá algún pago al otro ingreso" : sub)}</span></div><div class="amt num">${fmt(Math.max(0, monto))}</div></div>`; };
  const lista = (xs, a, titulo) => xs.length ? `<details class="fl-det"><summary><span>${esc(titulo)}</span><b class="num">${xs.length} ${xs.length === 1 ? "pago" : "pagos"} · ${fmt(suma(xs))}</b></summary>${xs.map(x => conMover(x, a)).join("")}</details>` : "";
  const sobres = ENG.r2(m.items.filter(x => x.envelope).reduce((a, x) => a + x.amount, 0)), fs = fuenteSobres(m);
  const filaSobres = a => `<div class="row fl-sobres"><div class="main"><span class="t">Día a día (súper, gasolina, gustos)</span><span class="m">${a === "20" ? "Lo que pagués con tarjeta lo reponés con el pago del 30" : "Si lo pagás con tarjeta, aquí abajo aparece para reponerla"}</span></div><div class="amt num">${fmt(sobres)}</div><button class="fl-mover" data-act="fuente" data-id="${SOBRES}" data-a="${a}" aria-label="Pagar el día a día con el pago del ${a}">al ${a}</button></div>`;
  // Otros ingresos (lo que te reponen, créditos): también se asignan a un pago; por defecto al 30
  const o20 = otros.filter(x => fuenteDe(x) === "20"), o30 = otros.filter(x => fuenteDe(x) === "30");
  let libre20 = 0, usa20 = 0;
  if (sal) {
    const planilla = m.items.filter(x => x.source === "salary" && x.autoPaid);
    const neto = ENG.r2(val(sal) - suma(planilla) + suma(o20));
    cards.push(tarjetaDe(sal.name.replace(/ \(día \d+\)/, "") + " · pago del 20", `Tenés ${fmt(neto)}${planilla.length ? " después del descuento de planilla" : ""}${o20.length ? " y con otros ingresos" : ""}`, val(sal), planilla.map(x => rowItem(x, k)).concat(o20.map(x => conMover(x, "30"))).join(""),
      [lista(p20, "30", "Pagás con este dinero")].concat(fs === "20" && sobres ? [filaSobres("30")] : [], [resta("Te queda libre", libre20 = ENG.r2(neto - suma(p20) - (fs === "20" ? sobres : 0)), "%%SUB20%%")]), "fl-salario"));
  }
  if (hon.length || imp.length || mover.length) {
    const honOk = hon.every(x => x.paid) || imp.concat(mover).some(x => x.paid);
    const motivo = "Primero marcá que te llegaron los honorarios y el IVA";
    const pend = porReponer(m);
    const reponer = pend.map(r => { const d = ENG.debtById(S, r.cardId), n = d ? d.name : "la tarjeta";
      return `<div class="row fl-reponer"><button class="chk" data-act="reponer" data-card="${esc(r.cardId)}" aria-label="Reponer ${esc(n)}"><span>${ICON.check}</span></button><div class="main"><span class="t">Reponer ${esc(n)}</span><span class="m">${r.n} ${r.n === 1 ? "gasto" : "gastos"} del día a día pagados con la tarjeta</span></div><div class="amt num">${fmt(r.total)}</div></div>`; });
    // Si el día a día sale del 30, reponer la tarjeta es la forma de pagarlo (no se cuenta dos veces)
    const deLoTuyo = [lista(p30, "20", "De lo tuyo pagás")].filter(Boolean).concat(fs === "30" && sobres ? [filaSobres("20")] : [], repuestos.map(x => rowItem(x, k)), reponer);
    const usado = ENG.r2(suma(p30) + (fs === "30" ? Math.max(sobres, suma(repuestos) + pend.reduce((a, r) => a + r.total, 0)) : suma(repuestos) + pend.reduce((a, r) => a + r.total, 0)));
    const hijosHon = imp.concat(mover).map(x => rowItem(x, k))
      .concat(deLoTuyo)
      .concat(mover.length && deLoTuyo.length ? [(() => { const q = ENG.r2(suma(mover) + suma(o30) - usado);
        if (q < -0.005 && libre20 + q > -0.005) { usa20 = -q; return `<div class="row fl-resta"><div class="main"><span class="t">Completás con ${fmt(-q)} del pago del 20</span><span class="m">Es lo que te quedó libre del salario</span></div><div class="amt num">${fmt(-q)}</div></div>`; }
        return resta("Te queda de lo tuyo", q, "Para lo que queda del mes", libre20 > 0.005 ? `Lo libre del pago del 20 (${fmt(libre20)}) no alcanza: pasá algún pago o anotalo con tarjeta` : ""); })()] : []);
    cards.push(tarjetaDe("Honorarios + IVA · pago del 30", honOk ? "Caen en la cuenta de impuestos; de ahí sale esto" : "Marcá los honorarios y el IVA cuando te lleguen", suma(hon), hon.map(x => rowItem(x, k)).concat(o30.map(x => conMover(x, "20"))).join(""), honOk ? hijosHon : hijosHon.map(h => bloquear(h.replace('data-act="reponer"', 'data-act="toggle"'), motivo))));
  }
  if (cards[0]) cards[0] = cards[0].replace("%%SUB20%%", esc(usa20 > 0.005 ? (libre20 - usa20 > 0.005 ? `De eso, ${fmt(usa20)} completa el pago del 30; te sobran ${fmt(libre20 - usa20)}` : "Lo guardás para completar los pagos del 30") : "Un colchón hasta el pago del 30"));
  for (const [o, xs] of grupos) { const ok = llegó(o, xs); cards.push(tarjetaDe(o, ok ? "Lo que hacés con ese dinero" : "Todavía no ha llegado", suma(xs), filaRecibido(o, xs), ok ? xs.map(hijo) : xs.map(x => bloquear(hijo(x), "Primero marcá que te llegó: " + o)))); }
  if (sueltos.length) cards.push(tarjetaDe("Otros movimientos aparte", "No salen de tu salario", suma(sueltos), "", sueltos.map(hijo)));
  if (otros.length && !sal && !(hon.length || imp.length || mover.length)) cards.push(tarjetaDe("Otros ingresos", "Se suman a lo de tu salario para los pagos del mes", suma(otros), otros.map(x => rowItem(x, k)).join(""), []));
  const despuesDelCorte = x => { const d = ENG.debtById(S, x.debtId); if (x.paid || !d || !d.cut) return "";
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0); let c = new Date(hoy.getFullYear(), hoy.getMonth(), d.cut); if (c < hoy) c = new Date(hoy.getFullYear(), hoy.getMonth() + 1, d.cut);
    const desde = new Date(c); desde.setDate(c.getDate() + 1);
    return `<span class="bds"><span class="bd q-wait">Mejor desde el ${fechaTxt(desde)}, después del corte</span></span>`; };
  if (tarjeta.length) cards.push(tarjetaDe("Compras con tarjeta", "Marcalas cuando las hagás: suben la deuda de la tarjeta", suma(tarjeta), "", tarjeta.map(x => hijo(x).replace(/Marcar como pagado/g, "Marcar como hecha").replace(/<\/button>\s*<div class="amt/, despuesDelCorte(x) + '</button><div class="amt')), "fl-tarjeta"));
  return cards.length ? `<div class="flujo">${cards.join("")}</div>` : "";
}

// ---------- límite de la semana (js/calculos.js) ----------
const semanaDe = k => k === S.current && S.months[k] ? CALC.limiteSemanal(S, hoyISO()) : null;
const fechaLarga = f => { const [y, m, d] = String(f).split("-").map(Number); const x = new Date(y, m - 1, d); return `${DIAL[x.getDay()]} ${d}`; };
function semanaSobres(k) {
  const w = semanaDe(k); if (!w || w.limite < 0.5) return "";
  const pasado = w.pasado > 0.004, pct = w.limite > 0 ? w.gastado / w.limite * 100 : 100;
  return `<button class="sobre" data-act="semana">${icoC("date_range", pasado ? "danger" : "brand")}<span class="t">Esta semana</span><span class="m num ${pasado ? "t-danger" : ""}"><small>${pasado ? "Te pasaste" : "Quedan"}</small>${fmt(pasado ? w.pasado : w.queda)}</span>${barra(pct, pasado ? "danger" : pct >= 80 ? "warn" : "")}</button>`;
}
function dlgSemana() {
  const w = semanaDe(S.current); if (!w) return;
  const fila = x => `<div class="dr"><span>${esc(corto({ name: x.nombre }))}</span><b class="num ${x.pasado > 0.004 ? "u-debt" : ""}">${x.pasado > 0.004 ? `te pasaste ${fmt(x.pasado)}` : `${fmt(x.queda)} de ${fmt(x.limite)}`}</b></div>`;
  openDlg(`<h3>Tu semana</h3><p class="hint">Del ${fechaLarga(w.desde)} al ${fechaLarga(w.hasta)}. Sale de lo que te queda en el mes, repartido por días.</p>
    <div class="sumgrid"><div><span>Podés gastar</span><b class="num">${fmt(w.limite)}</b></div><div><span>Llevás</span><b class="num">${fmt(w.gastado)}</b></div>
    <div><span>${w.pasado > 0.004 ? "Te pasaste" : "Te quedan"}</span><b class="num ${w.pasado > 0.004 ? "u-debt" : ""}">${fmt(w.pasado > 0.004 ? w.pasado : w.queda)}</b></div><div><span>Por día</span><b class="num">${fmt(w.porDia)}</b><em>${w.diasQuedan === 1 ? "hoy" : `los ${w.diasQuedan} días que faltan`}</em></div></div>
    <p class="dsec">Por sobre</p><div class="list">${w.sobres.map(fila).join("")}</div>
    ${w.fuera.length ? `<p class="hint u-mt14">No entran en el límite: ${esc(w.fuera.map(x => corto({ name: x.nombre })).join(", "))}. Son gastos de una sola vez.</p>` : ""}
    <div class="actions"><button class="btn primary" value="cancel">Listo</button></div>`);
}

// ---------- metas (js/calculos.js) ----------
let metasCache = { key: "", v: [] };
function metas() {
  const key = JSON.stringify([hoyISO(), S.current, S.order, S.debts.map(d => [d.balance, d.closed, d.cuota]), S.funds.map(f => [f.id, f.balance, f.target, f.fechaMeta, f.schedule])]);
  if (metasCache.key !== key) metasCache = { key, v: CALC.estadoMetas(S, hoyISO()) };
  return metasCache.v;
}
const mesDe = f => `${MONTHS_LONG[+f.slice(5, 7) - 1]} ${f.slice(0, 4)}`;
// { tono, t: texto corto del estado, s: explicación }
function textoMeta(x) {
  const cuando = x.fecha ? mesDe(x.fecha) : "";
  if (x.estado === "completa") return { tono: "ok", t: "Completa", s: "Ya juntaste todo" };
  if (x.estado === "adelantada") return { tono: "ok", t: "Adelantada", s: `La completás en ${ENG.longLabel(x.completaEn)}, ${plural(x.mesesAntes, "mes", "meses")} antes` };
  if (x.estado === "a tiempo") return { tono: "ok", t: "A tiempo", s: x.apretada ? `Llegás justo: apartalo apenas caiga el salario` : `La completás para ${cuando}` };
  if (x.estado === "en riesgo") return { tono: "warn", t: "En riesgo", s: x.vencida ? `La fecha ya pasó y faltan ${fmt(x.faltara)}` : `Te faltarían ${fmt(x.faltara)} para ${cuando}. Son ${fmt(x.porMes)} más al mes` };
  return { tono: "", t: "", s: x.meta && x.completaEn ? `A este paso la completás en ${ENG.longLabel(x.completaEn)}` : "" };
}
const metasEnRiesgo = () => metas().filter(x => x.estado === "en riesgo").map(x => ({ f: ENG.fundById(S, x.id), txt: textoMeta(x).s })).filter(x => x.f);

// ---------- me deben (js/calculos.js: es una libreta aparte, no cuenta como ingreso) ----------
function debenTotal() {
  const r = CALC.resumenMeDeben(S, hoyISO()), xs = r.personas.filter(p => p.debe > 0.004);
  return { total: r.total, nombres: xs.map(p => `${p.persona} ${fmt(p.debe)}`).join(" · ") };
}
function vDeben() {
  const r = CALC.resumenMeDeben(S, hoyISO()), pos = CALC.posiblesMeDeben(S);
  const hace = d => d == null ? "" : d === 0 ? "desde hoy" : d === 1 ? "desde ayer" : `hace ${d} días`;
  const fila = x => `<button class="fila con-acc" data-act="debe" data-id="${esc(x.id)}">${icoC("person", x.dias > 30 ? "warn" : "")}<div><span class="t">${esc(x.persona)}</span><span class="s">${esc([x.concepto, x.abonado > 0.004 ? `ya te pagó ${fmt(x.abonado)}` : hace(x.dias)].filter(Boolean).join(" · "))}</span></div><span class="der"><span class="m num">${fmt(x.falta)}</span><span class="ms chev" aria-hidden="true">chevron_right</span></span></button><div class="acciones"><button class="btn chico primary" data-act="debe-pago" data-id="${esc(x.id)}">Ya me pagó</button><button class="btn chico" data-act="debe-parte" data-id="${esc(x.id)}">Me pagó una parte</button></div>`;
  return `<div class="una"><div class="hero"><p class="lbl">Te deben</p><p class="cifra num">${money(r.total)}</p><p class="sub">${r.total > 0.004 ? esc(r.personas.filter(p => p.debe > 0.004).map(p => `${p.persona} ${fmt(p.debe)}`).join(" · ")) : "Nadie te debe nada"}</p></div>
    ${r.pendientes.length ? `<div class="grupo">${r.pendientes.map(fila).join("")}</div>` : ""}
    <div class="actions"><button class="btn suave wide" data-act="debe-nuevo">${ms("add")}Anotar quién te debe</button></div>
    ${pos.length ? sec("Ya están en tu plan", `<span class="nota">Tocá para agregar</span>`) + `<div class="grupo">${pos.map((x, i) => `<button class="fila" data-act="debe-plan" data-i="${i}">${icoC("add")}<div><span class="t">${esc(x.persona)}</span><span class="s">${esc(x.concepto)}</span></div><span class="m num">${fmt(x.monto)}</span></button>`).join("")}</div>` : ""}
    ${r.pagados.length ? sec("Ya te pagaron") + `<div class="grupo">${r.pagados.slice(0, 8).map(x => `<button class="fila" data-act="debe" data-id="${esc(x.id)}">${icoC("check", "ok")}<div><span class="t">${esc(x.persona)}</span><span class="s">${esc([x.concepto, x.pagadoEl ? fechaCorta(x.pagadoEl) : ""].filter(Boolean).join(" · "))}</span></div><span class="m num">${fmt(x.monto)}</span></button>`).join("")}</div>` : ""}
    <p class="pie-nota">Esto no cuenta como ingreso: es dinero tuyo que vuelve.</p></div>`;
}
// Si la deuda está ligada a un movimiento del mes, se marca junto para no anotarlo dos veces
function marcarLigado(id, pagado) {
  const x = CALC.resumenMeDeben(S, hoyISO()), f = x.pendientes.concat(x.pagados).find(y => y.id === id), e = f && f.enPlan; if (!e) return;
  const it = S.months[e.mes].items.find(i => i.id === e.id); if (!it || !!it.paid === pagado) return;
  ENG.marcar(S, it, pagado); if (pagado) it.paidAt = hoyISO(); else delete it.paidAt;
}
function pagoCompleto(id) {
  const d = (S.meDeben || []).find(x => x.id === id); if (!d) return;
  will(`${d.persona} te pagó`); CALC.pagarMeDeben(S, id, hoyISO()); marcarLigado(id, true);
  changed(); render(); toast(`Listo: ${d.persona} te pagó`, true);
}
function pagoParcial(id) {
  const f = CALC.resumenMeDeben(S, hoyISO()).pendientes.find(x => x.id === id); if (!f) return;
  openDlg(`<h3>${esc(f.persona)} te pagó una parte</h3><p class="hint">Te debe ${fmt(f.falta)}.</p>${fld("¿Cuánto te pagó?", "amount", "", "number", 'required placeholder="$0.00"')}<div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Anotar</button></div>`, fm => {
    const amt = ENG.r2(num(g(fm, "amount"))), e = CALC.revisarAbono(S.meDeben.find(x => x.id === id), amt, hoyISO()); if (e) { toast(e); return false; }
    will(`${f.persona} te pagó ${fmt(amt)}`); CALC.abonarMeDeben(S, id, amt, hoyISO()); if (amt >= f.falta - 0.004) marcarLigado(id, true);
    changed(); render(); toast(amt >= f.falta - 0.004 ? `Listo: ${f.persona} te pagó todo` : `Anotado. Te debe ${fmt(f.falta - amt)}`, true);
  });
}
function dlgDebe(id, base) {
  const d = id ? (S.meDeben || []).find(x => x.id === id) : null, v = d || base || {}, abonos = (d && d.abonos) || [];
  openDlg(`<h3>${d ? esc(d.persona) : "Me deben"}</h3><p class="hint">No cuenta como ingreso: solo te lo recuerda.</p>
    ${fld("¿Quién?", "persona", v.persona, "text", "required")}${fld("¿Por qué?", "concepto", v.concepto, "text", 'placeholder="Su parte de la cena…"')}
    <div class="grid2">${fld("¿Cuánto?", "monto", v.monto || "", "number", 'required placeholder="$0.00"')}${fld("¿Desde cuándo?", "fecha", v.fecha || hoyISO(), "date")}</div>
    ${abonos.length ? `<p class="dsec">Lo que ya te pagó</p><div class="list">${abonos.map(a => `<div class="dr"><span>${esc(fechaCorta(a.fecha))}</span><b class="num">${fmt(a.monto)}</b></div>`).join("")}</div>` : ""}
    <div class="actions">${d ? `<button class="btn danger" value="del">Eliminar</button>${abonos.length ? '<button class="btn" value="undo">Quitar último pago</button>' : ""}` : '<button class="btn ghost" value="cancel">Cancelar</button>'}<button class="btn primary" value="ok">Guardar</button></div>`,
    f => {
      const x = { persona: g(f, "persona"), concepto: g(f, "concepto"), monto: num(g(f, "monto")), fecha: g(f, "fecha") || hoyISO() }, e = CALC.revisarMeDeben(x, d || undefined); if (e) { toast(e); return false; }
      will(d ? `Editaste lo que te debe ${d.persona}` : `Anotaste que ${x.persona} te debe ${fmt(x.monto)}`);
      if (d) CALC.editarMeDeben(S, d.id, x); else CALC.agregarMeDeben(S, Object.assign(x, base && base.ref ? { ref: base.ref } : {}), hoyISO());
      changed(); render(); toast("Guardado", true);
    },
    b => {
      if (b === "undo") { will(`Quitaste un pago de ${d.persona}`); CALC.deshacerMeDeben(S, d.id); marcarLigado(d.id, false); changed(); render(); toast("Quité el último pago", true); }
      if (b === "del") { will(`Quitaste lo que te debe ${d.persona}`); CALC.borrarMeDeben(S, d.id); changed(); render(); toast("Eliminado", true); }
    });
}

// ---------- clasificar deslizando ----------
let repCache = { key: "", v: {} };
function repetidosDe() {
  const caja = Datos.bandeja(); if (!caja.length) return {};
  const key = JSON.stringify([caja.map(x => x.id), S.noDuplicados || 0, S.months[S.current].items.length, S.months[S.current].items.reduce((a, i) => a + (i.spent || []).length, 0)]);
  if (repCache.key !== key) repCache = { key, v: CALC.revisarBandeja(S, caja) };
  return repCache.v;
}
const repetidos = () => { const r = repetidosDe(); return Object.keys(r).filter(id => r[id].some(c => c.nivel === "alta")); };
let saltados = new Set();
function vClasificar() {
  const caja = Datos.bandeja();
  if (!caja.length) return `<div class="una"><div class="vacio">${ms("task_alt")}No hay cargos por clasificar.</div></div>`;
  const orden = caja.filter(x => !saltados.has(x.id)); if (!orden.length) { saltados = new Set(); orden.push(...caja); }
  const x = orden[0], monto = ENG.r2(num(x.monto)), t = tarjetaDe(x.tarjeta), envs = S.months[S.current].items.filter(i => i.envelope);
  const sug = sugerencia(x), envSug = sug && sug.startsWith("env:") ? envs.find(e => "env:" + (e.recId || e.id) === sug) : null;
  const dest = envSug ? "env:" + envSug.id : sug === "card" && t ? "card" : sug === "skip" ? "skip" : "", nomDest = textoSugerencia(sug);
  const rep = (repetidosDe()[x.id] || [])[0];
  const op = (d, ico, n, s, tono = "") => `<button class="fila" data-act="cargo" data-id="${esc(x.id)}" data-dest="${esc(d)}">${icoC(ico, tono)}<div><span class="t">${esc(n)}</span><span class="s">${esc(s)}</span></div><span class="ms chev" aria-hidden="true">chevron_right</span></button>`;
  return `<div class="una"><p class="pie-nota u-m0 u-pie">${caja.length === 1 ? "Queda 1 cargo" : `Quedan ${caja.length} cargos`}${dest ? ". Deslizá a la derecha para aceptar" : ""}</p>
    <div class="mazo"><div class="carta" id="carta" data-id="${esc(x.id)}" data-dest="${esc(dest)}"><span class="pista der-p" aria-hidden="true">${esc(nomDest || "")}</span><span class="pista izq-p" aria-hidden="true">No va en el plan</span>
      <p class="lbl">${esc([t ? t.name : x.tarjeta ? "Tarjeta ··" + x.tarjeta : "Cargo del banco", fechaCargo(x.fecha)].filter(Boolean).join(" · "))}</p>
      <p class="com">${esc(x.comercio || "Cargo del banco")}</p><p class="cifra num">${monto ? money(monto) : "Sin monto"}</p>
      ${dest ? `<button class="btn primary wide" data-act="cargo" data-id="${esc(x.id)}" data-dest="${esc(dest)}">${ms("check")}Como la última vez: ${esc(nomDest)}</button>` : ""}</div></div>
    ${rep ? `<div class="banda warn">${ms("content_copy")}<span><b>¿Es el mismo gasto?</b> ${esc(rep.nombre)}${rep.donde ? ` (${esc(rep.donde.replace(/ \(.*\)/, ""))})` : ""}, ${fmt(rep.monto)}${rep.fecha ? `, ${fechaCorta(rep.fecha)}` : ""}. ${esc(rep.motivo)}.${rep.otraTarjeta ? ` El banco dice que fue con <b>${esc(t ? t.name : "otra tarjeta")}</b>: si es el mismo, lo paso ahí.` : ""}</span><span class="der"><button class="btn chico primary" data-act="es-mismo" data-id="${esc(x.id)}">Es el mismo</button><button class="btn chico" data-act="son-dos" data-id="${esc(x.id)}">Son dos</button></span></div>` : ""}
    ${sec("¿A dónde va?")}<div class="grupo">${envs.map(e => { const q = quedaDe(e); return op("env:" + e.id, iconOf(e) || "wallet", corto(e), q < -0.004 ? `Te pasaste ${fmt(-q)}` : `Quedan ${fmt(q)}`); }).join("")}
      ${t ? op("card", "credit_card", "Solo a la tarjeta", "Compra aparte, sin sobre") : ""}${op("skip", "block", "No va en el plan", "Ya lo anoté o no es mío")}</div>
    ${caja.length > 1 ? `<div class="actions"><button class="btn ghost wide" data-act="cargo-saltar" data-id="${esc(x.id)}">Dejarlo para después</button></div>` : ""}</div>`;
}
// Anota un cargo del banco: en un sobre ("env:id"), solo en la tarjeta ("card") o en ningún lado ("skip")
function anotarCargo(x, dest, amt) {
  if (!Datos.bandeja().some(y => y.id === x.id)) return false; // ya se clasificó: dos toques seguidos no lo anotan dos veces
  const m = S.months[S.current], t = tarjetaDe(x.tarjeta), nombre = x.comercio || "Cargo del banco";
  const recordar = d => { const k = normComercio(x.comercio); if (k) S.sugerencias = Object.assign({}, S.sugerencias || {}, { [k]: d }); };
  if (dest.startsWith("env:")) {
    const env = m.items.find(i => i.id === dest.slice(4)); if (!env) return false;
    will(`Asignaste ${nombre} a ${env.name}`, x);
    CALC.ligarCargo(ENG.anotarGasto(S, env, amt, nombre, t ? t.id : null), x); recordar("env:" + (env.recId || env.id));
    Datos.clasificar(x.id, "asignado", "sobre:" + (env.recId || env.id));
    const left = quedaDe(env); toast(left >= 0 ? `Anotado. Te quedan ${fmt(left)} en ${corto(env).toLowerCase()}` : `Anotado. Te pasaste ${fmt(-left)}`, true);
  } else if (dest === "card" && t) {
    will(`Cargo de ${fmt(amt)} a ${t.name}`, x);
    const it = CALC.ligarCargo({ id: ENG.uid(), kind: "manual", source: "extra", cat: "Dinero extra", name: nombre, amount: amt, debtId: t.id, debtSign: 1, note: `Compra con ${t.name}${x.fecha ? " · " + fechaCargo(x.fecha) : ""}`, paid: true, paidAmount: amt }, x);
    m.items.push(it); ENG.effect(S, it, 1); recordar("card");
    Datos.clasificar(x.id, "asignado", "tarjeta:" + t.id); toast(`Anotado en ${t.name}`, true);
  } else {
    will(`Descartaste ${nombre}`, x); recordar("skip");
    Datos.clasificar(x.id, "descartado", ""); toast("Listo, no se anota en el plan", true);
  }
  changed(); render(); return true;
}
// "Es el mismo": no se anota otra vez, solo queda ligado al gasto que ya estaba
function cargoRepetido(id, mismo) {
  const x = Datos.bandeja().find(y => y.id === id), c = x && (repetidosDe()[id] || [])[0]; if (!c) return;
  if (!mismo) { will("Dijiste que son dos gastos distintos"); CALC.sonDos(S, x, c, hoyISO()); changed(); render(); toast("Listo: son dos gastos", true); return; }
  will(`${x.comercio || "Cargo"}: ya estaba anotado`, x);
  const it = c.mes && S.months[c.mes] && S.months[c.mes].items.find(i => i.id === c.itemId), gasto = it && (c.tipo === "gasto" ? (it.spent || []).find(y => y.id === c.id) : it);
  const t = c.otraTarjeta && tarjetaDe(x.tarjeta), pasado = !!(gasto && t) && CALC.pasarATarjeta(S, gasto, t.id);
  if (gasto) CALC.ligarCargo(gasto, x);
  Datos.clasificar(x.id, "descartado", "repetido"); changed(); render(); toast(pasado ? `Listo: es uno solo y quedó en ${t.name}` : "Listo: no se anota dos veces", true);
}
// Deslizar la carta: a la derecha acepta la sugerencia, a la izquierda "no va en el plan". Los botones hacen lo mismo.
(function deslizar() {
  let c = null, x0 = 0, y0 = 0, dx = 0, firme = false;
  document.addEventListener("pointerdown", e => { const el = e.target.closest && e.target.closest("#carta"); if (!el || e.target.closest("button")) return; c = el; x0 = e.clientX; y0 = e.clientY; dx = 0; firme = false; });
  document.addEventListener("pointermove", e => {
    if (!c) return; dx = e.clientX - x0;
    if (!firme) { if (Math.abs(e.clientY - y0) > 12 && Math.abs(dx) < 12) { c = null; return; } if (Math.abs(dx) < 10) return; firme = true; try { c.setPointerCapture(e.pointerId); } catch (_) { /* ya se soltó */ } }
    if (dx > 0 && !c.dataset.dest) dx = Math.min(dx, 24);
    c.classList.add("moviendo"); c.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg)`; c.dataset.lado = dx > 60 ? "si" : dx < -60 ? "no" : "";
  });
  const soltar = () => {
    if (!c) return; const el = c, d = dx; c = null; el.classList.remove("moviendo");
    const x = Datos.bandeja().find(y => y.id === el.dataset.id), dest = d > 110 ? el.dataset.dest : d < -110 ? "skip" : "";
    if (!firme || !x || !dest || dest !== "skip" && !(num(x.monto) > 0)) { el.style.transform = ""; el.dataset.lado = ""; return; }
    el.style.transform = `translateX(${d > 0 ? 120 : -120}%)`; setTimeout(() => anotarCargo(x, dest, ENG.r2(num(x.monto))), 180);
  };
  document.addEventListener("pointerup", soltar); document.addEventListener("pointercancel", () => { dx = 0; soltar(); });
})();

// ---------- encabezado y navegación ----------
const TITULOS = { plan: "Plan", deudas: "Deudas", fondos: "Fondos", ajustes: "Más", avisos: "Avisos", dinero: "Dinero del mes", deben: "Me deben", clasificar: "Clasificar", notificaciones: "Notificaciones", movimientos: "Movimientos", gastos: "En qué se va", estados: "Estados de cuenta", meses: "Mes a mes" };
const MADRE = { avisos: "mes", dinero: "mes", deben: "mes", clasificar: "mes", notificaciones: "ajustes", deuda: "deudas", estados: "deudas", fondo: "fondos", sobre: "mes", movimientos: "mes", gastos: "mes", meses: "plan" };
// Lo que se está consultando en las páginas de detalle (js/detalles.js). Al volver se recupera como estaba
const foco = { deuda: "", tab: "resumen", modo: "plan", fondo: "", sobre: "", sobreMes: "", movTipo: "todo", movMes: "", movQ: "", movN: 40, gasMes: "" };
const tituloVista = () => { const o = view === "deuda" ? ENG.debtById(S, foco.deuda) : view === "fondo" ? ENG.fundById(S, foco.fondo) : view === "sobre" ? sobreDe(S.months[foco.sobreMes] ? foco.sobreMes : S.current, foco.sobre) : null; return o ? corto(o) : TITULOS[view] || "Mi plan"; };
let pila = [];
function irA(v, datos) {
  if (v === view && !datos) return;
  const dentro = !!MADRE[v] || v === "ajustes"; // "Más" se abre desde el encabezado y también tiene regreso
  entrar(dentro ? "der" : "sube");
  if (dentro) { pila.push({ v: view, y: window.scrollY, foco: Object.assign({}, foco) }); if (history.pushState) history.pushState({ n: pila.length }, ""); } else soltarPila();
  if (datos) Object.assign(foco, datos);
  if (v === "avisos" || v === "clasificar") viewMonth = S.current;
  if (dlg().open) dlg().close();
  view = v; render(); window.scrollTo(0, 0);
  if (dentro) { const h = document.querySelector("#hdr h1"); if (h) h.focus({ preventScroll: true }); }
}
// Cada página de adentro deja su marca en el historial: así sirven el gesto de regresar del iPhone y el botón atrás de Android
let conBoton = false, saltos = 0;
const marcada = () => pila.length > 0 && !!history.state && history.state.n === pila.length;
function soltarPila() { if (marcada()) { saltos++; history.go(-pila.length); } pila = []; }
function volver() { if (marcada()) { conBoton = true; history.back(); } else regresar(); }
window.addEventListener("popstate", e => {
  if (saltos) { saltos--; return; }
  const boton = conBoton; conBoton = false; if (!S) return;
  if (dlg().open) { dlg().close(); if (pila.length) history.pushState({ n: pila.length }, ""); return; } // primero se cierra la ventana
  if (pila.length) regresar(!boton && e.hasUAVisualTransition); // con el gesto, el iPhone ya hizo la animación
});
function regresar(sinMover) { if (!sinMover) entrar("izq"); const p = pila.pop(); if (p && p.foco) Object.assign(foco, p.foco); view = p ? p.v : MADRE[view] || "mes"; render(); window.scrollTo(0, p ? p.y : 0); }
function campana() { const n = avisosUrgentes(); return `<button class="ibtn" data-ir="avisos" aria-label="${n ? `Avisos: ${n} por atender` : "Avisos"}">${ms("notifications")}${n ? `<span class="cuenta" aria-hidden="true">${n > 9 ? "9+" : n}</span>` : ""}</button>`; }
// "Más": tu foto si ya la pusiste; si no, los tres puntos
function botonMas() { const f = fotoOk(S.perfil && S.perfil.foto); return `<button class="ibtn yo" data-ir="ajustes" aria-label="Más: consultas, perfil y ajustes">${f ? `<img src="${f}" alt="">` : ms("more_horiz")}</button>`; }
function pintarEncabezado() {
  const h = $("#hdr"); if (!h) return;
  if (!S) { h.className = "hdr"; h.innerHTML = "<h1>Mi plan</h1>"; return; }
  if (view === "mes") {
    const { start, end } = periodDates(viewMonth), m = S.months[viewMonth], q = m ? resumenSobres(m).queda : 0;
    h.className = "hdr con-mini";
    h.innerHTML = `<h1 class="oculto">Mes de ${ENG.longLabel(viewMonth)}</h1><button class="periodo" data-act="meses" aria-label="Del ${fechaTxt(start)} al ${fechaTxt(end)}. Cambiar de mes">${fechaTxt(start)} – ${fechaTxt(end)}${ms("expand_more")}</button>${m ? `<span class="mini num" aria-hidden="true"><small>${q < -0.004 ? "Te pasaste" : "Te queda"}</small>${fmt(Math.abs(q))}</span>` : ""}${campana()}${botonMas()}`;
    return;
  }
  const sub = !!MADRE[view] || (view === "ajustes" && pila.length > 0);
  h.className = "hdr" + (sub ? " atras" : "");
  h.innerHTML = `${sub ? `<button class="ibtn" data-act="volver" aria-label="Volver">${ms("arrow_back")}</button>` : ""}<h1 tabindex="-1">${esc(tituloVista())}</h1>${view === "ajustes" ? `<button class="ibtn" data-act="buscar" aria-label="Buscar pagos y gastos">${ms("search")}</button>` : sub ? "" : campana() + botonMas()}`;
}
// Al bajar, el encabezado muestra lo que te queda y una línea lo separa del contenido
window.addEventListener("scroll", () => { const t = document.querySelector(".top"); if (t) t.classList.toggle("pegado", window.scrollY > (view === "mes" ? 150 : 4)); }, { passive: true });
// Pantalla de notificaciones (js/notificaciones.js)
function vNotificaciones() { return typeof Notificaciones === "undefined" ? `<p class="empty">Las notificaciones no están disponibles.</p>` : `<div class="una">${Notificaciones.html()}</div>`; }
