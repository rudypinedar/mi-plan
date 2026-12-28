/**
 * Mi plan — notificaciones push al teléfono.
 *
 * El teléfono se suscribe desde la app (js/notificaciones.js) y este archivo le
 * manda los avisos. No hay otro activador: salen de revisarCorreo, que ya corre
 * cada 15 minutos y al final llama a avisosDelActivador_().
 *
 * Acciones de doPost (todas exigen CLAVE_APP, como las demás):
 *   { accion: "avisosEstado", id? }                    clave pública, preferencias y si ese teléfono está suscrito
 *   { accion: "avisosSuscribir", suscripcion, anterior?, sitio? }
 *   { accion: "avisosQuitar", id }
 *   { accion: "avisosPreferencias", preferencias }
 *   { accion: "avisosPrueba", id }                     manda uno de prueba a ese teléfono
 *
 * Propiedades del script que usa:
 *   VAPID_PRIVADA, VAPID_PUBLICA   la firma de los avisos. Se crean solas la primera vez.
 *       La privada NUNCA sale de aquí: ni en respuestas, ni en la bitácora, ni en el repositorio.
 *   AVISOS_TELEFONOS, AVISOS_PREFERENCIAS, AVISOS_ENVIADOS
 *
 * Azar: Apps Script no tiene crypto.getRandomValues y Math.random no sirve para claves.
 * Se usa Utilities.getUuid(), que equivale a java.util.UUID.randomUUID() y sale de un
 * generador criptográfico (SecureRandom), con 122 bits de azar por UUID. Se juntan 8 y se
 * mezclan con HKDF-SHA256 (ver pushAzar_).
 *
 * Nada de este archivo se ejecuta al cargar: si algo fallara aquí, el resto del script sigue.
 */

var MAX_TELEFONOS = 5;
var MAX_INTENTOS_AVISO = 4;     // si el servicio push falla por un rato: uno cada 15 minutos
var ZONA_AVISOS = 'America/El_Salvador';
// Últimos 15 minutos del día: el activador podría no pasar otra vez antes de medianoche
var HORA_MAXIMA_AVISO = '23:30';

// Servicios push conocidos. El punto inicial acepta subdominios.
var SERVICIOS_PUSH = ['.push.apple.com', 'fcm.googleapis.com', '.push.services.mozilla.com', '.notify.windows.com'];

var AVISOS_INICIALES = {
  pagos:   { on: true,  hora: '08:00' },   // 3 días antes, la víspera y ese día, si sigue sin marcar
  dia20:   { on: true,  hora: '07:30' },
  dia30:   { on: true,  hora: '07:30' },
  sobres:  { on: true },                   // cuando se detecta
  cumples: { on: false, hora: '09:00' },   // 2 días antes
  resumen: { on: true,  hora: '18:00' },   // domingos
  ocultarMontos: false
};

// ---------------------------------------------------------------- acciones de la app

function avisosAccion_(p) {
  if (p.accion === 'avisosEstado') return avisosEstado_(p);
  if (p.accion === 'avisosSuscribir') return avisosSuscribir_(p);
  if (p.accion === 'avisosQuitar') return avisosQuitar_(p);
  if (p.accion === 'avisosPreferencias') return avisosGuardarPreferencias_(p);
  if (p.accion === 'avisosPrueba') return avisosPrueba_(p);
  return { ok: false, error: 'Acción desconocida' };
}

function avisosEstado_(p) {
  var tels = avisosTelefonos_(), hoy = avisosAhora_(new Date()).fecha;
  var mio = tels.filter(function (t) { return t.id === p.id; })[0];
  if (mio && mio.visto !== hoy) { mio.visto = hoy; avisosGuardar_('AVISOS_TELEFONOS', tels); }
  return { ok: true, publica: pushClaves_().publica, suscrito: !!mio, telefonos: tels.length, maximo: MAX_TELEFONOS,
    preferencias: avisosPreferencias_(), permiso: avisosConPermiso_() };
}

function avisosSuscribir_(p) {
  var s = p.suscripcion || {}, llaves = s.keys || {};
  var endpoint = String(s.endpoint || '');
  if (!pushEndpoint_(endpoint)) return { ok: false, error: 'Ese servicio de avisos no está permitido' };
  if (!pushLlavesValidas_(llaves.p256dh, llaves.auth)) return { ok: false, error: 'La suscripción de este teléfono no es válida' };
  pushClaves_(); // si hubiera que crearlas, que sea antes de guardar el teléfono (crearlas borra las suscripciones viejas)
  var hoy = avisosAhora_(new Date()).fecha, id = resumen_(endpoint).slice(0, 16);
  // El mismo teléfono con una suscripción nueva reemplaza a la anterior
  var tels = avisosTelefonos_().filter(function (t) { return t.id !== id && t.id !== p.anterior; });
  tels.push({ id: id, endpoint: endpoint, p256dh: String(llaves.p256dh), auth: String(llaves.auth), visto: hoy,
    sitio: /^https:\/\/[a-z0-9.-]{3,100}$/.test(String(p.sitio || '')) ? String(p.sitio) : 'https://example.com' });
  // Si se pasa del tope, sale el que lleva más tiempo sin abrir la app
  var quitado = false;
  while (tels.length > MAX_TELEFONOS) {
    var viejo = tels.slice(0, -1).reduce(function (a, t) { return t.visto < a.visto ? t : a; });
    tels = tels.filter(function (t) { return t !== viejo; }); quitado = true;
  }
  avisosGuardar_('AVISOS_TELEFONOS', tels);
  anotar_('avisos', 'activar', 'Teléfonos con avisos: ' + tels.length);
  return { ok: true, id: id, telefonos: tels.length, quitado: quitado, preferencias: avisosPreferencias_(), permiso: avisosConPermiso_() };
}

function avisosQuitar_(p) {
  var n = avisosBorrarTelefono_(p.id);
  anotar_('avisos', 'desactivar', 'Teléfonos con avisos: ' + n);
  return { ok: true, telefonos: n };
}

function avisosGuardarPreferencias_(p) {
  var pref = avisosNormalizar_(p.preferencias, avisosPreferencias_());
  avisosGuardar_('AVISOS_PREFERENCIAS', pref);
  return { ok: true, preferencias: pref };
}

function avisosPrueba_(p) {
  var tel = avisosTelefonos_().filter(function (t) { return t.id === p.id; })[0];
  if (!tel) return { ok: false, vencida: true, error: 'Este teléfono ya no está suscrito. Activá los avisos otra vez.' };
  var r = pushEnviar_(tel, { clave: 'prueba|' + Date.now(), titulo: 'Así te va a avisar Mi plan', texto: 'Si ves esto, todo quedó listo.', url: './?ver=avisos', ttl: 600, urgente: true });
  if (r.ok) return { ok: true };
  if (r.vencida) { avisosBorrarTelefono_(tel.id); return { ok: false, vencida: true, error: 'La suscripción de este teléfono venció. Activá los avisos otra vez.' }; }
  if (r.sinPermiso) return { ok: false, sinPermiso: true, error: 'Al script le falta un permiso para mandar avisos.' };
  return { ok: false, error: 'El servicio de avisos no lo aceptó' + (r.codigo ? ' (' + r.codigo + ')' : '') + '. Probá en unos minutos.' };
}

// ---------------------------------------------------------------- envío desde el activador

// La llama revisarCorreo al terminar con el correo, con el candado del script ya tomado.
// Cada aviso se anota como enviado ANTES de salir: si el script se corta a medias, se
// pierde ese aviso (queda Google Tasks de respaldo) en vez de repetirse. Solo se reintenta
// con los teléfonos donde el servicio push contestó que no pudo en ese momento.
function avisosDelActivador_(momento) {
  var tels = avisosTelefonos_();
  if (!tels.length) return { telefonos: 0, enviados: 0 };
  var ahora = avisosAhora_(momento || new Date()), prefs = avisosPreferencias_();
  var tablas = {}; ['config', 'deudas', 'fondos', 'recurrentes', 'puntuales', 'fechas', 'meses'].forEach(function (n) { tablas[n] = leerTabla_(n); });
  var plan = filasAPlan(tablas).plan;
  var enviados = avisosLimpiar_(avisosLeer_('AVISOS_ENVIADOS', {}), ahora.fecha, plan.current);
  var r = { telefonos: tels.length, enviados: 0 };

  avisosDelDia_(plan, leerTabla_('estados_cuenta'), ahora, prefs).forEach(function (a) {
    if (r.sinPermiso || !tels.length) return;
    var antes = enviados[a.clave];
    if (antes && (!antes.p.length || antes.n >= MAX_INTENTOS_AVISO)) return;
    var destino = antes ? tels.filter(function (t) { return antes.p.indexOf(t.id) >= 0; }) : tels;
    enviados[a.clave] = { f: ahora.fecha, n: (antes ? antes.n : 0) + 1, p: [] };
    avisosGuardar_('AVISOS_ENVIADOS', enviados);
    var faltan = [];
    destino.forEach(function (tel) {
      if (r.sinPermiso) return;
      var x = pushEnviar_(tel, a);
      if (x.ok) r.enviados++;
      else if (x.sinPermiso) r.sinPermiso = true;
      else if (x.vencida) { avisosBorrarTelefono_(tel.id); tels = tels.filter(function (t) { return t !== tel; }); r.vencidos = (r.vencidos || 0) + 1; }
      else {
        if (x.reintentar) faltan.push(tel.id);
        avisosAnotar_('fallo' + x.codigo, 'El servicio push respondió ' + (x.codigo || 'con un error de conexión'));
      }
    });
    // Sin el permiso, o sin ningún teléfono vigente, no salió nada: queda como estaba para que salga al arreglarlo
    if (r.sinPermiso || !tels.length) { if (antes) enviados[a.clave] = antes; else delete enviados[a.clave]; }
    else if (faltan.length) enviados[a.clave].p = faltan;
    else return;
    avisosGuardar_('AVISOS_ENVIADOS', enviados);
  });
  if (r.sinPermiso) avisosAnotar_('permiso', 'Falta autorizar el permiso para mandar avisos: ejecutá "autorizar" en el editor');
  return r;
}

// Lo ya enviado se olvida a los 7 días: esas claves llevan la fecha y no vuelven a salir.
// Las de sobres se conservan mientras su mes siga siendo el actual.
function avisosLimpiar_(enviados, hoy, actual) {
  var limite = sumarDias_(hoy, -7), out = {};
  Object.keys(enviados).forEach(function (k) {
    var e = enviados[k], partes = k.split('|');
    if (!e || !Array.isArray(e.p)) return;
    if (e.f >= limite || (partes[0] === 'sobre' && actual && partes[1] >= actual)) out[k] = e;
  });
  return out;
}

// ---------------------------------------------------------------- qué avisos tocan ahora

// Función pura (se prueba en Node). ahora = { fecha: 'AAAA-MM-DD', hora: 'HH:MM' } de El Salvador.
// Los vencimientos salen de eventosDelPlan, la misma lista de los recordatorios de Google Tasks.
// Un aviso toca desde su hora hasta el final del día, por si el activador se atrasa.
function avisosDelDia_(plan, estados, ahora, prefs) {
  var hoy = ahora.fecha, out = [], ocultar = prefs.ocultarMontos;
  var toca = function (tipo) { return prefs[tipo].on && ahora.hora >= prefs[tipo].hora; };
  var minutos = Number(ahora.hora.slice(0, 2)) * 60 + Number(ahora.hora.slice(3, 5));
  var ttl = Math.max(900, (1440 - minutos) * 60); // "mañana" deja de ser cierto a medianoche
  var agregar = function (clave, titulo, texto, url, urgente) {
    out.push({ clave: clave, titulo: titulo, texto: texto, url: url, ttl: ttl, urgente: !!urgente });
  };
  var monto = function (n) { return ocultar ? '' : ' · ' + avisosUsd_(n); };

  if (toca('pagos')) {
    [0, 1, 3].forEach(function (dias) {
      var fecha = sumarDias_(hoy, dias), l = avisosPagos_(plan, estados, hoy, fecha, fecha); if (!l.length) return;
      var cuando = dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : 'El ' + avisosFecha_(fecha);
      var fuente = l.reduce(function (a, x) { return a.concat(x.fuentes); }, []).filter(function (f, i, t) { return t.indexOf(f) === i; });
      var texto = l.length > 1 ? avisosLista_(l.map(function (x) { return x.nombre + (ocultar ? '' : ' ' + avisosUsd_(x.monto)); })) + '.'
        : (fuente.length === 1 ? 'Sale de tu pago del ' + fuente[0] + '. ' : '') + 'Tocá para verlo y marcarlo.';
      agregar('pago|' + fecha + '|' + dias, cuando + (l.length > 1 ? ' vencen ' + l.length + ' pagos' : ' vence ' + l[0].nombre) + monto(avisosSuma_(l)), texto,
        l.length > 1 ? './?ver=avisos' : './?pago=' + encodeURIComponent(l[0].con || l[0].items[0].id || ''), true);
    });
  }

  ['20', '30'].forEach(function (f) {
    if (!toca('dia' + f) || hoy !== avisosDiaDePago_(hoy, Number(f))) return;
    var k = hoy.slice(0, 7), mes = (plan.months || {})[k], texto;
    if (f === '20') texto = mes ? 'Ya podés repartir tu salario.' : 'Abrí Mi plan para empezar el mes nuevo.';
    else {
      var hon = mes ? mes.items.filter(function (i) { return i.source === 'income' && /^Honorarios/.test(i.name); }) : [];
      if (mes && !hon.length) return; // este mes no hay honorarios
      texto = hon.length && hon.every(function (i) { return i.paid; }) ? 'Tus honorarios ya están marcados.' : 'Marcá tus honorarios cuando lleguen.';
    }
    var l = avisosPagos_(plan, estados, hoy, hoy, fechaDePago_(k, 19), f);
    if (l.length) texto += ' De ahí ' + (l.length === 1 ? 'sale 1 pago' : 'salen ' + l.length + ' pagos') + (ocultar ? '' : ' por ' + avisosUsd_(avisosSuma_(l))) + '.';
    agregar('dia|' + hoy, 'Hoy es día de pago', texto, './?ver=dinero', true);
  });

  if (prefs.sobres.on) avisosSobresPasados_(plan).forEach(function (s) {
    agregar('sobre|' + plan.current + '|' + String(s.clave).slice(0, 60), 'Te pasaste en ' + s.nombre,
      (ocultar ? '' : 'Llevás ' + avisosUsd_(s.gastado) + ' de ' + avisosUsd_(s.tope) + '. ') + 'Abrí Mi plan para cubrirlo.', './?ver=avisos');
  });

  if (toca('cumples')) {
    var dia = sumarDias_(hoy, 2);
    var fiestas = (plan.fechas || []).filter(function (f) { return f && f.m && f.d && proximaFecha_(hoy, Number(f.m), Number(f.d)) === dia; });
    var regalo = fiestas.reduce(function (a, f) { return a + (Number(f.amount) || 0); }, 0);
    if (fiestas.length) agregar('cumple|' + dia, 'En 2 días: ' + avisosLista_(fiestas.map(function (f) { return avisosNombre_(f.name); })),
      'Es el ' + avisosFecha_(dia) + '.' + (regalo > 0 && !ocultar ? ' Tu plan tiene ' + avisosUsd_(regalo) + ' para el regalo.' : ''), './?ver=avisos');
  }

  if (toca('resumen') && avisosDiaSemana_(hoy) === 0) {
    var s = avisosSemana_(plan, hoy), prox = avisosPagos_(plan, estados, hoy, sumarDias_(hoy, 1), sumarDias_(hoy, 7)), partes = [];
    if (s.pagos) partes.push('hiciste ' + avisosCuantos_(s.pagos, 'pago', 'pagos'));
    if (s.gastado > 0) partes.push(ocultar ? 'usaste tus sobres' : 'gastaste ' + avisosUsd_(s.gastado) + ' de tus sobres');
    var frase = partes.join(' y ') || 'no anotaste movimientos';
    var pasados = avisosSobresPasados_(plan).length;
    agregar('resumen|' + hoy, 'Tu resumen de la semana', frase.charAt(0).toUpperCase() + frase.slice(1) + '.'
      + (pasados ? ' Te pasaste en ' + avisosCuantos_(pasados, 'sobre', 'sobres') + '.' : '')
      + (prox.length ? ' En los próximos 7 días ' + (prox.length === 1 ? 'vence 1 pago' : 'vencen ' + prox.length + ' pagos') + (ocultar ? '' : ': ' + avisosUsd_(avisosSuma_(prox))) + '.' : ' No vence nada en los próximos 7 días.'),
      './?ver=avisos');
  }
  return out;
}

// Pagos pendientes que vencen entre dos fechas: [{ nombre, monto, items, fuentes, con, fecha }].
// Lo de una tarjeta es un solo pago (con sus cuotas 0%); lo demás va uno por uno.
// Con "fuente" ('20' o '30') solo cuenta lo que sale de ese ingreso.
function avisosPagos_(plan, estados, hoy, desde, hasta, fuente) {
  var out = [], dias = Math.round((Date.parse(hasta) - Date.parse(hoy)) / 86400000);
  eventosDelPlan(plan, estados, hoy, dias).forEach(function (e) {
    if (!e.pago || e.fecha < desde || e.fecha > hasta) return;
    var fuenteDe = function (it) { return it.payWith === 'Cuenta de impuestos' ? '' : fuenteDePago_(plan, it, diaDePago_(plan, it)); };
    var items = fuente ? e.pago.items.filter(function (it) { return fuenteDe(it) === fuente; }) : e.pago.items;
    if (!items.length) return;
    var tarjeta = (plan.debts || []).some(function (d) { return d.kind === 'card' && !d.closed && e.pago.con && d.payWith === e.pago.con; });
    (tarjeta ? [items] : items.map(function (i) { return [i]; })).forEach(function (g) {
      out.push({ nombre: avisosNombre_(tarjeta ? e.pago.quien : g[0].name), monto: g.reduce(function (a, i) { return a + i.amount; }, 0), items: g,
        fuentes: g.map(fuenteDe).filter(function (f, i, t) { return f && t.indexOf(f) === i; }), con: tarjeta ? e.pago.con : '', fecha: e.fecha });
    });
  });
  // Lo del día a día pagado con tarjeta también hay que pagarlo: se suma a su tarjeta, igual que en la app
  avisosReponer_(plan, desde, hasta, fuente).forEach(function (r) {
    var x = out.filter(function (o) { return o.con === r.con && o.fecha === r.fecha; })[0];
    if (!x) { out.push(r); return; } // puede haber dos de la misma tarjeta: la segunda ya se suma a la primera
    x.monto = avisosSuma_([x, r]); x.items = x.items.concat(r.items);
    r.fuentes.forEach(function (f) { if (x.fuentes.indexOf(f) < 0) x.fuentes.push(f); });
  });
  return out.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; });
}

// Gastos de los sobres hechos con tarjeta que todavía no se le reponen (igual que porReponer en la app)
function avisosReponer_(plan, desde, hasta, fuente) {
  var out = [], pagos = (plan.etiquetas && plan.etiquetas.pagos) || {};
  Object.keys(plan.months || {}).sort().forEach(function (k) {
    if (k < (plan.current || '')) return;
    var mes = plan.months[k], sale = mes.fuenteSobres || (plan.fuentesPref && plan.fuentesPref.__sobres) || '30';
    if (fuente && sale !== fuente) return;
    (plan.debts || []).forEach(function (d) {
      if (d.kind !== 'card' || !d.due || !d.payWith) return;
      var gastos = [], items = mes.items || [];
      items.forEach(function (i) { (i.envelope && i.spent || []).forEach(function (g) { if (g.cardId === d.id) gastos.push(g); }); });
      var poner = function (monto, suyos, vence) {
        if (!(monto > 0.004)) return;
        // Vence según el corte en que entró cada compra; manda la que vence primero
        var fecha = vence || suyos.map(function (g) { return avisosVenceCompra_(d, avisosDiaGasto_(g)); }).filter(Boolean).sort()[0] || fechaDePago_(k, Number(d.due));
        if (fecha < desde || fecha > hasta) return;
        out.push({ nombre: avisosNombre_((pagos[d.payWith] && pagos[d.payWith].nombre) || d.name), monto: monto, items: [{ name: d.name }], fuentes: [sale], con: d.payWith, fecha: fecha });
      };
      var sueltos = gastos.filter(function (g) { return !g.repuesto; });
      // Compras de cortes distintos se pagan en fechas distintas: una suma por fecha, igual que reponerPorFecha en la app
      var porFecha = {};
      sueltos.forEach(function (g) { var f = avisosVenceCompra_(d, avisosDiaGasto_(g)); (porFecha[f] = porFecha[f] || []).push(g); });
      Object.keys(porFecha).sort().forEach(function (f) { poner(avisosSuma_(porFecha[f].map(function (g) { return { monto: Number(g.amount) || 0 }; })), porFecha[f], f); });
      items.forEach(function (i) {
        if (i.source === 'extra' && i.tag === 'reponer' && i.debtId === d.id && !i.paid) poner(Number(i.amount) || 0, gastos.filter(function (g) { return g.repuesto === i.id; }), i.vence);
      });
    });
  });
  return out;
}

// Cuándo se paga una compra con tarjeta: el primer día de pago después del corte en que entra (igual que venceCompra en el motor)
function avisosVenceCompra_(d, fecha) {
  var corte = Number(d.cut), pago = Number(d.due); if (!corte || !pago || !fecha) return '';
  var y = Number(fecha.slice(0, 4)), m = Number(fecha.slice(5, 7)) + (Number(fecha.slice(8, 10)) > corte ? 1 : 0) + (pago <= corte ? 1 : 0);
  while (m > 12) { m -= 12; y++; }
  var ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + Math.min(pago, ultimo)).slice(-2);
}
// Día de la compra: el del banco, el escrito entre paréntesis en la nota, "(8 ene)", o cuando se anotó (igual que fechaGasto en la app)
function avisosDiaGasto_(g) {
  if (/^\d{4}-\d{2}-\d{2}/.test(String(g.fecha || ''))) return String(g.fecha).slice(0, 10);
  var t = new Date(g.at); if (isNaN(t.getTime())) return '';
  var at = new Date(t.getTime() - 6 * 3600000).toISOString().slice(0, 10); // El Salvador: UTC−6 todo el año
  var m = /(?:^|[^\d])(\d{1,2}) (?:de )?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)/i.exec((String(g.note || '').match(/\([^)]*\)/g) || []).join(' ')); if (!m) return at;
  var mes = ('0' + (['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'].indexOf(m[2].toLowerCase()) + 1)).slice(-2), y = Number(at.slice(0, 4));
  var f = [y, y - 1].map(function (a) { return a + '-' + mes + '-' + ('0' + m[1]).slice(-2); }).filter(function (x) { return x >= sumarDias_(at, -60) && x <= sumarDias_(at, 1) && sumarDias_(x, 0) === x; })[0];
  return f || at;
}

// Sobres del mes actual con más gastado que apartado
function avisosSobresPasados_(plan) {
  var mes = (plan.months || {})[plan.current];
  return ((mes && mes.items) || []).filter(function (i) { return i.envelope && i.amount > 0; }).map(function (i) {
    return { clave: i.recId || i.id, nombre: avisosNombre_(i.name), tope: i.amount, gastado: avisosSuma_((i.spent || []).map(function (g) { return { monto: Number(g.amount) || 0 }; })) };
  }).filter(function (s) { return s.gastado > s.tope + 0.004; });
}

// Lo hecho en los últimos 7 días, contando hoy
function avisosSemana_(plan, hoy) {
  var desde = sumarDias_(hoy, -6), pagos = 0, gastos = [];
  Object.keys(plan.months || {}).forEach(function (k) {
    (plan.months[k].items || []).forEach(function (i) {
      if (i.source === 'salary' && !i.envelope && !i.autoPaid && i.paid && i.paidAt && String(i.paidAt) >= desde && String(i.paidAt).slice(0, 10) <= hoy) pagos++;
      (i.envelope && i.spent || []).forEach(function (g) {
        var t = new Date(g.at); if (isNaN(t.getTime())) return;
        var f = avisosAhora_(t).fecha; if (f >= desde && f <= hoy) gastos.push({ monto: Number(g.amount) || 0 });
      });
    });
  });
  return { pagos: pagos, gastado: avisosSuma_(gastos) };
}

// Día 20 o 30 del mes de "hoy"; en febrero el 30 es el último día
function avisosDiaDePago_(hoy, dia) {
  var ultimo = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)), 0)).getUTCDate();
  return hoy.slice(0, 8) + ('0' + Math.min(dia, ultimo)).slice(-2);
}
// Próxima vez que cae ese día y mes (un 29 de febrero se celebra el 28 si el año no es bisiesto)
function proximaFecha_(desde, m, d) {
  for (var y = Number(desde.slice(0, 4)), i = 0; i < 2; i++) {
    var ultimo = new Date(Date.UTC(y + i, m, 0)).getUTCDate();
    var f = (y + i) + '-' + ('0' + m).slice(-2) + '-' + ('0' + Math.min(d, ultimo)).slice(-2);
    if (f >= desde) return f;
  }
  return '';
}
function avisosDiaSemana_(f) { return new Date(Date.parse(f)).getUTCDay(); }
function avisosFecha_(f) {
  return ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][avisosDiaSemana_(f)] + ' ' + Number(f.slice(8, 10)) + ' de '
    + ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(f.slice(5, 7)) - 1];
}
function avisosSuma_(l) { return Math.round((l.reduce(function (a, x) { return a + x.monto; }, 0) + 1e-9) * 100) / 100; }
function avisosUsd_(n) { return (n < 0 ? '-' : '') + '$' + Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function avisosCuantos_(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
// "Tarjeta azul (Visa) — pago" → "Tarjeta azul"; "Salud: consultas, vitaminas" → "Salud"
function avisosNombre_(n) { return String(n || 'un pago').replace(/ — .*$/, '').replace(/ \(.*\)/, '').replace(/: .*$/, '').replace(/\s+/g, ' ').trim().slice(0, 50); }
function avisosLista_(l) {
  if (l.length > 4) l = l.slice(0, 3).concat((l.length - 3) + ' más');
  return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
}
function avisosAhora_(d) {
  var t = Utilities.formatDate(d, ZONA_AVISOS, 'yyyy-MM-dd HH:mm');
  return { fecha: t.slice(0, 10), hora: t.slice(11, 16) };
}

// ---------------------------------------------------------------- guardado en Propiedades del script

function avisosLeer_(clave, vacio) {
  // El error de JSON.parse puede traer un pedazo del texto: nunca se deja salir
  try { var v = JSON.parse(PropertiesService.getScriptProperties().getProperty(clave) || 'null'); return v && Array.isArray(v) === Array.isArray(vacio) && typeof v === 'object' ? v : vacio; }
  catch (e) { return vacio; }
}
function avisosGuardar_(clave, valor) { PropertiesService.getScriptProperties().setProperty(clave, JSON.stringify(valor)); }

function avisosTelefonos_() {
  return avisosLeer_('AVISOS_TELEFONOS', []).filter(function (t) { return t && t.id && pushEndpoint_(t.endpoint); });
}
function avisosBorrarTelefono_(id) {
  var tels = avisosTelefonos_().filter(function (t) { return t.id !== id; });
  avisosGuardar_('AVISOS_TELEFONOS', tels);
  return tels.length;
}

function avisosPreferencias_() { return avisosNormalizar_(avisosLeer_('AVISOS_PREFERENCIAS', {}), AVISOS_INICIALES); }

// Solo deja pasar los avisos que existen, con interruptor y hora válidos; lo demás queda como en "base"
function avisosNormalizar_(p, base) {
  p = p && typeof p === 'object' ? p : {};
  var out = {};
  Object.keys(AVISOS_INICIALES).forEach(function (k) {
    if (k === 'ocultarMontos') { out[k] = typeof p[k] === 'boolean' ? p[k] : base[k]; return; }
    var x = p[k] && typeof p[k] === 'object' ? p[k] : {};
    out[k] = { on: typeof x.on === 'boolean' ? x.on : base[k].on };
    if (AVISOS_INICIALES[k].hora) {
      out[k].hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(x.hora) ? x.hora : base[k].hora;
      if (out[k].hora > HORA_MAXIMA_AVISO) out[k].hora = HORA_MAXIMA_AVISO;
    }
  });
  return out;
}

// Problemas repetidos (cada 15 minutos): máximo una fila cada 6 horas en la bitácora
function avisosAnotar_(llave, detalle) {
  try {
    var cache = CacheService.getScriptCache();
    if (cache.get('AVISO_' + llave)) return;
    cache.put('AVISO_' + llave, '1', 21600);
  } catch (e) { /* sin caché se anota igual */ }
  anotar_('avisos', 'error', detalle);
}

// ¿Rudy ya aceptó todos los permisos del script? (el nuevo es script.external_request)
function avisosConPermiso_() {
  try { return ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL).getAuthorizationStatus() !== ScriptApp.AuthorizationStatus.REQUIRED; }
  catch (e) { return true; } // si no se puede saber, lo dirá el envío
}

// ---------------------------------------------------------------- envío (Web Push: RFC 8030, 8291 y 8292)

// Devuelve el servidor si la dirección es https de un servicio push conocido; si no, ''.
// No acepta usuario, puerto ni símbolos raros: con eso se podría disfrazar otro sitio.
function pushEndpoint_(url) {
  var m = String(url || '').length <= 1000 && String(url).match(/^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/[\w\-.~:\/?=&%+]+$/);
  if (!m) return '';
  return SERVICIOS_PUSH.some(function (s) { return s.charAt(0) === '.' ? m[1].slice(-s.length) === s : m[1] === s; }) ? m[1] : '';
}

// Llave pública del teléfono (un punto real de la curva) y su secreto de 16 bytes
function pushLlavesValidas_(p256dh, auth) {
  if (!/^[\w-]{87}$/.test(String(p256dh)) || !/^[\w-]{22}$/.test(String(auth))) return false;
  return !!p256Punto_(pushDeB64_(p256dh));
}

// Manda un aviso a un teléfono. Nunca lanza: los errores de conexión traen la dirección
// de la suscripción, así que aquí se convierten en un resultado sin datos.
function pushEnviar_(tel, aviso) {
  try {
    var servidor = pushEndpoint_(tel.endpoint);
    if (!servidor) return { ok: false, codigo: 0 };
    var claves = pushClaves_();
    var datos = pushUtf8_(JSON.stringify({ titulo: aviso.titulo.slice(0, 120), texto: aviso.texto.slice(0, 300), url: aviso.url, tag: aviso.clave }));
    var cuerpo = pushCifrar_(datos, pushDeB64_(tel.p256dh), pushDeB64_(tel.auth), pushAzar_(16), pushEscalar_());
    var opciones = {
      method: 'post', contentType: 'application/octet-stream',
      payload: Utilities.newBlob(pushFirmados_(cuerpo), 'application/octet-stream').getBytes(),
      headers: {
        'Content-Encoding': 'aes128gcm', TTL: String(aviso.ttl), Urgency: aviso.urgente ? 'high' : 'normal',
        // Si el teléfono está apagado, un reintento reemplaza al anterior en vez de sumarse
        Topic: resumen_(aviso.clave + '|' + tel.auth).slice(0, 32),
        Authorization: 'vapid t=' + pushJwt_('https://' + servidor, tel.sitio, claves) + ', k=' + claves.publica
      },
      followRedirects: false, muteHttpExceptions: true, escaping: false, timeoutSeconds: 20
    };
    var codigo = UrlFetchApp.fetch(tel.endpoint, opciones).getResponseCode();
    if (codigo >= 200 && codigo < 300) return { ok: true, codigo: codigo };
    return { ok: false, codigo: codigo, vencida: codigo === 404 || codigo === 410, reintentar: codigo === 429 || codigo >= 500 };
  } catch (e) {
    if (/script\.external_request/.test(String(e && e.message))) return { ok: false, codigo: 0, sinPermiso: true };
    return { ok: false, codigo: 0, reintentar: true };
  }
}

// Par de claves VAPID. Se crea la primera vez y vive solo en Propiedades del script.
function pushClaves_() {
  var props = PropertiesService.getScriptProperties();
  var priv = props.getProperty('VAPID_PRIVADA'), pub = props.getProperty('VAPID_PUBLICA');
  if (!priv || !pub) {
    var d = pushEscalar_();
    priv = pushB64_(p256Bytes_(d)); pub = pushB64_(p256Publica_(d));
    props.setProperties({ VAPID_PRIVADA: priv, VAPID_PUBLICA: pub });
    // Una clave nueva no sirve con las suscripciones hechas con la anterior
    props.deleteProperty('AVISOS_TELEFONOS');
  }
  return { privada: priv, publica: pub };
}

// Token VAPID (RFC 8292): dice al servicio push quién manda. Vale 12 horas (el máximo son 24).
function pushJwt_(servicio, sitio, claves) {
  var texto = pushB64_(pushUtf8_(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.'
    + pushB64_(pushUtf8_(JSON.stringify({ aud: servicio, exp: Math.floor(Date.now() / 1000) + 43200, sub: sitio })));
  return texto + '.' + pushB64_(p256Firmar_(pushUtf8_(texto), p256Numero_(pushDeB64_(claves.privada))));
}

// Cifrado del mensaje (RFC 8291, aes128gcm): solo el teléfono lo puede abrir.
// sal (16 bytes) y efimera (escalar) son nuevos en cada envío.
function pushCifrar_(datos, publicaTel, auth, sal, efimera) {
  var punto = p256Punto_(publicaTel); if (!punto) throw new Error('Llave del teléfono no válida');
  var mia = p256Publica_(efimera), compartido = p256Bytes_(p256Mul_(punto, efimera)[0]);
  var ikm = pushHkdf_(auth, compartido, pushUtf8_('WebPush: info\0').concat(publicaTel, mia), 32);
  var llave = pushHkdf_(sal, ikm, pushUtf8_('Content-Encoding: aes128gcm\0'), 16);
  var nonce = pushHkdf_(sal, ikm, pushUtf8_('Content-Encoding: nonce\0'), 12);
  // Encabezado: sal, tamaño de registro (4096), largo de la llave y la llave
  return sal.concat([0, 0, 16, 0, 65], mia, aesGcm_(llave, nonce, datos.concat([2])));
}

// ---------------------------------------------------------------- bytes, azar y HMAC
// Aquí los bytes son listas de números de 0 a 255; Apps Script los usa de -128 a 127.

function pushFirmados_(b) { return b.map(function (x) { return x > 127 ? x - 256 : x; }); }
function pushSinSigno_(b) { return Array.prototype.map.call(b, function (x) { return x & 255; }); }
function pushUtf8_(t) {
  return encodeURIComponent(t).replace(/%([0-9A-F]{2})/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
    .split('').map(function (c) { return c.charCodeAt(0); });
}
function pushB64_(b) { return Utilities.base64EncodeWebSafe(pushFirmados_(b)).replace(/=+$/, ''); }
function pushDeB64_(t) { return pushSinSigno_(bytes64_(String(t))); }
function pushSha256_(b) { return pushSinSigno_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pushFirmados_(b))); }
function pushHmac_(llave, b) { return pushSinSigno_(Utilities.computeHmacSha256Signature(pushFirmados_(b), pushFirmados_(llave))); }

// HKDF-SHA256 (RFC 5869)
function pushHkdf_(sal, ikm, info, largo) {
  var prk = pushHmac_(sal, ikm), t = [], out = [];
  for (var i = 1; out.length < largo; i++) { t = pushHmac_(prk, t.concat(info, [i])); out = out.concat(t); }
  return out.slice(0, largo);
}

// Bytes al azar: 8 UUID (unos 976 bits de SecureRandom) mezclados con HKDF
function pushAzar_(n) {
  var semilla = '';
  for (var i = 0; i < 8; i++) semilla += Utilities.getUuid();
  return pushHkdf_(pushUtf8_('mi-plan'), pushUtf8_(semilla), pushUtf8_('azar'), n);
}
// Número secreto entre 1 y n-1. Con 48 bytes el sesgo del módulo es despreciable.
function pushEscalar_() {
  var c = p256_();
  return p256Numero_(pushAzar_(48)) % (c.n - c.uno) + c.uno;
}

// ---------------------------------------------------------------- curva P-256 (firma y llaves)
// Sin literales BigInt (1n) para no depender del editor de Apps Script.

var P256_CONSTANTES = null;
function p256_() {
  if (P256_CONSTANTES) return P256_CONSTANTES;
  var h = function (x) { return BigInt('0x' + x); };
  P256_CONSTANTES = {
    p: h('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
    n: h('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    b: h('5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
    g: [h('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), h('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')],
    cero: BigInt(0), uno: BigInt(1), dos: BigInt(2), tres: BigInt(3), cuatro: BigInt(4), ocho: BigInt(8)
  };
  return P256_CONSTANTES;
}
function p256Mod_(a, m) { var r = a % m; return r < 0 ? r + m : r; }
function p256Inverso_(a, m) {
  var c = p256_(), x = p256Mod_(a, m), y = m, u = c.uno, v = c.cero, q, t;
  while (x > c.uno) { q = y / x; t = y - q * x; y = x; x = t; t = v - q * u; v = u; u = t; }
  return p256Mod_(u, m);
}
function p256Numero_(b) { return BigInt('0x' + b.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join('')); }
function p256Bytes_(n) {
  var h = ('0000000000000000000000000000000000000000000000000000000000000000' + n.toString(16)).slice(-64), out = [];
  for (var i = 0; i < 64; i += 2) out.push(parseInt(h.substr(i, 2), 16));
  return out;
}
// Lee un punto sin comprimir (65 bytes) y revisa que esté en la curva; si no, null
function p256Punto_(b) {
  if (b.length !== 65 || b[0] !== 4) return null;
  var c = p256_(), x = p256Numero_(b.slice(1, 33)), y = p256Numero_(b.slice(33));
  if (x >= c.p || y >= c.p) return null;
  return p256Mod_(y * y - (x * x * x - c.tres * x + c.b), c.p) === c.cero ? [x, y] : null;
}
// Suma y doble en coordenadas jacobianas [X, Y, Z]; Z = 0 es el infinito
function p256Doble_(P) {
  var c = p256_(), p = c.p, X = P[0], Y = P[1], Z = P[2]; if (!Y || !Z) return [c.cero, c.uno, c.cero];
  var d = Z * Z % p, g = Y * Y % p, b = X * g % p, a = c.tres * (X - d) * (X + d) % p, x = p256Mod_(a * a - c.ocho * b, p);
  return [x, p256Mod_(a * (c.cuatro * b - x) - c.ocho * g * g, p), p256Mod_((Y + Z) * (Y + Z) - g - d, p)];
}
function p256Suma_(P, Q) {
  if (!P[2]) return Q; if (!Q[2]) return P;
  var c = p256_(), p = c.p, z1 = P[2] * P[2] % p, z2 = Q[2] * Q[2] % p, u1 = P[0] * z2 % p, u2 = Q[0] * z1 % p;
  var s1 = P[1] * Q[2] * z2 % p, s2 = Q[1] * P[2] * z1 % p, h = p256Mod_(u2 - u1, p), r = p256Mod_(s2 - s1, p);
  if (!h) return r ? [c.cero, c.uno, c.cero] : p256Doble_(P);
  var h2 = h * h % p, h3 = h * h2 % p, v = u1 * h2 % p, x = p256Mod_(r * r - h3 - c.dos * v, p);
  return [x, p256Mod_(r * (v - x) - s1 * h3, p), h * P[2] * Q[2] % p];
}
function p256Mul_(P, k) {
  var c = p256_(), R = [c.cero, c.uno, c.cero], Q = [P[0], P[1], c.uno], bits = k.toString(2);
  for (var i = 0; i < bits.length; i++) { R = p256Doble_(R); if (bits.charAt(i) === '1') R = p256Suma_(R, Q); }
  var z = p256Inverso_(R[2], c.p), zz = z * z % c.p;
  return [R[0] * zz % c.p, R[1] * zz * z % c.p];
}
function p256Publica_(d) { var P = p256Mul_(p256_().g, d); return [4].concat(p256Bytes_(P[0]), p256Bytes_(P[1])); }

// Firma ES256. El número secreto de cada firma sale de la clave y del mensaje (RFC 6979):
// así una mala racha de azar nunca puede delatar la clave.
function p256Firmar_(mensaje, d) {
  var c = p256_(), z = p256Numero_(pushSha256_(mensaje)), x = p256Bytes_(d), h = p256Bytes_(z % c.n), V = [], K = [];
  for (var i = 0; i < 32; i++) { V.push(1); K.push(0); }
  K = pushHmac_(K, V.concat([0], x, h)); V = pushHmac_(K, V);
  K = pushHmac_(K, V.concat([1], x, h)); V = pushHmac_(K, V);
  for (;;) {
    V = pushHmac_(K, V);
    var k = p256Numero_(V);
    if (k >= c.uno && k < c.n) {
      var r = p256Mul_(c.g, k)[0] % c.n, s = p256Inverso_(k, c.n) * (z + r * d) % c.n;
      if (r && s) return p256Bytes_(r).concat(p256Bytes_(s));
    }
    K = pushHmac_(K, V.concat([0])); V = pushHmac_(K, V);
  }
}

// ---------------------------------------------------------------- AES-128-GCM

var AES_CAJA = null;
function aesCaja_() {
  if (AES_CAJA) return AES_CAJA;
  var s = [], a = 1, b = 1, giro = function (v, n) { return ((v << n) | (v >> (8 - n))) & 255; };
  do {
    a = a ^ aesDoble_(a);                                   // a recorre el campo multiplicando por 3
    b ^= b << 1; b ^= b << 2; b ^= b << 4; b &= 255; if (b & 128) b ^= 9; // b es su inverso (divide entre 3)
    s[a] = b ^ giro(b, 1) ^ giro(b, 2) ^ giro(b, 3) ^ giro(b, 4) ^ 99;
  } while (a !== 1);
  s[0] = 99;
  AES_CAJA = s;
  return s;
}
function aesDoble_(v) { return ((v << 1) ^ (v & 128 ? 27 : 0)) & 255; }
function aesLlaves_(llave) {
  var S = aesCaja_(), w = llave.slice(), rc = 1;
  for (var i = 16; i < 176; i += 4) {
    var t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [S[t[1]] ^ rc, S[t[2]], S[t[3]], S[t[0]]]; rc = aesDoble_(rc); }
    for (var j = 0; j < 4; j++) w[i + j] = w[i - 16 + j] ^ t[j];
  }
  return w;
}
function aesBloque_(w, bloque) {
  var S = aesCaja_(), s = bloque.map(function (v, i) { return v ^ w[i]; });
  for (var r = 1; r <= 10; r++) {
    s = s.map(function (_, i) { return S[s[(i + 4 * (i % 4)) % 16]]; }); // SubBytes y ShiftRows
    if (r < 10) for (var c = 0; c < 16; c += 4) {                        // MixColumns
      var a = s[c], b = s[c + 1], d = s[c + 2], e = s[c + 3], t = a ^ b ^ d ^ e;
      s[c] = a ^ t ^ aesDoble_(a ^ b); s[c + 1] = b ^ t ^ aesDoble_(b ^ d); s[c + 2] = d ^ t ^ aesDoble_(d ^ e); s[c + 3] = e ^ t ^ aesDoble_(e ^ a);
    }
    s = s.map(function (v, i) { return v ^ w[r * 16 + i]; });
  }
  return s;
}
// Multiplica en el campo de GHASH. x e y: 16 bytes.
function gcmMul_(x, y) {
  var z = [0, 0, 0, 0], v = [0, 4, 8, 12].map(function (i) { return (y[i] << 24) | (y[i + 1] << 16) | (y[i + 2] << 8) | y[i + 3]; });
  for (var i = 0; i < 128; i++) {
    if ((x[i >> 3] >> (7 - (i & 7))) & 1) for (var j = 0; j < 4; j++) z[j] ^= v[j];
    var sale = v[3] & 1;
    v = [v[0] >>> 1, (v[1] >>> 1) | (v[0] << 31), (v[2] >>> 1) | (v[1] << 31), (v[3] >>> 1) | (v[2] << 31)];
    if (sale) v[0] ^= 0xe1000000;
  }
  var out = []; z.forEach(function (n) { out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); });
  return out;
}
// Cifra y agrega la etiqueta de 16 bytes. nonce: 12 bytes. Sin datos adicionales.
function aesGcm_(llave, nonce, datos) {
  var w = aesLlaves_(llave), H = aesBloque_(w, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  var contador = function (i) { return aesBloque_(w, nonce.concat([(i >>> 24) & 255, (i >>> 16) & 255, (i >>> 8) & 255, i & 255])); };
  var c = datos.slice(), y = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], i, flujo;
  var mezclar = function (b) { y = gcmMul_(y.map(function (v, j) { return v ^ (b[j] || 0); }), H); };
  for (i = 0; i < c.length; i++) { if (i % 16 === 0) flujo = contador(2 + i / 16); c[i] ^= flujo[i % 16]; }
  for (i = 0; i < c.length; i += 16) mezclar(c.slice(i, i + 16));
  var bits = c.length * 8;
  mezclar([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, (bits >>> 24) & 255, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255]);
  return c.concat(contador(1).map(function (v, j) { return v ^ y[j]; }));
}
