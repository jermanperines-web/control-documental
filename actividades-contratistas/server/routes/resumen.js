const express = require("express");
const db = require("../db");
const { TIPO_KEYS } = require("../constants");
const { todayStr, addDays } = require("../dateUtils");

const router = express.Router();

router.get("/", (req, res) => {
  const t = todayStr();
  const w = addDays(t, 7);
  const mesInicio = t.slice(0, 7) + "-01";

  const vencidas = db
    .prepare("SELECT COUNT(*) AS n FROM actividades WHERE estado <> 'Completada' AND fecha < ?")
    .get(t).n;
  const abiertas = db
    .prepare("SELECT COUNT(*) AS n FROM actividades WHERE estado <> 'Completada'")
    .get().n;
  const enSemana = db
    .prepare("SELECT COUNT(*) AS n FROM actividades WHERE estado <> 'Completada' AND fecha BETWEEN ? AND ?")
    .get(t, w).n;
  const completadasMes = db
    .prepare("SELECT COUNT(*) AS n FROM actividades WHERE estado = 'Completada' AND COALESCE(fecha_fin, fecha) >= ?")
    .get(mesInicio).n;

  const porTipo = TIPO_KEYS.map((k) => {
    const total = db.prepare("SELECT COUNT(*) AS n FROM actividades WHERE tipo = ?").get(k).n;
    const completadas = db
      .prepare("SELECT COUNT(*) AS n FROM actividades WHERE tipo = ? AND estado = 'Completada'")
      .get(k).n;
    return { tipo: k, total, completadas };
  });

  const proximas = db
    .prepare(
      `SELECT a.*, c.nombre AS contratista_nombre FROM actividades a
       JOIN contratistas c ON c.id = a.contratista_id
       WHERE a.estado <> 'Completada' ORDER BY a.fecha ASC LIMIT 6`
    )
    .all();

  res.json({ vencidas, abiertas, enSemana, completadasMes, porTipo, proximas });
});

module.exports = router;
