// Pruebas de las notificaciones: apps-script/Notificaciones.gs, sw.js y js/notificaciones.js.
// Todo simulado y con datos inventados: aquí no se llama a ningún servicio real.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const leer = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const CODIGO = leer("apps-script/Codigo.gs"), AVISOS = leer("apps-script/Notificaciones.gs"), SW = leer("sw.js"), PANTALLA = leer("js/notificaciones.js");
const plano = x => JSON.parse(JSON.stringify(x)); // los objetos de otro contexto no pasan deepEqual
const b64 = b => Buffer.from(b).toString("base64url"), hex = b => Buffer.from(b).toString("hex"), deHex = h => [...Buffer.from(h, "hex")];

// ---- Apps Script simulado ----
const conSigno = b => [...b].map(x => (x > 127 ? x - 256 : x));
// Como Apps Script: solo acepta bytes de -128 a 127
const bytes = b => { assert.ok(Array.prototype.every.call(b, x => Number.isInteger(x) && x >= -128 && x <= 127), "bytes fuera de -128..127"); return Buffer.from(Array.from(b, x => x & 255)); };
const zona = (d, tz, formato) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  const f = `${p.year}-${p.month}-${p.day}`;
  if (formato === "yyyy-MM-dd") return f;
  if (formato === "yyyy-MM-dd HH:mm") return `${f} ${p.hour}:${p.minute}`;
  throw new Error("Formato sin simular: " + formato);
};
const CLAVES = { CLAVE_APP: "clave-de-prueba-app", CLAVE_INGRESO: "clave-de-prueba-ingreso" };

function entorno(plan = {}) {
  const P = Object.assign({}, CLAVES), cache = {}, bitacora = [], envios = [], tablas = {};
  const env = { P, bitacora, envios, tablas, responder: () => 201, autorizado: true };
  const ctx = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in P ? P[k] : null), setProperty: (k, v) => { assert.ok(String(v).length <= 9000, "propiedad de más de 9 KB"); P[k] = String(v); }, setProperties: o => Object.assign(P, o), deleteProperty: k => { delete P[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: t => ({ setMimeType: () => ({ texto: t }) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    ScriptApp: { AuthMode: { FULL: "FULL" }, AuthorizationStatus: { REQUIRED: "REQUIRED", NOT_REQUIRED: "NOT_REQUIRED" }, getAuthorizationInfo: () => ({ getAuthorizationStatus: () => (env.autorizado ? "NOT_REQUIRED" : "REQUIRED") }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(), formatDate: zona,
      DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
      computeDigest: (a, v) => conSigno(crypto.createHash("sha256").update(typeof v === "string" ? v : bytes(v)).digest()),
      computeHmacSha256Signature: (v, k) => conSigno(crypto.createHmac("sha256", bytes(k)).update(bytes(v)).digest()),
      base64EncodeWebSafe: v => bytes(v).toString("base64").replace(/\+/g, "-").replace(/\//g, "_"),
      base64DecodeWebSafe: s => { if (s.length % 4) throw new Error("No se pudo descifrar la cadena."); return conSigno(Buffer.from(s, "base64url")); },
      newBlob: v => ({ getBytes: () => conSigno(bytes(v)), getDataAsString: () => bytes(v).toString("utf8") }),
    },
    UrlFetchApp: { fetch(url, o) {
      if (!env.autorizado) throw new Error("No cuentas con el permiso para llamar a UrlFetchApp.fetch. Permisos necesarios: https://www.googleapis.com/auth/script.external_request");
      const r = env.responder(url, envios.length); if (r instanceof Error) throw r;
      envios.push({ url, o, codigo: r }); return { getResponseCode: () => r };
    } },
    Gmail: { Users: { Messages: { list: () => ({ messages: [] }) } } },
    Logger: { log() {} },
  };
  vm.createContext(ctx); vm.runInContext(CODIGO, ctx); vm.runInContext(AVISOS, ctx);
  // El Sheet: las tablas salen del plan y la bitácora queda en memoria
  env.ponerPlan = p => Object.assign(tablas, ctx.planAFilas(p));
  ctx.leerTabla_ = n => tablas[n] || [];
  ctx.agregarFila_ = (n, f) => { if (n === "bitacora") bitacora.push(f); else (tablas[n] = tablas[n] || []).push(f); };
  env.ponerPlan(Object.assign({ current: "2030-11", debts: [], funds: [], recurring: [], oneoffs: [], fechas: [], months: {} }, plan));
  env.ctx = ctx;
  env.post = cuerpo => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(cuerpo) } }).texto);
  env.app = (accion, extra) => env.post(Object.assign({ accion, clave: CLAVES.CLAVE_APP }, extra));
  return env;
}

// Teléfono simulado: tiene sus llaves y abre los mensajes con la criptografía oficial de Node
let nTel = 0;
function telefono(base = "https://web.push.apple.com/") {
  const ec = crypto.createECDH("prime256v1"); ec.generateKeys(); const auth = crypto.randomBytes(16);
  const endpoint = base + "QEjemplo" + ++nTel;
  return {
    endpoint, suscripcion: { endpoint, keys: { p256dh: b64(ec.getPublicKey()), auth: b64(auth) } },
    abrir(payload) {
      const c = Buffer.from(payload.map(x => x & 255)), sal = c.subarray(0, 16), mia = c.subarray(21, 21 + c[20]), cif = c.subarray(21 + c[20]);
      assert.equal(c.readUInt32BE(16), 4096); assert.equal(c[20], 65);
      const ikm = Buffer.from(crypto.hkdfSync("sha256", ec.computeSecret(mia), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ec.getPublicKey(), mia]), 32));
      const llave = Buffer.from(crypto.hkdfSync("sha256", ikm, sal, "Content-Encoding: aes128gcm\0", 16)), nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, sal, "Content-Encoding: nonce\0", 12));
      const d = crypto.createDecipheriv("aes-128-gcm", llave, nonce); d.setAuthTag(cif.subarray(-16));
      const t = Buffer.concat([d.update(cif.subarray(0, -16)), d.final()]);
      assert.equal(t.at(-1), 2, "falta el delimitador del último registro");
      return JSON.parse(t.subarray(0, -1).toString("utf8"));
    },
  };
}
function suscribir(env, base) {
  const tel = telefono(base), r = env.app("avisosSuscribir", { suscripcion: tel.suscripcion, sitio: "https://ejemplo.github.io" });
  assert.equal(r.ok, true, r.error); tel.id = r.id; return tel;
}
const sv = t => new Date(t + ":00-06:00"); // hora de El Salvador
const pasar = (env, t) => plano(env.ctx.avisosDelActivador_(sv(t)));
const recibidos = (env, tel) => env.envios.filter(e => e.url === tel.endpoint && e.codigo < 300).map(e => tel.abrir(e.o.payload));

const pago = (id, nombre, amount, due, mas) => Object.assign({ id, name: nombre, source: "salary", payWith: "Débito", amount, due, fuente: "30" }, mas);
const conPagos = (...items) => ({ months: { "2030-11": { items } } });
const SOLO = (...tipos) => Object.assign(Object.fromEntries(["pagos", "dia20", "dia30", "sobres", "cumples", "resumen"].map(k => [k, { on: tipos.includes(k) }])), { ocultarMontos: false });

// ---------------------------------------------------------------- criptografía
test("firma: da el resultado publicado en RFC 6979 para P-256", () => {
  const { ctx } = entorno();
  const x = BigInt("0xC9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721");
  assert.equal(hex(ctx.p256Firmar_([...Buffer.from("sample")], x)).toUpperCase(),
    "EFD48B2AACB6A8FD1140DD9CD45E81D69D2C877B56AAF991C34D0EA84EAF3716" + "F7CB1C942D657C41D436C7A1B6E29F65F3E900DBB9AFF4064DC4AB2F843ACDA8");
});

test("firma VAPID: node:crypto la acepta y el token dice lo que debe", () => {
  const { ctx } = entorno();
  for (let i = 0; i < 8; i++) {
    const d = ctx.pushEscalar_(), pub = ctx.p256Publica_(d), jwt = ctx.pushJwt_("https://web.push.apple.com", "https://ejemplo.github.io", { privada: b64(ctx.p256Bytes_(d)) });
    const [cab, cuerpo, firma] = jwt.split(".");
    const llave = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)) }, format: "jwk" });
    assert.ok(crypto.verify("sha256", Buffer.from(cab + "." + cuerpo), { key: llave, dsaEncoding: "ieee-p1363" }, Buffer.from(firma, "base64url")));
    assert.deepEqual(JSON.parse(Buffer.from(cab, "base64url")), { typ: "JWT", alg: "ES256" });
    const c = JSON.parse(Buffer.from(cuerpo, "base64url")), falta = c.exp - Date.now() / 1000;
    assert.equal(c.aud, "https://web.push.apple.com"); assert.equal(c.sub, "https://ejemplo.github.io");
    assert.ok(falta > 3600 && falta < 86400, "debe vencer en menos de 24 horas");
  }
});

test("cifrado: da el mensaje publicado en el apéndice A de RFC 8291", () => {
  const { ctx } = entorno(), de = t => [...Buffer.from(t, "base64url")];
  const r = ctx.pushCifrar_([...Buffer.from("When I grow up, I want to be a watermelon")],
    de("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"), de("BTBZMqHH6r4Tts7J_aSIgg"), de("DGv6ra1nlYgDCS1FRnbzlw"),
    ctx.p256Numero_(de("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")));
  assert.equal(b64(r), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("AES-128-GCM: igual que node:crypto con cualquier largo", () => {
  const { ctx } = entorno();
  for (let n = 0; n <= 70; n++) {
    const k = crypto.randomBytes(16), iv = crypto.randomBytes(12), t = crypto.randomBytes(n), c = crypto.createCipheriv("aes-128-gcm", k, iv);
    assert.equal(hex(ctx.aesGcm_([...k], [...iv], [...t])), hex(Buffer.concat([c.update(t), c.final(), c.getAuthTag()])), n + " bytes");
  }
});

test("llaves: la pública coincide con node:crypto y un punto fuera de la curva no entra", () => {
  const { ctx } = entorno();
  for (const d of [1n, 2n, 3n, ctx.pushEscalar_(), ctx.p256_().n - 1n]) {
    const ec = crypto.createECDH("prime256v1"); ec.setPrivateKey(Buffer.from(ctx.p256Bytes_(d)));
    assert.equal(hex(ctx.p256Publica_(d)), hex(ec.getPublicKey()));
  }
  const tel = telefono().suscripcion.keys, malo = Buffer.from(tel.p256dh, "base64url"); malo[64] ^= 1;
  assert.equal(ctx.pushLlavesValidas_(tel.p256dh, tel.auth), true);
  assert.equal(ctx.pushLlavesValidas_(b64(malo), tel.auth), false);
  assert.equal(ctx.pushLlavesValidas_(tel.p256dh, tel.auth.slice(1)), false);
  assert.equal(ctx.pushLlavesValidas_(undefined, undefined), false);
});

// ---------------------------------------------------------------- acceso y secretos
test("todas las acciones nuevas exigen la clave de la app", () => {
  const env = entorno();
  for (const accion of ["avisosEstado", "avisosSuscribir", "avisosQuitar", "avisosPreferencias", "avisosPrueba"])
    for (const clave of [CLAVES.CLAVE_INGRESO, "otra", "", undefined]) assert.deepEqual(env.post({ accion, clave }), { ok: false, error: "Clave incorrecta" });
  assert.equal(env.P.VAPID_PRIVADA, undefined, "sin acceso no se crea nada");
  assert.equal(env.app("avisosOtra").error, "Acción desconocida");
});

test("la clave privada se crea una vez y no sale en respuestas, bitácora ni envíos", () => {
  const env = entorno(conPagos(pago("a", "Luz", 38.6, 3))), salidas = [];
  const app = (...a) => { const r = env.app(...a); salidas.push(r); return r; };
  const publica = app("avisosEstado").publica, privada = env.P.VAPID_PRIVADA;
  assert.equal(Buffer.from(publica, "base64url").length, 65); assert.equal(Buffer.from(privada, "base64url").length, 32);
  const tel = telefono(); const id = app("avisosSuscribir", { suscripcion: tel.suscripcion }).id;
  app("avisosPrueba", { id }); app("avisosPreferencias", { preferencias: {} }); pasar(env, "2030-12-02T08:00");
  env.responder = () => 403; app("avisosPrueba", { id }); app("avisosQuitar", { id });
  assert.equal(app("avisosEstado").publica, publica); assert.equal(env.P.VAPID_PRIVADA, privada, "no se vuelve a crear");
  const d = Buffer.from(privada, "base64url");
  const todo = JSON.stringify([salidas, env.bitacora, env.envios.map(e => [e.url, e.o.headers])]);
  for (const forma of [privada, d.toString("hex"), d.toString("base64"), BigInt("0x" + d.toString("hex")).toString()]) assert.ok(!todo.includes(forma), "salió la clave privada");
  const bit = JSON.stringify(env.bitacora);
  assert.ok(!bit.includes("QEjemplo") && !bit.includes(tel.suscripcion.keys.auth), "la suscripción quedó en la bitácora");
});

test("solo se aceptan direcciones https de servicios push conocidos", () => {
  const env = entorno(), { ctx } = env;
  for (const u of ["https://web.push.apple.com/QAbc-_1", "https://fcm.googleapis.com/fcm/send/abc:APA91b-x_Y", "https://updates.push.services.mozilla.com/wpush/v2/gAAA", "https://wns2-by3p.notify.windows.com/w/?token=BQY%3d"]) assert.ok(ctx.pushEndpoint_(u), u);
  for (const u of ["http://web.push.apple.com/a", "https://otro.example/a", "https://push.apple.com.otro.example/a", "https://falsopush.apple.com/a", "https://fcm.googleapis.com@otro.example/a", "https://fcm.googleapis.com:8443/a",
    "https://x.fcm.googleapis.com/a", "https://otro.example/https://fcm.googleapis.com/", "https://fcm.googleapis.com\\@otro.example/a", "https://fcm.googleapis.com/a b", "https://fcm.googleapis.com", "", null, "https://fcm.googleapis.com/" + "a".repeat(1000)]) {
    assert.equal(ctx.pushEndpoint_(u), "", String(u).slice(0, 60));
    const s = telefono().suscripcion; s.endpoint = u;
    assert.equal(env.app("avisosSuscribir", { suscripcion: s }).ok, false);
  }
  assert.equal(env.app("avisosEstado").telefonos, 0);
});

test("varios teléfonos con tope: sale el que lleva más tiempo sin abrir la app; el mismo no se repite", () => {
  const env = entorno(), tels = [];
  for (let i = 0; i < 5; i++) tels.push(suscribir(env));
  assert.equal(env.app("avisosSuscribir", { suscripcion: tels[0].suscripcion }).telefonos, 5, "volver a suscribir no duplica");
  const l = JSON.parse(env.P.AVISOS_TELEFONOS); l.find(t => t.id === tels[2].id).visto = "2020-01-01"; env.P.AVISOS_TELEFONOS = JSON.stringify(l);
  const r = env.app("avisosSuscribir", { suscripcion: telefono().suscripcion });
  assert.equal(r.telefonos, 5); assert.equal(r.quitado, true);
  assert.equal(env.app("avisosEstado", { id: tels[2].id }).suscrito, false); assert.equal(env.app("avisosEstado", { id: tels[1].id }).suscrito, true);
  // El teléfono cambió de suscripción: la nueva reemplaza a la anterior
  assert.equal(env.app("avisosSuscribir", { suscripcion: telefono().suscripcion, anterior: tels[1].id }).quitado, false);
  assert.equal(env.app("avisosEstado", { id: tels[1].id }).suscrito, false);
});

test("preferencias: valores iniciales del pedido y solo entra lo válido", () => {
  const env = entorno();
  const ini = env.app("avisosEstado").preferencias;
  assert.deepEqual(ini, { pagos: { on: true, hora: "08:00" }, dia20: { on: true, hora: "07:30" }, dia30: { on: true, hora: "07:30" }, sobres: { on: true }, cumples: { on: false, hora: "09:00" }, resumen: { on: true, hora: "18:00" }, ocultarMontos: false });
  const r = env.app("avisosPreferencias", { preferencias: { pagos: { on: "no", hora: "25:00" }, cumples: { on: true, hora: "10:15" }, resumen: { hora: "23:59" }, otro: { on: true }, ocultarMontos: "x" } }).preferencias;
  assert.deepEqual(r.pagos, ini.pagos); assert.deepEqual(r.cumples, { on: true, hora: "10:15" });
  assert.equal(r.resumen.hora, "23:30", "después de 23:30 el activador podría no pasar"); assert.equal(r.otro, undefined); assert.equal(r.ocultarMontos, false);
  assert.deepEqual(env.app("avisosPreferencias", { preferencias: null }).preferencias, r, "sin datos no cambia nada");
  env.P.AVISOS_PREFERENCIAS = "{dañado"; assert.deepEqual(env.app("avisosEstado").preferencias, ini);
});

// ---------------------------------------------------------------- qué se avisa y cuándo
test("pago por vencer: 3 días antes, la víspera y ese día, a su hora de El Salvador y una sola vez", () => {
  const env = entorno(conPagos(pago("luz1", "Luz (casa)", 38.6, 3))), tel = suscribir(env);
  env.app("avisosPreferencias", { preferencias: SOLO("pagos") });
  assert.equal(pasar(env, "2030-11-30T07:59").enviados, 0, "todavía no es hora");
  assert.equal(pasar(env, "2030-11-30T08:01").enviados, 1);
  for (const t of ["2030-11-30T08:16", "2030-11-30T20:00", "2030-12-01T08:01", "2030-12-02T07:45"]) assert.equal(pasar(env, t).enviados, 0, t);
  assert.equal(pasar(env, "2030-12-02T08:00").enviados, 1);
  env.app("avisosPreferencias", { preferencias: { pagos: { hora: "10:00" } } });
  assert.equal(pasar(env, "2030-12-02T10:00").enviados, 0, "cambiar la hora no lo repite");
  assert.equal(pasar(env, "2030-12-03T10:00").enviados, 1);
  assert.equal(pasar(env, "2030-12-04T10:00").enviados, 0);
  const [a, b, c] = recibidos(env, tel);
  assert.equal(c.titulo, "Hoy vence Luz · $38.60");
  assert.deepEqual([a.titulo, a.url], ["El martes 3 de diciembre vence Luz · $38.60", "./?pago=luz1"]);
  assert.deepEqual([b.titulo, b.texto], ["Mañana vence Luz · $38.60", "Sale de tu pago del 30. Tocá para verlo y marcarlo."]);
});

test("el envío lleva lo que piden los servicios push", () => {
  const env = entorno(conPagos(pago("a", "Luz", 38.6, 3))); suscribir(env, "https://fcm.googleapis.com/fcm/send/x:");
  pasar(env, "2030-12-02T08:00");
  const { o } = env.envios[0], h = o.headers;
  assert.equal(o.method, "post"); assert.equal(h["Content-Encoding"], "aes128gcm"); assert.equal(o.muteHttpExceptions, true); assert.equal(o.followRedirects, false);
  assert.equal(h.TTL, String(16 * 3600), "vale hasta medianoche"); assert.match(h.Topic, /^[\w-]{1,32}$/);
  const [, t, k] = h.Authorization.match(/^vapid t=([\w.-]+), k=([\w-]{87})$/);
  assert.equal(k, env.P.VAPID_PUBLICA);
  assert.equal(JSON.parse(Buffer.from(t.split(".")[1], "base64url")).aud, "https://fcm.googleapis.com");
});

test("varios pagos del mismo día van en un solo aviso; una tarjeta cuenta como uno; lo pagado no sale", () => {
  const env = entorno(Object.assign(conPagos(
    pago("t1", "Tarjeta A — pago", 1100, 3, { payWith: "BANCO A" }), pago("t2", "Cuota 0%", 20, 3, { payWith: "BANCO A" }),
    pago("e", "Escuela", 90, 3), pago("g", "Gimnasio", 24.56, 3), pago("x", "Ya pagado", 10, 3, { paid: true, paidAmount: 10 }), pago("o", "Otro día", 5, 9)),
  { etiquetas: { pagos: { "BANCO A": { nombre: "Tarjeta azul" } } }, debts: [{ id: "tA", name: "Tarjeta A", kind: "card", balance: 1120, payWith: "BANCO A" }] })), tel = suscribir(env);
  assert.equal(pasar(env, "2030-12-02T08:00").enviados, 1);
  const [a] = recibidos(env, tel);
  assert.equal(a.titulo, "Mañana vencen 3 pagos · $1,234.56");
  assert.equal(a.texto, "Tarjeta azul $1,120.00, Escuela $90.00 y Gimnasio $24.56.");
  assert.equal(a.url, "./?ver=avisos");
});

test("lo del día a día hecho con tarjeta se suma al pago de esa tarjeta, y sale aunque no haya otro", () => {
  const carro = (...spent) => ({ id: "gas", kind: "fixed", source: "salary", envelope: true, name: "Gasolina", amount: 100, paid: false, spent });
  // Corte el 8 y pago el 3: lo comprado el 6 de noviembre vence el 3 de diciembre
  const g = (amount, repuesto, note = "Súper (6 nov) · tarjeta") => Object.assign({ at: "2030-11-22T12:00:00.000Z", amount, note, cardId: "tA" }, repuesto ? { repuesto } : {});
  const con = (...items) => Object.assign(conPagos(...items), { etiquetas: { pagos: { "BANCO A": { nombre: "Tarjeta azul" } } }, debts: [{ id: "tA", name: "Tarjeta A", kind: "card", balance: 500, payWith: "BANCO A", due: 3, cut: 8 }] });
  let env = entorno(con(carro(g(20.5), g(9.5), g(70, "ya")))), tel = suscribir(env); pasar(env, "2030-12-03T08:00");
  let [a] = recibidos(env, tel); assert.deepEqual([a.titulo, a.url], ["Hoy vence Tarjeta azul · $30.00", "./?pago=BANCO%20A"]);
  env = entorno(con(carro(g(20.5)), pago("t1", "Tarjeta A — pago", 100, 3, { payWith: "BANCO A" }))); tel = suscribir(env); pasar(env, "2030-12-02T08:00");
  [a] = recibidos(env, tel); assert.equal(a.titulo, "Mañana vence Tarjeta azul · $120.50");
  // Lo comprado después del corte vence un mes más tarde: nada de "vence hoy"
  env = entorno(con(carro(g(20.5, "", "Súper (22 nov)")))); tel = suscribir(env);
  assert.equal(pasar(env, "2030-12-03T08:00").enviados, 0); assert.equal(pasar(env, "2031-01-02T08:00").enviados, 1);
  // De cortes distintos en el mismo sobre: cada aviso trae solo lo de su fecha
  env = entorno(con(carro(g(20.5), g(9.5), g(41, "", "Súper (22 nov)")))); tel = suscribir(env); pasar(env, "2030-12-03T08:00"); pasar(env, "2031-01-03T08:00");
  assert.deepEqual(recibidos(env, tel).map(x => x.titulo), ["Hoy vence Tarjeta azul · $30.00", "Hoy vence Tarjeta azul · $41.00"]);
});

test("un pago con su propia fecha (it.vence) avisa según esa fecha", () => {
  const env = entorno(conPagos(pago("c", "Compra después del corte", 9.5, 3, { vence: "2031-01-16" }))), tel = suscribir(env);
  env.app("avisosPreferencias", { preferencias: SOLO("pagos") });
  assert.equal(pasar(env, "2030-12-02T08:00").enviados, 0);
  assert.equal(pasar(env, "2031-01-15T08:00").enviados, 1);
  assert.match(recibidos(env, tel)[0].titulo, /^Mañana vence Compra después del corte/);
});

test("días de pago: el 20, el 30 y el último de febrero", () => {
  const mes = mas => ({ items: [{ id: "h", name: "Honorarios de ejemplo", source: "income", amount: 400 }, pago("a", "Casa", 300, 25, { fuente: "20" }), pago("b", "Escuela", 90, 5), pago("i", "Impuesto", 50, 5, { payWith: "Cuenta de impuestos" })].concat(mas || []) });
  const env = entorno({ months: { "2030-11": mes(), "2031-02": mes() } }), tel = suscribir(env);
  env.app("avisosPreferencias", { preferencias: SOLO("dia20", "dia30") });
  assert.equal(pasar(env, "2030-11-20T07:15").enviados, 0);
  assert.equal(pasar(env, "2030-11-20T07:30").enviados, 1); assert.equal(pasar(env, "2030-11-20T07:45").enviados, 0);
  assert.equal(pasar(env, "2030-11-29T07:30").enviados, 0); assert.equal(pasar(env, "2030-11-30T07:30").enviados, 1);
  assert.equal(pasar(env, "2030-12-20T07:30").enviados, 1, "el mes nuevo aún no está armado");
  assert.equal(pasar(env, "2030-12-31T07:30").enviados, 0);
  assert.equal(pasar(env, "2031-02-28T07:30").enviados, 1, "febrero no tiene 30");
  const r = recibidos(env, tel);
  assert.deepEqual(r.map(x => [x.titulo, x.url]), Array(4).fill(["Hoy es día de pago", "./?ver=dinero"]));
  assert.equal(r[0].texto, "Ya podés repartir tu salario. De ahí sale 1 pago por $300.00.");
  assert.equal(r[1].texto, "Marcá tus honorarios cuando lleguen. De ahí sale 1 pago por $90.00.", "lo de la cuenta de impuestos no cuenta");
  assert.equal(r[2].texto, "Abrí Mi plan para empezar el mes nuevo.");
  // Un mes sin honorarios no tiene día de pago del 30
  const sin = entorno(conPagos(pago("b", "Escuela", 90, 5))); suscribir(sin); sin.app("avisosPreferencias", { preferencias: SOLO("dia30") });
  assert.equal(pasar(sin, "2030-11-30T07:30").enviados, 0);
});

test("sobre pasado: avisa al detectarlo, una vez por sobre y mes", () => {
  const sobre = g => ({ id: "s" + g, recId: "far", name: "Farmacia (mes)", source: "salary", envelope: true, amount: 40, spent: [{ at: "2030-11-22T18:00:00Z", amount: g }] });
  const env = entorno(conPagos(sobre(40))), tel = suscribir(env);
  env.app("avisosPreferencias", { preferencias: SOLO("sobres") });
  assert.equal(pasar(env, "2030-11-22T13:00").enviados, 0, "justo en el tope no se pasó");
  env.ponerPlan({ current: "2030-11", ...conPagos(sobre(46.5)) });
  assert.equal(pasar(env, "2030-11-22T13:15").enviados, 1);
  env.ponerPlan({ current: "2030-11", ...conPagos(sobre(60)) }); // recalcular le cambia el id
  assert.equal(pasar(env, "2030-11-22T13:30").enviados, 0);
  assert.equal(pasar(env, "2031-02-10T13:30").enviados, 0, "sigue sin repetirse aunque el mes no se haya cerrado");
  assert.deepEqual([recibidos(env, tel)[0].titulo, recibidos(env, tel)[0].texto], ["Te pasaste en Farmacia", "Llevás $46.50 de $40.00. Abrí Mi plan para cubrirlo."]);
});

test("cumpleaños: apagado de entrada; encendido avisa 2 días antes", () => {
  const env = entorno({ fechas: [{ id: "f1", m: 1, d: 1, name: "Ana", amount: 20 }, { id: "f2", m: 2, d: 29, name: "Beto" }] }), tel = suscribir(env);
  env.app("avisosPreferencias", { preferencias: Object.assign(SOLO(), { cumples: undefined }) });
  assert.equal(pasar(env, "2030-12-30T09:05").enviados, 0, "nadie lo encendió");
  env.app("avisosPreferencias", { preferencias: SOLO("cumples") });
  assert.equal(pasar(env, "2030-12-30T09:20").enviados, 1);
  assert.equal(pasar(env, "2031-02-26T09:00").enviados, 1, "29 de febrero en año no bisiesto");
  const r = recibidos(env, tel);
  assert.deepEqual([r[0].titulo, r[0].texto], ["En 2 días: Ana", "Es el miércoles 1 de enero. Tu plan tiene $20.00 para el regalo."]);
  assert.equal(r[1].texto, "Es el viernes 28 de febrero.");
});

test("resumen semanal: domingos a las 6 p. m.", () => {
  const env = entorno(conPagos(pago("a", "Agua", 12, 3), pago("b", "Luz", 38.6, 25, { paid: true, paidAmount: 38.6, paidAt: "2030-11-25" }), pago("v", "Viejo", 9, 21, { paid: true, paidAmount: 9, paidAt: "2030-11-20" }),
    { id: "s", recId: "sup", name: "Súper", source: "salary", envelope: true, amount: 200, spent: [{ at: "2030-12-02T03:00:00Z", amount: 50.25 }, { at: "2030-11-24T20:00:00Z", amount: 99 }] })), tel = suscribir(env);
  env.app("avisosPreferencias", { preferencias: SOLO("resumen") });
  assert.equal(pasar(env, "2030-11-30T18:00").enviados, 0, "es sábado"); assert.equal(pasar(env, "2030-12-01T17:59").enviados, 0);
  assert.equal(pasar(env, "2030-12-01T18:00").enviados, 1); assert.equal(pasar(env, "2030-12-01T18:15").enviados, 0);
  assert.equal(recibidos(env, tel)[0].texto, "Hiciste 1 pago y gastaste $50.25 de tus sobres. En los próximos 7 días vence 1 pago: $12.00.");
});

test("ocultar montos: ningún aviso lleva cifras de dinero", () => {
  const items = [pago("a", "Luz", 38.6, 3), pago("b", "Escuela", 90, 3), pago("c", "Agua", 12.34, 5), { id: "h", name: "Honorarios de ejemplo", source: "income", amount: 400 },
    { id: "s", recId: "far", name: "Farmacia", source: "salary", envelope: true, amount: 40, spent: [{ at: "2030-11-29T18:00:00Z", amount: 46.5 }] }];
  const { ctx } = entorno(), plan = { current: "2030-11", debts: [], fechas: [{ m: 12, d: 4, name: "Ana", amount: 20 }, { m: 12, d: 2, name: "Beto", amount: 15 }], ...conPagos(...items) };
  const todo = ocultarMontos => ["2030-11-30", "2030-12-01", "2030-12-02"].flatMap(fecha => plano(ctx.avisosDelDia_(plan, [], { fecha, hora: "19:00" }, Object.assign(SOLO("pagos", "dia20", "dia30", "sobres", "cumples", "resumen"), { ocultarMontos, ...Object.fromEntries(["pagos", "dia20", "dia30", "cumples", "resumen"].map(k => [k, { on: true, hora: "07:00" }])) }))));
  const visibles = todo(false), ocultos = todo(true);
  assert.deepEqual(new Set(visibles.map(a => a.clave.split("|")[0])), new Set(["pago", "dia", "sobre", "cumple", "resumen"]), "la prueba debe cubrir todos los tipos");
  assert.deepEqual(ocultos.map(a => a.clave), visibles.map(a => a.clave), "salen los mismos avisos");
  assert.ok(visibles.filter(a => /\$/.test(a.titulo + a.texto)).length >= 6);
  for (const a of ocultos) assert.doesNotMatch(a.titulo + " " + a.texto, /\$|\d[.,]\d/, a.titulo);
  assert.ok(ocultos.some(a => a.titulo === "Mañana vencen 2 pagos" && a.texto === "Luz y Escuela."));
});

// ---------------------------------------------------------------- fallas
test("suscripción vencida (404 o 410): se borra y no se insiste", () => {
  for (const codigo of [404, 410]) {
    const env = entorno(conPagos(pago("a", "Luz", 38.6, 3))), a = suscribir(env), b = suscribir(env);
    env.responder = url => (url === a.endpoint ? codigo : 201);
    const r = pasar(env, "2030-12-02T08:00");
    assert.equal(r.enviados, 1); assert.equal(r.vencidos, 1);
    assert.equal(env.app("avisosEstado", { id: a.id }).suscrito, false); assert.equal(env.app("avisosEstado", { id: b.id }).suscrito, true);
    assert.equal(pasar(env, "2030-12-02T08:15").enviados, 0);
    env.responder = () => codigo;
    const p = env.app("avisosPrueba", { id: b.id }); assert.equal(p.ok, false); assert.equal(p.vencida, true);
    assert.equal(env.app("avisosEstado").telefonos, 0);
  }
});

test("si el servicio falla un rato se reintenta solo donde falló, y con tope", () => {
  const env = entorno(conPagos(pago("a", "Luz", 38.6, 3))), a = suscribir(env), b = suscribir(env);
  env.app("avisosPreferencias", { preferencias: SOLO("pagos") });
  env.responder = url => (url === a.endpoint ? 503 : 201);
  assert.equal(pasar(env, "2030-12-02T08:00").enviados, 1);
  env.responder = url => (url === a.endpoint ? new Error("DNS error: " + a.endpoint) : 201);
  pasar(env, "2030-12-02T08:15");
  env.responder = () => 201; pasar(env, "2030-12-02T08:30"); pasar(env, "2030-12-02T08:45");
  assert.equal(recibidos(env, a).length, 1); assert.equal(recibidos(env, b).length, 1);
  assert.ok(!JSON.stringify(env.bitacora).includes("QEjemplo"), "el error traía la dirección de la suscripción");
  const env2 = entorno(conPagos(pago("a", "Luz", 38.6, 3))); suscribir(env2); env2.app("avisosPreferencias", { preferencias: SOLO("pagos") }); env2.responder = () => 500;
  for (let i = 0; i < 10; i++) pasar(env2, `2030-12-02T1${i}:00`.replace("T110:", "T19:"));
  assert.equal(env2.envios.length, 4, "máximo 4 intentos");
  assert.equal(env2.bitacora.filter(f => f.accion === "error").length, 1, "sin llenar la bitácora");
});

test("un rechazo definitivo (403) no se reintenta", () => {
  const env = entorno(conPagos(pago("a", "Luz", 38.6, 3))); suscribir(env); env.responder = () => 403;
  pasar(env, "2030-12-02T08:00"); pasar(env, "2030-12-02T08:15");
  assert.equal(env.envios.length, 1);
});

test("si el script se corta a medio envío, el aviso no se repite", () => {
  const env = entorno(conPagos(pago("a", "Luz", 38.6, 3))); suscribir(env);
  const real = env.ctx.pushEnviar_;
  env.ctx.pushEnviar_ = (...a) => { real(...a); throw new Error("Se excedió el tiempo máximo de ejecución"); };
  assert.throws(() => pasar(env, "2030-12-02T08:00")); env.ctx.pushEnviar_ = real;
  pasar(env, "2030-12-02T08:15");
  assert.equal(env.envios.length, 1);
});

test("sin el permiso nuevo: lo dice, no pierde el aviso y sale al autorizar", () => {
  const env = entorno(conPagos(pago("a", "Luz", 38.6, 3))), tel = suscribir(env); env.autorizado = false;
  assert.equal(env.app("avisosEstado").permiso, false);
  assert.equal(env.app("avisosPrueba", { id: tel.id }).sinPermiso, true);
  for (const t of ["08:00", "08:15", "08:30"]) assert.equal(pasar(env, "2030-12-02T" + t).sinPermiso, true);
  assert.equal(env.bitacora.filter(f => /autorizar/.test(f.detalle)).length, 1);
  env.autorizado = true;
  assert.equal(pasar(env, "2030-12-02T13:00").enviados, 1); assert.equal(pasar(env, "2030-12-02T13:15").enviados, 0);
});

test("lo ya enviado se limpia a los 7 días", () => {
  const env = entorno(conPagos(pago("a", "Luz", 38.6, 3), pago("b", "Agua", 12, 15))); suscribir(env); env.app("avisosPreferencias", { preferencias: SOLO("pagos") });
  pasar(env, "2030-12-02T08:00"); assert.deepEqual(Object.keys(JSON.parse(env.P.AVISOS_ENVIADOS)), ["pago|2030-12-03|1"]);
  pasar(env, "2030-12-12T08:00"); assert.deepEqual(Object.keys(JSON.parse(env.P.AVISOS_ENVIADOS)), ["pago|2030-12-15|3"]);
});

test("un error en los avisos no detiene el correo ni lo demás", () => {
  const texto = "Alertas PRF VISA 0002: has realizado una compra por USD 1,98.75 en el comercio: SUPER DE PRUEBA 2030/11/08 16:32:03 Inf.";
  for (const romper of [env => { env.ctx.avisosDelActivador_ = () => { throw new Error("falla de prueba"); }; }, env => { delete env.ctx.avisosDelActivador_; }, env => { env.responder = () => new Error("sin conexión"); }, env => { env.autorizado = false; }]) {
    const hoy = zona(new Date(), "America/El_Salvador", "yyyy-MM-dd");
    const env = entorno({ current: "2020-01", ...conPagos({ id: "s", recId: "x", name: "Súper", source: "salary", envelope: true, amount: 1, spent: [{ at: "2030-01-01", amount: 2 }] }) }); suscribir(env);
    Object.assign(env.P, { CORREOS_VISTOS: "[]", RESPALDO_DIA: hoy, TAREAS_DIA: hoy });
    env.ctx.Gmail.Users.Messages.list = () => ({ messages: [{ id: "m1" }] });
    env.ctx.correo_ = id => ({ id, dominio: "baccredomatic.com", verificado: true, texto, de: "", adjuntos: [], fecha: new Date() });
    romper(env);
    const r = env.app("revisarCorreo");
    assert.equal(r.ok, true); assert.equal(r.compras, 1); assert.deepEqual(JSON.parse(env.P.CORREOS_VISTOS), ["m1"]); assert.ok(env.P.CORREO_ULTIMA);
  }
});

test("los avisos salen del activador que ya existe y sin teléfonos no lee el plan", () => {
  assert.doesNotMatch(AVISOS, /newTrigger/);
  assert.equal((CODIGO.match(/newTrigger/g) || []).length, 1);
  const env = entorno(); env.ctx.leerTabla_ = () => { throw new Error("no debía leer"); };
  assert.deepEqual(pasar(env, "2030-12-02T08:00"), { telefonos: 0, enviados: 0 });
});

test("los dos archivos del script no se pisan nombres y no usan literales BigInt", () => {
  const nombres = t => [...t.matchAll(/^(?:function|var) (\w+)/gm)].map(m => m[1]), a = nombres(CODIGO), b = nombres(AVISOS);
  assert.equal(new Set(a.concat(b)).size, a.length + b.length);
  assert.doesNotMatch(AVISOS.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ""), /\b\d+n\b/);
  const m = JSON.parse(leer("apps-script/appsscript.json")).oauthScopes.map(s => s.split("/auth/")[1]);
  assert.deepEqual(m, ["spreadsheets.currentonly", "gmail.readonly", "script.scriptapp", "tasks", "drive.file", "script.external_request"]);
});

// ---------------------------------------------------------------- sw.js
function trabajador(o = {}) {
  const oyentes = {}, r = { mostradas: [], insignia: null, abiertas: [], clientes: o.clientes || [] };
  const self = {
    addEventListener: (t, f) => { oyentes[t] = f; }, location: { origin: "https://ejemplo.github.io" },
    registration: { scope: "https://ejemplo.github.io/mi-plan/", async showNotification(t, op) { if (o.fallaUna) { o.fallaUna = false; throw new TypeError("opción no válida"); } r.mostradas.push({ t, ...op }); }, getNotifications: async () => r.mostradas },
    clients: { matchAll: async () => r.clientes, openWindow: async u => { r.abiertas.push(u); } }, navigator: o.sinInsignia ? {} : { setAppBadge: async n => { r.insignia = n; } },
  };
  vm.runInNewContext(SW, { self, URL, caches: {}, fetch() {}, console });
  r.disparar = async (tipo, e) => { let p = null; oyentes[tipo](Object.assign({ waitUntil: x => { p = x; } }, e)); assert.ok(p, "falta waitUntil"); await p; };
  r.push = texto => r.disparar("push", { data: texto === undefined ? null : { json: () => JSON.parse(texto) } });
  r.tocar = url => r.disparar("notificationclick", { notification: { close() { r.cerrada = true; }, data: { url } } });
  return r;
}

test("sw: todo push muestra una notificación, aunque venga vacío o dañado", async () => {
  for (const t of [undefined, "", "{dañado", "null", "5", '"texto"', "[]", "{}", '{"titulo":5,"url":{}}']) {
    const w = trabajador(); await w.push(t);
    assert.equal(w.mostradas.length, 1, String(t)); assert.equal(w.mostradas[0].t, "Mi plan"); assert.ok(w.mostradas[0].body);
  }
  const w = trabajador({ fallaUna: true, sinInsignia: true }); await w.push('{"titulo":"Hola"}'); assert.equal(w.mostradas.length, 1);
});

test("sw: muestra el aviso y pone el contador, sin botones de acción", async () => {
  const w = trabajador();
  await w.push(JSON.stringify({ titulo: "Mañana vence Luz", texto: "Tocá para verlo.", url: "./?pago=a1", tag: "pago|x" })); await w.push("{}");
  const n = plano(w.mostradas[0]);
  assert.deepEqual([n.t, n.body, n.tag, n.data.url], ["Mañana vence Luz", "Tocá para verlo.", "pago|x", "./?pago=a1"]); assert.equal(n.actions, undefined);
  assert.equal(w.insignia, 2);
  const visible = trabajador({ clientes: [{ visibilityState: "visible" }] }); await visible.push("{}"); assert.equal(visible.insignia, null, "con la app a la vista no hace falta");
});

test("sw: al tocar abre la app en lo que corresponde y nunca otro sitio", async () => {
  const w = trabajador(); await w.tocar("./?pago=a1"); assert.equal(w.cerrada, true); assert.deepEqual(w.abiertas, ["https://ejemplo.github.io/mi-plan/?pago=a1"]);
  for (const malo of ["https://otro.example/", "//otro.example", "./../otra/", "javascript:alert(1)", undefined, "./?a=<b>"]) {
    const x = trabajador(); await x.tocar(malo); assert.deepEqual(x.abiertas, ["https://ejemplo.github.io/mi-plan/"], String(malo));
  }
  const pasos = [], c = { url: "https://ejemplo.github.io/mi-plan/", focus: async () => { pasos.push("foco"); return c; }, navigate: async u => { pasos.push(u); } };
  const y = trabajador({ clientes: [c] }); await y.tocar("./?ver=dinero");
  assert.deepEqual(pasos, ["foco", "https://ejemplo.github.io/mi-plan/?ver=dinero"]); assert.deepEqual(y.abiertas, []);
  c.navigate = async () => { throw new TypeError("no controlado"); };
  const z = trabajador({ clientes: [c] }); await z.tocar("./?ver=dinero"); assert.equal(z.abiertas.length, 1);
});

test("sw: guarda para usar sin señal todo lo que carga la app, y nada que no exista", () => {
  const base = JSON.parse(SW.match(/const BASE = (\[.*\]);/)[1]), usa = [...leer("index.html").matchAll(/(?:src|href)="(?!https?:)([^"#]+)"/g)].map(m => m[1]);
  for (const f of ["js/notificaciones.js", "js/calculos.js", "js/pantallas.js", ...usa]) assert.ok(base.includes(f), "falta en BASE: " + f);
  // Con un solo archivo que falte, el teléfono rechaza la versión nueva completa
  for (const f of base.slice(1)) assert.ok(fs.existsSync(path.join(__dirname, "..", f)), "no existe: " + f);
});

// ---------------------------------------------------------------- js/notificaciones.js
const PREFS = { pagos: { on: true, hora: "08:00" }, dia20: { on: true, hora: "07:30" }, dia30: { on: true, hora: "07:30" }, sobres: { on: true }, cumples: { on: false, hora: "09:00" }, resumen: { on: true, hora: "18:00" }, ocultarMontos: false };
const PUBLICA = b64(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]));

// Teléfono con navegador simulado. o: { ios, instalada, sinPush, permiso, alPedir, guardado, script, conectado, senal }
function navegador(o = {}) {
  const r = { orden: [], pedidos: [], pintadas: 0, sub: o.sub || null, oyentes: {} }, almacen = { ...(o.guardado ? { "miplan.avisos": JSON.stringify(o.guardado) } : {}) };
  const nuevaSub = () => ({ endpoint: "https://web.push.apple.com/QEjemploDelTelefonoSimulado" + r.orden.length, options: {}, toJSON() { return { endpoint: this.endpoint, keys: {} }; }, async unsubscribe() { r.orden.push("baja"); r.sub = null; } });
  if (o.suscrito) r.sub = nuevaSub();
  const reg = { pushManager: { getSubscription: async () => r.sub, subscribe: async op => { r.orden.push("suscribir"); if (o.fallaSub) throw new Error("x"); r.opciones = op; return (r.sub = nuevaSub()); } }, getNotifications: async () => [{ close() { r.orden.push("cerrar"); } }] };
  const w = {
    navigator: { userAgent: o.ios ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" : "Mozilla/5.0 (Linux; Android 14)", standalone: !!o.instalada, onLine: o.senal !== false, clearAppBadge: async () => { r.orden.push("contador en cero"); }, ...(o.sinSW ? {} : { serviceWorker: { ready: Promise.resolve(reg), getRegistration: async () => reg } }) },
    matchMedia: () => ({ matches: !!o.instalada }), location: { origin: "https://ejemplo.github.io" }, atob, setTimeout, clearTimeout,
    localStorage: { getItem: k => almacen[k] ?? null, setItem: (k, v) => { almacen[k] = v; } },
    document: { visibilityState: "visible", activeElement: null, getElementById: () => null, addEventListener: (t, f) => { r.oyentes[t] = f; } },
    Datos: { conectado: () => o.conectado !== false, accion: async (a, extra) => {
      r.orden.push(a); r.pedidos.push({ a, extra: plano(extra) }); const x = o.script && o.script(a, extra); if (x instanceof Error) throw x; if (x) return x;
      if (a === "avisosEstado") return { ok: true, publica: PUBLICA, suscrito: !!o.suscrito, telefonos: 1, preferencias: plano(PREFS), permiso: true };
      if (a === "avisosSuscribir") return { ok: true, id: "id1", telefonos: 1, quitado: false, preferencias: plano(PREFS), permiso: true };
      if (a === "avisosPreferencias") return { ok: true, preferencias: plano(extra.preferencias) };
      return { ok: true };
    } },
    ...(o.sinPush ? {} : { PushManager: function () {}, Notification: { permission: o.permiso || "default", requestPermission() { r.orden.push("permiso"); w.Notification.permission = o.alPedir || "granted"; return Promise.resolve(w.Notification.permission); } } }),
  };
  w.self = w; vm.createContext(w); vm.runInContext(PANTALLA, w);
  r.N = w.Notificaciones; r.w = w; r.almacen = almacen; r.guardado = () => JSON.parse(almacen["miplan.avisos"] || "{}");
  r.N.alCambiar(() => { r.pintadas++; }); r.orden.length = 0;
  r.tocar = (act, tipo, value) => r.N.accion("notif-" + act, { dataset: { tipo }, value });
  return r;
}
const calma = (ms = 5) => new Promise(ok => setTimeout(ok, ms));
const ACTIVO = { ios: true, instalada: true, permiso: "granted", suscrito: true };

test("pantalla: cada situación dice qué hacer", async () => {
  const caso = async (o, situacion, texto) => { const n = navegador(o); assert.equal(n.N.estado().situacion, situacion); n.N.html(); await calma(); const h = n.N.html(); assert.match(h, texto); return h; };
  await caso({ sinPush: true }, "no-soportado", /no recibe avisos/);
  await caso({ ios: true, sinPush: true }, "instalar", /Compartir[\s\S]*Agregar a pantalla de inicio/);
  await caso({ ios: true, instalada: true, sinPush: true }, "ios-viejo", /iOS 16\.4/);
  await caso({ ...ACTIVO, permiso: "denied" }, "negado", /Ajustes &gt; Notificaciones/);
  await caso({ conectado: false }, "sin-conectar", /conectá tu Sheet/);
  assert.match(await caso({ ios: true, instalada: true }, "apagada", /data-act="notif-activar"/), /Que Mi plan te avise/);
  await caso({ senal: false }, "apagada", /sin señal/);
  assert.doesNotMatch(await caso({ script: () => ({ ok: false, error: "Acción desconocida" }) }, "apagada", /Falta actualizar el script/), /notif-activar/);
  await caso({ script: () => ({ ok: true, publica: PUBLICA, suscrito: false, telefonos: 0, preferencias: PREFS, permiso: false }) }, "apagada", /Falta un permiso en tu script[\s\S]*autorizar/);
  await caso({ script: () => new Error("El Sheet no respondió bien (200)") }, "apagada", /revisá que esté autorizado/);
});

test("activar: pide el permiso antes que nada (iPhone), suscribe y lo registra", async () => {
  const n = navegador({ ios: true, instalada: true }); await calma(); n.orden.length = 0;
  await n.tocar("activar");
  assert.deepEqual(n.orden, ["permiso", "avisosEstado", "suscribir", "avisosSuscribir"]);
  assert.equal(n.opciones.userVisibleOnly, true); assert.equal(b64(n.opciones.applicationServerKey), PUBLICA);
  assert.equal(n.pedidos[1].extra.sitio, "https://ejemplo.github.io");
  const e = plano(n.N.estado()); assert.equal(e.suscrita, true); assert.deepEqual(e.preferencias, PREFS);
  assert.equal(n.guardado().id, "id1"); assert.ok(n.pintadas >= 2);
  assert.match(n.N.html(), /Mandate uno de prueba/);
});

test("activar: si Rudy dice que no, o el teléfono falla, se explica", async () => {
  const no = navegador({ alPedir: "denied" }); await calma(); no.orden.length = 0; await no.tocar("activar"); assert.deepEqual(no.orden, ["permiso"]); assert.match(no.N.html(), /Los avisos están bloqueados/);
  const luego = navegador({ alPedir: "default" }); await luego.tocar("activar"); assert.match(luego.N.html(), /hace falta que aceptés el permiso/);
  const falla = navegador({ fallaSub: true }); await falla.tocar("activar"); assert.match(falla.N.html(), /nt-error[^>]*>El teléfono no pudo/); assert.equal(falla.N.estado().suscrita, false);
});

test("pantalla activa: interruptores y horas accesibles, sin estilos ni scripts en línea", async () => {
  const n = navegador({ ...ACTIVO, guardado: { id: "id1", prefs: PREFS } }), h = n.N.html();
  assert.equal((h.match(/role="switch"/g) || []).length, 7); assert.equal((h.match(/id="nt-sw-\w+" checked/g) || []).length, 5, "apagados: cumpleaños y ocultar montos");
  assert.equal((h.match(/type="time"/g) || []).length, 5);
  for (const [, id] of h.matchAll(/<input class="nt-hora"[^>]* id="([^"]+)"/g)) assert.ok(h.includes(`<label class="nt-oculto" for="${id}">`), "hora sin etiqueta: " + id);
  for (const [, id] of h.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) assert.ok(h.includes(` id="${id}"`), id);
  assert.match(h, /data-act="notif-prueba"/); assert.match(h, /data-act="notif-apagar"/);
  for (const o of [{}, { sinPush: true }, { ios: true }, { permiso: "denied" }, ACTIVO]) assert.doesNotMatch(navegador(o).N.html(), /\sstyle=|\son\w+=|<script/i);
  const x = navegador({ ...ACTIVO, guardado: { id: "id1", prefs: { ...PREFS, pagos: { on: true, hora: '"><img src=x onerror=alert(1)>' } } } });
  assert.doesNotMatch(x.N.html(), /<img/);
});

test("interruptores y horas: se guardan en el script; si falla, vuelven a como estaban", async () => {
  let falla = false;
  const n = navegador({ ...ACTIVO, guardado: { id: "id1", prefs: PREFS }, script: a => (falla && a === "avisosPreferencias" ? new Error("x") : null) });
  await n.tocar("tipo", "cumples"); await n.tocar("tipo", "ocultarMontos");
  assert.equal(n.pedidos.at(-1).extra.preferencias.cumples.on, true); assert.equal(n.pedidos.at(-1).extra.preferencias.ocultarMontos, true);
  falla = true; await n.tocar("tipo", "pagos");
  assert.equal(n.N.estado().preferencias.pagos.on, true); assert.match(n.N.html(), /Ese cambio no se guardó/); await calma();
  falla = false; const antes = n.pedidos.length;
  await n.tocar("hora", "pagos", "08:00"); await n.tocar("hora", "pagos", ""); await n.tocar("hora", "nada", "10:00"); await n.tocar("tipo", "constructor");
  await n.tocar("hora", "pagos", "09:00"); await n.tocar("hora", "pagos", "09:15"); // la rueda del iPhone avisa a cada giro
  assert.equal(n.pedidos.length, antes, "espera a que pare"); await calma(1000);
  assert.equal(n.pedidos.length, antes + 1); assert.equal(n.pedidos.at(-1).extra.preferencias.pagos.hora, "09:15");
});

test("con el selector de hora abierto no se repinta hasta salir", async () => {
  const n = navegador({ ...ACTIVO, guardado: { id: "id1", prefs: PREFS } }), campo = { matches: s => s === '[data-act="notif-hora"]', dataset: { tipo: "pagos" }, value: "10:00" };
  n.w.document.activeElement = campo; n.oyentes.change({ target: campo }); await calma(1000);
  assert.equal(n.pedidos.at(-1).a, "avisosPreferencias"); assert.equal(n.pintadas, 0);
  n.w.document.activeElement = null; n.oyentes.focusout({ target: campo }); await calma(350); assert.equal(n.pintadas, 1);
});

test("prueba y apagar", async () => {
  const n = navegador({ ...ACTIVO, guardado: { id: "id1", prefs: PREFS } });
  await n.tocar("prueba"); assert.deepEqual(n.pedidos.at(-1), { a: "avisosPrueba", extra: { id: "id1" } }); assert.match(n.N.html(), /Va en camino/);
  await n.tocar("apagar"); assert.ok(n.orden.includes("baja")); assert.equal(n.pedidos.at(-1).a, "avisosQuitar"); assert.equal(n.N.estado().suscrita, false); assert.equal(n.guardado().id, "");
  const v = navegador({ ...ACTIVO, guardado: { id: "id1", prefs: PREFS }, script: a => (a === "avisosPrueba" ? { ok: false, vencida: true, error: "Venció." } : null) });
  await v.tocar("prueba"); assert.equal(v.N.estado().situacion, "apagada"); assert.match(v.N.html(), /Venció\./);
  const p = navegador({ ...ACTIVO, guardado: { id: "id1", prefs: PREFS }, script: a => (a === "avisosPrueba" ? { ok: false, sinPermiso: true, error: "Falta." } : null) });
  await p.tocar("prueba"); assert.equal(p.N.estado().faltaPermiso, true); assert.equal(p.N.estado().suscrita, true);
});

test("al abrir la app: contador en cero, y si el script olvidó el teléfono se registra solo", async () => {
  const n = navegador({ ...ACTIVO, guardado: { id: "viejo", fin: "x", prefs: PREFS } });
  n.oyentes.visibilitychange(); await calma(); assert.ok(n.orden.includes("contador en cero") && n.orden.includes("cerrar"));
  await n.N.iniciar(); assert.equal(n.pedidos.at(-1).a, "avisosSuscribir"); assert.equal(n.pedidos.at(-1).extra.anterior, "viejo"); assert.equal(n.guardado().id, "id1");
  const cuantos = n.pedidos.length; await n.N.iniciar(); assert.equal(n.pedidos.length, cuantos + 1, "ya está bien: solo pregunta");
  const nunca = navegador({ ios: true, instalada: true }); await nunca.N.iniciar(); assert.equal(nunca.pedidos.length, 0, "sin avisos activados no molesta al script");
  const suelto = navegador({ ...ACTIVO, conectado: false, guardado: { id: "id1" } }); await calma(); assert.ok(suelto.sub === null, "desconectado: deja de recibir"); assert.equal(suelto.guardado().id, "");
});
