/*
 * Mi plan — secciones: Plan, Deudas, Fondos y Más.
 * Se carga después de js/app.js y js/pantallas.js (usa sus utilidades, piezas y diálogos).
 * Cada pantalla abre con un dato principal; el detalle queda plegado o a un toque.
 */
const monthsBetween = (a, b) => { const [y1, m1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number); return (y2 - y1) * 12 + m2 - m1; };
const longK = k => Mayus(ENG.longLabel(k));
const pctTxt = v => (v * 100).toFixed(1) + "%";
const chev = (n = "expand_more") => `<span class="ms chev" aria-hidden="true">${n}</span>`;
const filaIr = (ico, t, s, atrib, tono = "") => `<button class="fila" ${atrib}>${icoC(ico, tono)}<div><span class="t">${t}</span>${s ? `<span class="s">${s}</span>` : ""}</div>${chev("chevron_right")}</button>`;
// Los bloques que arma app.js traen su propio título: se cambia por el de las pantallas nuevas
const sinBloque = html => String(html || "").replace(/<section class="block[^"]*"><h2>([^<]*)<\/h2>/, (_, t) => sec(t)).replace(/<\/section>\s*$/, "");
const enMeses = n => n <= 0 ? "este mes" : `en ${plural(n, "mes", "meses")}`;

function debtLine(d) {
  if (d.kind === "card") return `${pctTxt(d.rate)} de interés`;
  if (d.kind === "installment") return `${fmt(d.cuota)} al mes · quedan ${Math.round(d.balance / (d.cuota || 1))}`;
  if (d.kind === "loan") return `Cuota ${fmt(d.cuota)}${d.rate ? ` · ${pctTxt(d.rate)}` : " · sin interés"}`;
  return d.rate ? `${pctTxt(d.rate)} de interés` : "Sin interés";
}

// ---------- Deudas ----------
let orderMode = false;
const enCero = d => d.closed || d.balance <= 0.5;
const pagadoPct = d => Math.min(100, Math.max(0, (1 - d.balance / Math.max(d.initial || d.balance || 1, 1)) * 100));
// A dónde va lo que sobra: la primera de tu orden que no esté en cero (deuda) o completa (fondo)
function primeraDelOrden() {
  return S.order.findIndex(id => { if (id.startsWith("fund:")) { const f = ENG.fundById(S, id.slice(5)); return !!(f && ENG.recibeSobra(f, S.current) && !(f.target && f.balance >= f.target - 0.01)); } const d = ENG.debtById(S, id); return !!(d && !d.closed && d.balance > 0.5 && d.start <= S.current); });
}
// Cuándo recibe un fondo lo que sobra, y en qué meses lo entrega para un pago grande a deudas
function sobraTxt(f) {
  const nom = n => ENG.longLabel("2030-" + String(n).padStart(2, "0")).split(" ")[0].toLowerCase(), antes = f.sobraDesde && S.current < f.sobraDesde;
  const desde = antes ? `Desde ${ENG.longLabel(f.sobraDesde).toLowerCase()}` : "";
  if (Array.isArray(f.soltar)) return `${desde ? desde + " guarda" : "Guarda"} lo que sobra y lo paga a tus deudas en ${f.soltar.map(nom).join(" y ")}`;
  return f.sobraHasta ? (S.current > f.sobraHasta ? "Ya no recibe lo que sobra" : `Recibe lo que sobre hasta ${ENG.longLabel(f.sobraHasta).toLowerCase()}`) : desde ? desde + " recibe lo que sobre" : "Recibe lo que sobre, según tu orden";
}
function filaDeuda(d, p, ahora) {
  const hito = enCeroEn(d, p), fut = d.start > S.current;
  const cuando = fut ? primeraCuota(d) : hito && hito.k === S.current ? "Queda en cero este mes" : hito ? `En cero en ${ENG.longLabel(hito.k)}` : d.kind === "installment" ? `Quedan ${plural(Math.round(d.balance / (d.cuota || 1)), "cuota", "cuotas")}` : "";
  const s = [ahora ? "Aquí va lo que te sobra" : "", cuando, ahora ? "" : debtLine(d)].filter(Boolean).join(" · ");
  return `<button class="sobre" data-act="debt" data-id="${esc(d.id)}">${icoPago(debtIcon(d), d.payWith, ahora ? "dinero" : "")}<span class="t">${esc(d.name.replace(/^Tarjeta /, ""))}</span><span class="m num">${fmt(d.balance)}</span>${barra(pagadoPct(d), "ok")}<span class="s col">${esc(s)}</span></button>`;
}
function ordenHTML(p, primera) {
  const filas = S.order.map((id, i) => {
    const esF = id.startsWith("fund:"), o = esF ? ENG.fundById(S, id.slice(5)) : ENG.debtById(S, id); if (!o) return "";
    const listo = esF ? (o.target && o.balance >= o.target - 0.01) : enCero(o);
    const s = esF ? (listo ? "Fondo completo" : o.soltar || o.sobraHasta ? sobraTxt(o) : `Fondo · meta ${fmt0(o.target)}`) : o.closed ? "Cerrada" : listo ? "En cero" : o.start > S.current ? primeraCuota(o) : i === primera ? "Aquí va lo que sobra ahora" : debtLine(o);
    return `<div class="ordfila ${listo ? "lista" : ""}"><span class="rank num" aria-hidden="true">${i + 1}</span><div><span class="t">${esc(o.name)}</span><span class="s">${esc(s)}</span></div><span class="der"><button class="ibtn" data-act="up" data-i="${i}" aria-label="Subir ${esc(o.name)}" ${i === 0 ? "disabled" : ""}>${ICON.up}</button><button class="ibtn" data-act="down" data-i="${i}" aria-label="Bajar ${esc(o.name)}" ${i === S.order.length - 1 ? "disabled" : ""}>${ICON.down}</button></span></div>`;
  }).join("");
  return sec("Orden de pago", `<button class="enlace" data-act="order-mode">${ms("check")}Listo</button>`) + `<p class="pie-nota arriba">Lo que sobra cada mes se va a la primera de la lista que no esté en cero.</p><div class="grupo">${filas}</div>`;
}
// A quién le debés: las cuatro deudas más grandes y todo lo demás junto
function tortaDeudas(mias) {
  const grandes = mias.filter(d => d.balance > 0.5 && d.kind !== "installment" && d.kind !== "card").sort((a, b) => b.balance - a.balance).slice(0, 4), total = mias.reduce((a, d) => a + d.balance, 0), resto = ENG.r2(total - grandes.reduce((a, d) => a + d.balance, 0));
  if (grandes.length < 2) return "";
  return sec("A quién le debés") + `<div class="grupo">${torta({ partes: grandes.map((d, i) => ({ nombre: nomCorto(d), v: d.balance, c: i + 1 })).concat({ nombre: "Todo lo demás", v: resto, c: 5 }), centro: ["Debés", fmt0(total)], dice: "A quién le debés." })}</div>`;
}
function vDeudas() {
  const p = getProj(), k = S.current;
  const mias = S.debts.filter(d => !d.closed && (d.since || d.start) <= k);
  const total = mias.reduce((a, d) => a + d.balance, 0), inicial = mias.reduce((a, d) => a + Math.max(d.initial || 0, d.balance), 0);
  const pagado = inicial ? Math.max(0, Math.min(100, (1 - total / inicial) * 100)) : 0;
  const grandes = S.debts.filter(d => d.kind !== "installment"), liquidadas = grandes.filter(d => d.closed || (d.balance <= 0.5 && (d.initial || 0) > 0.5));
  const faltan = p.debtFree ? monthsBetween(k, p.debtFree) : null;
  const hero = `<div class="hero"><p class="lbl">Te falta pagar</p><p class="cifra num">${money(total)}</p>
    <p class="sub">${total <= 0.5 ? "No debés nada." : p.debtFree ? `Quedás en cero en <b class="resalte">${ENG.longLabel(p.debtFree)}</b> · en ${durTxt(faltan)}` : "Con estos números las deudas no terminan. Revisá tus cuotas."}</p>
    <div class="avance">${barra(pagado, "ok")}<span>Ya pagaste el ${Math.round(pagado)}%${liquidadas.length ? ` · terminaste ${plural(liquidadas.length, "deuda", "deudas")}` : ""}</span></div></div>`;
  const quien = tortaDeudas(mias);
  const primera = primeraDelOrden(), idPrimera = primera >= 0 ? S.order[primera] : "";
  let sig = "";
  if (orderMode) sig = ordenHTML(p, primera);
  else if (idPrimera) {
    const esF = idPrimera.startsWith("fund:"), o = esF ? ENG.fundById(S, idPrimera.slice(5)) : ENG.debtById(S, idPrimera);
    const fila = esF ? `<button class="sobre" data-act="fund" data-id="${esc(o.id)}">${icoC(iconOf(o) || "savings", "dinero")}<span class="t">${esc(o.name)}</span><span class="m num">${fmt(o.balance)}${o.target ? `<small class="de">de ${fmt0(o.target)}</small>` : ""}</span>${o.target ? barra(o.balance / Math.max(o.target, 1) * 100) : ""}<span class="s col">Fondo · aquí va lo que sobra cada mes</span></button>` : filaDeuda(o, p, true);
    sig = sec("La que va primero", `<button class="enlace" data-act="order-mode">Cambiar el orden</button>`) + `<div class="grupo">${fila}</div>`;
  }
  const pos = d => { const i = S.order.indexOf(d.id); return i < 0 ? 999 : i; }, porOrden = (a, b) => pos(a) - pos(b) || b.balance - a.balance;
  const abiertas = grandes.filter(d => !enCero(d) && d.id !== idPrimera).sort(porOrden);
  const tarjetas = abiertas.filter(d => d.kind === "card"), prestamos = abiertas.filter(d => d.kind !== "card");
  const cuotas = S.debts.filter(d => d.kind === "installment" && d.balance > 0.005), ceros = S.debts.filter(d => d.kind === "installment" ? d.balance <= 0.005 : enCero(d));
  const suma = xs => xs.reduce((a, d) => a + d.balance, 0);
  const grupo = (t, xs) => xs.length ? sec(t, `<span class="nota num">${fmt(suma(xs))}</span>`) + `<div class="grupo">${xs.map(d => filaDeuda(d, p)).join("")}</div>` : "";
  const filaCuota = d => `<div class="row"><button class="main" data-act="debt" data-id="${esc(d.id)}"><span class="t">${esc(d.name)}</span><span class="m">${esc(debtLine(d))}</span></button><div class="amt num">${fmt(d.balance)}</div></div>`;
  const filaCero = d => `<div class="row"><button class="main" data-act="debt" data-id="${esc(d.id)}"><span class="t">${esc(d.name)}</span><span class="m">${d.closed ? "Cerrada" : "En cero"}</span></button><div class="amt">${ms("check_circle", "t-ok")}</div></div>`;
  const plegados = [
    cuotas.length ? plegable("deu:cuotas", `<div class="fila">${icoC("shopping_bag")}<div><span class="t">Cuotas sin interés</span><span class="s">${plural(cuotas.length, "compra", "compras")} a plazos</span></div><span class="der"><span class="m num">${fmt(suma(cuotas))}</span>${chev()}</span></div>`, `<div class="dentro">${cuotas.map(filaCuota).join("")}</div>`) : "",
    ceros.length ? plegable("deu:ceros", `<div class="fila">${icoC("check_circle", "ok")}<div><span class="t">En cero y cerradas</span><span class="s">${plural(ceros.length, "deuda que ya no pesa", "deudas que ya no pesan")}</span></div>${chev()}</div>`, `<div class="dentro">${ceros.map(filaCero).join("")}</div>`) : ""].join("");
  const mas = sec("Más") + `<div class="grupo">${filaIr("description", "Estados de cuenta", "Los que mandan los bancos, con su PDF", 'data-ir="estados"')}${filaIr("add", "Agregar una deuda", "", 'data-act="add-debt"')}${orderMode ? "" : filaIr("swap_vert", "Cambiar el orden de pago", "A cuál se va primero lo que sobra", 'data-act="order-mode"')}</div>
    <p class="pie-nota">Tocá una deuda para ver sus pagos o corregir un dato. Lo que cambiés aplica desde el próximo mes.</p>`;
  return `<div class="cols"><div>${hero}${quien}${sig}${grupo("Tarjetas", tarjetas)}</div><div>${grupo("Préstamos", prestamos)}${plegados ? `<div class="sec"></div><div class="grupo">${plegados}</div>` : ""}${mas}</div></div>`;
}

// ---------- Fondos ----------
function aporteTxt(f, esteMes) {
  if (esteMes) return `${fmt(esteMes)} este mes`;
  if (Array.isArray(f.soltar)) return `Guarda lo que sobra${f.sobraDesde && S.current < f.sobraDesde ? ` desde ${ENG.longLabel(f.sobraDesde).toLowerCase()}` : ""}`;
  if (S.order.includes("fund:" + f.id)) return sobraTxt(f);
  const ahora = ENG.sched(f.schedule, S.current), sig = (f.schedule || []).find(e => e.from > S.current && e.amount > 0);
  return ahora > 0 ? `${fmt0(ahora)} al mes` : sig ? `${fmt0(sig.amount)} al mes desde ${ENG.longLabel(sig.from).toLowerCase()}` : f.target && f.balance >= f.target - 0.01 ? "Meta cumplida" : "Sin aporte fijo";
}
function fondoHTML(f, x, esteMes) {
  const ico = `<span class="ico" aria-hidden="true">${icoHtml(f) || ms("savings")}</span>`, aporte = aporteTxt(f, esteMes);
  const boton = (cls, dentro) => `<button class="${cls}" data-act="ver-fondo" data-id="${esc(f.id)}">${dentro}</button>`;
  if (!(f.target > 0)) return boton("fila", `${ico}<div><span class="t">${esc(corto(f))}</span><span class="s">${esc(aporte)}</span></div><span class="der"><span class="m num">${fmt(f.balance)}</span>${chev("chevron_right")}</span>`);
  // Con meta: el anillo alrededor del ícono se llena con lo que llevás
  const e = x ? textoMeta(x) : { tono: "", t: "", s: "" }, pct = Math.min(100, f.balance / f.target * 100), completa = !!x && x.estado === "completa";
  const listo = !e.t && x && x.completaEn ? `Completo en ${ENG.longLabel(x.completaEn)}` : "", linea = e.t ? e.s : listo || aporte;
  return boton("fila", `${anillo(pct, icoHtml(f) || ms("savings"), completa ? "ok" : "")}<div><span class="t">${esc(corto(f))}</span><span class="s">${e.t ? `<span class="chip ${e.tono}">${esc(e.t)}</span> ` : ""}${esc(linea)}</span></div><span class="der"><span class="m num">${fmt(f.balance)}<small>de ${fmt0(f.target)}</small></span>${chev("chevron_right")}</span>`);
}
// En qué se reparte lo que apartás este mes: los cuatro aportes más grandes y el resto junto
function tortaFondos(esteMes, aparta) {
  const xs = S.funds.map(f => ({ nombre: corto(f), v: esteMes(f) })).filter(x => x.v > 0.004).sort((a, b) => b.v - a.v); if (xs.length < 3) return "";
  const top = xs.slice(0, xs.length === 5 ? 5 : 4).map((x, i) => Object.assign(x, { c: i + 1 })), resto = ENG.r2(aparta - top.reduce((a, x) => a + x.v, 0));
  return sec("Lo que apartás este mes") + `<div class="grupo">${torta({ partes: resto > 0.004 ? top.concat({ nombre: "Otros fondos", v: resto, c: 5 }) : top, centro: ["Apartás", fmt0(aparta)], dice: "Cómo se reparte lo que apartás este mes." })}</div>`;
}
function vFondos() {
  const cur = S.months[S.current], porId = new Map(metas().map(x => [x.id, x]));
  const esteMes = f => cur ? cur.items.filter(i => i.fundId === f.id && i.source !== "income").reduce((a, i) => a + (i.paid ? i.paidAmount : i.amount), 0) : 0;
  const total = S.funds.reduce((a, f) => a + Math.max(0, f.balance), 0), aparta = S.funds.reduce((a, f) => a + esteMes(f), 0);
  const reparto = tortaFondos(esteMes, aparta);
  const conMeta = S.funds.filter(f => f.target > 0), sinMeta = S.funds.filter(f => !(f.target > 0));
  const hero = `<div class="hero"><p class="lbl">Tenés ahorrado</p><p class="cifra num">${money(total)}</p><p class="sub">${S.funds.length ? `En ${plural(S.funds.length, "fondo", "fondos")}${aparta > 0.004 ? ` · este mes apartás <b class="resalte">${fmt(aparta)}</b>` : ""}` : "Todavía no tenés fondos."}</p></div>`;
  const g = (t, xs) => xs.length ? sec(t, `<span class="nota num">${fmt(xs.reduce((a, f) => a + f.balance, 0))}</span>`) + `<div class="grupo">${xs.map(f => fondoHTML(f, porId.get(f.id), esteMes(f))).join("")}</div>` : "";
  const mas = `<div class="sec"></div><div class="grupo">${filaIr("add", "Nuevo fondo", "", 'data-act="add-fund"')}</div>
    <p class="pie-nota">Cuando marcás el ahorro del mes como hecho, el fondo sube. Tocá uno para ver cómo crece o usar su dinero.</p>`;
  return `<div class="cols"><div>${hero}${reparto}${g("Con meta", conMeta)}</div><div>${g("Sin meta fija", sinMeta)}${mas}</div></div>`;
}

// ---------- Plan ----------
const nomCorto = d => Mayus(d.name.replace(/^(Tarjeta|Préstamo( de)?) /, "").replace(/ \(.*\)$/, ""));
// Cuánto vas a deber al terminar cada año: pocas columnas, para ver de un vistazo cómo baja
function columnasAnio(p) {
  const hoy = ENG.deudaTotal(S), a0 = +S.current.slice(0, 4), xs = [{ t: "Hoy", titulo: "Hoy", v: hoy, tono: "hoy" }]; let antes = hoy;
  for (let a = a0 + 1; a <= a0 + 9; a++) {
    const rs = p.rows.filter(r => r.k.slice(0, 4) === String(a)); if (!rs.length) break;
    const v = rs.at(-1).debt; xs.push({ t: String(a), titulo: `Al terminar ${a}`, v, lee: antes > v ? `Bajás ${fmt0(antes - v)} ese año` : "", tono: v <= 0.5 ? "fin" : "" }); antes = v; if (v <= 0.5) break;
  }
  return xs.length < 2 ? "" : columnas({ id: "anios", barras: xs, dice: `Cuánto vas a deber al terminar cada año. ${xs.map(x => `${x.titulo}: ${fmt0(x.v)}`).join(". ")}.` });
}
// Los pagos grandes a capital: cuándo toca ir al banco, cuánto y a qué deuda
function pagosGrandes(p) {
  const f = S.funds.find(x => Array.isArray(x.soltar)); if (!f) return "";
  const xs = p.rows.slice(1).filter(r => r.extra > 50 && ENG.tocaSoltar(f, r.k)).map(r => {
    const a = Object.entries(r.pay).map(([id, v]) => [ENG.debtById(S, id), v]).filter(([d, v]) => d && v - (d.portion ?? d.cuota ?? 0) > 50).map(([d]) => nomCorto(d));
    return { t: mesCorto(r.k).replace(/ 20(\d\d)$/, " $1"), titulo: longK(r.k), v: r.extra, lee: a.length ? `A ${a.join(" y ")}` : "" };
  });
  return xs.length ? sec("Tus pagos grandes", `<span class="nota">Se hacen en el banco</span>`) + columnas({ id: "grandes", barras: xs, pie: "Tocá una columna para ver a qué deuda va", dice: `Pagos grandes a tus deudas. ${xs.map(x => `${x.titulo}: ${fmt0(x.v)}. ${x.lee}`).join(". ")}.` }) : "";
}
function chart(p) {
  const rows = p.rows, base = S.baseline || [];
  const real = Object.keys(S.months).sort().filter(k => S.months[k].debtEnd != null && k !== S.current).map(k => [k, S.months[k].debtEnd]), ruta = real.concat(rows.map(r => [r.k, r.debt])); if (!ruta.length) return "";
  const dice = `Tu deuda mes a mes. Hoy debés ${fmt0(ENG.deudaTotal(S))}; lo más alto es ${fmt0(Math.max(...ruta.map(x => x[1])))}${p.debtFree ? ` y llega a cero en ${ENG.longLabel(p.debtFree)}` : ""}.${base.length ? " La línea punteada es tu primer plan." : ""}`;
  return lineas({ id: "plan", principal: ruta, nombre: "Tu ruta", otra: base, nombreOtra: "Tu primer plan", reales: real, saltos: true, fin: p.debtFree, nombreFin: "Sin deudas", dice });
}
function vPlan() {
  const p = getProj(), k = S.current, faltan = p.debtFree ? monthsBetween(k, p.debtFree) : null;
  const base = S.baseline ? new Map(S.baseline) : null, bNow = base ? base.get(k) : null, diff = bNow != null && p.rows[0] ? ENG.r2(p.rows[0].debt - bNow) : null;
  const vs = diff == null ? "" : Math.abs(diff) < 20 ? `<span class="chip ok">${ms("check")}Vas igual que tu primer plan</span>` : diff < 0 ? `<span class="chip ok">${ms("trending_down")}Debés <span class="num">${fmt0(-diff)}</span> menos que en tu primer plan</span>` : `<span class="chip">${ms("info")}Debés <span class="num">${fmt0(diff)}</span> más que en tu primer plan</span>`;
  const hero = `<div class="hero"><p class="lbl">${p.debtFree ? "Quedás sin deudas en" : "Con el plan actual"}</p><p class="cifra texto">${p.debtFree ? longK(p.debtFree) : "Más de 10 años"}</p>
    <p class="sub">${p.debtFree ? `Faltan <b class="resalte">${durTxt(faltan)}</b> · de aquí a allá, <span class="num">${fmt0(p.interest)}</span> son intereses` : "Con estos números las deudas no terminan. Revisá tus cuotas."}</p></div>`;
  // Lo que viene: cada deuda que llega a cero y cada fondo que se completa
  const hitos = p.milestones.map(m => `<div class="fila">${icoC(m.type === "fund" ? "savings" : "flag", m.type === "fund" ? "brand" : "ok")}<div><span class="t">${esc(m.t)}</span><span class="s">${m.type === "fund" ? "Fondo completo" : "En cero"} · ${enMeses(monthsBetween(k, m.k))}</span></div><span class="m cuando">${mesCorto(m.k)}</span></div>`);
  if (p.debtFree) hitos.push(`<div class="fila">${icoC("celebration", "dinero")}<div><span class="t">Sin ninguna deuda</span><span class="s">Libre · ${enMeses(faltan)}</span></div><span class="m cuando">${mesCorto(p.debtFree)}</span></div>`);
  const N = 3, viene = sec("Lo que viene") + `<div class="grupo">${hitos.length ? hitos.slice(0, hitos.length <= N + 1 ? N + 1 : N).join("") + (hitos.length > N + 1 ? moreBtn("Lo que viene", `<div class="grupo">${hitos.join("")}</div>`, hitos.length - N, "Cada deuda y cada fondo, en orden") : "") : `<p class="empty">Todo al día.</p>`}</div>`;
  const sim = plegable("plan:sim", `<div class="fila">${icoC("tune", "brand")}<div><span class="t">¿Y si pago más?</span><span class="s">Probá cuánto antes terminarías</span></div>${chev()}</div>`, `<div class="dentro sim">
     <label for="simM">Pago extra cada mes</label>
     <div class="simrow"><input id="simM" type="range" min="0" max="800" step="25" value="0" aria-describedby="simOut"><b id="simMv" class="num">$0</b></div>
     <label for="simO">Un ingreso extra el próximo mes</label>
     <input id="simO" class="campo" type="number" inputmode="decimal" placeholder="Bono, aguinaldo, una venta…">
     <div id="simOut" class="simout" aria-live="polite">Mové el control para ver cuánto antes terminarías.</div></div>`);
  const cmp = planVsBase(p).replace(/<section class="block[^"]*"><h2>[^<]*<\/h2>/, "").replace(/<\/section>\s*$/, "");
  const comparar = cmp ? plegable("plan:cmp", `<div class="fila">${icoC("compare_arrows")}<div><span class="t">Tu plan o pagar solo las cuotas</span><span class="s">Cuánto te ahorrás de intereses</span></div>${chev()}</div>`, `<div class="dentro cmp">${cmp}</div>`) : "";
  const linea = plegable("plan:linea", `<div class="fila">${icoC("show_chart")}<div><span class="t">Ver la línea completa</span><span class="s">Cada mes, comparado con tu primer plan</span></div>${chev()}</div>`, `<div class="dentro linea">${vs ? `<p class="chips">${vs}</p>` : ""}${chart(p)}</div>`);
  const tabla = filaIr("table_rows", "Mes a mes", "Cuánto vas a deber y a quién le pagás", 'data-ir="meses"');
  return `<div class="cols"><div>${hero}${sec("Lo que vas a deber")}${columnasAnio(p)}${pagosGrandes(p)}</div><div>${viene}${sec("Ver más y probar")}<div class="grupo">${tabla}${linea}${sim}${comparar}</div>
    <p class="pie-nota">Se calcula con lo que debés hoy y suponiendo que pagás este mes como está planeado.</p></div></div>`;
}

let simT = null;
function wireSim() {
  const m = $("#simM"), o = $("#simO"), out = $("#simOut"); if (!m) return;
  const run = () => {
    const em = +m.value, eo = num(o.value); $("#simMv").textContent = fmt0(em);
    if (!em && !eo) { out.textContent = "Mové el control para ver cuánto antes terminarías."; out.classList.remove("on"); return; }
    const base = getProj(), s = ENG.project(S, { extraMonthly: em, extraOnce: eo });
    if (!s.debtFree || !base.debtFree) { out.textContent = "Con esto no alcanza a cambiar la fecha."; return; }
    const diff = monthsBetween(s.debtFree, base.debtFree), save = base.interest - s.interest;
    out.innerHTML = diff > 0 ? `<b class="num">${diff} ${diff === 1 ? "mes" : "meses"} antes</b><span>Terminarías en ${ENG.longLabel(s.debtFree)} y te ahorrás unos ${fmt0(save)} de intereses.</span>` : `<b class="num">Mismo mes</b><span>Salís en ${ENG.longLabel(s.debtFree)}, pero te ahorrás unos ${fmt0(save)} de intereses.</span>`; out.classList.add("on");
  };
  const deb = () => { clearTimeout(simT); simT = setTimeout(run, 120); };
  m.addEventListener("input", deb); o.addEventListener("input", deb);
}
// ---------- perfil ----------
const fotoOk = f => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f || "") ? f : "";
const inicialPerfil = () => esc(String((S && S.perfil && S.perfil.nombre) || "Tú").slice(0, 1).toUpperCase());
function perfilHTML() {
  const p = S.perfil || {}, f = fotoOk(p.foto);
  return `<div class="grupo perfil2"><div class="fila"><span class="pfoto">${f ? `<img src="${f}" alt="Tu foto">` : `<span>${inicialPerfil()}</span>`}</span><div><span class="t">${esc(p.nombre || "Tu perfil")}</span><span class="s">Tu foto se guarda solo en tu Sheet privado</span></div></div>
    <div class="acciones"><label class="btn chico suave">${ms("photo_camera")}Cambiar foto<input type="file" id="f_foto" accept="image/*" hidden></label>${f ? '<button class="btn chico ghost" data-act="foto-quitar">Quitar</button>' : ""}</div></div>`;
}
async function fotoChica(file) {
  const bmp = await createImageBitmap(file), lado = Math.min(bmp.width, bmp.height), c = document.createElement("canvas");
  c.width = c.height = 192;
  c.getContext("2d").drawImage(bmp, (bmp.width - lado) / 2, Math.max(0, (bmp.height - lado) / 3), lado, lado, 0, 0, 192, 192);
  return c.toDataURL("image/jpeg", 0.82);
}
document.addEventListener("change", async e => {
  if (!e.target || e.target.id !== "f_foto" || !e.target.files || !e.target.files[0]) return;
  try { const foto = await fotoChica(e.target.files[0]); will("Cambiaste tu foto"); S.perfil = Object.assign({}, S.perfil || {}, { foto }); changed(); render(); toast("Foto actualizada", true); }
  catch (err) { toast("No se pudo usar esa imagen"); }
});

// ---------- Más ----------
function vAjustes() {
  const k = S.current, discreto = document.documentElement.classList.contains("discreet"), tema = getTheme();
  const fila = (act, id, ico, t, s, monto) => `<div class="row"><button class="main" data-act="${act}"${id ? ` data-id="${esc(id)}"` : ""}><span class="t">${ico}${t}</span><span class="m">${s}</span></button><div class="amt num">${monto}</div></div>`;
  const pliegue = (id, ico, t, s, der, dentro) => plegable("mas:" + id, `<div class="fila">${icoC(ico)}<div><span class="t">${t}</span><span class="s">${s}</span></div><span class="der">${der ? `<span class="m num">${der}</span>` : ""}${chev()}</span></div>`, `<div class="dentro">${dentro}</div>`);
  const agregar = (act, t) => `<div class="hecho"><button class="btn chico suave" data-act="${act}">${ms("add")}${t}</button></div>`;
  const accesos = `<div class="sec"></div><div class="grupo">
    ${filaIr("notifications", "Notificaciones", "Qué avisos llegan y a qué hora", 'data-ir="notificaciones"')}
    ${filaIr("handshake", "Me deben", esc(debenTotal().nombres || "Anotá quién te debe"), 'data-ir="deben"')}
    <label class="fila">${icoC("visibility_off")}<div><span class="t">Modo discreto</span><span class="s">Tapa los montos si hay alguien cerca</span></div><input type="checkbox" switch class="inter" data-act="discreet" ${discreto ? "checked" : ""}></label>
    <div class="fila">${icoC("contrast")}<div><span class="t">Tema</span><span class="s">Claro, oscuro o el de tu teléfono</span></div><select class="themesel" data-act="theme" aria-label="Tema">${THEMES.map(t => `<option value="${t}" ${t === tema ? "selected" : ""}>${THEME_TXT[t]}</option>`).join("")}</select></div></div>`;
  const cambio = s => { const e = (s || []).find(x => x.from > k); return e ? `desde ${mesCorto(e.from).toLowerCase()}: ${e.amount > 0 ? fmt(e.amount) : "ya no"}` : ""; };
  const ingresos = fila("salary", "", gIco("payments"), esc(S.salaryName || "Salario de cada mes"), esc(Mayus(cambio(S.income)) || "Tocá para cambiarlo desde este mes"), fmt(ENG.sched(S.income, k))) + (S.incomeExtra || []).map(x => fila("incx", x.id, gIco(x.icon || (x.id === "iva" ? "receipt" : "work")), esc(x.name), esc([x.note, cambio(x.schedule)].filter(Boolean).join(" · ")), fmt(ENG.sched(x.schedule, k)))).join("");
  const totalIng = ENG.sched(S.income, k) + (S.incomeExtra || []).reduce((a, x) => a + ENG.sched(x.schedule, k), 0);
  const fijos = S.recurring.map(r => { const a = ENG.sched(r.schedule, k); return fila("rec", r.id, gIco(recIcon(r)), esc(r.name) + (a ? "" : '<span class="tag">Sin monto este mes</span>'), esc([r.cat, payLabel(r.payWith), cambio(r.schedule)].filter(Boolean).join(" · ")), fmt(a)); }).join("");
  const totalFijos = S.recurring.reduce((a, r) => a + ENG.sched(r.schedule, k), 0);
  const fs = (S.fechas || []).slice().sort((x, y) => x.m * 40 + x.d - (y.m * 40 + y.d));
  const fechas = fs.map(f => fila("fecha", f.id, gIco("cake"), esc(f.name), `${nro(f.d)} de ${MONTHS_LONG[f.m - 1]}`, f.amount ? fmt0(f.amount) : "—")).join("");
  const plan = sec("Tu plan", `<span class="nota">Desde ${mesCorto(k).toLowerCase()}</span>`) + `<div class="grupo">
    ${pliegue("ing", "payments", "Salario e ingresos", plural(1 + (S.incomeExtra || []).length, "ingreso fijo", "ingresos fijos"), fmt(totalIng), ingresos)}
    ${pliegue("fijos", "event_repeat", "Gastos fijos", `${plural(S.recurring.length, "gasto", "gastos")} que se agregan solos`, fmt(totalFijos), fijos + agregar("add-rec", "Agregar gasto fijo"))}
    ${pliegue("fechas", "cake", "Fechas especiales", `${plural(fs.length, "fecha", "fechas")} · salen de tus gustos`, "", fechas + agregar("add-fecha", "Agregar fecha"))}</div>`;
  const consultas = sec("Consultas") + `<div class="grupo">${filaIr("receipt_long", "Movimientos", "Todo lo que gastaste, pagaste y recibiste", 'data-ir="movimientos"')}${filaIr("donut_small", "En qué se va el dinero", "Compará un mes con otro", 'data-ir="gastos"')}${filaIr("table_rows", "Mes a mes", "Tu deuda, mes por mes", 'data-ir="meses"')}${filaIr("description", "Estados de cuenta", "Con su PDF", 'data-ir="estados"')}${filaIr("search", "Buscar en todo el plan", "También lo que falta pagar", 'data-act="buscar"')}</div>`;
  const log = (S.log || []).slice().reverse();
  const historial = sec("Historial") + `<div class="grupo">${undoStack.length ? filaIr("undo", "Deshacer lo último", esc(undoStack.at(-1).label), 'data-act="undo"', "brand") : ""}
    ${pliegue("log", "history", "Historial de cambios", log.length ? `Lo último: ${esc(log[0].t)}` : "Aquí aparecerá cada cambio que hagás", "", log.length ? `<div class="u-scroll">${log.map(l => `<div class="row"><div class="main"><span class="t">${esc(l.t)}</span><span class="m">${new Date(l.at).toLocaleString("es-SV", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></div></div>`).join("")}</div>` : `<p class="empty">Todavía no hay cambios.</p>`)}</div>`;
  const est = Datos.estado();
  const datos = sec("Datos") + `<div class="grupo"><div class="fila">${icoC(est.icono)}<div><span class="t">${esc(est.titulo)}</span><span class="s">${esc(est.detalle)}</span></div></div>
    ${filaIr("sync", "Sincronizar ahora", "", 'data-act="sync-now"')}
    ${filaIr("notifications_active", "Actualizar recordatorios", "", 'data-act="recordatorios"')}
    ${filaIr("download", "Descargar Excel", "", 'data-act="xlsx"')}
    ${filaIr("content_copy", "Copiar respaldo", "", 'data-act="export"')}
    <button class="fila peligro" data-act="desconectar">${icoC("logout", "danger")}<div><span class="t">Desconectar este teléfono</span><span class="s">Borra la copia de este teléfono; tus datos siguen en tu Sheet</span></div>${chev("chevron_right")}</button></div>`;
  return `<div class="cols"><div>${perfilHTML()}${consultas}${accesos}${plan}</div><div>${sinBloque(seguridadHTML())}${sinBloque(instalarHTML())}${historial}${datos}
    <p class="pie-nota version-app">Versión de la app: ${VERSION_APP}</p></div></div>`;
}
