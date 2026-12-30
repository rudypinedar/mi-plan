// Mi plan — copia de la app para abrir sin señal.
// La app: primero la red y, si no hay señal, la copia guardada.
// Las letras de Google: primero la copia (no cambian).
// Las llamadas al Sheet (Apps Script) nunca se guardan aquí.
const CACHE = "miplan-v36";
const BASE = ["./", "index.html", "css/tokens.css", "css/app.css", "js/tema.js", "js/motor.js", "js/calculos.js", "js/candado.js", "js/datos.js", "js/app.js", "js/graficas.js", "js/pantallas.js", "js/secciones.js", "js/detalles.js", "js/efectos.js", "js/notificaciones.js", "manifest.json", "icono-v3.png", "icono-v3-192.png", "icono-v3-180.png", "badge-96.png", "fonts/geist-latin.woff2"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { const c = res.clone(); caches.open(CACHE).then(x => x.put(req, c)); return res; })));
    return;
  }
  if (url.origin !== self.location.origin) return;

  const navega = req.mode === "navigate";
  const clave = navega ? "./" : url.pathname.replace(/^.*\/mi-plan\//, "./"); // sin parámetros
  e.respondWith(
    // "no-cache": siempre pregunta al servidor si hay versión nueva (si no, el navegador usa su copia hasta 10 min)
    fetch(req, { cache: "no-cache" }).then(res => {
      if (res && res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(navega ? "./" : req, c)); }
      return res;
    }).catch(() => caches.match(navega ? "./" : req, { ignoreSearch: true }).then(r => r || caches.match(clave) || caches.match("./")))
  );
});

// ---------- notificaciones ----------
// El script de Google manda { titulo, texto, url, tag }. Pase lo que pase se muestra algo:
// el iPhone le quita el permiso a la app si llega un aviso y no aparece nada.
self.addEventListener("push", e => {
  let d = null;
  try { d = e.data && e.data.json(); } catch (_) { /* no venía como JSON */ }
  e.waitUntil(mostrarAviso(d && typeof d === "object" ? d : {}));
});

async function mostrarAviso(d) {
  const texto = (v, max, otro) => (typeof v === "string" && v ? v.slice(0, max) : otro);
  try {
    await self.registration.showNotification(texto(d.titulo, 120, "Mi plan"), {
      body: texto(d.texto, 300, "Tenés un aviso nuevo."), tag: texto(d.tag, 120, "aviso"),
      icon: "icono-v3-192.png", badge: "badge-96.png", lang: "es-SV", data: { url: rutaAviso(d.url) },
    });
  } catch (_) { await self.registration.showNotification("Mi plan", { body: "Tenés un aviso nuevo." }); }
  // Contador en el ícono: avisos que todavía no viste. Al abrir la app vuelve a cero (js/notificaciones.js)
  try {
    if (!self.navigator.setAppBadge) return;
    const abiertas = await self.clients.matchAll({ type: "window" });
    if (abiertas.some(c => c.visibilityState === "visible")) return;
    await self.navigator.setAppBadge(Math.max(1, (await self.registration.getNotifications()).length));
  } catch (_) { /* el contador es un extra */ }
}

// Solo rutas de la propia app: "./" con parámetros simples
const rutaAviso = u => (typeof u === "string" && /^\.\/(\?[\w=&%.~-]*)?$/.test(u) ? u : "./");

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(rutaAviso(e.notification.data && e.notification.data.url), self.registration.scope).href;
  e.waitUntil(abrirApp(url));
});

// Si la app ya está abierta se usa esa ventana; si no, se abre una
async function abrirApp(url) {
  const abiertas = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter(c => c.url.startsWith(self.registration.scope));
  if (abiertas[0]) {
    try { const c = await abiertas[0].focus(); await c.navigate(url); return; } catch (_) { /* no dejó: se abre otra */ }
  }
  await self.clients.openWindow(url);
}
