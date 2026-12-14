// Panel "Cumplimiento documental" en la pestaña Indicadores, con el mismo estilo
// (donut + tarjetas de conteo) que el reporte de Certificados de Tazki que Jerman
// compartió como referencia — aplicado a los DATOS de Indicadores (acreditación
// documental de trabajadores y de empresas), no a las actividades.
//
// No abre su propia suscripción a Firestore: reutiliza historial.js (C/DT/DE/
// agregados), que ya es la fuente única de esta pestaña y de sus 7 gráficos, para
// no duplicar datos ni cálculos.
import * as H from "./historial.js";
import { TRAB_KEYS, EMP_KEYS, semaforo } from "./reporte-engine.js";

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Cuenta, documento por documento (solo los que aplican), en qué estado está cada uno.
// Mismo criterio que cumpl() en reporte-engine.js: sin valor o "No aplica" no cuenta.
function tallyDocs(map, keys) {
  const t = { "Documento al día": 0, "Documento vencido": 0, "Documento rechazado": 0, "Falta el documento": 0 };
  Object.values(map || {}).forEach((rec) => {
    keys.forEach((k) => {
      const v = rec?.docs?.[k];
      if (!v || v === "No aplica") return;
      if (v in t) t[v]++;
    });
  });
  return t;
}

function pintarDonut(prefix, pct, label3) {
  const donut = $(`${prefix}Donut`);
  if (!donut) return;
  const [texto, colorKey] = semaforo(pct);
  const color = `var(--${colorKey})`;
  donut.style.setProperty("--p", pct ?? 0);
  donut.style.setProperty("--c", color);
  $(`${prefix}Pct`).textContent = pct == null ? "s/d" : `${pct}%`;
  $(`${prefix}Estado`).textContent = texto.toUpperCase();
  $(`${prefix}Estado`).style.color = color;

  $(`${prefix}Flat`).innerHTML = [
    ["Cumplen todo", label3.todo, "var(--g)"],
    ["Cumplen en parte", label3.parte, "var(--amb)"],
    ["No cumplen", label3.nada, "var(--red)"],
    ["Total", label3.total, "var(--mute)"],
  ].map(([l, v, c]) => `<div class="flatcard"><span class="dot"><i style="background:${c}"></i>${esc(l)}</span><b>${v}</b></div>`).join("");

  const nota = $(`${prefix}Nota`);
  if (nota) nota.textContent = label3.total ? `${label3.todo} de ${label3.total} ${label3.unidad} cumplen todo.` : "Aún no hay datos registrados.";
}

function pintarTintcards(id, tally) {
  const el = $(id);
  if (!el) return;
  const COLOR = { "Documento al día": "var(--g)", "Documento vencido": "var(--amb)", "Documento rechazado": "var(--red)", "Falta el documento": "var(--red)" };
  el.innerHTML = Object.entries(tally).map(([label, n]) => {
    const c = COLOR[label];
    return `<div class="tintcard" style="--tc-bg:color-mix(in srgb, ${c} 14%, var(--card));--tc-c:${c}"><span class="dot"><i></i>${esc(label)}</span><b>${n}</b></div>`;
  }).join("");
}

function render() {
  const ag = H.agregados;
  if (!$("iDocTDonut")) return; // la pestaña Indicadores aún no cargó en el DOM
  if (!ag) {
    ["iDocTFlat", "iDocEFlat"].forEach((id) => $(id) && ($(id).innerHTML = ""));
    ["iDocTEstados", "iDocEEstados"].forEach((id) => $(id) && ($(id).innerHTML = `<p class="empty">Aún no hay datos registrados.</p>`));
    return;
  }

  pintarDonut("iDocT", ag.global.trabPct, {
    todo: ag.global.trab100, parte: ag.global.trabParcial, nada: ag.global.trab0,
    total: ag.global.nTrabajadores, unidad: "trabajadores",
  });
  pintarTintcards("iDocTEstados", tallyDocs(H.DT, TRAB_KEYS));

  const be = ag.bandas.empresa;
  pintarDonut("iDocE", ag.global.empPct, {
    todo: be.acreditado, parte: be.aceptable + be.parcial + be.critico, nada: be.sin_doc + be.sin_datos,
    total: ag.global.nEmpresas, unidad: "empresas",
  });
  pintarTintcards("iDocEEstados", tallyDocs(H.DE, EMP_KEYS));
}

H.onUpdate(render);
document.addEventListener("tab:indicadores", render);
