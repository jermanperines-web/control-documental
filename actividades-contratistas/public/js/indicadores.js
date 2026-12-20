// Pestaña "Indicadores" (7 gráficos interactivos + balance semana/mes) y los gráficos de
// ranking que se muestran arriba de las tablas de Doc. Trabajadores / Doc. Empresa.
// No duplica datos ni suscripciones: se apoya en historial.js (agregados + histórico) y
// charts.js (construcción de las configuraciones Chart.js).
import * as H from "./historial.js";
import { ensureChartJs, mount, cfgRankingEmpresa, cfgRankingTrabajadores, allConfigs } from "./charts.js";

const $ = (id) => document.getElementById(id);
const instances = {};

function irAEmpresa(tab, contratistaId) {
  location.hash = tab === "dt" ? "#doc-trabajadores" : "#doc-empresa";
  setTimeout(() => {
    if (tab === "dt") {
      const sel = $("fDTC");
      if (sel) { sel.value = contratistaId; sel.dispatchEvent(new Event("input", { bubbles: true })); }
      $("tblDT")?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      document.querySelector(`[data-edde="${contratistaId}"]`)?.closest("tr")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, 80);
}

function pintarMini(canvasId, cfg) {
  const c = $(canvasId);
  if (!c) return;
  instances[canvasId] = mount(c, cfg);
}

function fmtDelta(d) {
  if (d == null) return "<span class=\"bal flat\">sin datos aún</span>";
  const cls = d > 0.05 ? "up" : d < -0.05 ? "down" : "flat";
  const signo = d > 0 ? "+" : "";
  return `<span class="bal ${cls}">${signo}${d} pts</span>`;
}

function pintarBalance() {
  const el = $("iBalance");
  if (!el || !H.agregados) return;
  const { semana, mes } = H.balance();
  // Indicador "todo o nada": % de trabajadores / empresas que cumplen con todos sus
  // documentos (mismo número que los donuts de arriba y que el reporte en Power BI).
  // Las fotos guardadas antes de este cambio no traen trabTodoPct: el balance queda
  // "sin datos aún" hasta que haya una foto comparable, en vez de mezclar dos fórmulas.
  const g = H.agregados.global;
  const dSemanaTrab = semana ? H.delta(g.trabTodoPct, semana.global?.trabTodoPct) : null;
  const dMesTrab = mes ? H.delta(g.trabTodoPct, mes.global?.trabTodoPct) : null;
  const pctTxt = (p) => (p == null ? "s/d" : `${p}%`);
  el.innerHTML = `
    <div class="card"><b>${pctTxt(g.trabTodoPct)}</b><span>Cumplimiento trabajadores <small>(${g.trabTodo} de ${g.trabTodoN} cumplen todo)</small></span></div>
    <div class="card"><b>${pctTxt(g.empTodoPct)}</b><span>Cumplimiento empresa <small>(${g.empTodo} de ${g.empTodoN} cumplen todo)</small></span></div>
    <div class="card"><div class="balrow"><b>vs. semana pasada</b>${fmtDelta(dSemanaTrab)}</div><span>${semana ? "comparado con el " + semana.fecha : "aún no hay una foto de hace ~7 días"}</span></div>
    <div class="card"><div class="balrow"><b>vs. mes pasado</b>${fmtDelta(dMesTrab)}</div><span>${mes ? "comparado con el " + mes.fecha : "aún no hay una foto de hace ~30 días"}</span></div>`;
}

async function pintarTodo() {
  if (!H.agregados) return;
  await ensureChartJs();
  const handlers = { onClick: (id) => irAEmpresa("dt", id) };
  const cfgs = allConfigs(H.agregados, H.DT, handlers);
  pintarMini("chRankingEmpresa", cfgs.rankingEmpresa);
  pintarMini("chVolumenTrabajadores", cfgs.volumenTrabajadores);
  pintarMini("chComposicionDotacion", cfgs.composicionDotacion);
  pintarMini("chDotacionTop15", cfgs.dotacionTop15);
  pintarMini("chBrechaGlobal", cfgs.brechaGlobal);
  pintarMini("chSemaforoGlobal", cfgs.semaforoGlobal);
  pintarMini("chCumplimientoTipo", cfgs.cumplimientoTipo);
  pintarBalance();
}

async function pintarMinis() {
  if (!H.agregados) return;
  await ensureChartJs();
  const cfgDE = cfgRankingEmpresa(H.agregados, { onClick: (id) => irAEmpresa("de", id) });
  const cfgDT = cfgRankingTrabajadores(H.agregados, { onClick: (id) => irAEmpresa("dt", id) });
  pintarMini("chDERanking", cfgDE);
  pintarMini("chDTRanking", cfgDT);
}

H.onUpdate(() => {
  pintarMinis();
  if (!$("vI")?.hidden) pintarTodo();
});
document.addEventListener("tab:indicadores", pintarTodo);
document.addEventListener("tab:doc-shown", () => {
  // el canvas estaba oculto (0x0) cuando se dibujó por primera vez: fuerza a Chart.js a
  // volver a medir el contenedor ahora que la pestaña está visible.
  instances.chDTRanking?.resize();
  instances.chDERanking?.resize();
});
