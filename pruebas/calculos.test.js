// Pruebas de js/calculos.js (límite semanal, gastos repetidos, me deben y metas).
// Solo datos inventados: el plan de ejemplo empieza el 20 ene 2030, que es domingo.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const CALC = require("../js/calculos.js");
const { ENG, clonar, iniciar, planes, pagarTodo, problemas, quedaDestino, planEjemplo } = require("./ayuda.js");

const FECHA = "2030-01-01T00:00:00.000Z";
const nuevo = () => iniciar(planEjemplo());
const sobre = (s, recId) => s.months[s.current].items.find(i => i.recId === recId);
// Gasto a mediodía de El Salvador (18:00 UTC)
const gasta = (s, recId, monto, fecha, extra) => { const g = Object.assign({ id: ENG.uid(), amount: monto, note: "" }, fecha ? { at: fecha + "T18:00:00.000Z" } : {}, extra); sobre(s, recId).spent.push(g); return g; };
const deSobre = (l, recId) => l.sobres.find(x => x.recId === recId);
// Todo número tiene que ser finito y no negativo
function sanos(o, ruta = "") {
  for (const [k, v] of Object.entries(o || {})) {
    if (typeof v === "number") assert.ok(Number.isFinite(v) && v >= 0, `${ruta}.${k} = ${v}`);
    else if (v && typeof v === "object") sanos(v, `${ruta}.${k}`);
  }
}

// ---------- 1) límite de la semana ----------
test("semana: reparte lo que queda por día hasta el 19 y resta lo gastado", () => {
  const s = nuevo(); gasta(s, "super", 20, "2030-01-22");
  const l = CALC.limiteSemanal(s, "2030-01-23");
  assert.deepEqual([l.mes, l.desde, l.hasta, l.diasSemana, l.diasMes, l.diasQuedan], ["2030-01", "2030-01-21", "2030-01-27", 7, 30, 5]);
  assert.deepEqual([l.disponible, l.limite, l.gastado, l.queda, l.pasado, l.porDia, l.quedaMes], [300, 70, 20, 50, 0, 10, 280]);
  assert.deepEqual([deSobre(l, "gas").limite, deSobre(l, "gas").queda], [23.33, 23.33]);
  assert.deepEqual([deSobre(l, "super").limite, deSobre(l, "super").queda], [46.67, 26.67]);
  sanos(l);
});

test("semana: lo gastado antes baja el límite de las semanas que quedan", () => {
  const s = nuevo(); gasta(s, "super", 60, "2030-01-20");
  const l = CALC.limiteSemanal(s, "2030-01-27");
  assert.equal(deSobre(l, "super").disponible, 140); assert.equal(deSobre(l, "super").limite, 32.67);
  assert.deepEqual([l.limite, l.gastado, l.diasQuedan], [56, 0, 1]);
});

test("semana: un sobre que ya se pasó queda en $0 y lo que se pasó baja el total", () => {
  const s = nuevo(); gasta(s, "gas", 130, "2030-01-20");
  const l = CALC.limiteSemanal(s, "2030-01-22"), g = deSobre(l, "gas");
  assert.deepEqual([g.disponible, g.limite, g.queda, g.pasado, g.pasadoMes, g.quedaMes], [0, 0, 0, 0, 30, 0]);
  assert.deepEqual([l.disponible, l.pasadoAntes, l.quedaMes], [170, 30, 170]);
  assert.equal(l.limite, 39.67); // 46.67 del súper − 7.00 de la parte que se pasó
  gasta(s, "gas", 12, "2030-01-22");
  const l2 = CALC.limiteSemanal(s, "2030-01-22");
  assert.equal(deSobre(l2, "gas").pasado, 12); assert.equal(l2.queda, 27.67);
  gasta(s, "super", 400, "2030-01-22");
  const l3 = CALC.limiteSemanal(s, "2030-01-22"); sanos(l3);
  assert.deepEqual([l3.queda, l3.porDia, l3.quedaMes], [0, 0, 0]); assert.equal(l3.pasado, 372.33);
});

test("semana: pasarse solo en la semana no es pasarse en el mes", () => {
  const s = nuevo(); gasta(s, "gas", 40, "2030-01-22");
  const g = deSobre(CALC.limiteSemanal(s, "2030-01-22"), "gas");
  assert.deepEqual([g.queda, g.pasado, g.pasadoMes, g.quedaMes], [0, 16.67, 0, 60]);
});

test("semana: se corta el 19 y vuelve a empezar el 20", () => {
  const s = nuevo();
  const d1 = CALC.limiteSemanal(s, "2030-01-20"); // domingo: la primera semana dura un día
  assert.deepEqual([d1.desde, d1.hasta, d1.diasSemana, d1.diasMes], ["2030-01-20", "2030-01-20", 1, 31]);
  gasta(s, "super", 50, "2030-02-10");
  const fin = CALC.limiteSemanal(s, "2030-02-19"); // último día: queda todo lo del mes
  assert.deepEqual([fin.desde, fin.hasta, fin.diasSemana, fin.diasQuedan], ["2030-02-18", "2030-02-19", 2, 1]);
  assert.deepEqual([fin.limite, fin.queda, fin.porDia, fin.quedaMes], [250, 250, 250, 250]);
  assert.equal(CALC.limiteSemanal(s, "2030-02-20"), null, "el 20 ya es otro mes del plan");
  pagarTodo(s, s.current); ENG.cerrarMes(s, s.current, { iniciarSiguiente: true, ahora: FECHA });
  const otro = CALC.limiteSemanal(s, "2030-02-20"); // miércoles
  assert.deepEqual([otro.mes, otro.desde, otro.hasta, otro.diasSemana, otro.gastado, otro.disponible], ["2030-02", "2030-02-20", "2030-02-24", 5, 0, 300]);
});

test("semana: gasto sin fecha cuenta como gastado antes; el de fecha adelantada, en esta", () => {
  const s = nuevo(); gasta(s, "super", 50, null); gasta(s, "gas", 5, "2030-02-10"); gasta(s, "gas", 1, null, { at: "sin fecha" });
  const l = CALC.limiteSemanal(s, "2030-01-22");
  assert.equal(l.sinFecha, 2);
  assert.deepEqual([deSobre(l, "super").disponible, deSobre(l, "super").gastado], [150, 0]);
  assert.deepEqual([deSobre(l, "gas").disponible, deSobre(l, "gas").gastado], [99, 5]);
  assert.equal(l.quedaMes, 244);
});

test("fecha del gasto: la del banco, la escrita entre paréntesis o cuando se anotó (hora de El Salvador)", () => {
  assert.equal(CALC.fechaGasto({ at: "2030-01-28T04:30:00.000Z" }), "2030-01-27", "10:30 p. m. del 27 en El Salvador");
  assert.equal(CALC.fechaGasto({ at: "2030-01-28T18:00:00.000Z", note: "Mercado (24 ene, otra tarjeta) · frutas" }), "2030-01-24");
  assert.equal(CALC.fechaGasto({ at: "2030-01-05T18:00:00.000Z", note: "Regalo (30 dic)" }), "2029-12-30", "cruza el año");
  assert.equal(CALC.fechaGasto({ at: "2030-01-28T18:00:00.000Z", note: "Entradas (15 mar)" }), "2030-01-28", "una fecha futura no es la de la compra");
  assert.equal(CALC.fechaGasto({ at: "2030-01-28T18:00:00.000Z", note: "(24 ene)", fecha: "2030-01-23 14:05" }), "2030-01-23");
  assert.equal(CALC.fechaGasto({ at: "2030-01-28T18:00:00.000Z", fecha: "2030-02-31" }), "2030-01-28", "fecha que no existe");
  assert.equal(CALC.fechaGasto({}), null); assert.equal(CALC.fechaGasto(null), null);
});

test("semana: los sobres puntuales no inflan el límite, salvo que se marque", () => {
  const s = nuevo(), k = s.current;
  s.oneoffs.push({ id: "fiesta", month: k, name: "Fiesta", cat: "Otros", payWith: "Débito", amount: 150, envelope: true });
  ENG.recalcular(s, k);
  s.months[k].items.push({ id: "mano", kind: "manual", source: "salary", name: "Cena especial", amount: 80, envelope: true, spent: [], paid: false, paidAmount: null });
  const l = CALC.limiteSemanal(s, "2030-01-22");
  assert.equal(l.limite, 70); assert.deepEqual(l.sobres.map(x => x.recId), ["gas", "super"]);
  assert.deepEqual(l.fuera.map(x => [x.nombre, x.quedaMes]), [["Fiesta", 150], ["Cena especial", 80]]);
  // Gastar en el puntual tampoco lo baja
  sobre(s, "o_fiesta").spent.push({ id: "g1", amount: 170, at: "2030-01-22T18:00:00.000Z", note: "" });
  assert.equal(CALC.limiteSemanal(s, "2030-01-22").queda, 70);
  // "semanal" manda sobre la regla, y se guarda en el gasto fijo o en el puntual
  s.recurring.find(r => r.id === "gas").semanal = false; s.oneoffs.at(-1).semanal = true; ENG.recalcular(s, k);
  assert.deepEqual(CALC.limiteSemanal(s, "2030-01-22").sobres.map(x => x.recId), ["super", "o_fiesta"]);
});

test("semana: sin mes, mes cerrado, fuera de fecha o sin sobres devuelve null", () => {
  const s = nuevo();
  for (const f of ["2030-01-19", "2030-03-01", "", null, "2030-02-31", "ayer"]) assert.equal(CALC.limiteSemanal(s, f), null, String(f));
  s.months[s.current].closed = FECHA; assert.equal(CALC.limiteSemanal(s, "2030-01-22"), null);
  delete s.months[s.current].closed; s.months[s.current].items = []; assert.equal(CALC.limiteSemanal(s, "2030-01-22"), null);
  assert.equal(CALC.limiteSemanal(ENG.seed("2030-01"), "2030-01-22"), null);
});

test("semana: gastando justo el límite cada semana, el mes termina en $0", () => {
  const s = nuevo(); let semanas = 0;
  for (let d = 20; d <= 50; d++) {
    const hoy = new Date(Date.UTC(2030, 0, d)).toISOString().slice(0, 10), l = CALC.limiteSemanal(s, hoy); sanos(l);
    assert.ok(l.queda <= l.quedaMes + 0.001, `${hoy}: ofrece más de lo que queda en el mes`);
    if (hoy !== l.hasta) continue;
    semanas++; for (const x of l.sobres) if (x.queda) gasta(s, x.recId, x.queda, hoy);
  }
  assert.equal(semanas, 6);
  assert.equal(ENG.spentOf(sobre(s, "gas")), 100); assert.equal(ENG.spentOf(sobre(s, "super")), 200);
});

// ---------- 2) gastos que parecen repetidos ----------
const cargo = o => Object.assign({ id: "c1", recibido: "2030-01-23T20:00:00.000Z", origen: "sms", fecha: "2030-01-23 14:05", monto: 38.45, comercio: "MERCADITO CENTRAL SV", tarjeta: "0001", estado: "pendiente" }, o);

test("repetidos: mismo monto, comercio y día es alta; el nombre no tiene que ser idéntico", () => {
  const s = nuevo(), g = gasta(s, "super", 38.45, "2030-01-23", { note: "Mercadito Central (con tarjeta)", cardId: "tA" });
  const [c, ...mas] = CALC.duplicados(s, cargo(), []);
  assert.equal(mas.length, 0);
  assert.deepEqual([c.nivel, c.tipo, c.ref, c.id, c.dias, c.comercio, c.otraTarjeta, c.donde], ["alta", "gasto", "gasto:" + g.id, g.id, 0, "igual", false, "Supermercado"]);
  assert.equal(c.motivo, "Mismo monto, mismo comercio y mismo día");
  g.note = "Pedidos Rapi"; delete g.cardId;
  const [d] = CALC.duplicados(s, cargo({ comercio: "PEDIDOSRAPI*SV", monto: "38.45" }), []);
  assert.equal(d.nivel, "alta"); assert.equal(d.otraTarjeta, true, "se anotó sin tarjeta y el banco dice que sí");
});

test("repetidos: la seguridad baja con los días y con el comercio, y después de 3 días no pregunta", () => {
  const s = nuevo(), g = gasta(s, "super", 38.45, "2030-01-21", { note: "Mercadito Central" });
  assert.equal(CALC.duplicados(s, cargo(), [])[0].nivel, "media");
  assert.equal(CALC.duplicados(s, cargo(), [])[0].motivo, "Mismo monto, mismo comercio y 2 días de diferencia");
  assert.deepEqual(CALC.duplicados(s, cargo({ fecha: "2030-01-25 10:00" }), []), []);
  g.at = "2030-01-23T18:00:00.000Z"; g.note = "Verduras";
  assert.equal(CALC.duplicados(s, cargo(), [])[0].nivel, "media", "mismo monto exacto el mismo día, con otro nombre");
  g.at = "2030-01-21T18:00:00.000Z"; assert.deepEqual(CALC.duplicados(s, cargo(), []), [], "otro nombre y otro día");
  assert.deepEqual(CALC.duplicados(s, cargo({ monto: 38.46 }), []), [], "otro monto");
});

test("repetidos: con montos comunes solo pregunta si el comercio es el mismo", () => {
  const s = nuevo(); gasta(s, "gas", 0.5, "2030-01-23", { note: "Estaciona Norte · parqueo" }); gasta(s, "super", 10, "2030-01-23", { note: "Almuerzo" });
  assert.deepEqual(CALC.duplicados(s, cargo({ monto: 0.5, comercio: "ESTACIONA SUR" }), []), [], "otra sucursal");
  assert.equal(CALC.duplicados(s, cargo({ monto: 0.5, comercio: "ESTACIONA NORTE" }), [])[0].nivel, "media");
  assert.deepEqual(CALC.duplicados(s, cargo({ monto: 10, comercio: "PIZZA FELIZ" }), []), [], "$10 redondos");
  // Un monto que ya salió tres veces en el plan también es común
  for (const d of ["2030-01-20", "2030-01-21", "2030-01-23"]) gasta(s, "super", 4.75, d, { note: "Café de la esquina" });
  assert.deepEqual(CALC.duplicados(s, cargo({ monto: 4.75, comercio: "PIZZA FELIZ" }), []), []);
});

test("repetidos: una suscripción de cada mes no es repetida; si ya es gasto fijo, avisa", () => {
  const s = nuevo(); gasta(s, "super", 7.99, "2030-01-20", { note: "SERIESYA.COM" });
  assert.deepEqual(CALC.duplicados(s, cargo({ comercio: "SERIESYA.COM", monto: 7.99, fecha: "2030-02-19 08:00" }), []), []);
  // Dos suscripciones distintas del mismo precio, el mismo día
  const a = cargo({ id: "a", comercio: "SERIESYA.COM", monto: 6.99, fecha: "2030-02-10 00:00" }), b = cargo({ id: "b", comercio: "MUSICALIA", monto: 6.99, fecha: "2030-02-10 00:00" });
  assert.deepEqual(CALC.revisarBandeja(s, [a, b]), {});
  s.recurring.push({ id: "mus", name: "Musicalia (plan familiar)", cat: "Suscripciones", payWith: "BANCO A", schedule: [{ from: "2030-01", amount: 6.99 }] });
  ENG.recalcular(s, s.current);
  const [c] = CALC.duplicados(s, b, []);
  assert.deepEqual([c.tipo, c.nivel, c.nombre], ["plan", "alta", "Musicalia (plan familiar)"]);
  assert.deepEqual(CALC.duplicados(s, a, []), [], "mismo precio que el gasto fijo, pero otro nombre");
  ENG.marcar(s, s.months[s.current].items.find(i => i.recId === "mus"), true);
  assert.equal(CALC.duplicados(s, b, [])[0].nivel, "media", "ya pagado: puede ser otro cobro");
  assert.deepEqual(CALC.duplicados(s, Object.assign({}, b, { fecha: "2030-03-10 00:00" }), []), [], "el cobro del mes que viene");
});

test("repetidos: entre cargos de la bandeja cuentan la hora, la tarjeta y el comercio", () => {
  const s = nuevo(), ver = (o, p) => CALC.duplicados(s, cargo(p), [cargo(p), cargo(Object.assign({ id: "c2" }, p, o))]);
  const [x] = ver({ fecha: "2030-01-23 14:08" });
  assert.deepEqual([x.nivel, x.tipo, x.ref], ["alta", "cargo", "cargo:c2"]);
  assert.equal(x.motivo, "Dos cargos iguales con 3 minutos de diferencia: puede ser un cobro doble");
  assert.equal(ver({ fecha: "2030-01-23 14:06" })[0].motivo, "Dos cargos iguales con 1 minuto de diferencia: puede ser un cobro doble");
  assert.equal(ver({ fecha: "2030-01-23 20:00" })[0].nivel, "media", "otra hora: puede ser otra compra");
  assert.equal(ver({ fecha: "2030-01-24 00:00" })[0].nivel, "media", "el segundo aviso llegó sin hora y con otro día");
  assert.deepEqual(ver({ tarjeta: "0002" }), [], "una compra no sale en dos tarjetas");
  assert.deepEqual(ver({ comercio: "PIZZA FELIZ" }), []);
  assert.deepEqual(ver({ fecha: "2030-01-23 18:00" }, { monto: 0.5, comercio: "ESTACIONA NORTE" }), [], "dos parqueos el mismo día");
  assert.equal(ver({ fecha: "", recibido: "2030-01-23T21:00:00.000Z" })[0].nivel, "alta", "sin fecha usa cuándo llegó");
  const r = CALC.revisarBandeja(s, [cargo(), cargo({ id: "c2" }), cargo({ id: "c3", monto: 9.13 })]);
  assert.deepEqual(Object.keys(r), ["c1", "c2"]);
});

test("repetidos: encuentra compras a tarjeta y puntuales, y no confunde pagos ni ingresos", () => {
  const s = nuevo(), m = s.months[s.current], add = o => m.items.push(Object.assign({ id: ENG.uid(), kind: "manual", source: "extra", amount: 38.45, paid: true, paidAmount: 38.45, debtId: "tA", debtSign: 1 }, o));
  add({ name: "MERCADITO CENTRAL", note: "Compra con Tarjeta A · 23 ene · 14:05" });
  const [c, ...mas] = CALC.duplicados(s, cargo(), []);
  assert.deepEqual([c.tipo, c.nivel, c.fecha, c.donde, mas.length], ["tarjeta", "alta", "2030-01-23", "Tarjeta A", 0]);
  m.items.pop();
  add({ name: "Mercadito Central (lo repone otra persona)", debtSign: -1 }); add({ name: "Mercadito Central", source: "income", debtId: null }); add({ name: "Reponer Mercadito Central", tag: "reponer", debtSign: -1 });
  assert.deepEqual(CALC.duplicados(s, cargo(), []), []);
  add({ name: "Mercadito Central", source: "salary", debtId: null, debtSign: undefined });
  assert.equal(CALC.duplicados(s, cargo(), [])[0].tipo, "plan");
});

test("repetidos: \"Son dos\" no se vuelve a preguntar, ni después de anotar el otro cargo", () => {
  const s = nuevo(), a = cargo(), b = cargo({ id: "c2", fecha: "2030-01-23 14:08" }), g = gasta(s, "super", 38.45, "2030-01-23", { note: "Mercadito Central" });
  const antes = JSON.stringify(s); let r = CALC.revisarBandeja(s, [a, b]);
  assert.equal(JSON.stringify(s), antes, "revisar no cambia el plan"); assert.equal(r.c1.length, 2);
  for (const c of r.c1) CALC.sonDos(s, a, c, "2030-01-24");
  assert.deepEqual(s.noDuplicados, [{ a: "cargo:c1", b: "gasto:" + g.id, at: "2030-01-24" }, { a: "cargo:c1", b: "cargo:c2", at: "2030-01-24" }]);
  r = CALC.revisarBandeja(s, [a, b]);
  assert.equal(r.c1, undefined); assert.deepEqual(r.c2.map(c => c.ref), ["gasto:" + g.id], "de c2 con el gasto todavía no se ha dicho nada");
  // c1 se anota en un sobre: c2 no vuelve a preguntar por él
  const e = CALC.ligarCargo(ENG.anotarGasto(s, sobre(s, "super"), 38.45, a.comercio, null), a);
  assert.deepEqual([e.cargo, e.fecha], ["c1", "2030-01-23 14:05"]);
  assert.deepEqual(CALC.duplicados(s, b, [b]).map(c => c.ref), ["gasto:" + g.id]);
  assert.equal(CALC.duplicados(s, a, [])[0].motivo, "Este mismo cargo ya está anotado");
  // Contestar dos veces no repite, y lo viejo se limpia
  CALC.sonDos(s, a, { ref: "cargo:c2" }, "2030-01-24"); assert.equal(s.noDuplicados.length, 2);
  CALC.sonDos(s, b, { ref: "gasto:x" }, "2030-07-01"); assert.equal(s.noDuplicados.length, 1);
});

test("repetidos: dos cargos del banco ya anotados a distinta hora son dos compras", () => {
  const s = nuevo(); CALC.ligarCargo(gasta(s, "super", 9, "2030-01-23", { note: "MERCADITO CENTRAL SV" }), cargo({ id: "viejo", fecha: "2030-01-23 08:00" }));
  assert.deepEqual(CALC.duplicados(s, cargo({ monto: 9 }), []), []);
});

test("repetidos: cargos sin monto, sin fecha o vacíos no rompen", () => {
  const s = nuevo(); gasta(s, "super", 38.45, "2030-01-23", { note: null }); gasta(s, "super", NaN, null);
  for (const c of [null, {}, cargo({ monto: "" }), cargo({ monto: "x" }), cargo({ fecha: "", recibido: "" })]) assert.deepEqual(CALC.duplicados(s, c, null), []);
  assert.equal(CALC.duplicados(s, cargo({ comercio: "" }), undefined)[0].comercio, "sin dato");
  assert.deepEqual(CALC.revisarBandeja(ENG.seed(), [cargo()]), {}); assert.deepEqual(CALC.revisarBandeja(s, null), {});
});

// ---------- 3) me deben ----------
test("me deben: agregar, abonar, pagar, deshacer y borrar", () => {
  const s = nuevo(), d = CALC.agregarMeDeben(s, { persona: "  Ana   López ", concepto: "Entradas", monto: "$1,050.10" }, "2030-01-22");
  assert.deepEqual([d.persona, d.monto, d.fecha, d.abonos], ["Ana López", 1050.1, "2030-01-22", []]);
  CALC.abonarMeDeben(s, d.id, 50.05, "2030-01-25", "efectivo");
  let r = CALC.resumenMeDeben(s, "2030-02-01");
  assert.deepEqual([r.total, r.pendientes[0].falta, r.pendientes[0].abonado, r.pendientes[0].dias, r.pendientes[0].pagado], [1000.05, 1000.05, 50.05, 10, false]);
  CALC.pagarMeDeben(s, d.id, "2030-02-02"); r = CALC.resumenMeDeben(s, "2030-02-03");
  assert.deepEqual([r.total, r.pendientes.length, r.pagados[0].pagadoEl, r.pagados[0].falta], [0, 0, "2030-02-02", 0]);
  assert.equal(CALC.deshacerMeDeben(s, d.id).monto, 1000.05);
  assert.equal(CALC.resumenMeDeben(s, "2030-02-03").total, 1000.05, "vuelve a quedar pendiente con su abono parcial");
  CALC.deshacerMeDeben(s, d.id, d.abonos[0].id); assert.equal(CALC.deshacerMeDeben(s, d.id), null, "ya no hay abonos");
  assert.equal(CALC.borrarMeDeben(s, d.id), d); assert.equal(CALC.borrarMeDeben(s, d.id), null); assert.deepEqual(s.meDeben, []);
});

test("me deben: tres pagos de un tercio cierran exacto", () => {
  const s = {}, d = CALC.agregarMeDeben(s, { persona: "Beto", monto: 100 }, "2030-01-22");
  CALC.abonarMeDeben(s, d.id, 33.33, "2030-01-23"); CALC.abonarMeDeben(s, d.id, 33.33, "2030-01-24");
  assert.equal(CALC.resumenMeDeben(s, "2030-01-24").total, 33.34);
  CALC.abonarMeDeben(s, d.id, 33.34, "2030-01-25"); assert.equal(CALC.resumenMeDeben(s, "2030-01-25").pagados.length, 1);
});

test("me deben: lo que no es válido avisa y no cambia nada", () => {
  const s = {}, d = CALC.agregarMeDeben(s, { persona: "Beto", concepto: "Taxi", monto: 20, fecha: "2030-01-22" }, "2030-01-25");
  CALC.abonarMeDeben(s, d.id, 5, "2030-01-23"); const antes = JSON.stringify(s);
  const falla = (f, txt) => { assert.throws(f, e => e.message === txt, txt); assert.equal(JSON.stringify(s), antes, txt); };
  falla(() => CALC.agregarMeDeben(s, { persona: " ", monto: 5 }, "2030-01-25"), "Escribí quién te debe");
  falla(() => CALC.agregarMeDeben(s, { persona: "Ana", monto: "nada" }, "2030-01-25"), "Escribí cuánto te debe");
  falla(() => CALC.agregarMeDeben(s, { persona: "Ana", monto: -3 }, "2030-01-25"), "Escribí cuánto te debe");
  falla(() => CALC.agregarMeDeben(s, { persona: "Ana", monto: 3, fecha: "2030-02-30" }, "2030-01-25"), "Esa fecha no existe");
  falla(() => CALC.abonarMeDeben(s, d.id, 15.01, "2030-01-25"), "Solo te debe $15.00");
  falla(() => CALC.abonarMeDeben(s, d.id, 0, "2030-01-25"), "Escribí cuánto te pagó");
  falla(() => CALC.abonarMeDeben(s, d.id, 5), "Esa fecha no existe");
  falla(() => CALC.pagarMeDeben(s, "otro", "2030-01-25"), "Ese pendiente ya no existe");
  falla(() => CALC.editarMeDeben(s, d.id, { monto: 4 }), "Ya te pagó $5.00: el monto no puede ser menor");
  assert.equal(CALC.editarMeDeben(s, "otro", { monto: 4 }), null);
  CALC.editarMeDeben(s, d.id, { monto: 5, concepto: "Taxi al centro", persona: null });
  assert.deepEqual([d.persona, d.concepto, d.monto], ["Beto", "Taxi al centro", 5]);
  assert.throws(() => CALC.pagarMeDeben(s, d.id, "2030-01-25"), /Ya te lo pagó completo/);
});

test("me deben: totales por persona y antigüedad", () => {
  const s = {}, hoy = "2030-04-01", a = (persona, monto, fecha) => CALC.agregarMeDeben(s, { persona, monto, fecha }, hoy);
  a("Ana López", 10, "2030-03-25"); a("ana lopez", 20.5, "2030-01-15"); a("Beto", 40, "2030-02-25"); a("Carla", 5, "2030-04-09");
  CALC.pagarMeDeben(s, a("Beto", 7, "2030-01-01").id, hoy);
  const r = CALC.resumenMeDeben(s, hoy); sanos(r);
  assert.equal(r.total, 75.5);
  assert.deepEqual(r.personas, [{ persona: "Beto", debe: 40, abonado: 7, pendientes: 1, dias: 35 }, { persona: "Ana López", debe: 30.5, abonado: 0, pendientes: 2, dias: 76 }, { persona: "Carla", debe: 5, abonado: 0, pendientes: 1, dias: 0 }]);
  assert.deepEqual(r.pendientes.map(p => [p.dias, p.antiguedad]), [[76, "más de dos meses"], [35, "más de un mes"], [7, "reciente"], [0, "reciente"]]);
  assert.deepEqual(CALC.resumenMeDeben({}, hoy), { total: 0, personas: [], pendientes: [], pagados: [] });
});

test("me deben: no toca el mes, los saldos ni el cuadre", () => {
  const s = nuevo(), foto = () => { const c = clonar(s); delete c.meDeben; return JSON.stringify(c); }, antes = foto(), t = ENG.totals(s.months[s.current]);
  const d = CALC.agregarMeDeben(s, { persona: "Ana", monto: 90 }, "2030-01-22");
  CALC.abonarMeDeben(s, d.id, 30, "2030-01-23"); CALC.pagarMeDeben(s, d.id, "2030-01-24"); CALC.deshacerMeDeben(s, d.id); CALC.resumenMeDeben(s, "2030-01-25");
  assert.equal(foto(), antes); assert.deepEqual(ENG.totals(s.months[s.current]), t);
});

test("me deben: sugiere lo que el plan ya trae y, ligado, no lo cuenta dos veces", () => {
  const s = nuevo(), k = s.current;
  s.oneoffs.push({ id: "rep", month: k, name: "Ana te repone la cena", type: "extra", amount: 25, debtId: "tA" });
  ENG.recalcular(s, k);
  const add = o => { const it = Object.assign({ id: ENG.uid(), kind: "manual", amount: 12, paid: false, paidAmount: null }, o); s.months[k].items.push(it); return it; };
  add({ name: "Beto te paga el taxi", source: "income" }); add({ name: "Carla te paga la rifa", source: "income", paid: true, paidAmount: 12 });
  add({ name: "Reponer Tarjeta A", source: "extra", tag: "reponer", debtId: "tA", debtSign: -1 }); add({ name: "Dana te debe", source: "salary" });
  const p = CALC.posiblesMeDeben(s);
  assert.deepEqual(p.map(x => [x.persona, x.monto, x.tipo]), [["Ana", 25, "abono"], ["Beto", 12, "ingreso"]]);
  CALC.agregarMeDeben(s, p[0], "2030-01-25");
  assert.deepEqual(CALC.posiblesMeDeben(s).map(x => x.persona), ["Beto"]);
  ENG.recalcular(s, k); // el ítem que arma el motor cambia de id
  assert.deepEqual(CALC.posiblesMeDeben(s).map(x => x.persona), ["Beto"], "se perdió la liga al recalcular");
  const it = s.months[k].items.find(i => i.name === "Ana te repone la cena");
  let r = CALC.resumenMeDeben(s, "2030-01-25");
  assert.deepEqual(r.pendientes[0].enPlan, { mes: k, id: it.id, nombre: it.name, pagado: false, tipo: "abono" }); assert.equal(r.total, 25);
  ENG.marcar(s, it, true); r = CALC.resumenMeDeben(s, "2030-01-25");
  assert.equal(r.pendientes[0].enPlan.pagado, true, "la app puede proponer marcarlo aquí también");
});

// ---------- 4) metas de los fondos ----------
// "Viaje": meta $300, $50 al mes desde marzo → se completa con el aporte de agosto (20 ago – 19 sep)
const meta = (s, id, hoy = "2030-01-25") => CALC.estadoMetas(s, hoy).find(f => f.id === id);
const conFecha = (fechaMeta, f = {}) => { const s = planEjemplo(); Object.assign(s.funds.find(x => x.id === "viaje"), { fechaMeta }, f); return iniciar(s); };

test("metas: a tiempo, adelantada y en riesgo según la fecha", () => {
  const a = meta(conFecha("2030-09-10"), "viaje");
  assert.deepEqual([a.estado, a.mes, a.completaEn, a.mesesAntes, a.falta, a.habra, a.faltara, a.porMes, a.apretada], ["a tiempo", "2030-08", "2030-08", 0, 300, 300, 0, null, false]);
  const b = meta(conFecha("2030-12"), "viaje");
  assert.deepEqual([b.estado, b.fecha, b.mesesAntes], ["adelantada", "2030-12-31", 4]);
  const c = meta(conFecha("2030-08-10"), "viaje");
  assert.deepEqual([c.estado, c.habra, c.faltara, c.meses, c.porMes, c.completaEn], ["en riesgo", 250, 50, 6, 8.34, "2030-08"]);
  for (const x of [a, b, c]) sanos(x);
});

test("metas: poniendo cada mes lo que falta, sí se llega", () => {
  const s = conFecha("2030-08-10"), falta = meta(s, "viaje").porMes, f = s.funds.find(x => x.id === "viaje");
  f.schedule = [{ from: "2030-02", amount: falta }, { from: "2030-03", amount: 50 + falta }];
  assert.notEqual(meta(s, "viaje").estado, "en riesgo");
});

test("metas: fecha entre el 20 y el 29 avisa que depende del último aporte", () => {
  assert.deepEqual([meta(conFecha("2030-08-25"), "viaje").estado, meta(conFecha("2030-08-25"), "viaje").apretada], ["a tiempo", true]);
  assert.equal(meta(conFecha("2030-08-30"), "viaje").apretada, false);
  assert.equal(meta(conFecha("2030-08-19"), "viaje").estado, "en riesgo", "el 19 todavía es el mes anterior");
  assert.equal(meta(conFecha("2030-10-25"), "viaje").apretada, false, "ya estaba completa antes");
});

test("metas: sin fecha o sin meta nunca está en riesgo", () => {
  for (const f of [undefined, null, "", "pronto", "2030-13", "2030-02-31"]) {
    const m = meta(conFecha(f), "viaje");
    assert.deepEqual([m.estado, m.fecha, m.falta, m.completaEn, m.porMes], ["sin fecha", null, 300, "2030-08", null], String(f));
  }
  const r = meta(nuevo(), "renta"); assert.deepEqual([r.estado, r.meta, r.falta], ["sin fecha", null, null]);
  assert.equal(meta(conFecha("2030-02", { target: 0 }), "viaje").estado, "sin fecha");
  assert.equal(meta(conFecha("2030-03-10", { schedule: [] }), "viaje").estado, "en riesgo");
  assert.deepEqual(CALC.estadoMetas(ENG.seed(), "2030-01-25"), []);
});

test("metas: completa, vencida y del mes en curso", () => {
  const c = meta(conFecha("2029-01-01", { balance: 300 }), "viaje");
  assert.deepEqual([c.estado, c.falta, c.faltara, c.vencida], ["completa", 0, 0, false]);
  assert.equal(meta(conFecha("2030-03", { balance: 299.98 }), "viaje").estado, "completa", "2 centavos no son un riesgo");
  const v = meta(conFecha("2030-01-24", { balance: 120 }), "viaje");
  assert.deepEqual([v.estado, v.vencida, v.habra, v.faltara, v.meses, v.porMes], ["en riesgo", true, 120, 180, 0, null]);
  const s = conFecha("2030-02-05", { schedule: [{ from: "2030-01", amount: 100 }], balance: 150 }), e = meta(s, "viaje");
  assert.deepEqual([e.habra, e.faltara, e.meses, e.porMes], [250, 50, 1, 50], "cuenta el aporte de este mes aunque no esté marcado");
  ENG.marcar(s, s.months[s.current].items.find(i => i.fundId === "viaje"), true);
  assert.deepEqual([meta(s, "viaje").hay, meta(s, "viaje").habra], [250, 250], "marcarlo no lo cuenta dos veces");
});

test("metas: usa los saldos del motor, también los que llegan por la cascada o después de quedar sin deudas", () => {
  const s = nuevo(), antes = JSON.stringify(s), pr = ENG.project(s), e = meta(s, "emerg");
  assert.equal(JSON.stringify(s), antes);
  assert.equal(e.completaEn, pr.rows.find(r => r.funds.emerg >= 999.5).k);
  for (const r of pr.rows.slice(1, 30)) {
    s.funds.find(f => f.id === "emerg").fechaMeta = ENG.keyAdd(r.k, 1) + "-10"; const m = meta(s, "emerg");
    assert.equal(m.habra, r.funds.emerg, `saldo distinto al del motor en ${r.k}`);
  }
  assert.equal(JSON.stringify(s.debts), JSON.stringify(JSON.parse(antes).debts), "la deuda de relleno no se queda en el plan");
  const libre = conFecha("2030-08-10"); libre.debts = []; libre.order = []; libre.oneoffs = [];
  assert.deepEqual([meta(libre, "viaje").habra, meta(libre, "viaje").completaEn], [250, "2030-08"]);
});

// ---------- los campos nuevos viven con el plan ----------
function conTodo(s) {
  s.recurring.find(r => r.id === "gas").semanal = false; s.funds.find(f => f.id === "viaje").fechaMeta = "2030-08-10";
  CALC.agregarMeDeben(s, { persona: "Ana", concepto: "Entradas", monto: 60, nota: "=2+2" }, "2030-01-22"); CALC.abonarMeDeben(s, s.meDeben[0].id, 15, "2030-01-23");
  CALC.ligarCargo(ENG.anotarGasto(s, sobre(s, "super"), 38.45, "MERCADITO CENTRAL", null), cargo());
  CALC.sonDos(s, cargo({ id: "c2" }), { ref: "cargo:c1" }, "2030-01-24");
  return s;
}
const propios = s => clonar({ meDeben: s.meDeben, noDuplicados: s.noDuplicados, semanal: s.recurring.find(r => r.id === "gas").semanal, fechaMeta: s.funds.find(f => f.id === "viaje").fechaMeta });

test("campos nuevos: recalcular y cerrar 8 meses no los pierde ni cambia las cuentas del motor", () => {
  const a = conTodo(nuevo()), b = nuevo(); ENG.anotarGasto(b, sobre(b, "super"), 38.45, "MERCADITO CENTRAL", null);
  const guardado = propios(a), primero = a.current;
  for (let i = 0; i < 8; i++) {
    const k = a.current; for (const s of [a, b]) ENG.recalcular(s, k);
    if (quedaDestino(a, a.months[k])) assert.ok(Math.abs(ENG.totals(a.months[k]).free) <= 0.01, `${k}: no cuadra en $0`);
    for (const s of [a, b]) pagarTodo(s, k);
    assert.deepEqual(ENG.totals(a.months[k]), ENG.totals(b.months[k]), k);
    for (const s of [a, b]) ENG.cerrarMes(s, k, { iniciarSiguiente: true, ahora: FECHA });
    assert.deepEqual(propios(a), guardado, `${k}: se perdió un campo nuevo`);
    assert.deepEqual([problemas(a), a.debts, a.funds.map(f => f.balance)], [[], b.debts, b.funds.map(f => f.balance)]);
  }
  const g = a.months[primero].items.find(i => i.recId === "super").spent[0];
  assert.deepEqual([g.cargo, g.fecha], ["c1", "2030-01-23 14:05"], "el gasto olvidó de qué cargo salió");
  assert.equal(CALC.resumenMeDeben(a, "2030-09-25").total, 45);
});

// Como en las pruebas del motor: el plan de ejemplo siempre y los reales solo si están en privado/
for (const p of planes()) test(`${p.nombre}: los cálculos dan números sanos mientras se cierran 6 meses`, () => {
  const s = p.crear(); if (s.months[s.current].closed) ENG.reabrirMes(s, s.current);
  s.funds.forEach((f, i) => { f.fechaMeta = ENG.keyAdd(s.current, i + 1) + "-15"; });
  const d = CALC.agregarMeDeben(s, { persona: "Ana", monto: 60 }, s.current + "-22"); CALC.abonarMeDeben(s, d.id, 15, s.current + "-23");
  const debe = JSON.stringify(s.meDeben);
  for (let i = 0; i < 6; i++) {
    const k = s.current, sig = ENG.keyAdd(k, 1);
    for (const hoy of [k + "-20", k + "-27", sig + "-01", sig + "-19"]) {
      const l = CALC.limiteSemanal(s, hoy); sanos(l, hoy); if (l) assert.ok(l.queda <= l.quedaMes + 0.03, `${hoy}: ofrece ${l.queda} y quedan ${l.quedaMes}`);
      const e = CALC.estadoMetas(s, hoy); sanos(e, hoy); assert.equal(e.length, s.funds.length);
      for (const f of e) if (!f.meta) assert.equal(f.estado, "sin fecha");
    }
    pagarTodo(s, k); ENG.cerrarMes(s, k, { iniciarSiguiente: true, ahora: FECHA }); ENG.recalcular(s, s.current);
    assert.deepEqual(problemas(s), []); assert.equal(JSON.stringify(s.meDeben), debe);
    assert.ok(s.funds.every(f => f.fechaMeta), "un fondo perdió su fecha");
  }
});

test("campos nuevos: van y vuelven del Google Sheet", () => {
  const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "apps-script", "Codigo.gs"), "utf8"), ctx);
  const s = conTodo(nuevo()), vuelta = clonar(ctx.filasAPlan(ctx.planAFilas(clonar(s))).plan);
  assert.deepEqual(propios(vuelta), propios(s)); assert.deepEqual(vuelta.months, clonar(s.months));
});

test("un plan viejo, sin los campos nuevos, funciona y no se le agrega nada", () => {
  const s = nuevo(), antes = JSON.stringify(s);
  CALC.limiteSemanal(s, "2030-01-25"); CALC.revisarBandeja(s, [cargo()]); CALC.resumenMeDeben(s, "2030-01-25"); CALC.posiblesMeDeben(s); CALC.estadoMetas(s, "2030-01-25");
  assert.equal(CALC.borrarMeDeben(s, "x"), null); assert.equal(CALC.deshacerMeDeben(s, "x"), null);
  assert.equal(JSON.stringify(s), antes);
});

test("en el navegador queda como CALC global y no lee el reloj ni la pantalla", () => {
  const leer = f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
  const ctx = {}; ctx.self = ctx; vm.createContext(ctx); vm.runInContext(leer("motor.js"), ctx); vm.runInContext(leer("calculos.js"), ctx);
  assert.deepEqual(Object.keys(ctx.CALC), Object.keys(CALC)); assert.ok(ctx.CALC.limiteSemanal(nuevo(), "2030-01-22").limite === 70);
  assert.ok(!/new Date\(\)|Date\.now|document|localStorage|fetch\(/.test(leer("calculos.js")));
});

test("pasar un gasto a otra tarjeta mueve la deuda una vez, y no si ya fue repuesto", () => {
  const s = nuevo(), saldo = id => s.debts.find(d => d.id === id).balance, a = saldo("tA"), b = saldo("tB");
  const g = { id: "g", amount: 25, cardId: "tA" };
  assert.equal(CALC.pasarATarjeta(s, g, "tB"), true); assert.deepEqual([g.cardId, saldo("tA"), saldo("tB")], ["tB", ENG.r2(a - 25), ENG.r2(b + 25)]);
  assert.equal(CALC.pasarATarjeta(s, g, "tB"), false); assert.equal(saldo("tB"), ENG.r2(b + 25));
  const r = { id: "r", amount: 10, cardId: "tA", repuesto: "x" };
  assert.equal(CALC.pasarATarjeta(s, r, "tB"), false); assert.deepEqual([r.cardId, saldo("tA")], ["tA", ENG.r2(a - 25)]);
  assert.equal(CALC.pasarATarjeta(s, { id: "z", amount: 5 }, "no-existe"), false);
});
