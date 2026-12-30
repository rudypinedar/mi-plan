// Pantallas de la app con el plan de ejemplo, sin navegador: se cargan los archivos de js/ en un entorno mínimo.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ENG = require("../js/motor.js");
const CALC = require("../js/calculos.js");
const planEjemplo = require("./plan-ejemplo.js");
const { iniciar } = require("./ayuda.js");

const RAIZ = path.join(__dirname, ".."), leer = f => fs.readFileSync(path.join(RAIZ, f), "utf8");
const FUENTE = ["app.js", "graficas.js", "pantallas.js", "secciones.js", "detalles.js", "efectos.js"].map(f => leer("js/" + f)).join("\n");

// hoy: "AAAA-MM-DD". Devuelve lo que la app deja a mano, con el plan ya cargado.
function app(hoy, cambiar) {
  const nodo = () => ({ innerHTML: "", appendChild() {}, remove() {}, showModal() {}, close() {}, scrollIntoView() {}, dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, focus() {}, scrollIntoView() {}, className: "" });
  const nodos = {}, doc = Object.assign(nodo(), { documentElement: nodo(), body: nodo(), createElement: nodo, visibilityState: "visible", querySelector: q => /^#(main|hdr|dlg|toast)$/.test(q) ? nodos[q] = nodos[q] || nodo() : null });
  const oyen = {}; doc.addEventListener = (t, f) => (oyen[t] = oyen[t] || []).push(f);
  const [y, m, d] = hoy.split("-").map(Number), Real = Date;
  class Fecha extends Real { constructor(...a) { if (a.length) super(...a); else super(y, m - 1, d, 10); } static now() { return new Real(y, m - 1, d, 10).getTime(); } }
  const s = iniciar(planEjemplo()); if (cambiar) cambiar(s, s.months[s.current]);
  // Historial de mentira: guarda las marcas y avisa al regresar, como el navegador
  const oyeVentana = {}, marcas = [null], historial = { get state() { return marcas.at(-1); }, replaceState(x) { marcas[marcas.length - 1] = x; }, pushState(x) { marcas.push(x); }, go(n) { if (n < 0 && marcas.length + n > 0) { marcas.length += n; (oyeVentana.popstate || []).forEach(f => f({ hasUAVisualTransition: false })); } }, back() { this.go(-1); } };
  const bandeja = [], estados = [], ctx = { ENG, CALC, console, document: doc, navigator: { userAgent: "", platform: "" }, localStorage: { getItem: () => null, setItem() {} }, location: { search: "", pathname: "/", protocol: "http:" }, history: historial, MutationObserver: class { observe() {} }, URLSearchParams, setTimeout: () => 0, clearTimeout() {}, Date: Fecha,
    Datos: { bandeja: () => bandeja, estadosCuenta: () => estados, cambio() {}, clasificar(id) { bandeja.splice(bandeja.findIndex(x => x.id === id), 1); }, reabrirCargo(x) { bandeja.push(x); }, estado: () => ({ icono: "cloud_done", titulo: "", detalle: "" }) } };
  Object.assign(ctx, { window: ctx, addEventListener(t, f) { (oyeVentana[t] = oyeVentana[t] || []).push(f); }, matchMedia: () => ({ matches: false }), scrollTo() {}, scrollY: 0 });
  vm.createContext(ctx);
  vm.runInContext(FUENTE + `\n;globalThis.A = { poner(p) { S = p; viewMonth = p.current; cacheAvisos = null; }, unePuntos: h => unePuntos(h), ver(v) { view = v; render(); return document.querySelector("#main").innerHTML.replace(/\\u00a0/g, " "); }, plan: () => S, dia(x) { diaSel = x; },
    gruposPago, dineroDe, resumenSobres, avisos: () => { cacheAvisos = null; return avisos(); }, pagarGrupo, marcarIngreso, anotarCargo, undo, pagoCompleto, corto, cargoRepetido, mismoSobre, irA, mesVisto: () => viewMonth, verMes(k) { viewMonth = k; }, espiar(f) { dlgSpend = f; }, reponerPorFecha, volver, foco, movimientos, gastoDelMes, rutaPlan, rutaCuota, estadosLimpios, tarjetaDelEstado, borrarGasto, getProj, vistas: () => Object.keys(VISTAS), monthKeys };`, ctx);
  ctx.A.poner(s);
  // toca("pagar-grupo", { key }): lo mismo que tocar ese botón en la pantalla
  const toca = (act, datos) => { const b = { dataset: Object.assign({ act }, datos), matches: () => false }; oyen.click.forEach(f => f({ target: { closest: q => /data-act/.test(q) ? b : null }, preventDefault() {}, stopPropagation() {} })); };
  return Object.assign(ctx.A, { bandeja, estados, toca, historial, marcas: () => marcas.length - 1, vista: () => vm.runInContext("view", ctx), pestana: v => oyen.click.forEach(f => f({ target: { closest: () => ({ dataset: { view: v }, matches: () => false }) } })), mes: () => ctx.A.plan().months[ctx.A.plan().current] });
}
const dentro = (k, dia) => { const [y, m] = k.split("-").map(Number); return dia >= 20 ? `${y}-${String(m).padStart(2, "0")}-${dia}` : `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`; };
const K = iniciar(planEjemplo()).current, HOY = dentro(K, 28);

test("pantallas: todas se dibujan con el plan de ejemplo y sin huecos raros", () => {
  const a = app(HOY);
  for (const v of ["mes", "avisos", "dinero", "deben", "clasificar", "plan", "deudas", "fondos", "ajustes"]) {
    const h = a.ver(v);
    assert.ok(h.length > 80, `${v} salió vacía`);
    assert.ok(!/\bundefined\b|\bNaN\b|\[object /.test(h), `${v} muestra un dato roto: ${(h.match(/.{40}(undefined|NaN|\[object ).{20}/) || [""])[0]}`);
    assert.ok(!/\sstyle=|\son[a-z]+=/.test(h), `${v} lleva estilos o eventos en línea y la CSP los bloquea`);
  }
});

test("pantallas: lo que entra menos lo que va es lo mismo que dice el motor", () => {
  for (const cambiar of [null, (s, m) => { const e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, e.amount + 12.5, "de más"); },
    (s, m) => { m.items.push({ id: "dev", kind: "income", source: "income", name: "Ana te paga su entrada", amount: 40, paid: false }, { id: "gas", kind: "manual", source: "salary", name: "Entradas", cat: "Gustos", payWith: "Débito", amount: 40, paid: false }); }]) {
    const a = app(HOY, cambiar), d = a.dineroDe(a.mes());
    assert.equal(ENG.r2(d.entran - d.va), ENG.r2(ENG.totals(a.mes()).free));
  }
});

test("pantallas: lo que te devuelven no cuenta como ingreso", () => {
  const antes = app(HOY).dineroDe(app(HOY).mes()).entran;
  const a = app(HOY, (s, m) => m.items.push({ id: "dev", kind: "income", source: "income", name: "Beto · su parte de la cena", amount: 25, paid: true, paidAmount: 25 }));
  const d = a.dineroDe(a.mes());
  assert.equal(d.entran, antes); assert.equal(d.dev, 25); assert.equal(d.vuelve.length, 1);
});

test("pantallas: el total de una tarjeta incluye lo que hay que reponerle, y lo del corte siguiente va aparte", () => {
  let card, suma;
  const a = app(HOY, (s, m) => {
    card = s.debts.find(d => d.kind === "card" && !d.closed && d.due && d.payWith);
    const e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, 10.25, "súper", card.id);
    m.items.push({ id: "luego", kind: "manual", source: "salary", name: "Compra nueva", payWith: card.payWith, amount: 7, paid: false, vence: "2099-01-05" });
    m.items.push({ id: "rep", kind: "manual", source: "extra", tag: "reponer", name: "Reponer", payWith: card.payWith, debtId: card.id, debtSign: -1, amount: 3, paid: false });
    suma = m.items.filter(i => i.source === "salary" && !i.paid && !i.envelope && i.payWith === card.payWith && i.id !== "luego" && i.amount > 0).reduce((x, i) => x + i.amount, 0);
  });
  const gs = a.gruposPago(a.mes(), a.plan().current).filter(g => g.pw === card.payWith);
  assert.equal(gs.length, 2);
  assert.equal(gs[0].total, ENG.r2(suma + 10.25 + 3)); assert.equal(gs[1].total, 7);
  // "Ya pagué todo" marca ese grupo completo y se deshace de una vez
  const saldo = ENG.debtById(a.plan(), card.id).balance;
  a.pagarGrupo(a.mes(), a.plan().current, gs[0].key);
  const quedan = a.gruposPago(a.mes(), a.plan().current).filter(g => g.pw === card.payWith);
  assert.equal(quedan.map(g => g.total).join(), "7");
  a.undo();
  assert.equal(ENG.debtById(a.plan(), card.id).balance, saldo);
  assert.equal(a.gruposPago(a.mes(), a.plan().current).filter(g => g.pw === card.payWith).length, 2);
});

test("pantallas: lo comprado con tarjeta después del corte no sale como que vence ya", () => {
  const [y, mm] = K.split("-").map(Number); let card;
  const a = app(HOY, (s, m) => {
    card = s.debts.find(d => d.kind === "card" && !d.closed && d.payWith); card.cut = 3; card.due = 28;
    if (s.diasPago && s.diasPago.pagos) delete s.diasPago.pagos[card.payWith];
    m.items = m.items.filter(i => i.envelope || i.payWith !== card.payWith);
    const e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, 43.35, "Súper", card.id); e.spent.at(-1).fecha = `${K}-20`;
    m.items.push({ id: "rep", kind: "manual", source: "extra", tag: "reponer", name: "Reponer", payWith: card.payWith, debtId: card.id, debtSign: -1, amount: 5, paid: false });
    e.spent.push({ id: "viejo", at: `${K}-21T18:00:00.000Z`, amount: 5, note: "Parqueo", cardId: card.id, repuesto: "rep" });
  });
  const g = a.gruposPago(a.mes(), K).filter(x => x.pw === card.payWith && (x.rep.length || x.items.some(i => i.id === "rep")));
  assert.equal(g.length, 1); assert.deepEqual([g[0].due.getMonth() + 1, g[0].due.getDate()], [mm % 12 + 1, 28]);
  assert.ok(!a.avisos().some(x => x.id === "pago:" + g[0].key), "no es urgente");
});

test("pantallas: lo que te queda y el límite de la semana salen de los mismos sobres", () => {
  const a = app(HOY, (s, m) => { m.items.push({ id: "fiesta", kind: "manual", source: "salary", envelope: true, name: "Fiesta", payWith: "Débito", amount: 90, paid: false, spent: [] }); });
  const r = a.resumenSobres(a.mes()), w = CALC.limiteSemanal(a.plan(), HOY);
  assert.equal(r.queda, w.quedaMes); assert.equal(r.aparte.map(x => x.name).join(), "Fiesta");
});

test("pantallas: los avisos van por urgencia y uno pasado no se repite", () => {
  const a = app(HOY, (s, m) => { const e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, e.amount + 30, "x"); s.meDeben = [{ id: "d", persona: "Ana", concepto: "", monto: 20, fecha: HOY, abonos: [] }]; });
  const xs = a.avisos(), ids = xs.map(x => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(xs.map(x => x.nivel), xs.map(x => x.nivel).slice().sort());
  assert.ok(ids.some(i => i.startsWith("sobre:"))); assert.ok(ids.includes("deben"));
});

test("pantallas: clasificar un cargo guarda de dónde salió y al deshacer vuelve a la bandeja", () => {
  const a = app(HOY), x = { id: "c1", fecha: HOY + " 12:00", monto: "8.40", comercio: "TIENDA UNO", tarjeta: "" }; a.bandeja.push(x);
  const e = a.mes().items.find(i => i.envelope), n = (e.spent || []).length;
  a.anotarCargo(x, "env:" + e.id, 8.4);
  const g = a.mes().items.find(i => i.id === e.id).spent.at(-1);
  assert.equal(g.cargo, "c1"); assert.equal(g.amount, 8.4); assert.equal(a.bandeja.length, 0);
  a.undo();
  assert.equal((a.mes().items.find(i => i.id === e.id).spent || []).length, n); assert.equal(a.bandeja.length, 1);
});

test("pantallas: 'ya me pagó' marca también el movimiento del mes al que está ligado", () => {
  const a = app(HOY, (s, m) => { m.items.push({ id: "inc", kind: "income", source: "income", name: "Ana te paga su entrada", amount: 40, paid: false }); s.meDeben = [{ id: "d", persona: "Ana", concepto: "Entrada", monto: 40, fecha: HOY, abonos: [], ref: { mes: s.current, id: "inc", kind: "income", nombre: "Ana te paga su entrada" } }]; });
  a.pagoCompleto("d");
  assert.equal(a.mes().items.find(i => i.id === "inc").paid, true);
  assert.equal(CALC.resumenMeDeben(a.plan(), HOY).total, 0);
});

// ---------- fallas que ya pasaron una vez ----------
const tarjeta = s => s.debts.find(d => d.kind === "card" && !d.closed && d.payWith);
// Tarjeta con corte el 3 y pago el 28, sin otros pagos en el mes
function soloTarjeta(s, m) { const c = tarjeta(s); c.cut = 3; c.due = 28; if (s.diasPago && s.diasPago.pagos) delete s.diasPago.pagos[c.payWith]; m.items = m.items.filter(i => i.envelope || i.payWith !== c.payWith); return c; }
const gasta = (s, m, c, monto, fecha) => { const e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, monto, "Súper", c.id); e.spent.at(-1).fecha = fecha; };

test("pantallas: compras de cortes distintos se reponen en fechas distintas", () => {
  let c; const K2 = ENG.keyAdd(K, 1), a = app(HOY, (s, m) => { c = soloTarjeta(s, m); gasta(s, m, c, 18.5, `${K}-20`); gasta(s, m, c, 20, `${K2}-10`); });
  const gs = () => a.gruposPago(a.mes(), K).filter(g => g.pw === c.payWith);
  assert.equal(gs().map(g => g.total).join(), "18.5,20");
  a.toca("pagar-grupo", { key: gs()[0].key });
  assert.equal(gs().map(g => g.total).join(), "20", "solo se repuso lo del primer corte");
  a.toca("reponer", { card: c.id, f: a.reponerPorFecha(a.mes(), K)[0].f });
  assert.equal(gs().length, 0);
});

test("pantallas: 'Ya pagué todo' no marca lo que vence otro día, y el aviso no depende del día elegido", () => {
  const a = app(HOY, (s, m) => m.items.push(...[["p1", 30, HOY], ["p2", 12, HOY], ["p3", 45, dentro(K, 15)]].map(([id, amount, vence]) => ({ id, kind: "manual", source: "salary", name: "Cuota " + id, payWith: "ANA", amount, paid: false, vence }))));
  const pag = () => a.mes().items.filter(i => i.payWith === "ANA" && i.paid).map(i => i.id).join();
  const av = a.avisos().find(x => x.pw === "ANA"); assert.equal(av.m, 42);
  a.dia(new Date(+K.slice(0, 4), +K.slice(5) - 1, 21).toDateString()); // otro día elegido en la lista
  a.toca(av.acc.act, { key: av.acc.key });
  assert.equal(pag(), "p1,p2");
});

test("pantallas: con un día elegido, el botón marca solo lo de ese día", () => {
  let c; const a = app(HOY, (s, m) => { c = soloTarjeta(s, m); m.items.push(...[["p1", dentro(K, 28)], ["p2", dentro(K, 29)]].map(([id, vence]) => ({ id, kind: "manual", source: "salary", name: id, payWith: c.payWith, amount: 9, paid: false, vence }))); });
  const [y, mo] = K.split("-").map(Number), d = new Date(y, mo - 1, 29).toDateString(), g = a.gruposPago(a.mes(), K, d).find(x => x.pw === c.payWith);
  assert.equal(g.total, 9); a.toca("pagar-grupo", { key: g.key, dia: g.dia });
  assert.equal(a.mes().items.filter(i => i.payWith === c.payWith && i.paid).map(i => i.id).join(), "p2");
});

test("pantallas: lo que se paga con dinero de otro sale una vez, aunque ya no quede nada más por pagarle", () => {
  let c; const a = app(HOY, (s, m) => { c = soloTarjeta(s, m); m.items.push({ id: "ap", kind: "manual", source: "extra", name: "Ana → tarjeta", payWith: c.payWith, debtId: c.id, amount: 33, paid: false }); });
  const g = a.gruposPago(a.mes(), K).filter(x => x.pw === c.payWith);
  assert.equal(g.length, 1); assert.deepEqual([g[0].n, g[0].total, g[0].aparte.length], [0, 0, 1]);
  assert.ok(a.ver("mes").includes("Aparte, con dinero que te devuelven")); assert.ok(!a.avisos().some(x => x.pw === c.payWith));
});

test("pantallas: desmarcar una reposición que ya venía en el plan no la borra", () => {
  let c; const a = app(HOY, (s, m) => { c = soloTarjeta(s, m); m.items.push({ id: "rep", kind: "manual", source: "extra", tag: "reponer", name: "Reponer", note: "Gastos del día a día con la tarjeta", payWith: c.payWith, debtId: c.id, debtSign: -1, amount: 60, paid: false }); gasta(s, m, c, 5, HOY); });
  const saldo = ENG.debtById(a.plan(), c.id).balance, rep = () => a.mes().items.find(i => i.id === "rep");
  a.toca("toggle", { id: "rep" }); assert.equal(rep().paid, true); a.toca("toggle", { id: "rep" });
  assert.equal(rep().paid, false); assert.equal(rep().amount, 60); assert.equal(ENG.debtById(a.plan(), c.id).balance, saldo);
  // La que creó la app sí se quita: el gasto vuelve a estar por reponer
  a.toca("reponer", { card: c.id }); const nueva = a.mes().items.find(i => i.porApp); a.toca("toggle", { id: nueva.id });
  assert.ok(!a.mes().items.some(i => i.porApp)); assert.equal(a.reponerPorFecha(a.mes(), K)[0].total, 5);
});

test("pantallas: 'Es el mismo' pasa el gasto a la tarjeta que dice el banco", () => {
  let c, e; const a = app(HOY, (s, m) => { c = tarjeta(s); e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, 37.45, "TIENDA UNO"); e.spent.at(-1).fecha = HOY; });
  a.bandeja.push({ id: "c1", fecha: HOY + " 12:00", monto: "37.45", comercio: "TIENDA UNO", tarjeta: c.digits });
  const saldo = ENG.debtById(a.plan(), c.id).balance, h = a.ver("clasificar");
  assert.ok(h.includes("El banco dice que fue con")); a.toca("es-mismo", { id: "c1" });
  const gs = a.mes().items.find(i => i.id === e.id).spent;
  assert.equal(gs.length, 1); assert.equal(gs[0].cardId, c.id); assert.equal(ENG.debtById(a.plan(), c.id).balance, ENG.r2(saldo + 37.45));
  a.undo(); assert.equal(ENG.debtById(a.plan(), c.id).balance, saldo); assert.equal(a.bandeja.length, 1);
});

test("pantallas: dos toques seguidos no anotan un cargo dos veces", () => {
  const a = app(HOY), x = { id: "c1", fecha: HOY + " 12:00", monto: "8.40", comercio: "TIENDA", tarjeta: "" }, e = a.mes().items.find(i => i.envelope), n = (e.spent || []).length; a.bandeja.push(x);
  a.anotarCargo(x, "env:" + e.id, 8.4); a.anotarCargo(x, "env:" + e.id, 8.4);
  assert.equal(a.mes().items.find(i => i.id === e.id).spent.length, n + 1);
});

test("pantallas: fuera de Mes, '+' anota en el mes en curso; y Avisos nunca queda en otro mes", () => {
  const viejo = ENG.keyAdd(K, -1), a = app(HOY, s => { s.months[viejo] = { items: [], closed: true }; }); let va; a.espiar(k => { va = k; });
  a.verMes(viejo); a.irA("deudas"); a.toca("spend"); assert.equal(va, K);
  a.irA("mes"); a.verMes(viejo); a.toca("spend"); assert.equal(va, viejo);
  a.toca("flujo"); const it = a.plan().months[K].items.find(i => !i.envelope && !i.paid && i.amount > 0);
  a.verMes(K); a.toca("toggle", { id: it.id }); a.irA("avisos"); a.undo(); assert.equal(a.mesVisto(), K);
});

test("pantallas: 'Qué se paga con cada ingreso' trae su contenido al abrirlo", () => {
  const a = app(HOY), antes = a.ver("dinero"); a.toca("flujo"); const abierto = a.ver("dinero");
  assert.ok(antes.includes('data-act="flujo" aria-expanded="false"')); assert.ok(abierto.length > antes.length + 500);
});

test("pantallas: si llega un plan nuevo mientras anotás, el gasto cae en el sobre de ese plan", () => {
  const a = app(HOY), viejo = JSON.parse(JSON.stringify(a.mes())), e = viejo.items.find(i => i.envelope), s2 = JSON.parse(JSON.stringify(a.plan()));
  s2.months[K].items.find(i => i.id === e.id).id = "otro-id"; a.poner(s2);
  assert.equal(a.mismoSobre(K, viejo, e.id), s2.months[K].items.find(i => i.id === "otro-id"));
});

// ---------- páginas de detalle (js/detalles.js) ----------
const roto = h => (h.match(/.{0,40}(\bundefined\b|\bNaN\b|\[object |Infinity).{0,20}/) || [""])[0];
const estado = (tarjeta, corte, contado) => ({ banco: "Banco", tarjeta, fecha_corte: corte, fecha_pago: "2030-02-05", pago_minimo: "5.00", pago_contado: contado, archivo: "https://drive.google.com/file/d/x/view" });

test("detalles: cada deuda, fondo, sobre y mes tiene su página, sin huecos raros ni texto que se ejecute", () => {
  const a = app(HOY, (s, m) => {
    for (const x of [...s.debts, ...s.funds]) { x.name += " <i>"; x.note = "nota <i>"; }
    s.debts[0].facts = [["Dato <i>", "valor <i>"]]; s.debts[0].extraInfo = "<i>";
    s.funds[1].history = [{ at: HOY, amount: -20, note: "uso <i>" }];
    const e = m.items.find(i => i.envelope), t = s.debts.find(d => d.kind === "card");
    ENG.anotarGasto(s, e, 12.5, "Tienda <i>", t.id); ENG.anotarGasto(s, e, 3, "", null);
    for (const i of m.items.filter(i => !i.envelope).slice(0, 6)) { i.paid = true; i.paidAmount = i.amount; i.paidAt = HOY; }
  });
  a.estados.push(estado("0001", "2030-01-10", "80.00"), estado("9999", "2030-01-10", ""));
  const mira = (v, datos, que) => {
    Object.assign(a.foco, { movN: 40 }, datos); const h = a.ver(v);
    assert.ok(h.length > 150, `${que} salió vacía`); assert.equal(roto(h), "", que); assert.ok(!/<i>/.test(h), `${que} deja pasar código`);
    assert.ok(!/\sstyle=|\son[a-z]+=/.test(h), `${que} lleva estilos o eventos en línea`); assert.ok(!/ya no está en tu plan/.test(h), `${que} no encontró su dato`);
  };
  for (const d of a.plan().debts) for (const tab of ["resumen", "meses", "estados", "movs", "datos"]) for (const modo of ["plan", "cuota"]) mira("deuda", { deuda: d.id, tab, modo }, `${d.name} · ${tab} · ${modo}`);
  for (const f of a.plan().funds) mira("fondo", { fondo: f.id }, f.name);
  for (const k of a.monthKeys()) { mira("gastos", { gasMes: k }, "gastos " + k); for (const i of a.plan().months[k].items.filter(i => i.envelope)) mira("sobre", { sobre: i.id, sobreMes: k }, i.name); }
  for (const movTipo of ["todo", "gasto", "pago"]) mira("movimientos", { movTipo, movMes: "", movQ: "" }, "movimientos " + movTipo);
  mira("estados", {}, "estados"); mira("meses", {}, "mes a mes");
});

test("detalles: si lo que mirabas ya no existe, lo dice en vez de fallar", () => {
  const a = app(HOY);
  for (const [v, datos] of [["deuda", { deuda: "nada" }], ["fondo", { fondo: "nada" }], ["sobre", { sobre: "nada", sobreMes: "1999-01" }]]) { Object.assign(a.foco, datos); assert.match(a.ver(v), /ya no está en tu plan/); }
});

test("detalles: 'En qué se va' suma lo mismo que el mes, sin contar dos veces lo comprado con tarjeta", () => {
  const a = app(HOY, (s, m) => {
    const t = s.debts.find(d => d.kind === "card" && d.payWith), e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, 30, "súper", t.id);
    for (const i of m.items.filter(i => i.source === "salary" && !i.envelope).slice(0, 4)) { i.paid = true; i.paidAmount = i.amount; }
  });
  const suma = () => ENG.r2([...a.gastoDelMes(a.plan().current).values()].reduce((x, y) => x + y.total, 0)), antes = suma();
  assert.equal(antes, ENG.r2(ENG.totals(a.mes()).paid));
  const r = a.reponerPorFecha(a.mes(), a.plan().current)[0]; a.toca("reponer", { card: r.cardId, f: r.f });
  assert.ok(a.mes().items.some(i => i.tag === "reponer" && i.paid), "no se anotó la reposición"); assert.equal(suma(), antes);
});

test("detalles: la tabla de cuotas es la de un préstamo normal y termina en cero", () => {
  const a = app(HOY, s => s.debts.push({ id: "ej", kind: "loan", name: "Ejemplo", balance: 1000, initial: 1000, rate: 0.12, cuota: 98.85, portion: 88.85, start: "2030-01", due: 15 }));
  const xs = a.rutaCuota(a.plan().debts.find(d => d.id === "ej")), suma = c => ENG.r2(xs.reduce((x, r) => x + r[c], 0));
  assert.equal(xs.length, 12); assert.equal(xs[0].int, 10); assert.equal(xs[0].bal, 921.15); assert.equal(xs[0].pay, 98.85);
  assert.ok(Math.abs(suma("int") - 66.19) < 0.05, `intereses ${suma("int")}`); assert.equal(suma("seg"), 120);
  assert.equal(ENG.r2(suma("pay") - suma("int") - suma("seg")), 1000); assert.equal(xs.at(-1).bal, 0); assert.ok(xs.at(-1).fin);
});

test("detalles: una cuota que no cubre ni los intereses no arma una tabla sin fin", () => {
  const a = app(HOY, s => s.debts.push({ id: "ej", kind: "loan", name: "Ejemplo", balance: 1000, initial: 1000, rate: 0.36, cuota: 20, start: "2030-01" }));
  assert.equal(a.rutaCuota(a.plan().debts.find(d => d.id === "ej")).length, 0);
});

test("detalles: el mes a mes del plan coincide con la proyección del motor", () => {
  const a = app(HOY), p = a.getProj();
  for (const d of a.plan().debts) { const xs = a.rutaPlan(d, p); for (const r of xs.slice(1)) assert.equal(r.bal, p.rows.find(x => x.k === r.k).by[d.id] ?? 0, d.name + r.k); if (xs.length) assert.ok(xs.at(-1).fin || xs.at(-1).k === p.rows.at(-1).k, d.name + " se corta antes de tiempo"); }
});

test("detalles: movimientos trae lo gastado y lo pagado, y el buscador no pide tildes", () => {
  const a = app(HOY, (s, m) => { const e = m.items.find(i => i.envelope); ENG.anotarGasto(s, e, 18.35, "Panadería (27 ene)", null); const i = m.items.find(i => i.source === "salary" && !i.envelope); i.paid = true; i.paidAmount = i.amount; i.paidAt = HOY; });
  const xs = a.movimientos(); assert.equal(xs.filter(x => x.tipo === "gasto").length, 1); assert.equal(xs.filter(x => x.tipo === "pago").length, 1);
  assert.equal(xs[0].t === "Panadería" || xs[1].t === "Panadería", true);
  Object.assign(a.foco, { movTipo: "todo", movMes: "", movQ: "panaderia", movN: 40 }); assert.match(a.ver("movimientos"), /1 movimiento · \$18\.35 en gastos/);
  a.foco.movQ = "18.35"; assert.match(a.ver("movimientos"), /1 movimiento/); a.foco.movQ = "zzz"; assert.match(a.ver("movimientos"), /No hay movimientos/);
});

test("detalles: un estado de cuenta que llegó dos veces sale una, y la tarjeta que cambió de número conserva los suyos", () => {
  const a = app(HOY, s => { s.debts.find(d => d.id === "tA").facts = [["Tarjetas", "Principal •••• 0001 (antes 4321) · adicional •••• 8765"], ["Límite", "$7777"]]; });
  a.estados.push(estado("0001", "2030-01-10", "80.00"), estado("0001", "2030-01-10", "81.00"), estado("4321", "2029-12-10", "70.00"));
  assert.deepEqual(Array.from(a.estadosLimpios(), e => e.pago_contado), ["81.00", "70.00"]);
  for (const n of ["0001", "4321", "8765"]) assert.equal(a.tarjetaDelEstado(n).id, "tA");
  for (const n of ["7777", "", "9999", ".*"]) assert.equal(a.tarjetaDelEstado(n), null);
  Object.assign(a.foco, { deuda: "tA", tab: "estados" }); assert.equal((a.ver("deuda").match(/Ver el PDF/g) || []).length, 2);
});

test("detalles: un enlace que no es de Drive no se vuelve botón", () => {
  const a = app(HOY); a.estados.push(Object.assign(estado("0001", "2030-01-10", "80.00"), { archivo: "javascript:alert(1)" })); assert.ok(!/<a /.test(a.ver("estados")));
});

test("detalles: borrar un gasto baja también la tarjeta y se puede deshacer", () => {
  let id; const a = app(HOY, (s, m) => { const e = m.items.find(i => i.envelope); id = e.id; ENG.anotarGasto(s, e, 25, "súper", "tA"); });
  const saldo = () => ENG.debtById(a.plan(), "tA").balance, sobre = () => a.mes().items.find(i => i.id === id), con = saldo();
  a.toca("gasto-borrar", { k: a.plan().current, id, g: sobre().spent[0].id }); assert.equal(sobre().spent.length, 0); assert.equal(saldo(), ENG.r2(con - 25));
  a.undo(); assert.equal(sobre().spent.length, 1); assert.equal(saldo(), con);
});

test("detalles: al volver encontrás la página como la dejaste", () => {
  const a = app(HOY), [x, y] = a.plan().debts; a.ver("deudas");
  a.toca("debt", { id: x.id }); a.toca("deu-tab", { v: "datos" }); a.irA("deuda", { deuda: y.id, tab: "resumen" }); assert.equal(a.foco.deuda, y.id);
  a.volver(); assert.equal(a.foco.deuda, x.id); assert.equal(a.foco.tab, "datos");
});

test("pantallas: cada botón tiene quien lo atienda y cada pantalla existe", () => {
  const js = FUENTE + leer("index.html"), casos = new Set([...FUENTE.matchAll(/case "([a-z0-9-]+)"/g)].map(m => m[1]));
  const actos = new Set([...js.matchAll(/data-act="([a-z0-9-]+)"/g)].map(m => m[1]).concat([...FUENTE.matchAll(/\bact: "([a-z0-9-]+)"/g)].map(m => m[1])));
  assert.deepEqual([...actos].filter(x => !casos.has(x) && !x.startsWith("notif-")), []);
  const vistas = new Set([...FUENTE.match(/const VISTAS = \{[^\n]*/)[0].matchAll(/(\w+): \(\)/g)].map(m => m[1]));
  const van = [...js.matchAll(/data-(?:ir|view)="([a-z]+)"/g)].map(m => m[1]).concat([...FUENTE.matchAll(/\bir: "([a-z]+)"/g)].map(m => m[1]));
  assert.deepEqual([...new Set(van)].filter(x => !vistas.has(x)), []);
});

test("archivos: la copia sin señal trae todo lo que pide la página y los colores existen", () => {
  const html = leer("index.html"), base = JSON.parse(leer("sw.js").match(/const BASE = (\[[^\]]*\])/)[1]);
  const pide = [...html.matchAll(/(?:src|href)="((?!https?:)[^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(pide.filter(f => !base.includes(f)), [], "faltan en BASE de sw.js");
  assert.deepEqual(base.filter(f => f !== "./" && !fs.existsSync(path.join(RAIZ, f))), [], "sw.js guarda archivos que no existen");
  for (const i of JSON.parse(leer("manifest.json")).icons) assert.ok(fs.existsSync(path.join(RAIZ, i.src)), i.src);
  const css = leer("css/app.css"), tok = leer("css/tokens.css"), hay = new Set([...(css + tok).matchAll(/(--[a-z0-9-]+)\s*:/g)].map(m => m[1]).concat(["--x", "--d", "--c"]));
  assert.deepEqual([...new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map(m => m[1]))].filter(v => !hay.has(v)), [], "variables sin definir");
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/#[a-zA-Z][\w-]*/g, "")), "app.css trae un color suelto: va en tokens.css");
});

test("navegación: el gesto de regresar hace lo mismo que la flecha, y cambiar de sección limpia el camino", () => {
  const a = app(HOY); a.ver("mes");
  a.irA("ajustes"); a.irA("notificaciones"); assert.equal(a.vista(), "notificaciones"); assert.equal(a.marcas(), 2);
  a.historial.back(); assert.equal(a.vista(), "ajustes", "gesto"); assert.equal(a.marcas(), 1);
  a.volver(); assert.equal(a.vista(), "mes", "flecha"); assert.equal(a.marcas(), 0, "no quedan pasos de más");
  a.irA("ajustes"); a.irA("deben"); a.pestana("fondos"); assert.equal(a.vista(), "fondos", "la pestaña manda"); assert.equal(a.marcas(), 0);
  a.irA("movimientos"); a.volver(); assert.equal(a.vista(), "fondos");
});

test("textos: el punto no queda suelto al inicio del renglón y lo escrito en un campo no cambia", () => {
  const a = app(HOY), u = h => a.unePuntos(h);
  assert.equal(u("<b>Vence hoy · 13 pagos</b>"), "<b>Vence hoy\u00a0· 13\u00a0pagos</b>");
  const campo = '<input value="Sofi · 3 cuotas"><button data-act="x" data-id="a · b">Listo</button>';
  assert.equal(u(campo), campo, "lo que se guarda queda igual");
});

test("pagos grandes: las pantallas dicen que el fondo guarda y en qué meses paga", () => {
  const a = app(HOY, s => {
    s.funds.push({ id: "abono", name: "Ahorro para pagos grandes", balance: 120, target: null, schedule: [], soltar: [5, 11] });
    s.funds.find(f => f.id === "emerg").sobraHasta = ENG.keyAdd(s.current, 3); s.order = ["fund:abono", "fund:emerg", ...s.order.filter(x => !x.startsWith("fund:"))];
  });
  const dice = /Guarda lo que sobra y lo paga a tus deudas en mayo y noviembre/, limpio = (v, h) => assert.ok(!/\bundefined\b|\bNaN\b|\$0<\/small>/.test(h), `${v} muestra un dato roto`);
  assert.match(a.ver("fondos"), /Guarda lo que sobra/); a.foco.fondo = "abono"; assert.match(a.ver("fondo"), dice); limpio("fondos", a.ver("fondos"));
  assert.match(a.ver("deudas"), /aquí va lo que sobra cada mes/); limpio("deudas", a.ver("deudas"));
  a.toca("order-mode", {}); assert.match(a.ver("deudas"), dice); assert.match(a.ver("deudas"), /Recibe lo que sobre hasta/);
});

test("gráficas: la torta reparte el total completo y cada grupo guarda su color", () => {
  const a = app(HOY, (s, m) => { for (const i of m.items.filter(i => i.source === "salary" && !i.envelope).slice(0, 6)) { i.paid = true; i.paidAmount = i.amount; } });
  for (const v of ["mes", "dinero", "gastos", "deudas"]) {
    const h = a.ver(v), arcos = [...h.matchAll(/class="t-arco gc(\d)"[^>]*stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset="(-?[\d.]+)"/g)];
    assert.ok(arcos.length > 1, `${v} no trae torta`);
    // Cada pedazo empieza donde termina el anterior y el último cierra la vuelta
    const vuelta = +arcos[0][3], fin = -arcos.at(-1)[4] + +arcos.at(-1)[2]; assert.ok(Math.abs(vuelta - fin) < 3, `${v}: la torta no cierra`);
    assert.ok(!/\sstyle=|\son[a-z]+=/.test(h), `${v} lleva estilos en línea`);
  }
  const d = a.dineroDe(a.mes()); assert.equal(d.destinos.map(x => x.c).join(), [...new Set(d.destinos.map(x => x.c))].sort().join(), "un color se repite o cambia de lugar");
  assert.equal(ENG.r2(d.destinos.reduce((x, y) => x + y.total, 0)), d.va);
});

test("gráficas: las columnas del plan empiezan en lo que debés hoy y terminan en lo que dice la proyección", () => {
  const a = app(HOY), h = a.ver("plan"), p = a.getProj(), col = h.match(/data-col="anios"[\s\S]*?<\/svg>/); assert.ok(col, "el plan no trae columnas");
  const f0 = n => "$" + Math.round(n).toLocaleString("en-US"), dice = col[0].match(/aria-label="([^"]+)"/)[1];
  assert.ok(dice.includes(`Hoy: ${f0(ENG.deudaTotal(a.plan()))}`), dice); if (p.debtFree) assert.match(dice, /: \$0\.$/);
});

test("dinero: lo que ya tenés no pide marcarlo, solo lo que falta por llegar", () => {
  const a = app(HOY, (s, m) => { m.items.push({ id: "sob", kind: "carry", source: "income", name: "Sobrante del mes anterior", amount: 50, paid: false }); ENG.recibirLoQueYaTiene(s, m); }), h = a.ver("dinero");
  assert.match(h, /Te quedó del mes pasado/); assert.ok(!/marcalo/i.test(h));
});
