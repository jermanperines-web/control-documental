// Botón "Generar informe PDF": arma el mismo tipo de informe que entrega Massiva
// (acreditación documental por trabajador y por empresa contratista), usando los datos
// ya cargados en gv_contratistas / gv_doc_trab / gv_doc_emp. Módulo independiente —
// mantiene sus propias suscripciones a Firestore para no acoplarse a docs.js.
import { auth, db, onAuthStateChanged, collection, onSnapshot } from "/js/firebase-init.js";
import { jsPDF } from "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm";
import { buildReport, computeAgregados } from "./reporte-engine.js";
import { allConfigs, renderToImage } from "./charts.js";
import { balance as historialBalance } from "./historial.js";
import { datosInforme } from "./reuniones.js";

const COL_C = "gv_contratistas";
const COL_DT = "gv_doc_trab";
const COL_DE = "gv_doc_emp";

const $ = (id) => document.getElementById(id);
let toastTimer;
function flash(msg) {
  const t = $("toast"), tt = $("toastT");
  if (!t || !tt) { alert(msg); return; }
  tt.textContent = msg; t.style.display = "flex";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.style.display = "none"), 6000);
}

let C = {}, DT = {}, DE = {};
let unsubC = null, unsubDT = null, unsubDE = null;
const btn = $("bReportePDF");

function fechaLarga() {
  return new Date().toLocaleDateString("es-CL", { year: "numeric", month: "long", day: "numeric" });
}

btn?.addEventListener("click", async () => {
  if (!Object.keys(C).length) { flash("Aún no hay contratistas cargados."); return; }
  btn.disabled = true;
  const txt = btn.textContent;
  btn.textContent = "Generando…";
  try {
    const agregados = computeAgregados({ contratistas: Object.values(C), docTrab: DT, docEmp: DE });
    const cfgs = allConfigs(agregados, DT);
    const alto = (n, min, max) => Math.max(min, Math.min(max, 70 + n * 13));
    const chartImages = {
      rankingEmpresa: await renderToImage(cfgs.rankingEmpresa, { width: 900, height: alto(cfgs.rankingEmpresa.data.labels.length, 300, 900) }),
      volumenTrabajadores: await renderToImage(cfgs.volumenTrabajadores, { width: 900, height: alto(cfgs.volumenTrabajadores.data.labels.length, 300, 900) }),
      composicionDotacion: await renderToImage(cfgs.composicionDotacion, { width: 900, height: 420 }),
      dotacionTop15: await renderToImage(cfgs.dotacionTop15, { width: 800, height: 420 }),
      brechaGlobal: await renderToImage(cfgs.brechaGlobal, { width: 900, height: 160 }),
      semaforoGlobal: await renderToImage(cfgs.semaforoGlobal, { width: 700, height: 380 }),
      cumplimientoTipo: await renderToImage(cfgs.cumplimientoTipo, { width: 800, height: 420 }),
    };
    const historialRef = historialBalance(agregados.fecha);
    const doc = buildReport({
      jsPDFCtor: jsPDF,
      contratistas: Object.values(C),
      docTrab: DT,
      docEmp: DE,
      fecha: fechaLarga(),
      chartImages,
      historialRef,
      reuniones: datosInforme(),
    });
    const hoy = new Date().toISOString().slice(0, 10);
    doc.save(`Informe Acreditacion Contratistas ${hoy}.pdf`);
  } catch (e) {
    console.error(e);
    flash("No se pudo generar el PDF: " + (e?.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = txt;
  }
});

onAuthStateChanged(auth, (u) => {
  unsubC?.(); unsubDT?.(); unsubDE?.();
  if (!u) { C = {}; DT = {}; DE = {}; return; }
  unsubC = onSnapshot(collection(db, COL_C), (snap) => {
    C = {}; snap.forEach((d) => (C[d.id] = { _id: d.id, ...d.data() }));
  }, () => flash("No se pudo conectar a contratistas."));
  unsubDT = onSnapshot(collection(db, COL_DT), (snap) => {
    DT = {}; snap.forEach((d) => (DT[d.id] = { _id: d.id, ...d.data() }));
  }, () => {});
  unsubDE = onSnapshot(collection(db, COL_DE), (snap) => {
    DE = {}; snap.forEach((d) => (DE[d.id] = { _id: d.id, ...d.data() }));
  }, () => {});
});
