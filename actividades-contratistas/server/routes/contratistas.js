const express = require("express");
const db = require("../db");
const { ACREDITACIONES } = require("../constants");

const router = express.Router();

function clean(body) {
  return {
    nombre: String(body.nombre || "").trim().slice(0, 160),
    rut: String(body.rut || "").trim().slice(0, 20),
    mandante: String(body.mandante || "").trim().slice(0, 120),
    contacto: String(body.contacto || "").trim().slice(0, 120),
    correo: String(body.correo || "").trim().slice(0, 160),
    acreditacion: ACREDITACIONES.includes(body.acreditacion)
      ? body.acreditacion
      : "En proceso",
  };
}

router.get("/", (req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM actividades a WHERE a.contratista_id = c.id AND a.estado <> 'Completada') AS abiertas,
        (SELECT COUNT(*) FROM actividades a WHERE a.contratista_id = c.id AND a.estado <> 'Completada' AND a.fecha < date('now','localtime')) AS vencidas
       FROM contratistas c ORDER BY c.nombre COLLATE NOCASE`
    )
    .all();
  res.json({ contratistas: rows });
});

router.post("/", (req, res) => {
  const c = clean(req.body || {});
  if (!c.nombre) return res.status(400).json({ error: "Falta la razón social." });
  const info = db
    .prepare(
      `INSERT INTO contratistas (nombre, rut, mandante, contacto, correo, acreditacion)
       VALUES (@nombre, @rut, @mandante, @contacto, @correo, @acreditacion)`
    )
    .run(c);
  const row = db.prepare("SELECT * FROM contratistas WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({ contratista: row });
});

router.put("/:id", (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM contratistas WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "No existe ese contratista." });
  const c = clean(req.body || {});
  if (!c.nombre) return res.status(400).json({ error: "Falta la razón social." });
  db.prepare(
    `UPDATE contratistas SET nombre=@nombre, rut=@rut, mandante=@mandante, contacto=@contacto,
     correo=@correo, acreditacion=@acreditacion, actualizado_en=datetime('now') WHERE id=@id`
  ).run({ ...c, id });
  const row = db.prepare("SELECT * FROM contratistas WHERE id = ?").get(id);
  res.json({ contratista: row });
});

router.delete("/:id", (req, res) => {
  const id = Number(req.params.id);
  const n = db.prepare("SELECT COUNT(*) AS n FROM actividades WHERE contratista_id = ?").get(id).n;
  if (n > 0) {
    return res.status(409).json({
      error: `No se puede borrar: tiene ${n} actividad${n > 1 ? "es" : ""} registrada${n > 1 ? "s" : ""}.`,
    });
  }
  const info = db.prepare("DELETE FROM contratistas WHERE id = ?").run(id);
  if (!info.changes) return res.status(404).json({ error: "No existe ese contratista." });
  res.json({ ok: true });
});

module.exports = router;
