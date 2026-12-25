// Construye las configuraciones Chart.js de los 7 gráficos del informe de acreditación,
// a partir de los agregados que calcula reporte-engine.js (computeAgregados /
// cumplimientoPorTipoDocumento). Los armadores de configuración (cfgXxx) son funciones
// puras — no requieren Chart.js ni el DOM — para poder probarlas con Node y datos reales.
// Solo ensureChartJs()/mount() tocan Chart.js de verdad, y se usan igual desde la pestaña
// "Indicadores", desde Doc. Empresa/Doc. Trabajadores y desde el informe PDF (ahí, a un
// canvas oculto que luego se convierte en imagen).
import { cumplimientoPorTipoDocumento } from "./reporte-engine.js";

let ChartCtor = null;
export async function ensureChartJs() {
  if (ChartCtor) return ChartCtor;
  const mod = await import("https://cdn.jsdelivr.net/npm/chart.js@4.4.9/+esm");
  const { Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend, Title } = mod;
  Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend, Title);
  ChartCtor = Chart;
  return Chart;
}
export function mount(canvas, config) {
  if (!ChartCtor) throw new Error("Llama ensureChartJs() antes de mount().");
  const existing = ChartCtor.getChart(canvas);
  if (existing) existing.destroy();
  // Texto con el color y la letra de la página (también en modo oscuro). Solo en pantalla:
  // el informe PDF usa renderToImage() y mantiene su propio aspecto.
  const color = getComputedStyle(document.body).color;
  const o = (config.options = { font: { family: "Nunito, system-ui, sans-serif" }, ...config.options });
  o.scales = { x: {}, y: {}, ...o.scales };
  Object.values(o.scales).forEach((x) => { x.ticks = { color, ...x.ticks }; if (x.title) x.title = { color, ...x.title }; });
  const pl = o.plugins || {};
  if (pl.title) pl.title = { color, ...pl.title };
  o.plugins = { ...pl, legend: { ...pl.legend, labels: { color, ...pl.legend?.labels } } };
  return new ChartCtor(canvas, config);
}

// Dibuja un gráfico en un <canvas> fuera del DOM y lo devuelve como PNG (para incrustar en
// el informe PDF). width/height son píxeles reales del canvas (no responsive, sin animación),
// para que el resultado no dependa de ningún layout visible en la página.
export async function renderToImage(config, { width = 900, height = 450 } = {}) {
  await ensureChartJs();
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const cfg = JSON.parse(JSON.stringify(config, (k, v) => (typeof v === "function" ? undefined : v)));
  cfg.options = { ...cfg.options, responsive: false, animation: false, devicePixelRatio: 1 };
  const chart = new ChartCtor(canvas, cfg);
  const src = chart.toBase64Image("image/png", 1);
  chart.destroy();
  return { src, width, height };
}

const COLOR = { blue: "#2457c5", amb: "#9a6400", naranja: "#d35400", red: "#c62828", gray: "#9aa39e", green: "#00a862" };
function colorBanda(pct) {
  if (pct == null) return COLOR.gray;
  if (pct >= 100) return COLOR.green;
  if (pct >= 70) return COLOR.blue;
  if (pct >= 40) return COLOR.amb;
  return COLOR.red;
}
function titulo(text) { return { display: true, text, font: { size: 13 } }; }

export function cfgRankingEmpresa(agregados, { onClick } = {}) {
  const rows = Object.entries(agregados.empresas)
    .map(([id, e]) => ({ id, nombre: e.nombre, pct: e.empPct }))
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  return {
    type: "bar",
    data: { labels: rows.map((r) => r.nombre), datasets: [{ data: rows.map((r) => r.pct ?? 0), backgroundColor: rows.map((r) => colorBanda(r.pct)) }] },
    options: {
      indexAxis: "y",
      scales: { x: { min: 0, max: 100, title: { display: true, text: "% cumplimiento doc. empresa" } } },
      plugins: { title: titulo("Cumplimiento documental por empresa"), legend: { display: false } },
      onClick: onClick ? (evt, els) => { if (els.length) onClick(rows[els[0].index].id); } : undefined,
    },
    meta: { rows },
  };
}
export function cfgRankingTrabajadores(agregados, { onClick } = {}) {
  const rows = Object.entries(agregados.empresas)
    .map(([id, e]) => ({ id, nombre: e.nombre, pct: e.trabPct }))
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  return {
    type: "bar",
    data: { labels: rows.map((r) => r.nombre), datasets: [{ data: rows.map((r) => r.pct ?? 0), backgroundColor: rows.map((r) => colorBanda(r.pct)) }] },
    options: {
      indexAxis: "y",
      scales: { x: { min: 0, max: 100, title: { display: true, text: "% cumplimiento doc. trabajadores" } } },
      plugins: { title: titulo("Cumplimiento documental por trabajador, agregado por empresa"), legend: { display: false } },
      onClick: onClick ? (evt, els) => { if (els.length) onClick(rows[els[0].index].id); } : undefined,
    },
    meta: { rows },
  };
}
export function cfgVolumenTrabajadores(agregados, { onClick } = {}) {
  const rows = Object.entries(agregados.empresas)
    .map(([id, e]) => ({ id, nombre: e.nombre, vig: e.trabVig, falt: Math.max(0, e.trabApl - e.trabVig) }))
    .filter((r) => r.vig + r.falt > 0)
    .sort((a, b) => (b.vig + b.falt) - (a.vig + a.falt));
  return {
    type: "bar",
    data: {
      labels: rows.map((r) => r.nombre),
      datasets: [
        { label: "Al día o vencidos", data: rows.map((r) => r.vig), backgroundColor: COLOR.blue },
        { label: "Faltantes", data: rows.map((r) => r.falt), backgroundColor: COLOR.amb },
      ],
    },
    options: {
      indexAxis: "y",
      scales: { x: { stacked: true, title: { display: true, text: "N° de documentos" } }, y: { stacked: true } },
      plugins: { title: titulo("Documentos cumplidos y faltantes por empresa (trabajadores)"), legend: { display: true } },
      onClick: onClick ? (evt, els) => { if (els.length) onClick(rows[els[0].index].id); } : undefined,
    },
    meta: { rows },
  };
}
export function cfgComposicionDotacion(agregados, { onClick } = {}) {
  const rows = Object.entries(agregados.empresas)
    .map(([id, e]) => ({ id, nombre: e.nombre, n: e.trabN, c100: e.trab100, cParcial: e.trabParcial, c0: e.trab0 }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);
  return {
    type: "bar",
    data: {
      labels: rows.map((r) => r.nombre),
      datasets: [
        { label: "100% acreditados", data: rows.map((r) => r.c100), backgroundColor: COLOR.green },
        { label: "Acreditación parcial", data: rows.map((r) => r.cParcial), backgroundColor: COLOR.amb },
        { label: "Sin documentos", data: rows.map((r) => r.c0), backgroundColor: COLOR.red },
      ],
    },
    options: {
      indexAxis: "y",
      scales: { x: { stacked: true, title: { display: true, text: "N° trabajadores" } }, y: { stacked: true } },
      plugins: { title: titulo("Composición de la dotación por estado de acreditación"), legend: { display: true } },
      onClick: onClick ? (evt, els) => { if (els.length) onClick(rows[els[0].index].id); } : undefined,
    },
    meta: { rows },
  };
}
export function cfgDotacionTop15(agregados) {
  const rows = Object.entries(agregados.empresas)
    .map(([id, e]) => ({ id, nombre: e.nombre, n: e.trabN }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 15);
  return {
    type: "bar",
    data: { labels: rows.map((r) => r.nombre), datasets: [{ data: rows.map((r) => r.n), backgroundColor: COLOR.blue }] },
    options: { plugins: { title: titulo("Dotación por empresa contratista (15 mayores)"), legend: { display: false } }, scales: { y: { title: { display: true, text: "N° trabajadores" } } } },
    meta: { rows },
  };
}
export function cfgBrechaGlobal(agregados) {
  const { trabVig, trabApl } = agregados.global;
  const falt = Math.max(0, trabApl - trabVig);
  // Mismo % que el indicador "Cumplimiento trabajadores" (promedio por trabajador, como Tazki).
  const pct = agregados.global.trabPct ?? 0;
  return {
    type: "bar",
    data: { labels: [""], datasets: [{ label: "Al día o vencidos", data: [trabVig], backgroundColor: COLOR.blue }, { label: "Faltantes", data: [falt], backgroundColor: COLOR.amb }] },
    options: {
      indexAxis: "y",
      scales: { x: { stacked: true, title: { display: true, text: "N° de documentos" } }, y: { stacked: true } },
      plugins: { title: titulo(`Brecha documental global — ${pct}% de cumplimiento`), legend: { display: true } },
    },
    meta: { vig: trabVig, apl: trabApl, pct },
  };
}
export function cfgSemaforoGlobal(agregados) {
  const b = agregados.bandas.trabajadores;
  const labels = ["100% acreditado", "Aceptable (70-99%)", "Parcial (40-69%)", "Crítico (0,1-39%)", "Sin documentos", "Sin datos"];
  const keys = ["acreditado", "aceptable", "parcial", "critico", "sin_doc", "sin_datos"];
  const colors = [COLOR.green, COLOR.blue, COLOR.amb, COLOR.naranja, COLOR.red, COLOR.gray];
  const data = keys.map((k) => b[k] || 0);
  return {
    type: "bar",
    data: { labels, datasets: [{ data, backgroundColor: colors }] },
    options: { plugins: { title: titulo(`Semáforo de acreditación — ${agregados.global.nTrabajadores} trabajadores`), legend: { display: false } }, scales: { y: { title: { display: true, text: "N° trabajadores" } } } },
  };
}
export function cfgCumplimientoTipo(docTrab) {
  const rows = cumplimientoPorTipoDocumento(docTrab);
  return {
    type: "bar",
    data: { labels: rows.map((r) => r.label), datasets: [{ data: rows.map((r) => r.pct ?? 0), backgroundColor: rows.map((r) => colorBanda(r.pct)) }] },
    options: { indexAxis: "y", scales: { x: { min: 0, max: 100, title: { display: true, text: "% al día o vencido sobre casos aplicables" } } }, plugins: { title: titulo("Cumplimiento por tipo de documento (todas las contratistas)"), legend: { display: false } } },
    meta: { rows },
  };
}
export function allConfigs(agregados, docTrab, handlers = {}) {
  return {
    rankingEmpresa: cfgRankingEmpresa(agregados, handlers),
    volumenTrabajadores: cfgVolumenTrabajadores(agregados, handlers),
    composicionDotacion: cfgComposicionDotacion(agregados, handlers),
    dotacionTop15: cfgDotacionTop15(agregados),
    brechaGlobal: cfgBrechaGlobal(agregados),
    semaforoGlobal: cfgSemaforoGlobal(agregados),
    cumplimientoTipo: cfgCumplimientoTipo(docTrab),
  };
}
