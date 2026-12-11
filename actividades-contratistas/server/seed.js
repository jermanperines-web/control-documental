// Datos de ejemplo opcionales. Ejecutar con: npm run seed
const db = require("./db");

const n = db.prepare("SELECT COUNT(*) AS n FROM contratistas").get().n;
if (n > 0) {
  console.log("Ya hay contratistas cargados, no se agregan datos de ejemplo.");
  process.exit(0);
}

const insertC = db.prepare(
  `INSERT INTO contratistas (nombre, rut, mandante, contacto, correo, acreditacion) VALUES (?, ?, ?, ?, ?, ?)`
);
const c1 = insertC.run("Constructora Andes SpA (ejemplo)", "76.111.222-3", "Minera Norte", "Paula Rojas", "prevencion@ejemplo.cl", "Con observaciones").lastInsertRowid;
const c2 = insertC.run("Transportes del Sur Ltda. (ejemplo)", "77.333.444-5", "Forestal Biobío", "Diego Muñoz", "dmunoz@ejemplo.cl", "En proceso").lastInsertRowid;
const c3 = insertC.run("Servicios Eléctricos Ríos (ejemplo)", "76.555.666-7", "Minera Norte", "Camila Soto", "csoto@ejemplo.cl", "Acreditado").lastInsertRowid;

const insertA = db.prepare(
  `INSERT INTO actividades (tipo, contratista_id, descripcion, fecha, estado, detalle, notas, fecha_fin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);
const today = new Date();
const d = (delta) => {
  const x = new Date(today); x.setDate(x.getDate() + delta);
  return x.toISOString().slice(0, 10);
};
insertA.run("rev", c1, "Revisión carpeta de arranque", d(-6), "Con observaciones", "14", "Faltan ODI firmadas y certificado de mutualidad vigente.", null);
insertA.run("reu", c1, "Seguimiento de observaciones de documentación", d(4), "Pendiente", "Videollamada", "", null);
insertA.run("cap", c2, "Carga de documentos de trabajadores en Tazki", d(1), "Pendiente", "4", "", null);
insertA.run("gen", c2, "Procedimiento de trabajo seguro: transporte de personal", d(-2), "En curso", "PTS transporte", "", null);
insertA.run("rev", c3, "Revisión documentación mensual de trabajadores", d(-8), "Completada", "22", "Sin observaciones.", d(-8));
insertA.run("reu", c3, "Reunión mensual de seguimiento", d(7), "Pendiente", "Presencial, faena", "", null);

console.log("Datos de ejemplo cargados: 3 contratistas y 6 actividades.");
