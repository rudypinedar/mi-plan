/*
 * Mi plan — movimiento: cómo entra cada pantalla, montos que cuentan, gráficas que se recorren
 * con el dedo y montos tapados del modo discreto. Se carga después de js/detalles.js.
 * Nada de esto cambia un dato. Con "Reducir movimiento" del teléfono, todo aparece quieto.
 */
const calmo = () => window.matchMedia("(prefers-reduced-motion:reduce)").matches;
let entrada = "sube", vistaAntes = "";

// De dónde entra la pantalla que se va a dibujar: "der" (más adentro), "izq" (de regreso) o "sube" (otra pestaña)
function entrar(como) { entrada = como; }

// Lo llama render() al terminar de dibujar. Solo anima si cambiaste de pantalla, no cada vez que marcás algo
function animarPantalla(main) {
  const clave = [view, foco.deuda, foco.fondo, foco.sobre].join("|"), como = entrada || (clave.split("|")[0] !== vistaAntes ? "sube" : ""); entrada = ""; vistaAntes = view;
  if (como && !calmo()) {
    main.classList.remove("entra", "en-der", "en-izq", "en-sube"); void main.offsetWidth; main.classList.add("entra", "en-" + como);
    clearTimeout(main._t); main._t = setTimeout(() => main.classList.remove("entra", "en-der", "en-izq", "en-sube"), 1100);
  }
  contarCifra(main, !!como);
  main.querySelectorAll("[data-graf]").forEach(prepararGrafica);
  main.querySelectorAll("[data-col]").forEach(prepararColumnas);
  main.querySelectorAll("[data-torta]").forEach(prepararTorta);
}

// ---------- montos que cuentan ----------
// El monto grande sube desde cero la primera vez que abrís la pantalla; si cambia porque marcaste algo, va del anterior al nuevo
const cifras = new Map();
const valorDe = t => { const m = /^(−?)\$([\d,]+)\.(\d\d)$/.exec(t.trim()); return m ? (m[1] ? -1 : 1) * Number(m[2].replace(/,/g, "") + "." + m[3]) : null; };
function contarCifra(main, entro) {
  const el = main.querySelector(".hero .cifra.num"), v = el && valorDe(el.textContent); if (v == null) return;
  const clave = [view, view === "mes" ? viewMonth : "", foco.deuda, foco.fondo, foco.sobre, foco.sobreMes, foco.gasMes].join("|"), antes = cifras.get(clave); cifras.set(clave, v);
  const desde = antes == null ? (entro ? 0 : v) : antes; if (Math.abs(desde - v) < 0.005 || calmo() || document.documentElement.classList.contains("discreet")) return;
  const fin = el.innerHTML, t0 = performance.now(), dura = 550;
  const paso = t => {
    if (!el.isConnected) return;
    const x = Math.min(1, Math.max(0, (t - t0) / dura)); if (x >= 1) { el.innerHTML = fin; return; }
    el.innerHTML = money(ENG.r2(desde + (v - desde) * (1 - Math.pow(1 - x, 4)))); requestAnimationFrame(paso);
  };
  el.innerHTML = money(desde); requestAnimationFrame(paso);
}

// ---------- gráfica de líneas ----------
// o: { id, principal: [[mes, monto]], nombre, otra, nombreOtra, reales, saltos, fin, dice, leyenda }
const graficas = new Map();
function lineas(o) {
  const W = 360, H = 200, P = { l: 6, r: 6, t: 24, b: 28 }, otra = o.otra || [];
  const keys = [...new Set(otra.concat(o.principal).map(x => x[0]))].sort(), max = Math.max(...o.principal.concat(otra).map(x => x[1]), 1), n = keys.length - 1 || 1, lugar = new Map(keys.map((k, i) => [k, i]));
  const X = k => P.l + lugar.get(k) / n * (W - P.l - P.r), Y = v => P.t + (1 - v / max) * (H - P.t - P.b);
  const pts = arr => arr.map(([k, v]) => `${X(k).toFixed(1)},${Y(v).toFixed(1)}`).join(" "), [ini, ult] = [o.principal[0][0], o.principal.at(-1)[0]];
  const area = `M${X(ini).toFixed(1)},${Y(0)} L${pts(o.principal).replace(/ /g, " L")} L${X(ult).toFixed(1)},${Y(0)} Z`;
  const anios = keys.filter(k => k.endsWith("-01")), cada = Math.ceil(anios.length / 5) || 1;
  const eje = anios.map((k, i) => `<line class="g-eje" x1="${X(k).toFixed(1)}" x2="${X(k).toFixed(1)}" y1="${P.t}" y2="${H - P.b}"/>${i % cada || X(k) > W - 34 ? "" : `<text class="g-txt" x="${(X(k) + 3).toFixed(1)}" y="${H - 9}">${k.slice(0, 4)}</text>`}`).join("");
  let salto = "";
  if (o.saltos) for (let i = 1; i < o.principal.length; i++) if (o.principal[i][1] - o.principal[i - 1][1] > 5000) { const [k, v] = o.principal[i], fin = X(k) > W - 120; salto = `<text class="g-txt g-aviso" x="${(X(k) + (fin ? -8 : 8)).toFixed(1)}" y="${(Y(v) - 8).toFixed(1)}" text-anchor="${fin ? "end" : "start"}">deuda nueva</text>`; break; }
  const marca = o.fin && lugar.has(o.fin) ? `<circle class="g-fin" cx="${X(o.fin).toFixed(1)}" cy="${Y(o.meta || 0).toFixed(1)}" r="6"/>` : "", ya = keys.indexOf(S.current);
  graficas.set(o.id, { keys, X, Y, W, a: new Map(o.principal), b: new Map(otra), nombre: o.nombre, nombreOtra: o.nombreOtra, tras: o.nombreFin && o.fin === ult ? { k: ult, t: o.nombreFin } : null });
  return `<div class="grafica" data-graf="${esc(o.id)}"><p class="g-lee"><span>Recorré la gráfica para ver cada mes</span></p>
    <div class="g-lienzo"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.dice)}">${eje}<text class="g-txt num g-max" x="${W - P.r}" y="14" text-anchor="end">máx. ${fmt0(max)}</text><path class="g-area" d="${area}"/>${otra.length ? `<polyline class="g-base" points="${pts(otra)}"/>` : ""}<polyline class="g-ruta" pathLength="1" points="${pts(o.principal)}"/>${(o.reales || []).map(([k, v]) => `<circle class="g-real" cx="${X(k).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.5"/>`).join("")}${marca}${salto}
      <g class="g-cursor"><line y1="${P.t - 6}" y2="${H - P.b}"/><circle class="g-p2" r="4.5"/><circle class="g-p1" r="6.5"/></g></svg>
    <input class="g-rango" type="range" min="0" max="${keys.length - 1}" value="${Math.max(0, ya)}" step="1" aria-label="Recorrer la gráfica mes a mes"></div>
    <div class="ckey"><span><i class="l-ruta"></i>${esc(o.nombre)}</span>${otra.length ? `<span><i class="l-base"></i>${esc(o.nombreOtra)}</span>` : ""}${(o.reales || []).length ? '<span><i class="l-real"></i>Mes cerrado</span>' : ""}${marca ? `<span><i class="l-fin"></i>${esc(o.nombreFin)}</span>` : ""}</div></div>`;
}
function prepararGrafica(caja) {
  const g = graficas.get(caja.dataset.graf), lienzo = caja.querySelector(".g-lienzo"), rango = caja.querySelector(".g-rango"), lee = caja.querySelector(".g-lee"), cur = caja.querySelector(".g-cursor"); if (!g || !lienzo) return;
  const quieto = lee.innerHTML; let i = -1;
  const pone = j => {
    j = Math.max(0, Math.min(g.keys.length - 1, j)); if (j === i) return; i = j;
    const k = g.keys[j], a = g.a.get(k), b = g.b.get(k), x = g.X(k).toFixed(1);
    cur.querySelector("line").setAttribute("x1", x); cur.querySelector("line").setAttribute("x2", x);
    for (const [c, v] of [[".g-p1", a], [".g-p2", b]]) { const p = cur.querySelector(c); p.classList.toggle("no", v == null); if (v != null) { p.setAttribute("cx", x); p.setAttribute("cy", g.Y(v).toFixed(1)); } }
    lee.innerHTML = `<b>${longK(k)}</b>${a != null ? `<span class="g-a num">${fmt0(a)}</span>` : g.tras && k > g.tras.k ? `<span class="g-a">${esc(g.tras.t)}</span>` : ""}${b != null ? `<span class="g-b">${esc(g.nombreOtra)} <span class="num">${fmt0(b)}</span></span>` : ""}`;
    rango.value = j; rango.setAttribute("aria-valuetext", [longK(k), a != null ? `${g.nombre}: ${fmt0(a)}` : g.tras && k > g.tras.k ? `${g.nombre}: ${g.tras.t.toLowerCase()}` : "", b != null ? `${g.nombreOtra}: ${fmt0(b)}` : ""].filter(Boolean).join(". "));
    caja.classList.add("leyendo");
  };
  const suelta = () => { i = -1; caja.classList.remove("leyendo"); lee.innerHTML = quieto; };
  const enX = e => { const r = lienzo.getBoundingClientRect(), a = g.X(g.keys[0]), b = g.X(g.keys.at(-1)), x = (e.clientX - r.left) / r.width * g.W; pone(Math.round((x - a) / ((b - a) || 1) * (g.keys.length - 1))); };
  // El dedo de lado recorre; de arriba a abajo sigue moviendo la página (touch-action en el CSS)
  lienzo.addEventListener("pointerdown", e => { try { lienzo.setPointerCapture(e.pointerId); } catch (_) {} enX(e); });
  lienzo.addEventListener("pointermove", e => { if (e.pointerType === "mouse" || e.buttons || e.pressure > 0) enX(e); });
  lienzo.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") suelta(); });
  lienzo.addEventListener("pointercancel", suelta);
  rango.addEventListener("focus", () => pone(+rango.value)); rango.addEventListener("input", () => pone(+rango.value)); rango.addEventListener("blur", suelta);
}

// ---------- respuestas al tocar ----------
document.addEventListener("click", e => {
  const s = e.target.closest("summary"); if (s && s.parentElement) { s.parentElement.classList.add("abre"); return; }
  const c = e.target.closest(".chk"); if (!c || !c.dataset.id || calmo()) return;
  const ya = [...document.querySelectorAll('#main .chk[aria-pressed="true"]')].find(x => x.dataset.id === c.dataset.id); if (ya) ya.classList.add("pop");
});

// ---------- ventanas que se bajan con el dedo, como en iPhone ----------
// Si ya escribiste algo, la ventana se resiste y vuelve a su lugar: no se pierde nada por un descuido
(() => {
  const d = dlg(); let x0 = 0, y0 = 0, t0 = 0, dy = 0, listo = false, bajando = false;
  const cambiado = () => [...d.querySelectorAll("input:not([type=search]),select,textarea")].some(c => {
    if (c.type === "checkbox" || c.type === "radio") return c.checked !== c.defaultChecked;
    if (c.tagName === "SELECT") return c.options.length > 0 && !c.options[c.selectedIndex].defaultSelected && c.selectedIndex !== 0;
    return c.value !== c.defaultValue;
  });
  const arriba = el => { if (el.closest("input[type=range],textarea,.g-lienzo")) return false; for (; el && el !== d; el = el.parentElement) if (el.scrollTop > 0) return false; return d.scrollTop <= 0; };
  const limpia = () => { d.classList.remove("bajando", "soltando"); d.style.removeProperty("transform"); bajando = listo = false; };
  d.addEventListener("close", limpia);
  d.addEventListener("touchstart", e => { listo = e.touches.length === 1 && window.innerWidth < 1024 && arriba(e.target); if (!listo) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; }, { passive: true });
  d.addEventListener("touchmove", e => {
    if (!listo) return; const x = e.touches[0].clientX - x0, y = e.touches[0].clientY - y0;
    if (!bajando) { if (y <= 0 || Math.abs(x) > y) { listo = false; return; } bajando = true; d.classList.remove("soltando"); d.classList.add("bajando"); }
    if (e.cancelable) e.preventDefault();
    dy = Math.max(0, cambiado() ? y * .22 : y); d.style.setProperty("transform", `translateY(${dy}px)`);
  }, { passive: false });
  const suelta = () => {
    listo = false; if (!bajando) return; bajando = false;
    const cierra = !cambiado() && (dy > 120 || dy / Math.max(1, Date.now() - t0) > .6 && dy > 30);
    d.classList.add("soltando"); d.style.setProperty("transform", cierra ? "translateY(100%)" : "translateY(0)");
    // "bajando" se queda puesta hasta cerrar: así no se repite la animación de entrada
    setTimeout(() => { if (bajando) return; if (cierra && d.open) d.close(); else d.classList.remove("soltando"); }, calmo() ? 0 : 260);
  };
  d.addEventListener("touchend", suelta); d.addEventListener("touchcancel", suelta);
  // Tocar afuera también cierra, si no hay nada escrito
  d.addEventListener("click", e => { if (e.target !== d || cambiado()) return; const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right || e.clientY > r.bottom) d.close(); });
})();

// Con el teclado abierto la ventana se para encima de él: así "Anotar" y "Guardar" quedan siempre a la vista
if (window.visualViewport) {
  const vv = window.visualViewport, h = document.documentElement;
  const mide = () => {
    const alto = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)), hay = window.innerHeight - vv.height > 140 && vv.scale < 1.05;
    h.classList.toggle("teclado", hay); h.style.setProperty("--alto-teclado", (hay ? alto : 0) + "px");
  };
  vv.addEventListener("resize", mide); vv.addEventListener("scroll", mide);
}

// ---------- modo discreto ----------
// Los montos sueltos van borrosos por CSS; los que están dentro de una frase se cambian por puntos
const MONTO_EN_TEXTO = /\$ ?\d[\d,]*(\.\d+)?/g;
function taparMontos(raiz) {
  if (!document.documentElement.classList.contains("discreet")) return;
  const tapa = t => { const p = t.parentElement; if (p && t.data.includes("$") && !p.closest(".num,.amt,.monto,.cifra:not(.texto),textarea,script,style")) { const n = t.data.replace(MONTO_EN_TEXTO, "$•••"); if (n !== t.data) t.data = n; } };
  if (raiz.nodeType === 3) return tapa(raiz); if (raiz.nodeType !== 1) return;
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); while (w.nextNode()) tapa(w.currentNode);
}
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) taparMontos(n); }).observe(document.body, { childList: true, subtree: true });
