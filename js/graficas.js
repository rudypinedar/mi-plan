/*
 * Mi plan — gráficas: torta (cómo se reparte un total), columnas (cuánto hay en cada mes o año)
 * y anillo (cuánto llevás de una meta). La línea que se recorre con el dedo vive en js/efectos.js.
 * Se carga después de js/app.js. Los colores salen de css/tokens.css (--g-1 a --g-5).
 */

// ---------- torta ----------
// o: { id, partes: [{ nombre, v, c, nota }], centro: [arriba, monto], dice, leyenda: false }
// c: color fijo de cada cosa (1 a 4; 5 es gris, para "Lo demás"). El color sigue a la cosa, no a su tamaño.
function torta(o) {
  const ps = o.partes.filter(p => p.v > 0.004), total = ps.reduce((a, p) => a + p.v, 0); if (!(total > 0)) return "";
  const R = 48, C = 2 * Math.PI * R, hueco = ps.length > 1 ? 2.5 : 0; let va = 0;
  const pct = v => { const x = v / total * 100; return x < 1 ? "menos de 1%" : `${Math.round(x)}%`; };
  const arcos = ps.map((p, i) => { const largo = p.v / total * C, h = `<circle class="t-arco gc${p.c}" data-t="${i}" data-lee="${esc(`${p.nombre}|${fmt0(p.v)}|${pct(p.v)}`)}" cx="60" cy="60" r="${R}" stroke-dasharray="${Math.max(1, largo - hueco).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-va).toFixed(2)}"/>`; va += largo; return h; }).join("");
  const dibujo = `<svg viewBox="0 0 120 120" role="img" aria-label="${esc(`${o.dice} ${ps.map(p => `${p.nombre}: ${fmt0(p.v)}, ${pct(p.v)}`).join(". ")}.`)}"><g transform="rotate(-90 60 60)">${arcos}</g></svg><span class="t-centro" aria-hidden="true"><small>${esc(o.centro[0])}</small><b class="num">${o.centro[1]}</b></span>`;
  const leyenda = o.leyenda === false ? "" : `<ul class="t-ley">${ps.map((p, i) => `<li data-t="${i}"><i class="k gk${p.c}"></i><span><span class="t">${esc(p.nombre)}</span><span class="s"><span class="num">${fmt0(p.v)}</span> · ${pct(p.v)}</span></span></li>`).join("")}</ul>`;
  return `<div class="torta ${leyenda ? "" : "sola"}" data-torta><div class="t-dibujo">${dibujo}</div>${leyenda}</div>`;
}
// Tocar un pedazo (o su nombre) lo resalta y pone su monto en el centro
function prepararTorta(caja) {
  const centro = caja.querySelector(".t-centro"), quieto = centro && centro.innerHTML, xs = [...caja.querySelectorAll("[data-t]")]; if (!quieto) return;
  caja.addEventListener("click", e => {
    const x = e.target.closest("[data-t]"); if (!x) return;
    const ya = x.classList.contains("sel"), i = x.dataset.t, [nombre, monto, parte] = caja.querySelector(`.t-arco[data-t="${i}"]`).dataset.lee.split("|");
    xs.forEach(y => y.classList.toggle("sel", !ya && y.dataset.t === i)); caja.classList.toggle("elige", !ya);
    centro.innerHTML = ya ? quieto : `<small>${esc(nombre)}</small><b class="num">${esc(monto)}</b><small>${esc(parte)}</small>`;
  });
}

// ---------- columnas ----------
// o: { id, barras: [{ t, v, lee, tono }], dice, meta, pie }
// t: lo que va abajo (corto) · lee: lo que se lee al tocarla · tono: "hoy", "fin" o "" · meta: línea de la meta
// Con pocas columnas cada una lleva su monto; con muchas, solo la primera, la más alta y la última
const juegosCol = new Map();
function columnas(o) {
  const bs = o.barras, n = bs.length; if (!n) return "";
  const W = 360, H = 188, arriba = 26, abajo = 26, ancho = W / n, grueso = Math.min(44, Math.max(5, ancho * (n > 14 ? .68 : .62))), max = Math.max(...bs.map(b => b.v), o.meta || 0, 1);
  const alto = v => Math.max(v > 0.5 ? 3 : 2, v / max * (H - arriba - abajo)), base = H - abajo, mayor = bs.reduce((a, b, i) => b.v > bs[a].v ? i : a, 0), pocas = n <= 7;
  const cada = pocas ? 1 : Math.ceil(n / 6);
  const col = (b, i) => {
    const x = i * ancho + (ancho - grueso) / 2, h = alto(b.v), y = base - h, r = Math.min(5, grueso / 2, h), cx = (i + .5) * ancho;
    const ve = pocas || i === mayor || i === n - 1 && b.v > 0.5 && i - mayor > 2 || i === 0 && mayor > 2, borde = !pocas && (i < 2 ? "start" : i > n - 3 ? "end" : "middle");
    const tx = borde === "start" ? x : borde === "end" ? x + grueso : cx;
    return `<g class="col ${b.tono || ""}" data-i="${i}"><path d="M${x.toFixed(1)},${base}V${(y + r).toFixed(1)}q0,${-r} ${r},${-r}h${(grueso - 2 * r).toFixed(1)}q${r},0 ${r},${r}V${base}Z"/>${ve ? `<text class="g-txt c-monto num" x="${tx.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="${borde || "middle"}">${fmt0(b.v)}</text>` : ""}${b.t && i % cada === 0 ? `<text class="g-txt" x="${tx.toFixed(1)}" y="${H - 7}" text-anchor="${borde || "middle"}">${esc(b.t)}</text>` : ""}</g>`;
  };
  juegosCol.set(o.id, bs);
  const yMeta = o.meta ? base - alto(o.meta) : 0;
  return `<div class="grafica columnas" data-col="${esc(o.id)}"><p class="g-lee"><span>${esc(o.pie || "Tocá una columna para ver el detalle")}</span></p>
    <div class="g-lienzo"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.dice)}">${o.meta ? `<line class="g-base" x1="0" x2="${W}" y1="${yMeta.toFixed(1)}" y2="${yMeta.toFixed(1)}"/>` : ""}<line class="g-eje" x1="0" x2="${W}" y1="${base}" y2="${base}"/>${bs.map(col).join("")}</svg>
    <input class="g-rango" type="range" min="0" max="${n - 1}" value="0" step="1" aria-label="Recorrer las columnas"></div></div>`;
}
function prepararColumnas(caja) {
  const bs = juegosCol.get(caja.dataset.col), lienzo = caja.querySelector(".g-lienzo"), rango = caja.querySelector(".g-rango"), lee = caja.querySelector(".g-lee"); if (!bs || !lienzo) return;
  let i = -1; const cols = [...caja.querySelectorAll(".col")];
  const pone = j => {
    j = Math.max(0, Math.min(bs.length - 1, j)); if (j === i) return; i = j;
    cols.forEach((c, x) => c.classList.toggle("sel", x === j)); caja.classList.add("leyendo");
    const b = bs[j]; lee.innerHTML = `<b>${esc(b.titulo || b.t)}</b><span class="g-a num">${b.v <= 0.5 ? "En cero" : fmt0(b.v)}</span>${b.lee ? `<span class="g-b">${esc(b.lee)}</span>` : ""}`;
    rango.value = j; rango.setAttribute("aria-valuetext", `${b.titulo || b.t}: ${fmt0(b.v)}${b.lee ? `. ${b.lee}` : ""}`);
  };
  const enX = e => { const r = lienzo.getBoundingClientRect(); pone(Math.floor((e.clientX - r.left) / r.width * bs.length)); };
  lienzo.addEventListener("pointerdown", e => { try { lienzo.setPointerCapture(e.pointerId); } catch (_) {} enX(e); });
  lienzo.addEventListener("pointermove", e => { if (e.buttons || e.pressure > 0) enX(e); });
  rango.addEventListener("focus", () => pone(+rango.value)); rango.addEventListener("input", () => pone(+rango.value));
}

// ---------- anillo ----------
// Cuánto llevás de una meta (o de un presupuesto). Adentro va un ícono o un texto corto
const anillo = (pct, dentro, tono = "", cls = "") => { const p = Math.max(0, Math.min(100, pct || 0)), C = 2 * Math.PI * 20; return `<span class="anillo ${cls}"><svg viewBox="0 0 46 46" aria-hidden="true"><circle class="a-pista" cx="23" cy="23" r="20"/>${p > 0.5 ? `<circle class="a-va ${tono}" cx="23" cy="23" r="20" transform="rotate(-90 23 23)" stroke-dasharray="${(p / 100 * C).toFixed(2)} ${C.toFixed(2)}"/>` : ""}</svg><span class="a-dentro">${dentro}</span></span>`; };
