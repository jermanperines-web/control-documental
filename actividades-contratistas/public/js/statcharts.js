// Gráficos de la pestaña Estadísticas, en HTML/SVG puro (sin Chart.js), para que usen las
// mismas variables de color de shared.css y se vean bien en modo claro y oscuro.
// Cada tipo de dato tiene su forma: ranking = barras horizontales, proporción = dona,
// cumplimiento = velocímetro + barras con meta, evolución temporal = líneas con puntos,
// volumen por categoría = treemap. Todas las funciones devuelven un string HTML;
// los textos de cada marca van en data-tip y se muestran con el tooltip de initTooltips().

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pctOf = (v, t) => (t ? Math.round((v / t) * 100) : 0);

// Dona con el total al centro. items: [{label, value, color}]
export function donut(items, { centerLabel = "actividades" } = {}) {
  const total = items.reduce((s, x) => s + x.value, 0);
  const R = 70, W = 22, C = 2 * Math.PI * R;
  const live = items.filter((x) => x.value > 0);
  const gap = live.length > 1 ? 3 : 0; // separación entre segmentos (en px de arco)
  let off = 0;
  const arcs = live
    .map((x) => {
      const len = (x.value / total) * C;
      const seg = `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${x.color}" stroke-width="${W}"
  stroke-dasharray="${Math.max(0.5, len - gap)} ${C}" stroke-dashoffset="${-off}" tabindex="0"
  data-tip="${esc(`${x.label}: ${x.value} (${pctOf(x.value, total)}%)`)}"></circle>`;
      off += len;
      return seg;
    })
    .join("");
  return `<div class="sdonut">
  <svg viewBox="0 0 180 180" role="img" aria-label="${esc(items.map((x) => `${x.label} ${x.value}`).join(", "))}">
    <circle r="${R}" cx="90" cy="90" fill="none" stroke="var(--line)" stroke-width="${W}"></circle>
    <g transform="rotate(-90 90 90)">${arcs}</g>
    <text x="90" y="88" text-anchor="middle" class="dnum">${total}</text>
    <text x="90" y="110" text-anchor="middle" class="dlab">${esc(centerLabel)}</text>
  </svg>
  <ul class="dleg">${items
    .map((x) => `<li><i style="background:${x.color}"></i><span>${esc(x.label)}</span><b>${x.value}</b><small>${pctOf(x.value, total)}%</small></li>`)
    .join("")}</ul>
</div>`;
}

// Lollipop horizontal (línea delgada + punto). items: [{label, value}]
export function lollipop(items, { color = "var(--blue)" } = {}) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `<div class="lolli">${items
    .map((x) => {
      const w = (x.value / max) * 100;
      return `<div class="lrow" tabindex="0" data-tip="${esc(`${x.label}: ${x.value}`)}">
  <span class="sl" title="${esc(x.label)}">${esc(x.label)}</span>
  <span class="ltrack"><i style="width:${w}%;background:${color}"></i><b style="left:${w}%;background:${color}"></b></span>
  <span class="sv">${x.value}</span>
</div>`;
    })
    .join("")}</div>`;
}

// Líneas con puntos para series de tiempo. points: [{label, value}]
export function lineChart(points, { color = "var(--gd)", unit = "" } = {}) {
  const Wd = 440, H = 200, L = 34, Rr = 16, T = 22, B = 30;
  const max = Math.max(1, ...points.map((p) => p.value));
  const step = Math.max(1, Math.ceil(max / 4));
  const top = step * Math.ceil(max / step);
  const x = (i) => L + (points.length === 1 ? (Wd - L - Rr) / 2 : (i * (Wd - L - Rr)) / (points.length - 1));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const grid = ticks
    .map((v) => `<line x1="${L}" x2="${Wd - Rr}" y1="${y(v)}" y2="${y(v)}" class="${v ? "grid" : "base"}"></line><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="tick">${v}</text>`)
    .join("");
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${path} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const dots = points
    .map((p, i) => `<g class="pt" tabindex="0" data-tip="${esc(`${p.label}: ${p.value}${unit}`)}">
  <rect x="${x(i) - 22}" y="${T - 10}" width="44" height="${H - T - B + 10}" fill="transparent"></rect>
  <circle cx="${x(i)}" cy="${y(p.value)}" r="5" fill="${color}" stroke="var(--card)" stroke-width="2"></circle>
  <text x="${x(i)}" y="${y(p.value) - 11}" text-anchor="middle" class="pv">${p.value}</text>
  <text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="tick">${esc(p.label)}</text>
</g>`)
    .join("");
  return `<svg class="linec" viewBox="0 0 ${Wd} ${H}" role="img" aria-label="${esc(points.map((p) => `${p.label}: ${p.value}`).join(", "))}">
  ${grid}
  <path d="${area}" fill="${color}" opacity=".10"></path>
  <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
  ${dots}
</svg>`;
}

// Velocímetro semicircular 0-100% con marca de meta.
export function gauge(pct, { meta = 80, color = "var(--g)", label = "a tiempo" } = {}) {
  const cx = 110, cy = 104, R = 82, W = 18;
  const pt = (p) => {
    const a = Math.PI * (1 - p / 100);
    return [cx + R * Math.cos(a), cy - R * Math.sin(a)];
  };
  const arc = (p0, p1) => {
    const [x0, y0] = pt(p0), [x1, y1] = pt(p1);
    return `M${x0.toFixed(2)},${y0.toFixed(2)} A${R},${R} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
  };
  const p = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const a = Math.PI * (1 - meta / 100);
  const m0 = [cx + (R - W / 2 - 5) * Math.cos(a), cy - (R - W / 2 - 5) * Math.sin(a)];
  const m1 = [cx + (R + W / 2 + 5) * Math.cos(a), cy - (R + W / 2 + 5) * Math.sin(a)];
  const mt = [cx + (R + W / 2 + 16) * Math.cos(a), cy - (R + W / 2 + 16) * Math.sin(a)];
  return `<svg class="gauge" viewBox="0 0 252 128" role="img" aria-label="${pct == null ? "Sin datos" : `${p}% ${esc(label)}, meta ${meta}%`}">
  <path d="${arc(0, 100)}" fill="none" stroke="var(--line)" stroke-width="${W}" stroke-linecap="round"></path>
  ${p > 0 ? `<path d="${arc(0, Math.max(p, 0.5))}" fill="none" stroke="${color}" stroke-width="${W}" stroke-linecap="round"></path>` : ""}
  <line x1="${m0[0].toFixed(1)}" y1="${m0[1].toFixed(1)}" x2="${m1[0].toFixed(1)}" y2="${m1[1].toFixed(1)}" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round"></line>
  <text x="${mt[0].toFixed(1)}" y="${(mt[1] + 2).toFixed(1)}" text-anchor="start" class="gmeta">Meta ${meta}%</text>
  <text x="${cx}" y="${cy - 8}" text-anchor="middle" class="gnum" style="fill:${pct == null ? "var(--mute)" : color}">${pct == null ? "—" : p + "%"}</text>
  <text x="${cx}" y="${cy + 14}" text-anchor="middle" class="dlab">${esc(label)}</text>
</svg>`;
}

// Barras de progreso con línea de meta (bullet). rows: [{label, sub, pct, color}]
export function bullets(rows, { meta = 80 } = {}) {
  return `<div class="bullets" style="--meta:${meta}%">
  <div class="brow bhead"><span></span><span class="baxis"><em style="left:var(--meta)">Meta ${meta}%</em></span><span></span></div>
  ${rows
    .map((r) => `<div class="brow" tabindex="0" data-tip="${esc(`${r.label}: ${r.pct}% a tiempo (${r.sub}) · meta ${meta}%`)}">
  <span class="sl">${esc(r.label)} <small>(${esc(r.sub)})</small></span>
  <span class="btrack"><i style="width:${r.pct}%;background:${r.color}"></i><b></b></span>
  <span class="sv">${r.pct}%</span>
</div>`)
    .join("")}
</div>`;
}

// Treemap (squarified) en un contenedor de proporción fija. items: [{label, value}]
export function treemap(items, { color = "var(--v2)", aspect = 32 / 9 } = {}) {
  const data = items.filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const total = data.reduce((s, x) => s + x.value, 0);
  const W = 100, H = 100 / aspect; // en "unidades"; se convierte a % al dibujar
  const rects = [];
  const worst = (row, side, scale) => {
    const s = row.reduce((a, b) => a + b.v, 0) * scale;
    const mx = Math.max(...row.map((r) => r.v)) * scale, mn = Math.min(...row.map((r) => r.v)) * scale;
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  let box = { x: 0, y: 0, w: W, h: H };
  let rest = data.map((d) => ({ d, v: d.value }));
  const scale = (W * H) / (total || 1);
  while (rest.length) {
    const side = Math.min(box.w, box.h);
    let row = [rest[0]], i = 1;
    while (i < rest.length && worst([...row, rest[i]], side, scale) <= worst(row, side, scale)) row.push(rest[i++]);
    rest = rest.slice(row.length);
    const area = row.reduce((a, b) => a + b.v, 0) * scale;
    if (box.w >= box.h) {
      const cw = area / box.h; let yy = box.y;
      row.forEach((r) => { const ch = (r.v * scale) / cw; rects.push({ ...r, x: box.x, y: yy, w: cw, h: ch }); yy += ch; });
      box = { x: box.x + cw, y: box.y, w: box.w - cw, h: box.h };
    } else {
      const ch = area / box.w; let xx = box.x;
      row.forEach((r) => { const cw = (r.v * scale) / ch; rects.push({ ...r, x: xx, y: box.y, w: cw, h: ch }); xx += cw; });
      box = { x: box.x, y: box.y + ch, w: box.w, h: box.h - ch };
    }
  }
  return `<div class="tmap${aspect < 2 ? " tall" : ""}" style="aspect-ratio:${W}/${H}">${rects
    .map((r) => `<div class="tcell" tabindex="0" style="left:${(r.x / W) * 100}%;top:${(r.y / H) * 100}%;width:${(r.w / W) * 100}%;height:${(r.h / H) * 100}%;--c:${r.d.color || color};--t:${r.d.color ? 26 : Math.round(16 + 34 * (r.d.value / data[0].value))}%"
  data-tip="${esc(`${r.d.label}: ${r.d.value} (${pctOf(r.d.value, total)}%)`)}"><span><b>${r.d.value}</b> ${esc(r.d.label)}</span></div>`)
    .join("")}</div>`;
}

// Tooltip compartido: cualquier elemento con data-tip dentro de root lo muestra al pasar el
// mouse o al recibir foco con el teclado.
export function initTooltips(root) {
  const tip = document.createElement("div");
  tip.className = "vtip";
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);
  const show = (el, x, y) => {
    tip.textContent = el.dataset.tip;
    tip.style.display = "block";
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + "px";
    tip.style.top = Math.max(8, y - r.height - 12) + "px";
  };
  const hide = () => { tip.style.display = "none"; };
  root.addEventListener("mousemove", (e) => {
    const el = e.target.closest("[data-tip]");
    if (el && root.contains(el)) show(el, e.clientX, e.clientY); else hide();
  });
  root.addEventListener("mouseleave", hide);
  root.addEventListener("focusin", (e) => {
    const el = e.target.closest("[data-tip]");
    if (!el) return;
    const b = el.getBoundingClientRect();
    show(el, b.left + b.width / 2, b.top);
  });
  root.addEventListener("focusout", hide);
}
