const TIPOS = [
  { k: "rev", n: "Revisión de documentos", det: "N.º de documentos" },
  { k: "gen", n: "Generación de documentos", det: "Documento generado" },
  { k: "reu", n: "Reunión de seguimiento", det: "Modalidad o lugar" },
  { k: "cap", n: "Capacitación Tazki", det: "N.º de asistentes" },
];

const TIPO_KEYS = TIPOS.map((t) => t.k);
const tipoNombre = (k) => (TIPOS.find((t) => t.k === k) || {}).n || k;
const tipoDet = (k) => (TIPOS.find((t) => t.k === k) || {}).det || "Detalle";

const ESTADOS = ["Pendiente", "En curso", "Con observaciones", "Completada"];

const ACREDITACIONES = ["En proceso", "Acreditado", "Con observaciones", "Bloqueado"];

module.exports = { TIPOS, TIPO_KEYS, tipoNombre, tipoDet, ESTADOS, ACREDITACIONES };
