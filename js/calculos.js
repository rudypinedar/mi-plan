/*
 * Mi plan — cálculos de ayuda (CALC).
 *
 * 1) Límite de la semana.  2) Gastos que parecen repetidos.
 * 3) Me deben.             4) Estado de las metas de los fondos.
 *
 * Funciones puras: reciben el plan y la fecha de hoy ("AAAA-MM-DD"), no leen el
 * reloj ni tocan la pantalla. Las que cambian el plan lo modifican en el lugar,
 * como el motor. Ninguna mueve ingresos, deudas, fondos ni sobres.
 *
 * Campos nuevos, todos opcionales: s.meDeben, s.noDuplicados, fondo.fechaMeta,
 * semanal (en un gasto fijo o puntual que es sobre), y fecha y cargo (en un gasto anotado).
 *
 * Funciona en el navegador (window.CALC, después de motor.js) y en Node (require).
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./motor.js"));
  else root.CALC = factory(root.ENG);
})(typeof self !== "undefined" ? self : this, function (ENG) {
  const { r2, keyAdd } = ENG;
  const usd = n => "$" + r2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Monto en centavos exactos; acepta "$1,234.50" y deja en 0 lo que no es número
  const plata = v => { const x = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(x) ? r2(x) : 0; };

  // ---------- fechas (sin reloj ni zona del teléfono) ----------
  const MESES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
  // "AAAA-MM-DD…" → número de día corrido, o null si la fecha no existe
  function dia(f) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f ?? "")); if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d.getTime() / 864e5 : null;
  }
  const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
  // Mes del plan al que pertenece un día (del 20 al 19)
  const mesDe = f => { const k = String(f).slice(0, 7); return +String(f).slice(8, 10) >= 20 ? k : keyAdd(k, -1); };
  const entreMeses = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  // Día en El Salvador (UTC−6 todo el año) de un instante guardado en UTC, como "at"
  function diaLocal(at) {
    if (at == null || at === "") return null;
    if (typeof at === "string" && !/(Z|[+-]\d{2}:?\d{2})$/.test(at.slice(10))) return dia(at);
    const t = new Date(at).getTime(); return Number.isFinite(t) ? Math.floor((t - 6 * 36e5) / 864e5) : null;
  }
  // Día escrito en un texto, como "(8 ene)". El año es el que quede más cerca de ref, dentro de [ref − antes, ref + despues]
  function diaEnTexto(texto, ref, antes, despues) {
    const m = /(?:^|[^\d])(\d{1,2}) (?:de )?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)/i.exec(String(texto ?? "")); if (!m || ref == null) return null;
    const mes = String(MESES.indexOf(m[2].toLowerCase()) + 1).padStart(2, "0"), anio = +iso(ref).slice(0, 4);
    return [anio - 1, anio, anio + 1].map(a => dia(`${a}-${mes}-${m[1].padStart(2, "0")}`))
      .filter(n => n != null && n >= ref - antes && n <= ref + despues).sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref))[0] ?? null;
  }
  // Día de la compra: el que trae el banco (g.fecha), el que se escribió entre paréntesis o, si no hay, cuando se anotó
  function diaGasto(g) {
    const at = diaLocal(g.at), par = (String(g.note || "").match(/\([^)]*\)/g) || []).join(" ");
    return dia(g.fecha) ?? diaEnTexto(par, at, 60, 1) ?? at;
  }
  const fechaGasto = g => { const n = diaGasto(g || {}); return n == null ? null : iso(n); };

  // ---------- 1) límite de la semana ----------
  // Es del día a día el sobre que se repite cada mes (sale de un gasto fijo). Un puntual (una cena, los regalos)
  // no: su dinero ya tiene destino. "semanal" en el gasto fijo o puntual (true/false) manda sobre la regla.
  function esSemanal(s, it) {
    const rec = String(it.recId || "");
    const o = rec.startsWith("o_") ? (s.oneoffs || []).find(x => "o_" + x.id === rec) : (s.recurring || []).find(x => x.id === rec);
    return it.semanal ?? (o && o.semanal) ?? it.kind === "fixed";
  }

  // ¿Cuánto queda esta semana? Semana de lunes a domingo, recortada al mes del plan (del 20 al 19).
  // Límite = lo que quedaba al empezar la semana ÷ días hasta el 19 × días de esta semana.
  // Devuelve null si hoy no cae en el mes en curso, si ya se cerró o si no hay sobres del día a día.
  function limiteSemanal(s, hoy) {
    const h = dia(hoy), k = s.current, m = (s.months || {})[k]; if (h == null || !m || m.closed) return null;
    const ini = dia(k + "-20"), fin = dia(keyAdd(k, 1) + "-19"); if (h < ini || h > fin) return null;
    const lunes = h - (h + 3) % 7, desde = Math.max(ini, lunes), hasta = Math.min(fin, lunes + 6);
    const diasSemana = hasta - desde + 1, diasMes = fin - desde + 1;
    const sobres = [], fuera = []; let neto = 0, lim = 0, llevo = 0, pasadoAntes = 0, sinFecha = 0, quedaMes = 0;
    for (const it of m.items) {
      if (!it.envelope || it.source !== "salary") continue;
      const presupuesto = plata(it.amount); let antes = 0, semana = 0, sinF = 0;
      for (const g of it.spent || []) {
        const n = diaGasto(g), x = plata(g.amount);
        if (n == null) sinF++;
        // Sin fecha, o de antes: ya estaba gastado al empezar la semana. Lo de fecha adelantada cuenta aquí: ese dinero ya salió.
        if (n == null || n < desde) antes = r2(antes + x); else semana = r2(semana + x);
      }
      const resto = r2(presupuesto - antes - semana), base = { id: it.id, recId: it.recId || null, nombre: it.name, quedaMes: Math.max(0, resto), pasadoMes: Math.max(0, r2(-resto)) };
      if (!esSemanal(s, it)) { fuera.push(base); continue; }
      const disponible = r2(presupuesto - antes), parte = r2(disponible * diasSemana / diasMes), limite = Math.max(0, parte), dif = r2(limite - semana);
      sobres.push(Object.assign(base, { presupuesto, disponible: Math.max(0, disponible), limite, gastado: semana, queda: Math.max(0, dif), pasado: Math.max(0, r2(-dif)) }));
      neto = r2(neto + disponible); lim = r2(lim + parte); llevo = r2(llevo + semana); quedaMes = r2(quedaMes + resto); sinFecha += sinF;
      if (disponible < 0) pasadoAntes = r2(pasadoAntes - disponible);
    }
    if (!sobres.length) return null;
    // En el total, lo que un sobre se pasó se descuenta: ese dinero sale de los otros sobres
    const limite = Math.max(0, lim), dif = r2(limite - llevo), queda = Math.max(0, dif), diasQuedan = hasta - h + 1;
    return {
      mes: k, desde: iso(desde), hasta: iso(hasta), diasSemana, diasQuedan, diasMes,
      disponible: Math.max(0, neto), limite, gastado: llevo, queda, pasado: Math.max(0, r2(-dif)),
      porDia: Math.floor(r2(queda * 100) / diasQuedan) / 100, // hacia abajo: gastando esto cada día no te pasas
      quedaMes: Math.max(0, quedaMes), pasadoAntes, sinFecha, sobres, fuera,
    };
  }

  // ---------- 2) gastos que parecen repetidos ----------
  const VENTANA = 3;   // días de diferencia que todavía se comparan
  const SEGUIDOS = 10; // minutos: dos cargos iguales así de seguidos pueden ser un cobro doble
  // Palabras que no dicen de qué comercio se trata
  const GENERICAS = new Set(("SUPER SUPERMERCADO FARMACIA RESTAURANTE GASOLINERA GASOLINA PARQUEO TIENDA PLAZA CENTRO COMIDA ALMUERZO CENA DESAYUNO CAFE " +
    "COMPRA COMPRAS PAGO GASTO CARGO BANCO DEBITO CREDITO EFECTIVO TARJETA DLC POS WWW COM SV SA CV DE DEL LA EL LAS LOS EN CON MI TU SAN SANTA STA").split(" "));
  const palabras = t => String(t ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f'’`´]/g, "").replace(/[^A-Z0-9]+/g, " ").trim()
    .split(" ").filter(w => w.length > 1 && !/^\d+$/.test(w) && !GENERICAS.has(w));
  // "igual": uno contiene al otro ("Mercadito" y "MERCADITO CENTRAL"). "parecido": misma marca, otra sucursal.
  function compararPalabras(A, B) {
    if (!A.length || !B.length) return "sin dato";
    const a = A.join(""), b = B.join(""), corto = a.length <= b.length ? a : b, largo = corto === a ? b : a;
    if (corto.length >= 6 && largo.includes(corto)) return "igual"; // "Pedidos Rapi" y "PEDIDOSRAPI"
    const comunes = A.filter(w => B.includes(w)).length;
    if (comunes && (comunes === A.length || comunes === B.length)) return "igual";
    return B.includes(A[0]) || A.includes(B[0]) ? "parecido" : "distinto"; // la marca va primero
  }
  const ORDEN = ["sin dato", "distinto", "parecido", "igual"];
  // Las notas traen más cosas ("Mercadito (9 ene) · frutas"): se compara cada pedazo y gana el que más se parece
  function compararComercio(comercio, nota) {
    const A = palabras(comercio);
    return String(nota ?? "").replace(/\([^)]*\)/g, " ").split(/ · |:/).map(p => compararPalabras(A, palabras(p)))
      .reduce((a, b) => ORDEN.indexOf(b) > ORDEN.indexOf(a) ? b : a, "sin dato");
  }
  // Minuto exacto de un cargo del banco ("AAAA-MM-DD HH:MM"). 00:00 quiere decir que no mandó la hora.
  function minuto(f) {
    const m = /^\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})/.exec(String(f ?? "")), n = dia(f);
    return !m || n == null || m[1] + m[2] === "0000" ? null : n * 1440 + +m[1] * 60 + +m[2];
  }
  // Montos que se repiten sin ser la misma compra: parqueos, redondos hasta $50 y los que ya salen 3 veces en el plan
  function montoComun(s, monto) {
    if (monto < 2 || (monto <= 50 && Number.isInteger(monto))) return true;
    let n = 0;
    for (const m of Object.values(s.months || {})) for (const it of m.items || []) for (const g of it.spent || []) if (plata(g.amount) === monto && ++n >= 3) return true;
    return false;
  }
  // Qué tan probable es que sean la misma compra ("alta", "media") o null si no vale la pena preguntar
  function nivelDe({ comercio, dias, minutos, banco, comun }) {
    const igual = comercio === "igual";
    if (!banco) { // uno lo anotó Rudy a mano: el nombre y el día pueden variar
      if (igual) return dias <= 1 ? (comun ? "media" : "alta") : comun ? null : "media";
      return !comun && dias <= 1 ? "media" : null;
    }
    // Los dos vienen del banco: si el nombre es otro o la hora es otra, casi siempre son dos compras
    if (comercio === "distinto") return null;
    if (minutos != null && minutos > SEGUIDOS) return igual && !comun && dias <= 1 ? "media" : null;
    if (minutos != null || dias === 0) return igual ? (comun ? "media" : "alta") : comun ? null : "media";
    return dias === 1 && igual && !comun ? "media" : null;
  }
  const TXT_COMERCIO = { igual: "mismo comercio", parecido: "comercio parecido", distinto: "otro nombre de comercio", "sin dato": "sin comercio para comparar" };
  function motivoDe(c) {
    if (c.minutos != null && c.minutos <= SEGUIDOS) return `Dos cargos iguales ${c.minutos ? `con ${c.minutos} ${c.minutos === 1 ? "minuto" : "minutos"} de diferencia` : "a la misma hora"}: puede ser un cobro doble`;
    return `Mismo monto, ${TXT_COMERCIO[c.comercio]} y ${c.dias === 0 ? "mismo día" : c.dias === 1 ? "un día de diferencia" : c.dias + " días de diferencia"}`;
  }
  const refCargo = id => "cargo:" + id;
  const yaDijoQueSonDos = (s, id, refs) => (s.noDuplicados || []).some(p => refs.some(r => (p.a === refCargo(id) && p.b === r) || (p.b === refCargo(id) && p.a === r)));
  // Lo anotado en el plan que pudo ser una compra: gastos de los sobres, compras a tarjeta y pagos del mes
  function anotados(s, ref) {
    const out = [];
    for (const [k, m] of Object.entries(s.months || {})) for (const it of m.items || []) {
      if (it.envelope) {
        for (const g of it.spent || []) out.push({ tipo: "gasto", ref: "gasto:" + g.id, mes: k, id: g.id, itemId: it.id, nombre: g.note || it.name, donde: it.name, monto: plata(g.amount), cargo: g.cargo, fecha: g.fecha, tarjeta: g.cardId || null, n: diaGasto(g) });
        continue;
      }
      const compra = it.source === "extra" && it.debtId && it.debtSign === 1; // "solo a la tarjeta"
      if (!compra && !(it.source === "salary" && ["fixed", "oneoff", "carry", "manual"].includes(it.kind))) continue;
      const nota = /compra/i.test(it.note || "") ? it.note : "";
      out.push({ tipo: compra ? "tarjeta" : "plan", ref: "item:" + (it.kind === "manual" ? it.id : `${k}:${it.kind}:${it.name}`), mes: k, id: it.id, itemId: it.id, nombre: it.name, donde: compra ? (ENG.debtById(s, it.debtId) || {}).name || "" : it.cat || "",
        monto: plata(it.paid ? it.paidAmount : it.amount), cargo: it.cargo, fecha: it.fecha, tarjeta: compra ? it.debtId : null, pagado: !!it.paid, n: dia(it.fecha) ?? diaEnTexto(it.name, ref, 60, 60) ?? diaEnTexto(nota, ref, 60, 60) });
    }
    return out;
  }

  // Candidatos a ser la misma compra que un cargo de la bandeja. No borra ni cambia nada: solo propone.
  // El más probable va primero.
  function duplicados(s, cargo, bandeja) {
    const monto = plata(cargo && cargo.monto), n0 = cargo && (dia(cargo.fecha) ?? diaLocal(cargo.recibido)); if (!(monto > 0) || n0 == null) return [];
    const comun = montoComun(s, monto), min = minuto(cargo.fecha), mes = mesDe(iso(n0)), out = [];
    const deuda = cargo.tarjeta ? (s.debts || []).find(d => d.kind === "card" && String(d.digits || "") === String(cargo.tarjeta)) : null;
    const poner = (o, c, nivel, motivo) => out.push({ nivel, motivo, tipo: o.tipo, ref: o.ref, id: o.id, mes: o.mes || null, itemId: o.itemId || null, nombre: o.nombre, donde: o.donde || "", monto, fecha: c.fecha, dias: c.dias, comercio: c.comercio, otraTarjeta: !!(deuda && o.tipo !== "cargo" && o.tipo !== "plan" && o.tarjeta !== deuda.id) });

    for (const o of anotados(s, n0)) {
      if (o.monto !== monto) continue;
      if (o.cargo && o.cargo === cargo.id) { poner(o, { fecha: iso(n0), dias: 0, comercio: "igual" }, "alta", "Este mismo cargo ya está anotado"); continue; }
      if (yaDijoQueSonDos(s, cargo.id, o.cargo ? [o.ref, refCargo(o.cargo)] : [o.ref])) continue;
      const comercio = compararComercio(cargo.comercio, o.nombre), dias = o.n == null ? null : Math.abs(o.n - n0), fecha = o.n == null ? null : iso(o.n);
      if (o.tipo === "plan") { // un gasto fijo o puntual ya contado en el mes: solo si el nombre es el mismo
        if (comercio !== "igual" || (dias == null ? o.mes !== mes : dias > VENTANA)) continue;
        poner(o, { fecha, dias, comercio }, o.pagado ? "media" : "alta", `Ya está en tu plan${o.pagado ? ", y marcado como pagado" : ""}: mismo monto y mismo nombre`); continue;
      }
      if (dias == null) { if (o.mes === mes && comercio === "igual" && !comun) poner(o, { fecha, dias, comercio }, "media", "Mismo monto y mismo comercio en este mes; no guardó la fecha"); continue; }
      if (dias > VENTANA) continue;
      const otroMin = o.cargo ? minuto(o.fecha) : null, c = { comercio, dias, fecha, comun, banco: !!o.cargo, minutos: min != null && otroMin != null ? Math.abs(min - otroMin) : null };
      const nivel = nivelDe(c); if (nivel) poner(o, c, nivel, motivoDe(c));
    }
    for (const x of bandeja || []) {
      if (!x || x.id === cargo.id || plata(x.monto) !== monto) continue;
      if (x.tarjeta && cargo.tarjeta && String(x.tarjeta) !== String(cargo.tarjeta)) continue; // una compra no sale en dos tarjetas
      const n = dia(x.fecha) ?? diaLocal(x.recibido); if (n == null || Math.abs(n - n0) > VENTANA || yaDijoQueSonDos(s, cargo.id, [refCargo(x.id)])) continue;
      const otroMin = minuto(x.fecha), c = { comercio: compararComercio(cargo.comercio, x.comercio), dias: Math.abs(n - n0), fecha: iso(n), comun, banco: true, minutos: min != null && otroMin != null ? Math.abs(min - otroMin) : null };
      const nivel = nivelDe(c); if (nivel) poner({ tipo: "cargo", ref: refCargo(x.id), id: x.id, nombre: x.comercio || "Cargo sin interpretar", donde: "Por clasificar" }, c, nivel, motivoDe(c));
    }
    const peso = c => (c.nivel === "alta" ? 0 : 100) + (c.dias ?? 9);
    return out.sort((a, b) => peso(a) - peso(b));
  }
  // Toda la bandeja de una vez: { idDelCargo: [candidatos] }, solo los que tienen
  function revisarBandeja(s, bandeja) {
    const out = {};
    for (const x of bandeja || []) { const c = duplicados(s, x, bandeja); if (c.length) out[x.id] = c; }
    return out;
  }
  // "Son dos": se guarda la respuesta para no volver a preguntar por ese par
  function sonDos(s, cargo, candidato, hoy) {
    const a = refCargo(cargo.id), b = candidato.ref, h = dia(hoy);
    const viva = p => h == null || dia(p.at) == null || h - dia(p.at) <= 120; // las respuestas viejas ya no hacen falta
    s.noDuplicados = (s.noDuplicados || []).filter(p => viva(p) && !((p.a === a && p.b === b) || (p.a === b && p.b === a))).concat([{ a, b, at: h == null ? "" : iso(h) }]);
    return s.noDuplicados;
  }
  // Al anotar un cargo, o al contestar "Es el mismo": el gasto recuerda de qué cargo salió y el día real de la compra
  function ligarCargo(gasto, cargo) {
    if (!gasto || !cargo) return gasto;
    if (cargo.id) gasto.cargo = cargo.id;
    if (dia(cargo.fecha) != null) gasto.fecha = String(cargo.fecha).slice(0, 16);
    return gasto;
  }

  // Lo anotaste con una tarjeta (o débito) y el banco dice que fue con otra: el gasto y su deuda pasan a la correcta.
  // Si ya se había repuesto a la anterior no se toca, porque ese pago ya se hizo.
  function pasarATarjeta(s, gasto, id) {
    const nueva = (s.debts || []).find(d => d.id === id && d.kind === "card"); if (!nueva || !gasto || gasto.repuesto) return false;
    const campo = "source" in gasto ? "debtId" : "cardId", antes = (s.debts || []).find(d => d.id === gasto[campo]); if (antes === nueva) return false;
    const monto = plata(campo === "debtId" && gasto.paid ? gasto.paidAmount : gasto.amount);
    if (antes) antes.balance = ENG.r2(Math.max(0, antes.balance - monto));
    nueva.balance = ENG.r2(nueva.balance + monto); gasto[campo] = id;
    return true;
  }

  // ---------- 3) me deben ----------
  // Una libreta aparte: no toca ingresos, deudas ni sobres, así el mes sigue cuadrando en $0.
  // { id, persona, concepto, monto, fecha, nota, abonos: [{ id, fecha, monto, nota }], ref }
  const claveNombre = p => String(p ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const limpio = t => String(t ?? "").replace(/\s+/g, " ").trim();
  const meDebenPorId = (s, id) => (s.meDeben || []).find(d => d.id === id) || null;
  const abonado = d => r2((d.abonos || []).reduce((a, x) => a + plata(x.monto), 0));
  const faltaDe = d => Math.max(0, r2(plata(d.monto) - abonado(d)));
  // Revisar antes de guardar: devuelven "" si está bien o el texto del error para mostrarlo
  function revisarMeDeben(datos, actual) {
    const d = Object.assign({}, actual), ya = actual ? abonado(actual) : 0;
    for (const c in datos) if (datos[c] != null) d[c] = datos[c];
    if (!limpio(d.persona)) return "Escribí quién te debe";
    if (!(plata(d.monto) > 0)) return "Escribí cuánto te debe";
    if (plata(d.monto) < ya) return `Ya te pagó ${usd(ya)}: el monto no puede ser menor`;
    if (d.fecha && dia(d.fecha) == null) return "Esa fecha no existe";
    return "";
  }
  function revisarAbono(d, monto, fecha) {
    if (!d) return "Ese pendiente ya no existe";
    if (faltaDe(d) <= 0) return "Ya te lo pagó completo";
    if (!(plata(monto) > 0)) return "Escribí cuánto te pagó";
    if (plata(monto) > faltaDe(d)) return `Solo te debe ${usd(faltaDe(d))}`;
    if (dia(fecha) == null) return "Esa fecha no existe";
    return "";
  }
  const exigir = e => { if (e) throw new Error(e); };

  function agregarMeDeben(s, datos, hoy) {
    const fecha = String(datos.fecha || hoy).slice(0, 10); exigir(revisarMeDeben(Object.assign({}, datos, { fecha })));
    const d = { id: ENG.uid(), persona: limpio(datos.persona), concepto: limpio(datos.concepto), monto: plata(datos.monto), fecha, abonos: [] };
    if (limpio(datos.nota)) d.nota = limpio(datos.nota);
    if (datos.ref) d.ref = datos.ref;
    (s.meDeben = s.meDeben || []).push(d);
    return d;
  }
  // cambios: solo lo que cambia de { persona, concepto, monto, fecha, nota, ref }
  function editarMeDeben(s, id, cambios) {
    const d = meDebenPorId(s, id); if (!d) return null;
    exigir(revisarMeDeben(cambios, d));
    for (const c of ["persona", "concepto", "nota"]) if (cambios[c] != null) d[c] = limpio(cambios[c]);
    if (cambios.monto != null) d.monto = plata(cambios.monto);
    if (cambios.fecha) d.fecha = String(cambios.fecha).slice(0, 10);
    if (cambios.ref) d.ref = cambios.ref;
    return d;
  }
  function abonarMeDeben(s, id, monto, fecha, nota) {
    const d = meDebenPorId(s, id); exigir(revisarAbono(d, monto, fecha));
    const a = { id: ENG.uid(), fecha: String(fecha).slice(0, 10), monto: plata(monto) };
    if (limpio(nota)) a.nota = limpio(nota);
    (d.abonos = d.abonos || []).push(a);
    return d;
  }
  // Marcar pagado = abonar todo lo que falta
  function pagarMeDeben(s, id, fecha) { const d = meDebenPorId(s, id); return abonarMeDeben(s, id, d ? faltaDe(d) : 0, fecha); }
  // Quita el último abono (o el que se indique): sirve para deshacer "pagado" o un abono mal anotado
  function deshacerMeDeben(s, id, abonoId) {
    const d = meDebenPorId(s, id); if (!d || !(d.abonos || []).length) return null;
    const i = abonoId ? d.abonos.findIndex(a => a.id === abonoId) : d.abonos.length - 1;
    return i < 0 ? null : d.abonos.splice(i, 1)[0];
  }
  function borrarMeDeben(s, id) {
    const i = (s.meDeben || []).findIndex(d => d.id === id);
    return i < 0 ? null : s.meDeben.splice(i, 1)[0];
  }

  // La misma deuda anotada en el mes ("Fulano te repone…"). Recalcular cambia los id de lo que arma el motor:
  // si el id ya no está, se busca por nombre y tipo, igual que hace recalcular.
  const refItem = (k, it) => ({ mes: k, id: it.id, kind: it.kind, nombre: it.name });
  function itemDeRef(s, ref) {
    const m = ref && (s.months || {})[ref.mes]; if (!m) return null;
    return m.items.find(i => i.id === ref.id) || m.items.find(i => i.kind === ref.kind && i.name === ref.nombre) || null;
  }
  // Lo que el plan ya trae escrito como dinero que otra persona repone y no está en la libreta.
  // Solo sugiere: con ref queda ligado y no se cuenta dos veces.
  function posiblesMeDeben(s) {
    const ligados = new Set((s.meDeben || []).map(d => itemDeRef(s, d.ref)).filter(Boolean)), out = [];
    for (const k of Object.keys(s.months || {}).sort()) for (const it of s.months[k].items || []) {
      const abono = it.source === "extra" && it.debtId && (it.debtSign ?? -1) === -1;
      if (it.paid || !(it.amount > 0) || it.tag || ligados.has(it) || !(abono || it.source === "income")) continue;
      const m = /^(.+?) te (?:repone|paga|debe|pasa|devuelve)n?\b/i.exec(it.name); if (!m) continue;
      out.push({ persona: limpio(m[1]), concepto: it.name, monto: plata(it.amount), fecha: k + "-20", ref: refItem(k, it), tipo: abono ? "abono" : "ingreso" });
    }
    return out;
  }

  // Totales por persona y pendientes, del más viejo al más nuevo. Solo suma la libreta, nunca lo que está en el mes.
  function resumenMeDeben(s, hoy) {
    const h = dia(hoy), filas = (s.meDeben || []).map(d => {
      const n = dia(d.fecha), falta = faltaDe(d), it = itemDeRef(s, d.ref), fechas = (d.abonos || []).map(a => a.fecha).sort();
      const dias = n == null || h == null ? null : Math.max(0, h - n);
      return { id: d.id, persona: d.persona, concepto: d.concepto || "", nota: d.nota || "", monto: plata(d.monto), abonado: abonado(d), falta, fecha: d.fecha || null, dias,
        antiguedad: dias == null ? null : dias <= 30 ? "reciente" : dias <= 60 ? "más de un mes" : "más de dos meses",
        pagado: falta <= 0, pagadoEl: falta <= 0 ? fechas.at(-1) || null : null, abonos: d.abonos || [],
        enPlan: it ? { mes: d.ref.mes, id: it.id, nombre: it.name, pagado: !!it.paid, tipo: it.source === "income" ? "ingreso" : "abono" } : null };
    });
    const viejo = (a, b) => (b.dias ?? -1) - (a.dias ?? -1), grupos = new Map();
    const pendientes = filas.filter(f => !f.pagado).sort(viejo), pagados = filas.filter(f => f.pagado).sort((a, b) => String(a.pagadoEl) < String(b.pagadoEl) ? 1 : -1);
    for (const f of filas) {
      const c = claveNombre(f.persona), g = grupos.get(c) || { persona: f.persona, debe: 0, abonado: 0, pendientes: 0, dias: null };
      g.abonado = r2(g.abonado + f.abonado);
      if (!f.pagado) { g.debe = r2(g.debe + f.falta); g.pendientes++; if (f.dias != null) g.dias = Math.max(g.dias ?? 0, f.dias); }
      grupos.set(c, g);
    }
    return { total: r2(pendientes.reduce((a, f) => a + f.falta, 0)), personas: [...grupos.values()].sort((a, b) => b.debe - a.debe), pendientes, pagados };
  }

  // ---------- 4) estado de las metas ----------
  // Último día para juntar la meta: "AAAA-MM-DD", o "AAAA-MM" (todo ese mes)
  const diaMeta = f => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(f ?? "")) ? dia(keyAdd(f, 1) + "-01") - 1 : dia(f);
  // Saldos de los fondos mes a mes según el motor. La proyección se detiene al quedar sin deudas; una deuda
  // de relleno que todavía no empieza la hace llegar hasta el último mes que se necesita, sin mover ningún saldo.
  function saldosFondos(s, meses) {
    const relleno = { id: "__metas", name: "", kind: "person", balance: 1, start: keyAdd(s.current, meses + 2) };
    return ENG.project(Object.assign({}, s, { debts: s.debts.concat([relleno]) }), { max: meses }).rows;
  }

  // Un estado por fondo: "completa", "adelantada", "a tiempo", "en riesgo" o "sin fecha".
  function estadoMetas(s, hoy) {
    // Hasta 50 centavos no cuentan como faltante (redondeo de los aportes), igual que en las deudas del motor
    const h = dia(hoy), listo = (x, f) => x >= f.target - 0.5, conMeta = f => f.target > 0;
    if (!s.months || !s.months[s.current]) return [];
    const mesMeta = f => { const n = diaMeta(f.fechaMeta); return n == null ? null : mesDe(iso(n)); };
    const lejos = Math.max(0, ...s.funds.filter(conMeta).map(f => mesMeta(f) ? entreMeses(s.current, mesMeta(f)) : 0));
    const filas = s.funds.some(f => conMeta(f) && !listo(f.balance, f)) ? saldosFondos(s, Math.min(240, Math.max(60, lejos))) : [];
    return s.funds.map(f => {
      const hay = Math.max(0, plata(f.balance)), n = diaMeta(f.fechaMeta), k = mesMeta(f);
      const o = { id: f.id, nombre: f.name, meta: conMeta(f) ? plata(f.target) : null, fecha: n == null ? null : iso(n), mes: k, hay, falta: null, habra: null, faltara: null, porMes: null, meses: null, completaEn: null, mesesAntes: null, vencida: false, apretada: false, estado: "sin fecha" };
      if (!conMeta(f)) return o;
      o.falta = Math.max(0, r2(f.target - hay));
      if (listo(hay, f)) return Object.assign(o, { estado: "completa", falta: 0, habra: hay, faltara: 0 });
      const fila = filas.find(x => listo(x.funds[f.id], f)); o.completaEn = fila ? fila.k : null;
      if (n == null) return o;
      const saldoEn = mes => { const x = mes < s.current ? null : filas.find(y => y.k === mes); return x ? r2(x.funds[f.id]) : hay; };
      o.vencida = h != null && n < h;
      o.habra = o.vencida ? hay : saldoEn(k); o.faltara = Math.max(0, r2(f.target - o.habra));
      if (listo(o.habra, f)) {
        o.faltara = 0; o.mesesAntes = Math.max(0, entreMeses(o.completaEn, k)); o.estado = o.mesesAntes > 0 ? "adelantada" : "a tiempo";
        // Fecha entre el 20 y el 29: solo se llega si el último aporte se aparta apenas cae el salario
        const d = +iso(n).slice(8, 10); o.apretada = d >= 20 && d < 30 && !listo(saldoEn(keyAdd(k, -1)), f);
        return o;
      }
      // El mes en curso ya está cuadrado: lo que falta se reparte entre los que siguen (o en este, si la fecha cae aquí)
      o.estado = "en riesgo"; o.meses = o.vencida ? 0 : Math.max(1, entreMeses(s.current, k));
      if (o.meses) { o.porMes = r2(o.faltara / o.meses); if (r2(o.porMes * o.meses) < o.faltara) o.porMes = r2(o.porMes + 0.01); }
      return o;
    });
  }

  return {
    limiteSemanal, esSemanal, fechaGasto,
    duplicados, revisarBandeja, sonDos, ligarCargo, pasarATarjeta,
    agregarMeDeben, editarMeDeben, abonarMeDeben, pagarMeDeben, deshacerMeDeben, borrarMeDeben, revisarMeDeben, revisarAbono, resumenMeDeben, posiblesMeDeben,
    estadoMetas,
  };
});
