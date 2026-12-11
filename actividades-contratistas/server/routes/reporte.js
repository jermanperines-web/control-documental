const express = require("express");
const db = require("../db");
const { TIPOS, tipoNombre, tipoDet } = require("../constants");
const { todayStr, addDays, mondayOf, fmt } = require("../dateUtils");

const router = express.Router();

const UNIDAD = { rev: ["documento revisado", "documentos revisados"], cap: ["asistente", "asistentes"] };

function buildReport(weekStartParam) {
  const base = weekStartParam && /^\d{4}-\d{2}-\d{2}$/.test(weekStartParam) ? weekStartParam : todayStr();
  const ini = mondayOf(base);
  const fin = addDays(ini, 6);
  const viernes = addDays(ini, 4);
  const nIni = addDays(ini, 7);
  const nFin = addDays(ini, 13);

  const all = db
    .prepare(
      `SELECT a.*, c.nombre AS contratista_nombre FROM actividades a
       JOIN contratistas c ON c.id = a.contratista_id`
    )
    .all();

  const inRange = (s, a, b) => !!s && s >= a && s <= b;
  const done = all.filter((a) => a.estado === "Completada" && inRange(a.fecha_fin || a.fecha, ini, fin));
  const prog = all.filter(
    (a) =>
      a.estado !== "Completada" &&
      a.fecha &&
      a.fecha <= fin &&
      (a.estado !== "Pendiente" || inRange(a.fecha, ini, fin) || a.fecha < ini)
  );
  const plan = all.filter((a) => a.estado !== "Completada" && a.fecha >= nIni && a.fecha <= nFin);

  const sortByFecha = (list) => [...list].sort((a, b) => (a.fecha_fin || a.fecha).localeCompare(b.fecha_fin || b.fecha));

  const resumen = TIPOS.map((t) => {
    const x = done.filter((a) => a.tipo === t.k);
    const unidad = UNIDAD[t.k];
    const total = x.reduce((s, a) => s + (parseInt(a.detalle, 10) || 0), 0);
    return { tipo: t.k, nombre: t.n, cantidad: x.length, unidad: unidad && total ? { total, etiqueta: total === 1 ? unidad[0] : unidad[1] } : null };
  });

  return {
    semana: { inicio: ini, fin, viernes, proximaInicio: nIni, proximaFin: nFin },
    resumen,
    realizado: sortByFecha(done),
    enCurso: sortByFecha(prog),
    planificado: sortByFecha(plan),
  };
}

function textoPlano(r) {
  const linea = (a) =>
    `  - ${a.contratista_nombre}: ${a.descripcion}` +
    (a.detalle ? ` (${tipoDet(a.tipo)}: ${a.detalle})` : "") +
    (a.estado !== "Completada" ? ` [${a.estado}]` : "") +
    (a.notas ? `. ${a.notas}` : "");
  const bloque = (lista) => {
    const porTipo = TIPOS
      .map((t) => {
        const xs = lista.filter((a) => a.tipo === t.k);
        if (!xs.length) return "";
        return `${t.n} (${xs.length})\n${xs.map(linea).join("\n")}`;
      })
      .filter(Boolean)
      .join("\n");
    return porTipo || "  Sin registros.";
  };
  const rango = `${fmt(r.semana.inicio)} al ${fmt(r.semana.fin)}`;
  const resumenTxt = r.resumen
    .map((x) => `- ${x.nombre}: ${x.cantidad}${x.unidad ? ` (${x.unidad.total} ${x.unidad.etiqueta})` : ""}`)
    .join("\n");
  return [
    "REPORTE DE GESTIÓN SEMANAL",
    `Semana del ${rango}`,
    "",
    "RESUMEN",
    resumenTxt,
    "",
    "REALIZADO EN LA SEMANA",
    bloque(r.realizado),
    "",
    "EN CURSO / PENDIENTE",
    bloque(r.enCurso),
    "",
    "PLANIFICADO PRÓXIMA SEMANA",
    bloque(r.planificado),
    "",
  ].join("\n");
}

router.get("/", (req, res) => {
  const r = buildReport(req.query.semana);
  res.json({ ...r, texto: textoPlano(r) });
});

module.exports = router;
