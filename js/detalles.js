/*
 * Mi plan — páginas de detalle: una deuda, un fondo, un sobre, movimientos,
 * en qué se va el dinero, estados de cuenta y mes a mes.
 * Se carga después de js/secciones.js. Las pantallas principales van cortas;
 * aquí se consulta todo lo demás, sin tener que preguntarlo en otro lado.
 */
// Una explicación larga no estorba: queda guardada y se abre si querés leerla
const notaPlegada = (id, t) => t ? plegable("nota:" + id, `<div class="fila">${icoC("info")}<div><span class="t">Por qué está así</span></div>${chev()}</div>`, `<div class="dentro"><p class="explica">${esc(t)}</p></div>`) : "";
const dr = (l, v) => v == null || v === "" || v === false ? "" : `<div class="dr"><span>${l}</span><b>${v}</b></div>`;
const lista = html => html ? `<div class="grupo">${html}</div>` : "";
const pestanas = (xs, act, sel, nombre) => `<div class="pest" role="group" aria-label="${nombre}">${xs.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === sel}">${t}</button>`).join("")}</div>`;
const noEsta = que => `<div class="una"><div class="vacio">${ms("search_off")}${que} ya no está en tu plan.</div></div>`;
const anio2 = k => k.slice(0, 4);
const selMes = (id, ks, v, todos) => `<select class="campo selmes" id="${id}" aria-label="Mes">${todos ? `<option value="">Todos los meses</option>` : ""}${ks.map(k => `<option value="${k}" ${k === v ? "selected" : ""}>${longK(k)}</option>`).join("")}</select>`;

// ---------- tabla mes a mes (deudas y fondos) ----------
// filas: { k, cuando, pay, int, chg, bal, now }. Doce a la vista; lo demás, año por año
function tablaMeses(id, filas, cab) {
  const cero = cab[3] || "En cero";
  const tabla = xs => `<table class="sched"><thead><tr><th>${cab[0]}</th><th>${cab[1]}</th><th>${cab[2]}</th></tr></thead><tbody>${xs.map(r => `<tr class="${r.now ? "now" : ""}${r.fin ? " zero" : ""}"><td>${r.cuando || mesCorto(r.k)}${r.now ? " <em>este mes</em>" : ""}${r.chg > 0.005 ? `<em class="chg">+${fmt(r.chg)} de cargos</em>` : ""}</td><td class="num">${fmt(r.pay)}${r.int > 0.005 ? `<em>${fmt(r.int)} de interés</em>` : ""}</td><td class="num">${r.fin ? cero : fmt(r.bal)}</td></tr>`).join("")}</tbody></table>`;
  if (filas.length <= 14) return `<div class="grupo">${tabla(filas)}</div>`;
  const luego = new Map(); for (const r of filas.slice(12)) (luego.get(anio2(r.k)) || luego.set(anio2(r.k), []).get(anio2(r.k))).push(r);
  return `<div class="grupo">${tabla(filas.slice(0, 12))}</div>${sec("Después")}<div class="grupo">${[...luego].map(([a, xs]) => {
    const paga = xs.reduce((s, r) => s + r.pay, 0), int = xs.reduce((s, r) => s + (r.int || 0), 0), u = xs.at(-1);
    return plegable(`tm:${id}:${a}`, `<div class="fila sin-ico"><div><span class="t">${a}</span><span class="s">${cab[1]} ${fmt(paga)}${int > 0.5 ? ` · ${fmt(int)} de interés` : ""}</span></div><span class="der"><span class="m num">${u.fin ? cero : fmt(u.bal)}<small>${plural(xs.length, "mes", "meses")}</small></span>${chev()}</span></div>`, `<div class="dentro">${tabla(xs)}</div>`);
  }).join("")}</div>`;
}

// ---------- movimientos: todo lo que ya pasó, de todos los meses ----------
const tarjetaTxt = id => { const d = id && ENG.debtById(S, id); return d ? d.name : ""; };
const claveSobre = it => it.recId || it.name;
// "Súper (27 dic)" → "Súper": la fecha ya se ve aparte
const fechaEnNombre = (k, t) => /\(\d{1,2} [a-zé]{3}\b/i.test(t) ? CALC.fechaGasto({ note: t, at: isoDe(periodDates(k).end) }) : "";
const sinFecha = t => String(t || "").replace(/ ?\(\d{1,2} [a-zé]{3}\.?\)/gi, "");
function movimientos() {
  const out = [];
  for (const k of monthKeys()) for (const it of S.months[k].items) {
    for (const g of it.spent || []) out.push({ k, f: CALC.fechaGasto(g) || "", tipo: "gasto", ico: iconOf(it) || "receipt_long", t: sinFecha(g.note) || corto(it), s: [corto(it), tarjetaTxt(g.cardId)].filter(Boolean).join(" · "), m: g.amount, sobre: claveSobre(it), cardId: g.cardId || "", id: g.id });
    if (it.envelope || !it.paid || !(it.paidAmount > 0)) continue;
    const compra = it.source === "extra" && !!it.debtId && it.debtSign === 1, f = String((compra && (it.fecha || fechaEnNombre(k, it.name))) || it.paidAt || "").slice(0, 10);
    const tipo = it.source === "income" ? "ingreso" : compra ? "gasto" : "pago";
    out.push({ k, f, tipo, ico: tipo === "ingreso" ? "payments" : recIcon(it), t: compra && f ? sinFecha(it.name) : it.name, s: tipo === "ingreso" ? "Ingreso" : [compra ? "Compra con " + tarjetaTxt(it.debtId) : it.autoPaid ? "Se descontó de tu salario" : payLabel(it.payWith), it.tag === "mine" ? "traspaso tuyo" : ""].filter(Boolean).join(" · "), m: it.paidAmount, debtId: it.debtId || "", sube: compra, fundId: it.fundId || "", item: it.id, id: it.id });
  }
  return out;
}
// Del más nuevo al más viejo; lo que no guardó fecha va al final de su mes
const porFecha = (a, b) => a.k !== b.k ? (a.k < b.k ? 1 : -1) : !a.f !== !b.f ? (a.f ? -1 : 1) : a.f === b.f ? 0 : a.f < b.f ? 1 : -1;
const filaMov = x => {
  const va = x.sobre ? `data-act="env" data-k="${x.k}" data-id="${esc(x.sobre)}"` : `data-act="item" data-k="${x.k}" data-id="${esc(x.item)}"`;
  return `<button class="fila" ${va}>${icoC(x.ico, x.tipo === "ingreso" ? "ok" : "")}<div><span class="t">${esc(x.t)}</span><span class="s">${esc(x.s)}</span></div><span class="m num ${x.tipo === "ingreso" ? "t-ok" : ""}">${x.tipo === "ingreso" ? "+" : ""}${fmt(x.m)}</span></button>`;
};
function listaMov(xs, tope) {
  const orden = xs.slice().sort(porFecha), ver = orden.slice(0, tope || 40), varios = new Set(orden.map(x => x.k)).size > 1; let h = "", antes = null;
  for (const x of ver) {
    const d = x.f && deISO(x.f), titulo = d ? `${Mayus(DIAC[d.getDay()])} ${fechaTxt(d)}${d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}` : `Sin fecha anotada${varios ? " · " + mesCorto(x.k) : ""}`;
    if (titulo !== antes) { h += `${antes == null ? "" : "</div>"}<h3 class="dia-mov">${titulo}</h3><div class="grupo">`; antes = titulo; }
    h += filaMov(x);
  }
  return h ? h + "</div>" + (orden.length > ver.length ? `<div class="grupo u-mt14"><button class="fila-mas" data-act="mov-mas">Ver más (${orden.length - ver.length})${ms("expand_more")}</button></div>` : "") : `<p class="empty">No hay movimientos con ese filtro.</p>`;
}
const sinTildes = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function movFiltrados() {
  const q = sinTildes(foco.movQ.trim());
  return movimientos().filter(x => (foco.movTipo === "todo" || x.tipo === foco.movTipo) && (!foco.movMes || x.k === foco.movMes) && (!q || sinTildes(`${x.t} ${x.s} ${x.m.toFixed(2)}`).includes(q)));
}
function movLista() {
  const xs = movFiltrados(), q = foco.movQ.trim(), suma = t => xs.filter(x => x.tipo === t).reduce((a, x) => a + x.m, 0);
  const partes = [["gasto", "gastos"], ["pago", "pagos"], ["ingreso", "ingresos"]].filter(([t]) => suma(t) > 0.004).map(([t, n]) => `${fmt(suma(t))} en ${n}`);
  return `<p class="pie-nota arriba" aria-live="polite">${plural(xs.length, "movimiento", "movimientos")}${(foco.movMes || q || foco.movTipo !== "todo") && partes.length ? " · " + partes.join(" · ") : ""}</p>${listaMov(xs, foco.movN)}`;
}
function vMovimientos() {
  return `<div class="una"><div class="filtros"><input class="campo" id="movq" type="search" placeholder="Buscar" aria-label="Buscar por comercio, pago o monto" value="${esc(foco.movQ)}" autocomplete="off">
    ${selMes("movmes", monthKeys().slice().reverse(), foco.movMes, true)}</div>
    ${pestanas([["todo", "Todo"], ["gasto", "Gastos"], ["pago", "Pagos"], ["ingreso", "Ingresos"]], "mov-tipo", foco.movTipo, "Tipo de movimiento")}
    <div id="movlista">${movLista()}</div></div>`;
}
document.addEventListener("input", e => { if (e.target.id !== "movq") return; foco.movQ = e.target.value; foco.movN = 40; const l = $("#movlista"); if (l) l.innerHTML = movLista(); });
document.addEventListener("change", e => {
  if (e.target.id === "movmes") { foco.movMes = e.target.value; foco.movN = 40; render(); }
  if (e.target.id === "gasmes") { foco.gasMes = e.target.value; render(); }
});

// ---------- una deuda ----------
// Lo que trae cada cuota además de capital e interés: seguros y cargos
const segurosDe = d => d.portion != null && d.cuota > d.portion ? ENG.r2(d.cuota - d.portion) : 0;
// Mes a mes con el plan de hoy (abonos incluidos)
function rutaPlan(d, p) {
  const m = S.months[S.current], esteMes = m ? m.items.filter(i => i.debtId === d.id && i.source !== "income" && (i.debtSign ?? -1) === -1).reduce((a, i) => a + (i.paid ? i.paidAmount : i.amount), 0) : 0;
  const out = [], r0 = p.rows[0], b0 = r0.by[d.id] ?? d.balance;
  if (d.closed) return out;
  if (esteMes > 0.005 || b0 > 0.5) out.push({ k: S.current, pay: esteMes, int: 0, chg: 0, bal: b0, now: true, fin: b0 <= 0.5 });
  let prev = b0;
  for (let i = 1; i < p.rows.length; i++) {
    const r = p.rows[i], bal = r.by[d.id] ?? 0, pay = r.pay[d.id] || 0, int = r.ints[d.id] || 0, chg = r.chg[d.id] || 0;
    if (prev <= 0.5 && pay < 0.01 && chg < 0.01) { if (out.length) break; continue; }
    const seg = pay > 0.004 ? segurosDe(d) : 0;
    out.push({ k: r.k, pay: ENG.r2(pay + seg), int, chg, seg, bal, fin: bal <= 0.5 }); prev = bal;
    if (bal <= 0.5 && !((p.rows[i + 1] || { chg: {} }).chg[d.id] > 0)) break;
  }
  return out;
}
// Lo mismo pagando solo la cuota, sin abonos: la tabla del contrato, calculada con tu tasa y tu cuota
function rutaCuota(d) {
  if (d.closed || d.balance <= 0.5 || d.kind === "card" || d.kind === "person") return [];
  const baja = d.portion ?? d.cuota, seg = segurosDe(d), r = (d.rate || 0) / 12; if (!(baja > 0)) return [];
  let k = d.start > S.current ? d.start : S.current, bal = d.balance; const out = [], cm = S.months[S.current];
  if (k === S.current && cm && cm.items.some(i => i.debtId === d.id && i.paid && i.source !== "income")) k = ENG.keyAdd(k, 1);
  if (baja <= bal * r) return [];
  while (bal > 0.005 && out.length < 600) {
    const int = ENG.r2(bal * r); let paga = Math.min(baja, bal + int), queda = ENG.r2(bal + int - paga);
    if (queda > 0 && queda < baja * 0.1) { paga = ENG.r2(paga + queda); queda = 0; } // el piquito final va en la última cuota, como lo hace el banco
    const f = dueAbs(k, dueDe({ debtId: d.id, payWith: d.payWith, due: d.due, kind: d.kind, name: d.name })); bal = queda;
    out.push({ k, cuando: f ? `${fechaTxt(f)} ${String(f.getFullYear()).slice(2)}` : "", pay: ENG.r2(paga + seg), int, chg: 0, seg, bal, fin: bal <= 0.005 }); k = ENG.keyAdd(k, 1);
  }
  return out;
}
const sumaDe = (xs, c) => ENG.r2(xs.reduce((a, r) => a + (r[c] || 0), 0));
// Columnas para ver cómo cambia un saldo: cada mes si son pocos; si no, dos por año (o una) y el final
function columnasDe(pares, o) {
  if (pares.length < 4) return "";
  const salto = pares.length <= 14 ? 1 : pares.length <= 40 ? 3 : 6, xs = pares.filter(([k], i) => i === 0 || i === pares.length - 1 || +k.slice(5) % salto === 0 && pares.length - 1 - i >= salto / 2);
  return columnas({ id: o.id, meta: o.meta, dice: o.dice, barras: xs.map(([k, v], i) => ({ t: xs.length <= 7 ? mesCorto(k).replace(/ 20(\d\d)$/, " $1") : mesCorto(k).replace(/ 20(\d\d)$/, " $1"), titulo: longK(k), v, lee: o.lee ? o.lee(v) : "", tono: i === xs.length - 1 && o.termina ? "fin" : i === 0 ? "hoy" : "" })) });
}
function deudaGrafica(d, p) {
  const plan = rutaPlan(d, p).map(r => [r.k, r.bal]), fin = finDe(rutaPlan(d, p)), ini = d.balance;
  return columnasDe(plan, { id: "deuda", termina: !!fin, lee: v => v <= 0.5 ? "¡Terminaste!" : ini - v > 0.5 ? `${fmt0(ini - v)} menos que hoy` : "", dice: `Lo que vas a deber de ${d.name}.${fin ? ` Llega a cero en ${ENG.longLabel(fin.k)}.` : ""}` });
}
function deudaResumen(d, p, hito) {
  const m = S.months[S.current], suyos = m ? m.items.filter(i => i.debtId === d.id && i.source !== "income" && (i.debtSign ?? -1) === -1) : [];
  const mes = ENG.r2(suyos.reduce((a, i) => a + (i.paid ? i.paidAmount : i.amount), 0)), falta = ENG.r2(suyos.filter(i => !i.paid).reduce((a, i) => a + i.amount, 0)), prox = suyos.filter(i => !i.paid).map(i => venceDe(i, S.current)).filter(Boolean).sort((a, b) => a - b)[0];
  const cuotas = S.debts.filter(x => x.parent === d.id && x.balance > 0.005), int = p.interestBy[d.id] || 0, solo = rutaCuota(d), fin = solo.at(-1);
  const este = dr("Este mes le pagás", mes > 0.004 ? fmt(mes) : "Nada") + (falta > 0.004 ? dr("Te falta", `${fmt(falta)}${prox ? ` · ${fechaPago(prox).t.toLowerCase()}` : ""}`) : mes > 0.004 ? dr("Estado", `<span class="t-ok">Pagado</span>`) : "") +
    dr(d.kind === "card" ? "Interés si no la pagás completa" : "Interés de cada mes, aproximado", d.rate ? d.balance > 0.5 ? fmt(d.balance * d.rate / 12) : "" : "Sin interés") + dr("Intereses de aquí al final", d.rate && d.balance > 0.5 ? int > 0.004 ? fmt(int) : "Ninguno" : "");
  let cmp = "";
  if (fin && hito) {
    const ahorro = Math.max(0, sumaDe(solo, "int") - int), antes = Math.max(0, monthsBetween(hito.k, fin.k));
    cmp = sec("Tu plan o solo la cuota") + `<div class="cmp2"><div><span>Solo la cuota</span><b class="num">${mesCorto(fin.k)}</b><em class="num">${fmt0(sumaDe(solo, "int"))} de intereses${fin.cuando ? ` · última el ${fin.cuando}` : ""}</em></div><div class="on"><span>Con tu plan</span><b class="num">${mesCorto(hito.k)}</b><em class="num">${fmt0(int)} de intereses</em></div></div>${ahorro > 0.5 || antes > 0 ? `<p class="saveline">${ms("savings")}<span>Ahorrás <b class="num">${fmt0(ahorro)}</b>${antes > 0 ? ` y terminás <b>${durTxt(antes)} antes</b>` : ""}</span></p>` : ""}`;
  }
  const graf = deudaGrafica(d, p);
  return sec("Cómo va") + lista(este) + (graf ? sec("Cómo va a bajar") + graf : "") + cmp +
    (cuotas.length ? sec("Cuotas 0% en esta tarjeta", `<span class="nota num">${fmt(sumaDe(cuotas, "balance"))}</span>`) + `<div class="grupo">${cuotas.map(x => filaIr("shopping_bag", esc(x.name.replace(/^Cuota 0% (de )?/, "")).replace(/^./, c => c.toUpperCase()), `${plural(Math.round(x.balance / x.cuota), "cuota", "cuotas")} de ${fmt(x.cuota)} · debés ${fmt(x.balance)}`, `data-act="debt" data-id="${esc(x.id)}"`)).join("")}</div>` : "") +
    (d.note ? sec("Nota") + `<p class="pie-nota arriba">${esc(d.note)}</p>` : "");
}
function deudaMeses(d, p) {
  const plan = rutaPlan(d, p), solo = rutaCuota(d), dos = solo.length && plan.length, modo = foco.modo === "cuota" && solo.length ? "cuota" : plan.length ? "plan" : solo.length ? "cuota" : "";
  if (!modo) return `<p class="empty">Esta deuda ya no tiene pagos por delante.</p>`;
  const xs = modo === "plan" ? plan : solo, u = xs.at(-1), int = sumaDe(xs, "int"), chg = sumaDe(xs, "chg"), seg = sumaDe(xs, "seg"), parte = [int > 0.5 ? `${fmt(int)} de intereses` : "", seg > 0.5 ? `${fmt(seg)} de seguros y cargos` : ""].filter(Boolean).join(" y ");
  const txt = `${u.fin ? u.cuando ? `Última cuota: <b>${u.cuando}</b>` : `Terminás en <b>${ENG.longLabel(u.k)}</b>` : `Sigue después de ${ENG.longLabel(u.k)}`} · ${plural(xs.filter(r => r.pay > 0.004).length, "pago", "pagos")} por ${fmt(sumaDe(xs, "pay"))}${parte ? `, de eso ${parte}` : ""}${chg > 0.5 ? ` · incluye ${fmt(chg)} de cargos que faltan entrar` : ""}.`;
  return (dos ? pestanas([["plan", "Con tu plan"], ["cuota", "Solo la cuota"]], "deu-modo", modo, "Cómo calcular la tabla") : "") + `<p class="pie-nota arriba">${txt}</p>` + tablaMeses(d.id + modo, xs, ["Mes", "Pagás", "Queda"]) +
    `<p class="pie-nota">${modo === "cuota" ? "Calculado con tu tasa y tu cuota de hoy. La tabla del banco puede variar un poco." : "Parte de tu saldo de hoy e incluye los abonos de tu plan. Cada mes va del 20 al 19: lo de enero se paga hasta el 19 de febrero."}</p>`;
}
// La que cambió de número (o tiene una adicional) lo dice en sus datos: "(antes 1234)", "•••• 1234"
const tarjetaDelEstado = n => /^\d{4}$/.test(String(n)) ? tarjetaDe(n) || S.debts.find(d => d.kind === "card" && (d.facts || []).some(([, v]) => new RegExp(`(antes|••••) ${n}\\b`).test(v))) || null : null;
function filaEstado(e, conNombre) {
  const d = tarjetaDelEstado(e.tarjeta), pdf = e.archivo && /^https:\/\/drive\.google\.com\//.test(e.archivo), con = num(e.pago_contado), min = num(e.pago_minimo);
  const nombre = d ? d.name : e.banco ? `${e.banco} ··${e.tarjeta}` : `Tarjeta ··${e.tarjeta}`, t = conNombre ? nombre : `Corte del ${fechaCorta(e.fecha_corte)} ${String(e.fecha_corte).slice(0, 4)}`;
  const s = [conNombre ? `Corte ${fechaCorta(e.fecha_corte)}` : "", e.fecha_pago ? `pagar antes del ${fechaCorta(e.fecha_pago)}` : "", min > 0 ? `mínimo ${fmt(min)}` : ""].filter(Boolean).join(" · ") || "Sin más datos en el correo";
  return `<div class="fila">${icoC("description")}<div><span class="t">${esc(t)}</span><span class="s">${esc(Mayus(s))}</span>${pdf ? `<a class="enlace" href="${esc(e.archivo)}" target="_blank" rel="noopener">Ver el PDF${ms("open_in_new")}</a>` : ""}</div><span class="m num">${con > 0 ? `${fmt(con)}<small>de contado</small>` : e.pago_contado !== "" && e.pago_contado != null ? fmt(0) : "—"}</span></div>`;
}
// Un estado por tarjeta y corte: si el banco lo mandó dos veces, vale el último
function estadosLimpios() {
  const m = new Map(); for (const e of Datos.estadosCuenta()) if (e.fecha_corte) m.set(`${e.tarjeta}|${e.fecha_corte}`, e);
  return [...m.values()].sort((a, b) => String(b.fecha_corte).localeCompare(String(a.fecha_corte)));
}
function deudaDatos(d) {
  const f = [dr("Banco o acreedor", esc(d.bank || "")), dr("Producto", esc(d.product || "")), dr("Tipo", KIND[d.kind]), d.digits ? dr("Número", `•••• ${esc(d.digits)}`) : "",
    d.ref ? dr(d.kind === "installment" || d.id === "cartera" ? "Referencia" : d.kind === "card" ? "Cuenta" : "Número de crédito", esc(d.ref.replace(/^Cuenta /, ""))) : "",
    (d.initial || 0) > d.balance + 0.5 ? dr("Monto original", fmt(d.initial)) : "", dr("Tasa de interés anual", d.rate ? `${(d.rate * 100).toFixed(2)}%` : "Sin interés"),
    d.kind === "card" ? dr("Pago mínimo", `${(d.minPct * 100).toFixed(1)}% del saldo${d.extra ? ` + $${nro(d.extra)} extra (tu plan)` : ""}`) + (d.cut ? dr("Fecha de corte", `Día ${nro(d.cut)}`) : "") + (d.limit ? dr("Límite", fmt0(d.limit)) : "") : "",
    d.cuota ? dr("Cuota mensual", fmt(d.cuota) + (d.portion != null && d.portion < d.cuota ? ` · ${fmt(d.portion)} son capital e interés` : "")) : "", d.term ? dr("Plazo", `${nro(d.term)} ${d.kind === "installment" ? "cuotas" : "meses"}`) : "", dr("Termina según contrato", esc(d.ends || "")),
    dr("Fecha de pago", d.due ? `Día ${nro(d.due)}` : ""), d.kind === "card" ? "" : dr("Se paga a", esc(payLabel(d.payWith))), d.auto ? dr("Forma de pago", "Se descuenta de tu planilla") : "", d.cap != null ? dr("Tope de abono extra", fmt(d.cap) + " al mes") : "", d.start > S.current ? dr("Empieza", longK(d.start)) : "",
    d.phone ? dr("Teléfono", `<a href="tel:${esc(d.phone.replace(/\D/g, ""))}">${esc(d.phone)}</a>`) : "", dr("Detalle", esc(d.extraInfo || ""))].join("");
  const pc = d.cancelar && !d.closed ? ENG.porCancelar(S, S.current).find(c => c.d === d) : null;
  return sec("Datos") + lista(f + (pc ? dr("Para cancelarla", pc.lista ? "Ya podés cancelarla" : esc("Cuando quede sin " + [pc.saldo ? `saldo (${fmt(pc.saldo)})` : "", pc.cuotas.length ? "cuotas: " + pc.cuotas.join(", ") : "", pc.cargos.length ? "cargos: " + pc.cargos.join(", ") : ""].filter(Boolean).join(" · "))) : "")) +
    ((d.facts || []).length ? sec(d.kind === "card" ? "Según tu estado de cuenta" : "Según tu contrato") + `<div class="grupo hechos">${d.facts.map(([l, v]) => `<div class="hecho-f"><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join("")}</div>` : "");
}
const finDe = xs => { const u = xs.at(-1); return u && u.fin ? u : null; };
// Mes en que queda en cero con tu plan, o null si no se alcanza a ver
const enCeroEn = (d, p) => p.milestones.find(x => x.t === d.name) || (d.balance > 0.5 ? finDe(rutaPlan(d, p)) : null);
const primeraCuota = d => { const r = d.start > S.current ? rutaCuota(d)[0] : null; return r && r.cuando ? `Primera cuota: ${r.cuando}` : `Empieza en ${ENG.longLabel(d.start)}`; };
function vDeuda() {
  const d = ENG.debtById(S, foco.deuda); if (!d) return noEsta("Esa deuda");
  const p = getProj(), hito = enCeroEn(d, p), cuotas = S.debts.filter(x => x.parent === d.id && x.balance > 0.005);
  const est = d.kind === "card" ? estadosLimpios().filter(e => tarjetaDelEstado(e.tarjeta) === d) : [], movs = movimientos().filter(x => x.debtId === d.id || x.cardId === d.id);
  const tabs = [["resumen", "Resumen"], ["meses", "Mes a mes"], ...(d.kind === "card" ? [["estados", "Estados"]] : []), ["movs", "Movimientos"], ["datos", "Datos"]], tab = tabs.some(([v]) => v === foco.tab) ? foco.tab : "resumen";
  const tasa = d.rate ? `${+(d.rate * 100).toFixed(2)}%` : "sin interés";
  const cero = enCero(d), usado = d.balance + sumaDe(cuotas, "balance"), pct = d.limit ? Math.min(100, usado / d.limit * 100) : 0;
  const sub = d.closed ? "Cerrada" : cero ? "En cero" : d.start > S.current ? primeraCuota(d) : hito && hito.k === S.current ? `Queda en cero <b class="resalte">este mes</b>` : hito ? `En cero en <b class="resalte">${ENG.longLabel(hito.k)}</b> · ${enMeses(monthsBetween(S.current, hito.k))}` : esc(debtLine(d));
  const hero = `<div class="hero"><p class="lbl">${esc([d.bank || KIND[d.kind], d.digits ? "•••• " + d.digits : "", tasa].filter(Boolean).join(" · "))}</p><p class="cifra num">${money(d.balance)}</p><p class="sub">${sub}</p>
    ${d.kind === "card" && d.limit ? `<div class="avance">${barra(pct, pct > 70 ? "warn" : "")}<span>Usás ${fmt0(usado)} de ${fmt0(d.limit)} · quedan ${fmt0(Math.max(0, d.limit - usado))}</span></div>` : cero ? "" : `<div class="avance">${barra(pagadoPct(d), "ok")}<span>Pagaste el ${Math.round(pagadoPct(d))}% de ${fmt0(Math.max(d.initial || 0, d.balance))}</span></div>`}</div>`;
  const pagos = sumaDe(movs.filter(x => x.debtId === d.id && !x.sube), "m"), compras = sumaDe(movs.filter(x => x.cardId === d.id || x.sube), "m");
  const cuerpo = tab === "meses" ? deudaMeses(d, p) : tab === "datos" ? deudaDatos(d)
    : tab === "estados" ? (est.length ? sec("Estados de cuenta", `<span class="nota">${est.length}</span>`) + `<div class="grupo">${est.map(e => filaEstado(e)).join("")}</div>` : `<p class="empty">Todavía no ha llegado ningún estado de esta tarjeta a tu correo.</p>`)
    : tab === "movs" ? (movs.length ? `<p class="pie-nota arriba">${[pagos > 0.004 ? `Le has pagado ${fmt(pagos)}` : "", compras > 0.004 ? `compraste ${fmt(compras)}` : ""].filter(Boolean).join(" · ")} desde ${ENG.longLabel(monthKeys()[0])}.</p>` + listaMov(movs, foco.movN) : `<p class="empty">Aún no has marcado pagos a esta deuda.</p>`)
    : deudaResumen(d, p, hito);
  return `<div class="una">${hero}${pestanas(tabs, "deu-tab", tab, "Partes de esta deuda")}${cuerpo}
    <div class="sec"></div><div class="grupo">${filaIr("edit", "Cambiar saldo, cuota o datos", "", `data-act="edit-debt" data-id="${esc(d.id)}"`)}</div></div>`;
}

// ---------- un fondo ----------
// La tabla salta los meses sin aporte; la gráfica los necesita todos
function puntosDe(filas) { const out = [], por = new Map(filas.map(r => [r.k, r.bal])); let v = 0; for (let k = filas[0].k; k <= filas.at(-1).k; k = ENG.keyAdd(k, 1)) { v = por.get(k) ?? v; out.push([k, v]); } return out; }
function vFondo() {
  const f = ENG.fundById(S, foco.fondo); if (!f) return noEsta("Ese fondo");
  const p = getProj(), x = metas().find(y => y.id === f.id), e = f.target > 0 && x ? textoMeta(x) : { t: "", s: "", tono: "" }, m = S.months[S.current], mes = m ? sumaDe(m.items.filter(i => i.fundId === f.id && i.source !== "income").map(i => ({ v: i.paid ? i.paidAmount : i.amount })), "v") : 0;
  const filas = []; let antes = f.balance;
  for (let i = 0; i < p.rows.length; i++) { const bal = p.rows[i].funds[f.id] || 0, pay = ENG.r2(bal - antes), fin = f.target > 0 && bal >= f.target - 0.01; if (Math.abs(pay) > 0.004) filas.push({ k: p.rows[i].k, pay, bal, now: i === 0, fin }); antes = bal; if (fin) break; }
  const fijo = ENG.sched(f.schedule, S.current), sig = (f.schedule || []).filter(s => s.from > S.current && s.amount !== fijo).sort((a, b) => a.from < b.from ? -1 : 1)[0], soloUno = !!sig && (f.schedule || []).some(s => s.from === ENG.keyAdd(sig.from, 1) && s.amount !== sig.amount), cambia = sig ? dr(`${soloUno ? "En" : "Desde"} ${ENG.longLabel(sig.from)}`, sig.amount > 0 ? `${fmt(sig.amount)}${soloUno ? "" : " al mes"}` : "Sin aporte") : "";
  const movs = movimientos().filter(y => y.fundId === f.id), sacado = (f.history || []).slice().reverse();
  return `<div class="una"><div class="hero"><p class="lbl">Tenés</p><p class="cifra num">${money(f.balance)}</p><p class="sub">${f.target > 0 ? `de ${fmt(f.target)} · ${f.balance >= f.target - 0.01 ? "completo" : `faltan <b>${fmt(f.target - f.balance)}</b>`}` : "Sin meta fija"}</p>
    ${f.target > 0 ? `<div class="avance">${barra(f.balance / f.target * 100, f.balance >= f.target - 0.01 ? "ok" : "")}<span>${esc(e.t ? `${e.t}. ${e.s}` : e.s || "Ponele una fecha y te digo si vas a tiempo")}</span></div>` : ""}</div>
    <div class="grupo">${filaIr("output", "Usar dinero de este fondo", "", `data-act="withdraw" data-id="${esc(f.id)}"`)}${filaIr("tune", "Cambiar meta, aporte o fecha", "", `data-act="fund" data-id="${esc(f.id)}"`)}${notaPlegada("fondo:" + f.id, f.note)}</div>
    ${sec("Lo que apartás")}${lista(dr("Este mes", mes > 0.004 ? fmt(mes) : "Nada") + (Math.abs(fijo - mes) > 0.004 ? dr("Cada mes", fijo > 0 ? fmt(fijo) : "No tiene") : "") + cambia + (S.order.includes("fund:" + f.id) ? dr("Además", f.soltar || f.sobraHasta ? sobraTxt(f) : "También lo recibe, según tu orden de pago") : ""))}
    ${filas.length ? sec("Cómo va a crecer") + (filas.length > 3 ? columnasDe(puntosDe(filas), { id: "fondo", termina: filas.at(-1).fin, meta: f.target > 0 && !filas.at(-1).fin && f.target < filas.at(-1).bal * 3 ? f.target : 0, lee: v => f.target > 0 ? v >= f.target - 0.01 ? "¡Completo!" : `Faltan ${fmt0(f.target - v)}` : "", dice: `Cómo crece ${f.name}: llega a ${fmt0(filas.at(-1).bal)} en ${ENG.longLabel(filas.at(-1).k)}.` }) + '<div class="u-mt14"></div>' : "") + tablaMeses("f" + f.id, filas, ["Mes", "Apartás", "Llevás", "Completo"]) : ""}
    ${sec("Movimientos")}${movs.length ? listaMov(movs, foco.movN) : `<p class="empty">Todavía no has marcado ningún aporte.</p>`}
    ${sacado.length ? sec("Lo que usaste") + lista(sacado.map(h => dr(esc(`${fechaCorta(String(h.at).slice(0, 10))}${h.note ? " · " + h.note : ""}`), fmt(Math.abs(h.amount)))).join("")) : ""}</div>`;
}

// ---------- un sobre ----------
const sobreDe = (k, clave) => ((S.months[k] || {}).items || []).find(i => i.envelope && (i.id === clave || claveSobre(i) === clave));
function vSobre() {
  const k = S.months[foco.sobreMes] ? foco.sobreMes : S.current, it = sobreDe(k, foco.sobre); if (!it) return noEsta("Ese sobre");
  const sp = ENG.spentOf(it), queda = quedaDe(it), cerrado = S.months[k].closed, dl = k === S.current ? daysLeft(k) : null, clave = claveSobre(it), dato = `data-k="${k}" data-id="${esc(it.id)}"`;
  const gs = (it.spent || []).map(g => ({ g, f: CALC.fechaGasto(g) || "" })).sort((a, b) => a.f < b.f ? 1 : -1);
  const fila = ({ g, f }) => `<div class="row"><div class="main"><span class="t">${esc((f ? sinFecha(g.note) : g.note) || "Gasto")}</span><span class="m">${esc([f ? fechaCorta(f) : "", tarjetaTxt(g.cardId), g.repuesto ? "ya repuesto" : ""].filter(Boolean).join(" · "))}</span></div><div class="amt num">${fmt(g.amount)}</div>${cerrado ? "" : `<button class="ibtn" data-act="gasto-borrar" ${dato} data-g="${esc(g.id)}" aria-label="Borrar ${esc(g.note || "gasto")} de ${fmt(g.amount)}">${ms("delete")}</button>`}</div>`;
  const otros = monthKeys().filter(x => x !== k).map(x => [x, sobreDe(x, clave)]).filter(([, i]) => i).reverse(), prom = otros.filter(([x]) => S.months[x].closed);
  return `<div class="una"><div class="hero"><p class="lbl">${queda < -0.004 ? "Te pasaste" : k === S.current ? "Te quedan" : "Quedaron"} en ${esc(ENG.longLabel(k))}</p><p class="cifra num ${queda < -0.004 ? "t-danger" : ""}">${money(Math.abs(queda))}</p>
    <p class="sub">Llevás <b>${fmt(sp)}</b> de ${fmt(it.amount)}${dl && queda > 0.004 ? ` · ${fmt(queda / dl)} por día` : ""}</p><div class="avance">${barra(it.amount > 0 ? sp / it.amount * 100 : sp > 0 ? 100 : 0, queda < -0.004 ? "danger" : "")}</div></div>
    ${it.note ? `<p class="pie-nota arriba">${esc(it.note)}</p>` : ""}
    ${cerrado ? `<p class="pie-nota arriba">Este mes está cerrado. Para corregir algo, abrilo en Mes y elegí «Reabrir el mes».</p>` : `<div class="grupo">${filaIr("add", "Anotar un gasto aquí", "", `data-act="gasto-en" ${dato}`)}${filaIr("swap_horiz", sp > it.amount + 0.004 ? "Cubrir con otro sobre" : "Mover dinero a este sobre", "", `data-act="cubrir" ${dato}`)}${filaIr("tune", "Cambiar cuánto le toca este mes", "", `data-act="sobre-monto" ${dato}`)}</div>`}
    ${sec("Gastos", `<span class="nota">${plural(gs.length, "gasto", "gastos")}</span>`)}${gs.length ? `<div class="grupo">${gs.map(fila).join("")}</div>` : `<p class="empty">Todavía no hay gastos en este sobre.</p>`}
    ${otros.length ? sec("Otros meses", prom.length ? `<span class="nota num">Promedio ${fmt(prom.reduce((a, [, i]) => a + ENG.spentOf(i), 0) / prom.length)}</span>` : "") + `<div class="grupo">${otros.map(([x, i]) => { const s = ENG.spentOf(i), mal = s > i.amount + 0.004; return `<button class="sobre sin-ico" data-act="env" data-k="${x}" data-id="${esc(clave)}"><span class="t">${longK(x)}</span><span class="m num ${mal ? "t-danger" : ""}">${fmt(s)}<small class="de">de ${fmt0(i.amount)}</small></span>${barra(i.amount > 0 ? s / i.amount * 100 : 100, mal ? "danger" : "")}</button>`; }).join("")}</div>` : ""}</div>`;
}
function dlgSobreMonto(k, it) {
  openDlg(`<h3>${esc(corto(it))}</h3><p class="hint">Cuánto le toca en ${ENG.longLabel(k)}. Los otros meses no cambian.</p>${fld("Monto", "amount", it.amount, "number", "required")}<div class="actions"><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>`,
    f => { will(`Cambiaste el presupuesto de ${it.name}`); it.amount = ENG.r2(num(g(f, "amount"))); changed(k); render(); toast("Presupuesto actualizado", true); });
}
function borrarGasto(k, it, id) {
  const e = (it.spent || []).find(x => x.id === id); if (!e) return;
  will(`Borraste un gasto de ${fmt(e.amount)}`);
  if (e.cardId) { const d = ENG.debtById(S, e.cardId); if (d) d.balance = ENG.r2(Math.max(0, d.balance - e.amount)); }
  it.spent = it.spent.filter(x => x !== e); changed(k); render(); toast("Gasto borrado", true);
}

// ---------- en qué se va el dinero ----------
// Lo que de verdad salió ese mes: cada sobre aparte y los pagos por categoría
function gastoDelMes(k) {
  const m = S.months[k], out = new Map(); if (!m) return out;
  for (const it of m.items) {
    if (it.source !== "salary") continue;
    const v = it.envelope ? ENG.spentOf(it) : it.paid ? it.paidAmount || 0 : 0; if (!(v > 0.004)) continue;
    const c = it.envelope ? "s:" + claveSobre(it) : "c:" + (it.cat || "Otros"), o = out.get(c) || out.set(c, { c, sobre: !!it.envelope, id: claveSobre(it), nombre: it.envelope ? corto(it) : it.cat || "Otros", ico: it.envelope ? iconOf(it) || "wallet" : CAT_ICON[it.cat] || "receipt_long", total: 0, xs: [] }).get(c);
    o.total = ENG.r2(o.total + v); o.xs.push(it);
  }
  return out;
}
function vGastos() {
  const ks = monthKeys().slice().reverse(), k = S.months[foco.gasMes] ? foco.gasMes : S.current, cur = gastoDelMes(k), ant = gastoDelMes(ENG.keyAdd(k, -1)), hayAnt = !!S.months[ENG.keyAdd(k, -1)], cerrado = S.months[k].closed;
  const xs = [...cur.values()].sort((a, b) => b.total - a.total), total = sumaDe(xs, "total"), totAnt = sumaDe([...ant.values()], "total"), antes = ENG.longLabel(ENG.keyAdd(k, -1)).split(" ")[0];
  const compara = x => { if (!hayAnt) return ""; const a = (ant.get(x.c) || { total: 0 }).total; if (!cerrado) return a > 0.004 ? `En ${antes}: ${fmt(a)}` : `Nada en ${antes}`; const d = ENG.r2(x.total - a); return Math.abs(d) < 0.5 ? `Igual que en ${antes}` : a < 0.005 ? `Nada en ${antes}` : `${fmt(Math.abs(d))} ${d > 0 ? "más" : "menos"} que en ${antes}`; };
  const cab = x => `${icoC(x.ico)}<span class="t">${esc(x.nombre)}</span><span class="m num">${fmt(x.total)}</span>${barra(x.total / Math.max(xs[0].total, 1) * 100)}<span class="s col">${esc(compara(x))}</span>`;
  const fila = x => x.sobre ? `<button class="sobre" data-act="env" data-k="${k}" data-id="${esc(x.id)}">${cab(x)}</button>` : plegable(`gas:${k}:${x.c}`, `<div class="sobre">${cab(x)}</div>`, `<div class="dentro">${x.xs.slice().sort((a, b) => b.paidAmount - a.paidAmount).map(i => `<div class="row"><button class="main" data-act="item" data-k="${k}" data-id="${esc(i.id)}"><span class="t">${esc(i.name)}</span>${i.paidAt ? `<span class="m">${esc(fechaCorta(String(i.paidAt).slice(0, 10)))}</span>` : ""}</button><div class="amt num">${fmt(i.paidAmount)}</div></div>`).join("")}</div>`);
  const com = new Map(); for (const it of S.months[k].items) for (const g of it.spent || []) { const c = normComercio(g.note) || "SIN NOMBRE", o = com.get(c) || com.set(c, { n: 0, total: 0, t: String(g.note || "Sin nombre").replace(/ \(.*?\)/g, "").replace(/ · .*/, "") }).get(c); o.n++; o.total = ENG.r2(o.total + g.amount); }
  const top = [...com.values()].sort((a, b) => b.total - a.total).slice(0, 8), g2 = (t, ys) => ys.length ? sec(t, `<span class="nota num">${fmt(sumaDe(ys, "total"))}</span>`) + `<div class="grupo">${ys.map(fila).join("")}</div>` : "";
  const deGrupo = x => x.sobre ? "dia" : grupoGasto(x.xs[0]);
  // Lo que no es del día a día va guardado por grupo, con el mismo color de la torta
  const otros = GRUPOS.filter(g => g.id !== "dia").map(g => { const ys = xs.filter(x => deGrupo(x) === g.id); return ys.length ? plegable(`gg:${k}:${g.id}`, `<div class="fila clave"><i class="k gk${g.c}"></i><div><span class="t">${g.nombre}</span><span class="s">${esc(ys.map(x => x.nombre).slice(0, 4).join(", "))}</span></div><span class="der"><span class="m num">${fmt(sumaDe(ys, "total"))}</span>${chev()}</span></div>`, ys.map(fila).join(""), "pago mas") : ""; }).join("");
  const partes = GRUPOS.map(g => ({ nombre: g.nombre, c: g.c, v: sumaDe(xs.filter(x => deGrupo(x) === g.id), "total") }));
  const reparto = sec("En qué se fue") + `<div class="grupo">${torta({ partes, centro: [cerrado ? "Salieron" : "Han salido", fmt0(total)], dice: `En qué se fue el dinero en ${ENG.longLabel(k)}.` })}</div>`;
  // Los últimos seis meses, para ver si este va más alto o más bajo
  const serie = monthKeys().filter(x => x <= k).slice(-6).map(x => ({ t: mesCorto(x).split(" ")[0], titulo: longK(x), v: sumaDe([...gastoDelMes(x).values()], "total"), lee: x === S.current ? "Va en camino" : "", tono: x === k ? "hoy" : "" }));
  const meses = serie.length > 1 ? sec("Comparado con otros meses") + columnas({ id: "gastos", barras: serie, dice: `Lo que salió cada mes. ${serie.map(x => `${x.titulo}: ${fmt0(x.v)}`).join(". ")}.` }) : "";
  return `<div class="una"><div class="filtros">${selMes("gasmes", ks, k)}</div><div class="hero"><p class="lbl">${cerrado ? "Salieron" : "Han salido"} en ${esc(ENG.longLabel(k))}</p><p class="cifra num">${money(total)}</p><p class="sub">${hayAnt ? `En ${antes} ${cerrado ? "salieron" : "completo salieron"} ${fmt(totAnt)}` : "Es el primer mes de tu plan"}</p></div>
    ${xs.length ? reparto + meses + g2("Día a día", xs.filter(x => x.sobre)) + (otros ? sec("Lo demás") + `<div class="grupo">${otros}</div>` : "") : `<p class="empty">Todavía no ha salido dinero este mes.</p>`}
    ${top.length ? sec("Dónde más compraste") + lista(top.map(x => dr(`${esc(x.t)}${x.n > 1 ? ` · ${x.n} veces` : ""}`, fmt(x.total))).join("")) : ""}</div>`;
}

// ---------- estados de cuenta ----------
function vEstados() {
  const xs = estadosLimpios(); if (!xs.length) return `<div class="una"><div class="vacio">${ms("description")}Todavía no ha llegado ningún estado de cuenta a tu correo.</div></div>`;
  const meses = new Map(); for (const e of xs) { const k = String(e.fecha_corte).slice(0, 7); (meses.get(k) || meses.set(k, []).get(k)).push(e); }
  return `<div class="una"><p class="pie-nota arriba">Llegan solos cuando el banco los manda a tu correo. El pago de contado es lo que evita los intereses.</p>${[...meses].map(([k, ys]) => sec(`Cortes de ${ENG.longLabel(k)}`) + `<div class="grupo">${ys.map(e => filaEstado(e, true)).join("")}</div>`).join("")}</div>`;
}

// ---------- mes a mes ----------
function vMeses() {
  const p = getProj(), base = new Map(S.baseline || []), prox = p.rows.slice(1), ult = monthKeys().at(-1), nom = id => (ENG.debtById(S, id) || {}).name || "";
  const futuro = (r, i) => {
    const antes = p.rows[i].debt, d = ENG.r2(antes - r.debt), pagos = Object.entries(r.pay).filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]), fondos = S.funds.map(f => [f.name, ENG.r2((r.funds[f.id] || 0) - (p.rows[i].funds[f.id] || 0))]).filter(([, v]) => v > 0.004), int = Object.values(r.ints).reduce((a, v) => a + v, 0);
    const dentro = `<div class="dentro">${pagos.map(([id, v]) => dr(esc(nom(id)), fmt(v + segurosDe(ENG.debtById(S, id) || {})))).join("")}${fondos.map(([n, v]) => dr(`Ahorro: ${esc(corto({ name: n }))}`, fmt(v))).join("")}${dr("Intereses del mes", int > 0.004 ? fmt(int) : "")}${base.has(r.k) ? dr("En tu primer plan", `debías ${fmt0(base.get(r.k))}`) : ""}${monthsBetween(ult, r.k) <= 24 ? `<div class="hecho"><button class="btn chico suave" data-act="ir-mes" data-k="${r.k}">Ver ese mes completo</button></div>` : ""}</div>`;
    return plegable("mm:" + r.k, `<div class="fila sin-ico"><div><span class="t">${longK(r.k)}</span><span class="s">${d >= 0 ? `Baja ${fmt0(d)}` : `Sube ${fmt0(-d)}: entra una deuda nueva`}${r.extra > 50 ? ` · ${fmt0(r.extra)} son pago extra` : ""}</span></div><span class="der"><span class="m num">${r.debt <= 0.5 ? "En cero" : fmt0(r.debt)}</span>${chev()}</span></div>`, dentro);
  };
  const pasado = k => {
    const m = S.months[k], s = m.summary || {}, int = Object.values(m.interest || {}).reduce((a, v) => a + v, 0);
    return plegable("mm:" + k, `<div class="fila sin-ico"><div><span class="t">${longK(k)}</span><span class="s">${k === S.current ? "Mes en curso" : m.closed ? "Cerrado" : "Sin cerrar"}${s.debtStart != null ? ` · bajaste ${fmt0(s.debtStart - s.debtEnd)}` : ""}</span></div><span class="der"><span class="m num">${fmt0(k === S.current ? ENG.deudaTotal(S) : m.debtEnd ?? m.debtStart ?? 0)}</span>${chev()}</span></div>`,
      `<div class="dentro">${dr("Planeado", s.planned != null ? fmt(s.planned) : "")}${dr("Real", s.real != null ? fmt(s.real) : "")}${s.diff != null ? dr("Diferencia", `${fmt(Math.abs(s.diff))} ${s.diff > 0 ? "de más" : "de menos"}`) : ""}${dr("Deuda al empezar", m.debtStart != null ? fmt(m.debtStart) : "")}${dr("Deuda al cerrar", m.debtEnd != null ? fmt(m.debtEnd) : "")}${dr("Intereses del mes", int > 0.004 ? fmt(int) : "")}<div class="hecho"><button class="btn chico suave" data-act="ir-mes" data-k="${k}">Ver ese mes completo</button></div></div>`);
  };
  const luego = new Map(); prox.slice(12).forEach((r, j) => { const a = anio2(r.k); (luego.get(a) || luego.set(a, []).get(a)).push(futuro(r, j + 12)); });
  return `<div class="una"><div class="hero"><p class="lbl">Hoy debés</p><p class="cifra num">${money(ENG.deudaTotal(S))}</p><p class="sub">${p.debtFree ? `Llegás a cero en <b class="resalte">${ENG.longLabel(p.debtFree)}</b>` : "Con estos números las deudas no terminan."}</p></div>
    <p class="pie-nota arriba">Cada monto es lo que vas a deber al terminar ese mes. Tocá uno para ver a quién le pagás.</p>
    ${sec("Los próximos 12 meses")}<div class="grupo">${prox.slice(0, 12).map(futuro).join("")}</div>
    ${luego.size ? sec("Después") + `<div class="grupo">${[...luego].map(([a, hs]) => { const u = prox.filter(r => anio2(r.k) === a).at(-1); return plegable("mma:" + a, `<div class="fila sin-ico"><div><span class="t">${a}</span><span class="s">${plural(hs.length, "mes", "meses")} · así terminás ese año</span></div><span class="der"><span class="m num">${u.debt <= 0.5 ? "En cero" : fmt0(u.debt)}</span>${chev()}</span></div>`, hs.join(""), "pago mas"); }).join("")}</div>` : ""}
    ${sec("Lo que ya pasó")}<div class="grupo">${monthKeys().slice().reverse().map(pasado).join("")}</div>${S.baselineNote ? `<p class="pie-nota">Tu primer plan: ${esc(S.baselineNote)}</p>` : ""}</div>`;
}
