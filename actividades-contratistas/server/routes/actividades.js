const express = require("express");
const db = require("../db");
const { TIPO_KEYS, ESTADOS } = require("../constants");
const { todayStr } = require("../dateUtils");

const router = express.Router();

function clean(body, { partial } = {}) {
  const out = {};
  if (!partial || body.tipo !== undefined) {
    if (!TIPO_KEYS.includes(body.tipo)) throw httpError(400, "Tipo de actividad no válido.");
    out.tipo = body.tipo;
  }
  if (!partial || body.contratista_id !== undefined) {
    const cid = Number(body.contratista_id);
    if (!cid) throw httpError(400, "Falta el contratista.");
    out.contratista_id = cid;
  }
  if (!partial || body.descripcion !== undefined) {
    const d = String(body.descripcion || "").trim().slice(0, 300);
    if (!d) throw httpError(400, "Falta la descripción.");
    out.descripcion = d;
  }
  if (!partial || body.fecha !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.fecha || ""))) throw httpError(400, "Fecha no válida.");
    out.fecha = body.fecha;
  }
  if (!partial || body.estado !== undefined) {
    if (!ESTADOS.includes(body.estado)) throw httpError(400, "Estado no válido.");
    out.estado = body.estado;
  }
  if (body.detalle !== undefined) out.detalle = String(body.detalle || "").trim().slice(0, 160);
  if (body.notas !== undefined) out.notas = String(body.notas || "").trim().slice(0, 2000);
  return out;
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function withErr(handler) {
  return (req, res) => {
    try {
      handler(req, res);
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message || "Error interno." });
    }
  };
}

function finFor(estado, fechaFinActual, fecha) {
  if (estado !== "Completada") return null;
  return fechaFinActual || todayStr() || fecha;
}

router.get(
  "/",
  withErr((req, res) => {
    const { tipo, estado, contratista_id, q, bucket } = req.query;
    let sql = "SELECT * FROM actividades WHERE 1=1";
    const params = {};
    if (tipo) { sql += " AND tipo = @tipo"; params.tipo = tipo; }
    if (contratista_id) { sql += " AND contratista_id = @cid"; params.cid = Number(contratista_id); }
    if (estado === "abiertas") sql += " AND estado <> 'Completada'";
    else if (estado === "vencidas") sql += " AND estado <> 'Completada' AND fecha < date('now','localtime')";
    else if (estado) { sql += " AND estado = @estado"; params.estado = estado; }
    if (q) {
      sql += " AND (descripcion LIKE @q OR notas LIKE @q OR detalle LIKE @q)";
      params.q = `%${q}%`;
    }
    sql += " ORDER BY (estado = 'Completada') ASC, fecha ASC";
    const hoy = todayStr();
    const rows = db.prepare(sql).all(params).map((a) => ({
      ...a,
      vencida: a.estado !== "Completada" && !!a.fecha && a.fecha < hoy,
    }));
    res.json({ actividades: rows });
  })
);

router.post(
  "/",
  withErr((req, res) => {
    const c = clean(req.body || {});
    const fin = finFor(c.estado, null, c.fecha);
    const info = db
      .prepare(
        `INSERT INTO actividades (tipo, contratista_id, descripcion, fecha, estado, detalle, notas, fecha_fin, creado_por)
         VALUES (@tipo, @contratista_id, @descripcion, @fecha, @estado, @detalle, @notas, @fecha_fin, @creado_por)`
      )
      .run({ ...c, detalle: c.detalle || "", notas: c.notas || "", fecha_fin: fin, creado_por: req.user.id });
    const row = db.prepare("SELECT * FROM actividades WHERE id = ?").get(info.lastInsertRowid);
    res.status(201).json({ actividad: row });
  })
);

router.put(
  "/:id",
  withErr((req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare("SELECT * FROM actividades WHERE id = ?").get(id);
    if (!existing) throw httpError(404, "No existe esa actividad.");
    const c = clean(req.body || {}, { partial: true });
    const merged = { ...existing, ...c };
    merged.fecha_fin = finFor(merged.estado, existing.fecha_fin, merged.fecha);
    db.prepare(
      `UPDATE actividades SET tipo=@tipo, contratista_id=@contratista_id, descripcion=@descripcion,
       fecha=@fecha, estado=@estado, detalle=@detalle, notas=@notas, fecha_fin=@fecha_fin,
       actualizado_en=datetime('now') WHERE id=@id`
    ).run({ ...merged, id });
    const row = db.prepare("SELECT * FROM actividades WHERE id = ?").get(id);
    res.json({ actividad: row });
  })
);

router.delete(
  "/:id",
  withErr((req, res) => {
    const info = db.prepare("DELETE FROM actividades WHERE id = ?").run(Number(req.params.id));
    if (!info.changes) throw httpError(404, "No existe esa actividad.");
    res.json({ ok: true });
  })
);

module.exports = router;
