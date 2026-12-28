// Pruebas de js/datos.js: el código de conexión.
const test = require("node:test");
const assert = require("node:assert/strict");
const Datos = require("../js/datos.js");

const URL_OK = "https://script.google.com/macros/s/AKfyEJEMPLO_de-prueba123/exec";
const codigo = (u, k) => "miplan1:" + Buffer.from(JSON.stringify({ u, k })).toString("base64url");

test("lee un código de conexión válido", () => {
  assert.deepEqual(Datos.leerCodigo(codigo(URL_OK, "x".repeat(32))), { url: URL_OK, clave: "x".repeat(32) });
  assert.deepEqual(Datos.leerCodigo("  " + codigo(URL_OK, "y".repeat(32)) + "\n"), { url: URL_OK, clave: "y".repeat(32) }, "acepta espacios al copiar");
});

test("rechaza códigos incompletos o de otro sitio", () => {
  assert.equal(Datos.leerCodigo(""), null);
  assert.equal(Datos.leerCodigo("hola"), null);
  assert.equal(Datos.leerCodigo(codigo(URL_OK, "corta")), null, "clave muy corta");
  assert.equal(Datos.leerCodigo(codigo("https://otro-sitio.com/exec", "x".repeat(32))), null, "solo acepta Apps Script");
  assert.equal(Datos.leerCodigo(codigo(URL_OK, "x".repeat(32)).slice(0, 30)), null, "código cortado");
});

// datos.js con el teléfono y el Apps Script simulados; el tiempo corre 50 veces más rápido
function telefono(demora) {
  const caja = {}, hoja = { version: 1, plan: { n: 0 }, cargos: { c1: { id: "c1", monto: "8.40", comercio: "TIENDA", estado: "pendiente" } }, guardados: 0 };
  const pausa = ms => new Promise(r => setTimeout(r, ms / 50));
  const ctx = { console, AbortController, navigator: { onLine: true }, setTimeout: (f, ms) => setTimeout(f, ms / 50), clearTimeout, localStorage: { getItem: k => caja[k] ?? null, setItem: (k, v) => { caja[k] = String(v); }, removeItem: k => { delete caja[k]; } },
    fetch: async (u, o) => {
      const p = JSON.parse(o.body); let r;
      if (p.accion === "guardar") { for (const x of p.clasificados || []) hoja.cargos[x.id].estado = x.estado; hoja.plan = p.plan; hoja.version++; hoja.guardados++; r = { ok: true, version: hoja.version }; }
      else r = { ok: true, version: hoja.version, plan: hoja.plan, porClasificar: Object.values(hoja.cargos).filter(x => x.estado === "pendiente"), estadosCuenta: [] };
      await pausa(demora); return { status: 200, text: async () => JSON.stringify(r) };
    } };
  ctx.self = ctx; require("vm").runInNewContext(require("fs").readFileSync(require.resolve("../js/datos.js"), "utf8"), ctx);
  caja["miplan.conexion"] = JSON.stringify({ url: "x", clave: "y" }); caja["miplan.datos"] = JSON.stringify({ plan: { n: 0 }, version: 1, pendiente: false }); caja["miplan.porclasificar"] = JSON.stringify([{ id: "c1", monto: "8.40", comercio: "TIENDA" }]);
  return { D: ctx.Datos, hoja, pausa };
}

test("deshacer un cargo mientras se está subiendo no lo pierde", async () => {
  const { D, hoja, pausa } = telefono(1500), cargo = D.bandeja()[0];
  D.clasificar("c1", "asignado", "sobre:super"); D.cambio({ n: 1 });
  await pausa(2200); // ya empezó a subir y todavía no contesta
  D.reabrirCargo(cargo); D.cambio({ n: 0, deshecho: true });
  await pausa(9000);
  assert.equal(hoja.cargos.c1.estado, "pendiente", "la hoja se entera del Deshacer");
  await D.sincronizar();
  assert.deepEqual(D.bandeja().map(x => x.id).join(), "c1"); assert.equal(D.local().pendiente, false); assert.equal(hoja.guardados, 2, "no se queda subiendo en círculo");
});
