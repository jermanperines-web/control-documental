// Matriz de auditoría documental (pestaña Estadísticas): recurrencia de hallazgos por
// empresa y mes, con mapa de calor y mini gráfico de tendencia.
// Fuente: la "foto" diaria de Doc. Trabajadores / Doc. Empresa que guarda historial.js en
// gv_doc_historial (campo empresas[id].hall = { venc, rech, falt }). El valor de cada mes
// es la última foto de ese mes (estado al cierre); el mes en curso usa los datos de hoy.
// Las fotos anteriores a este cambio no traen "hall", así que esos meses salen como "—".
import * as H from "./historial.js";
import { HALLAZGOS } from "./reporte-engine.js";

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const TOP = 10;
let verTodas = false;

// Fotos con hallazgos, ordenadas por fecha; la de hoy se reemplaza por los datos en vivo.
function fotos() {
  const list = H.historial.filter((h) => h.empresas && Object.values(h.empresas).some((e) => e.hall));
  const hoy = H.agregados;
  const out = list.filter((h) => h.fecha !== hoy?.fecha);
  if (hoy) out.push(hoy);
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// { "YYYY-MM": foto } con la última foto de cada mes.
function cierresPorMes(fs) {
  const m = {};
  fs.forEach((f) => (m[f.fecha.slice(0, 7)] = f));
  return m;
}

function heat(v, max, tip) {
  if (v == null) return `<td class="hz na" data-tip="${esc(tip)}: sin datos">—</td>`;
  if (!v) return `<td class="hz zero" data-tip="${esc(tip)}: 0">0</td>`;
  const p = Math.round(12 + (v / max) * 58); // 12% → 70% de rojo sobre la tarjeta
  const ink = p > 48 ? "var(--bg)" : "var(--ink)";
  return `<td class="hz" data-tip="${esc(tip)}: ${v}" style="background:color-mix(in srgb,var(--red) ${p}%,var(--card));color:${ink}">${v}</td>`;
}

function spark(vals, label) {
  const pts = vals.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (pts.length < 2) return `<span class="hz-trend mute" data-tip="${esc(`${label}: se necesita al menos 2 meses con datos`)}">—</span>`;
  const W = 90, Ht = 26, p = 3;
  const first = pts[0][1], last = pts[pts.length - 1][1];
  const min = Math.min(...pts.map((x) => x[1])), max = Math.max(...pts.map((x) => x[1]));
  const rg = max - min || 1, i0 = pts[0][0], iN = pts[pts.length - 1][0];
  const xy = pts.map(([i, v]) => [p + ((i - i0) / (iN - i0)) * (W - 2 * p), Ht - p - ((v - min) / rg) * (Ht - 2 * p)]);
  const d = last - first;
  const color = d > 0 ? "var(--red)" : d < 0 ? "var(--gd)" : "var(--axis)";
  const txt = d > 0 ? `▲ +${d}` : d < 0 ? `▼ ${d}` : "= 0";
  const tip = `${label}: ${d > 0 ? "empeora" : d < 0 ? "mejora" : "sin cambio"} (${first} → ${last})`;
  const [ex, ey] = xy[xy.length - 1];
  return `<span class="hz-trend" tabindex="0" data-tip="${esc(tip)}">
<svg viewBox="0 0 ${W} ${Ht}" width="${W}" height="${Ht}" aria-hidden="true"><polyline fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${xy.map((q) => q.map((n) => n.toFixed(1)).join(",")).join(" ")}"/><circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="2.5" fill="${color}"/></svg>
<small>${txt}</small></span>`;
}

function render() {
  const box = $("stHall"), selY = $("stHallYear"), selT = $("stHallTipo");
  if (!box) return;
  const fs = fotos();
  if (!fs.length) {
    box.innerHTML = `<p class="empty">Aún no hay datos. Importa los Excel en Doc. Trabajadores y Doc. Empresa para empezar a registrar hallazgos.</p>`;
    selY.innerHTML = "";
    return;
  }
  const cierres = cierresPorMes(fs);
  const years = [...new Set(fs.map((f) => f.fecha.slice(0, 4)))].sort((a, b) => b.localeCompare(a));
  const y = years.includes(selY.value) ? selY.value : years[0];
  selY.innerHTML = years.map((v) => `<option${v === y ? " selected" : ""}>${v}</option>`).join("");
  const tipos = selT.value ? HALLAZGOS.filter(([k]) => k === selT.value) : HALLAZGOS;

  const meses = MES.map((_, i) => cierres[`${y}-${String(i + 1).padStart(2, "0")}`] || null);
  const ultima = [...meses].reverse().find(Boolean);
  const ids = new Set();
  meses.forEach((f) => f && Object.keys(f.empresas).forEach((id) => ids.add(id)));

  const empresas = [...ids].map((id) => {
    const nombre = ultima?.empresas[id]?.nombre || meses.find((f) => f?.empresas[id])?.empresas[id].nombre || "Sin nombre";
    const filas = tipos.map(([k, , label]) => ({
      label,
      vals: meses.map((f) => f?.empresas[id]?.hall?.[k] ?? null),
    })).filter((r) => r.vals.some((v) => v));
    const actual = filas.reduce((s, r) => s + ([...r.vals].reverse().find((v) => v != null) || 0), 0);
    return { nombre, filas, actual };
  });
  const con = empresas.filter((e) => e.filas.length).sort((a, b) => b.actual - a.actual || a.nombre.localeCompare(b.nombre));
  const sin = empresas.length - con.length;
  if (!con.length) {
    box.innerHTML = `<p class="empty">Sin hallazgos en ${esc(y)}: todas las empresas tienen sus documentos al día.</p>`;
    return;
  }
  const vis = verTodas ? con : con.slice(0, TOP);
  const max = Math.max(1, ...vis.flatMap((e) => e.filas.flatMap((r) => r.vals.filter((v) => v != null))));
  const conDatos = meses.filter(Boolean).length;
  const desde = fs.find((f) => f.fecha.startsWith(y))?.fecha;

  box.innerHTML = `<div class="hz-wrap"><table class="hz-tbl">
<thead><tr><th class="hz-name">Empresa / Hallazgo</th>${MES.map((m) => `<th>${m}</th>`).join("")}<th>Tendencia</th></tr></thead>
<tbody>${vis.map((e) => `<tr class="hz-emp"><td class="hz-name" colspan="14">${esc(e.nombre)} <small>${e.actual} hoy</small></td></tr>
${e.filas.map((r) => `<tr><td class="hz-name hz-sub">${esc(r.label)}</td>${r.vals.map((v, i) => heat(v, max, `${e.nombre} · ${r.label} · ${MES[i]} ${y}`)).join("")}<td>${spark(r.vals, r.label)}</td></tr>`).join("")}`).join("")}
</tbody></table></div>
<div class="hz-foot">
  <p class="empty">Cada celda = documentos (de la empresa y de sus trabajadores) con ese problema al cierre del mes; el mes en curso muestra hoy. Más rojo = más documentos. "—" = sin datos ese mes${desde ? ` (registro desde el ${desde.split("-").reverse().join("-")})` : ""}. Tendencia: primer vs. último mes con datos${conDatos < 2 ? " — aparecerá cuando haya 2 meses registrados" : ""}.${sin ? ` ${sin} empresa${sin > 1 ? "s" : ""} sin hallazgos no se muestra${sin > 1 ? "n" : ""}.` : ""}</p>
  ${con.length > TOP ? `<button id="stHallMore">${verTodas ? `Ver solo las ${TOP} con más hallazgos` : `Ver las ${con.length} empresas`}</button>` : ""}
</div>`;
  $("stHallMore")?.addEventListener("click", () => { verTodas = !verTodas; render(); });
}

$("stHallYear")?.addEventListener("change", render);
$("stHallTipo")?.addEventListener("change", render);
H.onUpdate(render);
