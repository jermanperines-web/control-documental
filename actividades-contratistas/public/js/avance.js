// Panel "Cumplimiento de actividades" / "Actividades por estado" en la pestaña
// Indicadores, con el mismo estilo (donut + tarjetas de conteo) que el reporte de
// "Certificados" de Tazki que Jerman compartió como referencia.
// Módulo independiente: tiene su propia suscripción de solo lectura a
// gv_actividades y no toca el estado ni las suscripciones de app.js.
import { auth, db, onAuthStateChanged, collection, onSnapshot } from "/js/firebase-init.js";

const COL_A = "gv_actividades";
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Mismos 4 estados y colores que usa la pestaña Actividades (app.js: ESTADO_COLOR).
const ESTADOS = [
  ["Pendiente", "var(--axis)"],
  ["En curso", "var(--blue)"],
  ["Con observaciones", "var(--amb)"],
  ["Completada", "var(--g)"],
];
const isOpen = (a) => a.estado !== "Completada";
const isLate = (a) => isOpen(a) && a.fecha && a.fecha < today();

// Umbral propio para el semáforo del donut (no confirmado con Jerman): 80% o más
// "al día", 50-79% "en avance", menos "crítico". Mismas palabras/colores que el
// resto de la app (p.ej. la meta de 80% en la pestaña Estadísticas).
function banda(pct) {
  if (pct == null) return { label: "SIN DATOS", color: "var(--mute)" };
  if (pct >= 80) return { label: "AL DÍA", color: "var(--g)" };
  if (pct >= 50) return { label: "EN AVANCE", color: "var(--amb)" };
  return { label: "CRÍTICO", color: "var(--red)" };
}

let A = {}, unsub = null;

function render() {
  const donut = $("iActDonut");
  if (!donut) return; // la pestaña Indicadores aún no cargó en el DOM
  const all = Object.values(A);
  const total = all.length;
  const completadas = all.filter((a) => !isOpen(a)).length;
  const vencidas = all.filter(isLate).length;
  const abiertas = total - completadas - vencidas;
  const pct = total ? Math.round((completadas / total) * 100) : null;
  const b = banda(pct);

  donut.style.setProperty("--p", pct ?? 0);
  donut.style.setProperty("--c", b.color);
  $("iActPct").textContent = pct == null ? "s/d" : `${pct}%`;
  $("iActEstado").textContent = b.label;
  $("iActEstado").style.color = b.color;

  $("iActFlat").innerHTML = [
    ["Completadas", completadas, "var(--g)"],
    ["Abiertas", abiertas, "var(--amb)"],
    ["Vencidas", vencidas, "var(--red)"],
    ["Total", total, "var(--mute)"],
  ].map(([l, v, c]) => `<div class="flatcard"><span class="dot"><i style="background:${c}"></i>${esc(l)}</span><b>${v}</b></div>`).join("");

  $("iActNota").textContent = total ? `${completadas} de ${total} actividades completadas.` : "Aún no hay actividades registradas.";

  $("iActEstados").innerHTML = ESTADOS.map(([label, color]) => {
    const n = all.filter((a) => a.estado === label).length;
    return `<div class="tintcard" style="--tc-bg:color-mix(in srgb, ${color} 14%, var(--card));--tc-c:${color}"><span class="dot"><i></i>${esc(label)}</span><b>${n}</b></div>`;
  }).join("");
}

onAuthStateChanged(auth, (user) => {
  if (!user) return;
  if (unsub) unsub();
  unsub = onSnapshot(
    collection(db, COL_A),
    (snap) => { A = {}; snap.docs.forEach((d) => (A[d.id] = d.data())); render(); },
    (err) => console.warn("Avance de actividades (Indicadores):", err)
  );
});
