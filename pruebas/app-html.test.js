// Revisa js/app.js sin navegador: los números del plan (días, plazos, montos sueltos)
// no pueden entrar al HTML tal cual; pasan por nro() (solo dígitos), fmt() o esc().
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// La interfaz está repartida en tres archivos: se revisan juntos
const APP = ["app.js", "pantallas.js", "secciones.js"].map(f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8")).join("\n");

test("app.js: días, plazos y montos del plan no entran al HTML sin protección", () => {
  const malos = [];
  APP.split("\n").forEach((l, i) => {
    const re = /\$\{\s*[A-Za-z_]\w*\.(d|due|extra|cut|term|day|dia|limit|rate|cuota|balance|amount)\s*\}/g; let m;
    while ((m = re.exec(l))) malos.push(`línea ${i + 1}: ${m[0]}`);
  });
  assert.deepEqual(malos, []);
});

test("app.js: nro() deja pasar números y vacía lo demás", () => {
  const def = APP.match(/^const nro = .*$/m);
  assert.ok(def, "falta la función nro");
  const nro = new Function(def[0].replace(/^const nro = /, "return "))();
  assert.equal(nro(16), "16"); assert.equal(nro("25"), "25"); assert.equal(nro(2.5), "2.5");
  assert.equal(nro('16"><img src=x onerror=alert(1)>'), "");
  assert.equal(nro(null), "0"); assert.equal(nro(undefined), ""); assert.equal(nro({}), "");
});

// Las pruebas obligatorias del cierre (CLAUDE.md) revisan el motor: la app tiene que
// usar esas mismas funciones y no copias propias.
test("app.js: marcar, recalcular, cerrar, reabrir e iniciar mes usan el motor", () => {
  for (const f of ["ENG.marcar(", "ENG.recalcular(", "ENG.resumenCierre(", "ENG.cerrarMes(", "ENG.reabrirMes(", "ENG.iniciarSiguiente("])
    assert.ok(APP.includes(f), `app.js no usa ${f}`);
  assert.ok(!/delete m\.closed/.test(APP), "reabre el mes por su cuenta");
  assert.ok(!/S\.carryIncome\s*=/.test(APP), "manda el sobrante por su cuenta");
  assert.ok(!/it\.paid = true; it\.paidAmount = it\.amount; it\.paidAt/.test(APP), "marca pagado por su cuenta");
});

test("app.js: cuándo pagar en una ventana (entre tal y tal fecha, entre hoy y…, paga hoy)", () => {
  const ini = APP.indexOf("function textoVence("), fin = APP.indexOf("\n}\n", ini);
  assert.ok(ini > 0, "falta textoVence");
  const tv = new Function(APP.slice(ini, fin + 2) + "; return textoVence;")();
  assert.deepEqual(tv(3, 10, 10, "4 dic", "11 dic", "11 dic"), { c: "later", t: "Pagá entre el 4 dic y el 11 dic" });
  assert.deepEqual(tv(0, 2, 2, "24 nov", "26 nov", "26 nov"), { c: "now", t: "Pagá entre hoy y el 26 nov" });
  assert.deepEqual(tv(-5, 0, 2, "19 nov", "24 nov", "26 nov"), { c: "now", t: "Pagá hoy" }, "otro banco: el último día es 2 antes");
  assert.deepEqual(tv(-5, -1, 1, "19 nov", "24 nov", "26 nov"), { c: "now", t: "Pagá hoy" }, "pasó el margen pero todavía no vence");
  assert.deepEqual(tv(-9, -3, -1, "x", "y", "23 nov"), { c: "late", t: "Venció el 23 nov" });
  assert.deepEqual(tv(5, 5, 5, "29 nov", "29 nov", "29 nov"), { c: "later", t: "Pagá el 29 nov" });
  assert.ok(!/Págalo ya|por transferencia tarda/.test(APP), "quedan textos viejos");
});

test("app.js: el aviso de tarjeta para cancelar usa el motor y cierra con confirmación", () => {
  assert.ok(APP.includes("ENG.porCancelar(S, k)"), "el aviso no usa ENG.porCancelar");
  assert.ok(/case "cancelada":[^\n]*confirmDlg\(/.test(APP), "cancelar la tarjeta no pide confirmación");
});

test("app.js: los avisos de tarjeta restan lo pagado desde el corte y todo pago guarda su fecha", () => {
  assert.equal((APP.match(/ENG\.pagosDeTarjeta\(/g) || []).length, 2, "contado y mínimo usan el motor");
  assert.ok(!/dueAbs\(k, dueDe\(x\)\)|dueAbs\(k, dueDe\(i\)\)/.test(APP), "una pantalla calcula el vencimiento sin venceDe");
  assert.ok(/tag: "reponer"[^\n]*paidAt: hoyISO\(\)/.test(APP), "reponer la tarjeta no guarda la fecha");
});
