// Estándar de auditoría de contratistas: 33 criterios (E01-E17 empresa, T01-T16 trabajador).
// Fuente: "Estándar de auditoría contratistas.xlsx" de Jerman. Aparecen como opciones fijas en
// "Nuevo hallazgo"; no se guardan en Firestore. Un hallazgo registrado con un criterio lleva
// tipo = "std_<código>", así que el código de un criterio no debe cambiar.
// E02 no traía normativa en el Excel; Jerman pidió contarlo como DS 44.
// [código, criterio, categoría, normativa, evidencia esperada]
const CRITERIOS = [
  ["E01", "Organigrama", "Documentación empresa", "", "Organigrama vigente de la empresa, acorde al proyecto"],
  ["E02", "Política SST", "Documentación empresa", "DS 44", "Política de Seguridad y Salud en el Trabajo firmada por la gerencia"],
  ["E03", "Encargado de Prevención de Riesgos", "Documentación empresa", "", "Documento que designa al encargado de prevención de riesgos"],
  ["E04", "Nómina del personal del proyecto", "Documentación empresa", "", "Nómina actualizada de los trabajadores asignados al proyecto"],
  ["E05", "Carta de recepción del Reglamento Interno de Higiene y Seguridad", "Documentación empresa", "DS 44", "Carta legalizada en la Inspección del Trabajo y la SEREMI de Salud"],
  ["E06", "Certificado de adhesión a la mutualidad", "Documentación empresa", "", "Certificado de adhesión vigente"],
  ["E07", "Certificado de indicadores de frecuencia y gravedad", "Documentación empresa", "", "Certificado vigente con los índices de los últimos 12 meses"],
  ["E08", "Certificado de accidentabilidad último 12 meses", "Documentación empresa", "", "Certificado vigente"],
  ["E09", "Matriz de Evaluación y Control de Riesgos de Salud y Seguridad Laboral", "Documentación empresa", "DS 44", "Matriz vigente de las actividades a subcontratar"],
  ["E10", "Difusión de la Matriz de Evaluación y Control de Riesgos", "Documentación empresa", "DS 44", "Registro de difusión firmado por los trabajadores"],
  ["E11", "Procedimientos de Trabajo Seguro (PTS)", "Documentación empresa", "DS 44", "PTS vigente para las actividades a subcontratar"],
  ["E12", "Difusión de los PTS", "Documentación empresa", "DS 44", "Registro de difusión y paso a paso de la actividad, firmado"],
  ["E13", "Listado de elementos de protección personal por cargo", "Documentación empresa", "", "Estudio de necesidades de EPP por cargo"],
  ["E14", "Certificados ISP de los elementos de protección personal", "Documentación empresa", "", "Certificados vigentes de los EPP entregados"],
  ["E15", "Listado de equipos y maquinarias a utilizar", "Documentación empresa", "", "Listado actualizado, incluye vehículos"],
  ["E16", "Programa anual de capacitación", "Documentación empresa", "", "Programa vigente del año en curso"],
  ["E17", "Programa de prevención de riesgos", "Documentación empresa", "", "Programa vigente del año en curso"],
  ["T01", "Contrato de trabajo", "Documentación trabajador", "", "Contrato vigente y firmado"],
  ["T02", "Anexo de contrato (cuando aplique)", "Documentación trabajador", "", "Anexo con vigencia, cargo, etc., cuando corresponda"],
  ["T03", "Cédula de identidad vigente", "Documentación trabajador", "", "Cédula de identidad no vencida"],
  ["T04", "Registro de IRL", "Documentación trabajador", "DS 44, art. 15", "Registro de IRL firmado"],
  ["T05", "Registro de entrega del Reglamento Interno al trabajador", "Documentación trabajador", "DS 44", "Registro de entrega firmado por el trabajador"],
  ["T06", "Registro de entrega de Elementos de Protección Personal", "Documentación trabajador", "DS 44", "Registro de entrega de EPP firmado por el trabajador"],
  ["T07", "Capacitación OPR (orientación en prevención de riesgos)", "Capacitación trabajador", "", "Certificado o registro de capacitación OPR (mutualidad e-learning)"],
  ["T08", "Capacitación en riesgos eléctricos", "Capacitación trabajador", "", "Certificado o registro de capacitación en riesgos eléctricos"],
  ["T09", "Capacitación en uso adecuado de EPP", "Capacitación trabajador", "", "Certificado o registro de capacitación en uso de EPP"],
  ["T10", "Capacitación en uso de equipo extintor portátil", "Capacitación trabajador", "", "Certificado o registro de capacitación en uso de extintores"],
  ["T11", "Capacitación en conducción a la defensiva", "Capacitación trabajador", "", "Certificado o registro de capacitación (mutualidad e-learning), solo conductores"],
  ["T12", "Licencia de conducir", "Documentación trabajador", "", "Licencia vigente, solo conductores"],
  ["T13", "Exámen de altura física", "Documentación trabajador", "", "Examen vigente, solo personal expuesto a altura"],
  ["T14", "Curso teórico o práctico de altura", "Capacitación trabajador", "", "Certificado vigente, solo personal expuesto a altura"],
  ["T15", "Certificación de operador calificado para soldadura", "Documentación trabajador", "", "Certificado vigente, cuando el proyecto lo amerite"],
  ["T16", "Visa de trabajo para personal extranjero", "Documentación trabajador", "", "Visa vigente, cuando corresponda"],
];

export const ESTANDAR = CRITERIOS.map(([codigo, criterio, categoria, normativa, evidencia]) =>
  ({ _id: "std_" + codigo, nombre: `${codigo} · ${criterio}`, categoria, normativa, evidencia }));
export const ESTANDAR_POR_ID = Object.fromEntries(ESTANDAR.map((c) => [c._id, c]));
// Criterios que el estándar asocia al DS 44, con la clave del mismo documento en Doc. Empresa /
// Doc. Trabajadores (DOCS_EMP y DOCS_TRAB en reporte-engine.js).
const DOC_DS44 = {
  E02: "pol_sst", E05: "carta_riohs", E09: "matriz_riesgo", E10: "difusion_matriz", E11: "pts", E12: "difusion_pts",
  T04: "irl", T05: "riohs", T06: "epp",
};
export const DS44 = ESTANDAR.filter((c) => c.normativa.startsWith("DS 44")).map((c) => {
  const codigo = c._id.slice(4);
  return { _id: c._id, codigo, nombre: c.nombre, doc: DOC_DS44[codigo], trabajador: codigo[0] === "T" };
});
export const ESTANDAR_CATEGORIAS = [...new Set(ESTANDAR.map((c) => c.categoria))];
