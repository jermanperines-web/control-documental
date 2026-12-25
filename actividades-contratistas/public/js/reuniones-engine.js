// Reglas del programa de reuniones de seguimiento documental. SIN Firestore ni DOM (igual
// que reporte-engine.js) para poder probarlas con Node y datos reales antes de publicar.
//
// Una reunión: { _id, contratista_id, ciclo, fecha "YYYY-MM-DD", horario, modalidad, tema,
//   responsable, asistentes, estado, obs,
//   reagendos: [{ de, a }]            cada cambio de fecha, del más antiguo al más nuevo
//   compromisos: [{ id, texto, fecha }] id = tarea en gv_matriz (Prioridades) }
import { DOCS_TRAB, DOCS_EMP, statusTally } from "./reporte-engine.js";

// Mismos estados y colores que el Excel del programa.
export const ESTADOS = [
  ["programada", "Programada", "var(--red)"],
  ["realizada", "Realizada", "var(--g)"],
  ["cancelada", "Cancelada", "var(--v6)"],
  ["reagendada", "Reagendada", "var(--v4)"],
];
export const ESTADO_N = Object.fromEntries(ESTADOS.map(([k, n]) => [k, n]));
export const ESTADO_COLOR = Object.fromEntries(ESTADOS.map(([k, , c]) => [k, c]));
export const POR_CONFIRMAR = "Por confirmar";
export const TEMA = "Seguimiento de documentación SST (vencidos, pendientes, por validar) - Tazki";

// Feriados de Chile en día hábil. Hay que agregar los de cada año nuevo.
export const FERIADOS = {
  "2026-12-08": "Inmaculada Concepción", "2026-12-25": "Navidad",
  "2027-01-01": "Año Nuevo", "2027-03-26": "Viernes Santo", "2027-05-21": "Glorias Navales",
  "2027-06-21": "Pueblos Indígenas", "2027-06-28": "San Pedro y San Pablo", "2027-07-16": "Virgen del Carmen",
  "2027-09-17": "Fiestas Patrias", "2027-10-11": "Encuentro de Dos Mundos", "2027-11-01": "Todos los Santos",
  "2027-12-08": "Inmaculada Concepción",
};
export const diaSemana = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d).getDay(); };
export const esFinDeSemana = (s) => [0, 6].includes(diaSemana(s));

export const porHacer = (r) => r.estado === "programada" || r.estado === "reagendada";
// Ya pasó su fecha y nadie anotó si se hizo, se canceló o se movió.
export const sinRegistrar = (r, hoy) => porHacer(r) && r.fecha < hoy;
export const porFecha = (a, b) => a.fecha.localeCompare(b.fecha) || (a.horario || "").localeCompare(b.horario || "") || (a._id || "").localeCompare(b._id || "");

// Aplica un cambio del formulario: si cambió la fecha queda el registro de la anterior, y una
// reunión todavía programada pasa a "reagendada". Devuelve { data } o { error }.
export function aplicarCambio(prev, next, hoy) {
  if (!next.fecha) return { error: "Falta la fecha." };
  const movida = prev && prev.fecha !== next.fecha;
  if ((!prev || movida) && esFinDeSemana(next.fecha)) return { error: "Esa fecha cae en fin de semana. Elige un día de lunes a viernes." };
  const data = { ...next, reagendos: prev?.reagendos || [] };
  if (movida) {
    data.reagendos = [...data.reagendos, { de: prev.fecha, a: next.fecha }];
    if (data.estado === "programada") data.estado = "reagendada";
  } else if (data.estado === "reagendada" && !data.reagendos.length && prev?.estado !== "reagendada") {
    return { error: "Para reagendar, elige la nueva fecha." };
  }
  if (data.estado === "realizada" && data.fecha > hoy) return { error: "Esa fecha aún no llega: no se puede marcar como realizada." };
  return { data };
}

// ---------- estado documental de una empresa (la empresa y sus trabajadores) ----------
// Mismos estados que Tazki, con los datos ya importados en Documentos.
export function documentosDe(id, trabajadores, docEmp) {
  const t = statusTally(docEmp?.[id]?.docs, DOCS_EMP.map((d) => d[0]));
  let hay = !!docEmp?.[id];
  trabajadores.forEach((w) => {
    hay = true;
    const x = statusTally(w.docs, DOCS_TRAB.map((d) => d[0]));
    Object.keys(t).forEach((k) => (t[k] += x[k]));
  });
  return hay ? t : null; // null = sin datos importados
}
export function hallazgosAbiertos(h) {
  const cant = Number(h.cantidad) || 0;
  return Math.max(0, cant - (h.cierres || []).reduce((s, c) => s + (Number(c.cantidad) || 0), 0));
}

// ---------- seguimiento por empresa ----------
// Alertas del Excel, en el mismo orden de importancia.
export function alerta({ docs, canceladas, reagendadas }) {
  if (docs?.venc) return ["Documentos vencidos", "red", 3];
  if (canceladas >= 2) return ["Revisar cancelaciones", "amb", 2];
  if (reagendadas >= 2) return ["Reagenda seguido", "amb", 1];
  return ["Sin alerta", "g", 0];
}
export function seguimiento({ contratistas, reuniones, docTrab, docEmp, hallazgos, tareas, hoy }) {
  const grupo = (list) => list.reduce((m, x) => { (m[x.contratista_id] ||= []).push(x); return m; }, {});
  const R = grupo(reuniones), W = grupo(Object.values(docTrab || {})), H = grupo(Object.values(hallazgos || {}));
  return contratistas.map((c) => {
    const rs = (R[c._id] || []).sort(porFecha), n = (e) => rs.filter((r) => r.estado === e).length;
    const realizadas = n("realizada"), canceladas = n("cancelada");
    const reagendadas = rs.filter((r) => r.estado === "reagendada" || r.reagendos?.length).length;
    const docs = documentosDe(c._id, W[c._id] || [], docEmp);
    const cerradas = realizadas + canceladas;
    const comp = rs.flatMap((r) => r.compromisos || []);
    return {
      c, total: rs.length, realizadas, canceladas, reagendadas, docs,
      sinReg: rs.filter((r) => sinRegistrar(r, hoy)).length,
      asistencia: cerradas ? Math.round((realizadas / cerradas) * 100) : null,
      ultima: rs.filter((r) => r.estado === "realizada").pop()?.fecha || "",
      proxima: rs.find((r) => porHacer(r) && r.fecha >= hoy)?.fecha || "",
      hall: (H[c._id] || []).reduce((s, h) => s + hallazgosAbiertos(h), 0),
      // Solo se cuentan los compromisos cuya tarea existe todavía en Prioridades.
      comp: comp.filter((x) => tareas?.[x.id] && tareas[x.id].estado !== "completada").length,
      alerta: alerta({ docs, canceladas, reagendadas }),
    };
  }).sort((a, b) => b.alerta[2] - a.alerta[2] || (b.docs?.venc || 0) - (a.docs?.venc || 0) || a.c.nombre.localeCompare(b.c.nombre, "es"));
}

// ---------- ranking de actividad ----------
// Actividad = reuniones con resultado anotado (realizada, reagendada o cancelada), cada una
// contada una vez por su estado actual. Las programadas no cuentan: todas las empresas tienen
// casi las mismas. Solo devuelve empresas con actividad, de más a menos.
export function rankingActividad(contratistas, reuniones) {
  const m = {};
  reuniones.forEach((r) => {
    if (r.estado === "programada") return;
    const x = (m[r.contratista_id] ||= { realizada: 0, reagendada: 0, cancelada: 0, n: 0 });
    x[r.estado]++; x.n++;
  });
  return contratistas.filter((c) => m[c._id]).map((c) => ({ c, ...m[c._id] }))
    .sort((a, b) => b.n - a.n || b.realizada - a.realizada || a.c.nombre.localeCompare(b.c.nombre, "es"));
}

// ---------- resumen mensual ----------
export function resumenMensual(reuniones) {
  const m = {};
  reuniones.forEach((r) => {
    const x = (m[r.fecha.slice(0, 7)] ||= { programada: 0, realizada: 0, cancelada: 0, reagendada: 0, total: 0 });
    x[r.estado]++; x.total++;
  });
  return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0])).map(([mes, x]) => ({ mes, ...x }));
}

// ---------- carga del Excel del programa ----------
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
export const rutKey = (s) => String(s ?? "").replace(/[.\s]/g, "").toUpperCase();
const pad = (n) => String(n).padStart(2, "0");
// Fecha de una celda: número de serie de Excel, Date, "YYYY-MM-DD" o "DD-MM-YYYY".
export function fechaCelda(v) {
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10);
  if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  const s = String(v ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : "";
}
// filas = hoja "Programa Reuniones" como matriz. Empareja por RUT y, si no, por nombre.
// Devuelve { reuniones, sinEmpresa: [nombres], filasMalas: n }.
export function leerPrograma(filas, contratistas) {
  const h = filas.findIndex((f) => f?.some((c) => norm(c).startsWith("empresa")) && f.some((c) => norm(c).startsWith("fecha")));
  if (h < 0) throw new Error('no encontré la tabla del programa (columnas "Empresa Contratista" y "Fecha programada").');
  const col = (...p) => filas[h].findIndex((c) => p.some((x) => norm(c).startsWith(x)));
  const i = {
    ciclo: col("ciclo"), empresa: col("empresa"), rut: col("rut"), fecha: col("fecha"), horario: col("horario"), modalidad: col("lugar"),
    tema: col("tema"), responsable: col("responsable"), asistentes: col("asistentes"), estado: col("estado"), obs: col("observaciones"),
  };
  const porRut = {}, porNombre = {};
  contratistas.forEach((c) => { if (c.rut) porRut[rutKey(c.rut)] = c; porNombre[norm(c.nombre)] = c; });
  const reuniones = [], sinEmpresa = new Set(), usados = {};
  let filasMalas = 0;
  filas.slice(h + 1).forEach((f) => {
    const txt = (k) => (i[k] < 0 ? "" : String(f?.[i[k]] ?? "").trim());
    if (!txt("empresa")) return;
    const fecha = fechaCelda(f[i.fecha]), estado = norm(txt("estado")) || "programada";
    if (!fecha || !ESTADO_N[estado]) { filasMalas++; return; }
    const c = porRut[rutKey(txt("rut"))] || porNombre[norm(txt("empresa"))];
    if (!c) { sinEmpresa.add(txt("empresa")); return; }
    // Id fijo por empresa y ciclo: volver a cargar el Excel no duplica reuniones.
    const ciclo = parseInt(txt("ciclo"), 10) || 0;
    const base = ciclo ? `c${pad(ciclo)}` : `f${fecha.replace(/-/g, "")}`;
    const n = (usados[`${c._id}|${base}`] = (usados[`${c._id}|${base}`] || 0) + 1);
    const conf = (s) => (!s || norm(s).startsWith("por confirmar") ? POR_CONFIRMAR : s);
    reuniones.push({
      _id: n > 1 ? `${base}_${n}` : base, contratista_id: c._id, ciclo, fecha, estado,
      horario: conf(txt("horario")), modalidad: conf(txt("modalidad")), tema: txt("tema") || TEMA,
      responsable: txt("responsable"), asistentes: txt("asistentes"), obs: txt("obs"), reagendos: [], compromisos: [],
    });
  });
  return { reuniones, sinEmpresa: [...sinEmpresa], filasMalas };
}
// Reuniones para una empresa que se suma al programa: una por ciclo desde hoy, en el día con
// menos reuniones de ese ciclo (a igualdad, el último), para no recargar un mismo día.
// programa = reuniones que ya existen; las fechas de un ciclo son las originales, sin reagendas.
export function programarEmpresa(id, programa, hoy) {
  const carga = {}, ciclos = {};
  programa.forEach((r) => {
    if (r.estado !== "cancelada") carga[r.fecha] = (carga[r.fecha] || 0) + 1;
    const f = r.reagendos?.[0]?.de || r.fecha;
    if (r.ciclo && f >= hoy) ((ciclos[r.ciclo] ||= { r, dias: new Set() }).dias.add(f));
  });
  return Object.entries(ciclos).map(([ciclo, { r, dias }]) => {
    const fecha = [...dias].sort((a, b) => (carga[a] || 0) - (carga[b] || 0) || b.localeCompare(a))[0];
    return {
      _id: `c${pad(ciclo)}`, contratista_id: id, ciclo: Number(ciclo), fecha, estado: "programada",
      horario: POR_CONFIRMAR, modalidad: POR_CONFIRMAR, tema: r.tema, responsable: r.responsable, asistentes: "", obs: "", reagendos: [], compromisos: [],
    };
  }).sort(porFecha);
}
