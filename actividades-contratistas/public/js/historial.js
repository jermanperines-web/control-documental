// Módulo central de datos de documentación (Doc. Trabajadores / Doc. Empresa).
// Única suscripción compartida a gv_contratistas / gv_doc_trab / gv_doc_emp que:
//  1) calcula los agregados (computeAgregados, en reporte-engine.js — así se prueba con
//     Node antes de desplegar) que usan la pestaña "Indicadores", los gráficos arriba de
//     las tablas y el informe PDF, y
//  2) guarda automáticamente, una vez por día y solo si el usuario es admin, una "foto" en
//     gv_doc_historial — con eso se puede medir la variación semana/mes a mes.
// No toca docs.js: mantiene su propia suscripción, igual que ese módulo mantiene la suya.
import { auth, db, onAuthStateChanged, collection, onSnapshot, fbSave, fbGetAll } from "/js/firebase-init.js";
import { computeAgregados } from "./reporte-engine.js";

const COL_C = "gv_contratistas", COL_DT = "gv_doc_trab", COL_DE = "gv_doc_emp", COL_H = "gv_doc_historial";
const ADMIN_EMAIL = "jermanperines@gmail.com";

export let C = {}, DT = {}, DE = {}, historial = [], agregados = null;
const listeners = new Set();
export function onUpdate(fn) { listeners.add(fn); if (agregados) fn(agregados); return () => listeners.delete(fn); }
function notify() { listeners.forEach((fn) => fn(agregados)); }

let snapTimer = null;
function scheduleSnapshot(isAdmin) {
  if (!isAdmin) return;
  clearTimeout(snapTimer);
  snapTimer = setTimeout(async () => {
    try {
      const snap = agregados;
      if (!snap) return;
      await fbSave(COL_H, snap.fecha, snap);
      const i = historial.findIndex((h) => h.fecha === snap.fecha);
      if (i >= 0) historial[i] = snap; else { historial.push(snap); historial.sort((a, b) => a.fecha.localeCompare(b.fecha)); }
    } catch (e) { console.warn("No se pudo guardar el histórico del día:", e); }
  }, 2500);
}

let unsubC = null, unsubDT = null, unsubDE = null;
onAuthStateChanged(auth, async (u) => {
  unsubC?.(); unsubDT?.(); unsubDE?.();
  if (!u) { C = {}; DT = {}; DE = {}; agregados = null; notify(); return; }
  const isAdmin = u.email === ADMIN_EMAIL;
  try { historial = (await fbGetAll(COL_H)).sort((a, b) => a.fecha.localeCompare(b.fecha)); } catch (e) { historial = []; }

  const ready = { c: false, dt: false, de: false };
  function maybeRecalc() {
    if (!ready.c || !ready.dt || !ready.de) return;
    agregados = computeAgregados({ contratistas: Object.values(C), docTrab: DT, docEmp: DE });
    notify();
    scheduleSnapshot(isAdmin);
  }
  unsubC = onSnapshot(collection(db, COL_C), (snap) => {
    C = {}; snap.forEach((d) => (C[d.id] = { _id: d.id, ...d.data() })); ready.c = true; maybeRecalc();
  }, () => {});
  unsubDT = onSnapshot(collection(db, COL_DT), (snap) => {
    DT = {}; snap.forEach((d) => (DT[d.id] = { _id: d.id, ...d.data() })); ready.dt = true; maybeRecalc();
  }, () => {});
  unsubDE = onSnapshot(collection(db, COL_DE), (snap) => {
    DE = {}; snap.forEach((d) => (DE[d.id] = { _id: d.id, ...d.data() })); ready.de = true; maybeRecalc();
  }, () => {});
});

// ---------- utilidades de histórico (semana / mes) ----------
function addDays(iso, n) { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }

// Snapshot guardado más reciente con fecha <= fechaISO (o null si no hay ninguno).
export function snapshotEnOAntes(fechaISO) {
  let best = null;
  for (const h of historial) { if (h.fecha <= fechaISO) best = h; else break; }
  return best;
}
// { semana, mes }: snapshots de referencia para calcular la variación vs. hoy.
export function balance(fechaHoy = agregados?.fecha) {
  if (!fechaHoy) return { semana: null, mes: null };
  return { semana: snapshotEnOAntes(addDays(fechaHoy, -7)), mes: snapshotEnOAntes(addDays(fechaHoy, -30)) };
}
export function delta(pctHoy, pctAntes) {
  if (pctHoy == null || pctAntes == null) return null;
  return Math.round((pctHoy - pctAntes) * 10) / 10;
}
