// Panel "Cumplimiento documental" en la pestaña Indicadores, con el mismo estilo
// (donut + tarjetas de conteo) que el reporte de Certificados de Tazki que Jerman
// compartió como referencia — aplicado a los DATOS de Indicadores (acreditación
// documental de trabajadores y de empresas), no a las actividades.
//
// Criterio igual al de Tazki (confirmado comparando contra la exportación de Tazki
// del 14 dic): "cumple todo" = sin ningún documento rechazado ni faltante (un
// documento vencido sí cuenta como cargado); "no cumple" = ningún documento cargado
// (ni al día ni vencido); el resto es "cumple en parte". El % del donut es
// cumple-todo / total (personas o empresas), no documentos vigentes / aplicables —
// ese otro cálculo (cumpl()/semaforo() en reporte-engine.js) sigue siendo el que usa
// el informe PDF y no se toca aquí. Por el mismo motivo, Tazki sí cuenta el documento
// de soldadura en el total (a diferencia del informe PDF, que lo excluye a propósito
// porque solo aplica a algunos oficios), así que aquí se usan todos los documentos.
//
// No abre su propia suscripción a Firestore: reutiliza historial.js (C/DT/DE/
// agregados), que ya es la fuente única de esta pestaña y de sus 7 gráficos, para
// no duplicar datos. Solo se usa H.agregados como señal de "ya cargaron las 3
// colecciones"; el cálculo en sí se hace aquí directamente desde H.DT/H.DE.
import * as H from "./historial.js";
import { DOCS_TRAB, EMP_KEYS, semaforo } from "./reporte-engine.js";

const TRAB_KEYS_TODOS = DOCS_TRAB.map((d) => d[0]); // incluye soldadura

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Cuenta, documento por documento (solo los que aplican), en qué estado está cada uno.
function statusTally(docsMap, keys) {
  const t = { vig: 0, venc: 0, rech: 0, falta: 0 };
  keys.forEach((k) => {
    const v = docsMap?.[k];
    if (!v || v === "No aplica") return;
    if (v === "Documento al día") t.vig++;
    else if (v === "Documento vencido") t.venc++;
    else if (v === "Documento rechazado") t.rech++;
    else if (v === "Falta el documento") t.falta++;
  });
  return t;
}

// "todo" | "parte" | "nada", con el mismo criterio que la columna "Cumplimiento del
// certificado" de Tazki.
function clasificar(docsMap, keys) {
  const { vig, venc, rech, falta } = statusTally(docsMap, keys);
  if (rech === 0 && falta === 0) return "todo";
  if (vig + venc === 0) return "nada";
  return "parte";
}

function tallyDocs(map, keys) {
  const t = { "Documento al día": 0, "Documento vencido": 0, "Documento rechazado": 0, "Falta el documento": 0 };
  Object.values(map || {}).forEach((rec) => {
    const s = statusTally(rec?.docs, keys);
    t["Documento al día"] += s.vig; t["Documento vencido"] += s.venc;
    t["Documento rechazado"] += s.rech; t["Falta el documento"] += s.falta;
  });
  return t;
}

function contarCumplimiento(map, keys) {
  const regs = Object.values(map || {});
  let todo = 0, parte = 0, nada = 0;
  regs.forEach((rec) => {
    const c = clasificar(rec?.docs, keys);
    if (c === "todo") todo++; else if (c === "nada") nada++; else parte++;
  });
  return { todo, parte, nada, total: regs.length };
}

function pintarDonut(prefix, counts, unidad) {
  const donut = $(`${prefix}Donut`);
  if (!donut) return;
  const pct = counts.total ? Math.round((counts.todo / counts.total) * 100) : null;
  const [texto, colorKey] = semaforo(pct);
  const color = `var(--${colorKey})`;
  donut.style.setProperty("--p", pct ?? 0);
  donut.style.setProperty("--c", color);
  $(`${prefix}Pct`).textContent = pct == null ? "s/d" : `${pct}%`;
  $(`${prefix}Estado`).textContent = texto.toUpperCase();
  $(`${prefix}Estado`).style.color = color;

  $(`${prefix}Flat`).innerHTML = [
    ["Cumplen todo", counts.todo, "var(--g)"],
    ["Cumplen en parte", counts.parte, "var(--amb)"],
    ["No cumplen", counts.nada, "var(--red)"],
    ["Total", counts.total, "var(--mute)"],
  ].map(([l, v, c]) => `<div class="flatcard"><span class="dot"><i style="background:${c}"></i>${esc(l)}</span><b>${v}</b></div>`).join("");

  const nota = $(`${prefix}Nota`);
  if (nota) nota.textContent = counts.total ? `${counts.todo} de ${counts.total} ${unidad} cumplen todo.` : "Aún no hay datos registrados.";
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
  if (!$("iDocTDonut")) return; // la pestaña Indicadores aún no cargó en el DOM
  if (!H.agregados) {
    ["iDocTFlat", "iDocEFlat"].forEach((id) => $(id) && ($(id).innerHTML = ""));
    ["iDocTEstados", "iDocEEstados"].forEach((id) => $(id) && ($(id).innerHTML = `<p class="empty">Aún no hay datos registrados.</p>`));
    return;
  }

  pintarDonut("iDocT", contarCumplimiento(H.DT, TRAB_KEYS_TODOS), "trabajadores");
  pintarTintcards("iDocTEstados", tallyDocs(H.DT, TRAB_KEYS_TODOS));

  pintarDonut("iDocE", contarCumplimiento(H.DE, EMP_KEYS), "empresas");
  pintarTintcards("iDocEEstados", tallyDocs(H.DE, EMP_KEYS));
}

H.onUpdate(render);
document.addEventListener("tab:indicadores", render);
