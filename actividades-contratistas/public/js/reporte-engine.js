// Motor de generación del Informe de Acreditación Documental (PDF), estilo "informe Massiva".
// Deliberadamente SIN dependencias de Firestore ni del DOM: recibe los datos ya cargados
// (contratistas, doc. trabajadores, doc. empresa) y un constructor jsPDF, y devuelve el
// documento armado. Así se puede probar con Node + datos reales antes de desplegar, y
// reutilizar tal cual desde el navegador (ver reporte.js).

export const DOCS_TRAB = [
  ["contrato", "Contrato de trabajo", "Contrato de trabajo"],
  ["anexo", "Anexo de contrato (cuando aplique)", "Anexo Contrato"],
  ["cedula", "Cédula de identidad vigente", "Cedula de Identidad"],
  ["visa", "Visa de trabajo (si corresponde)", "Visa de trabajo"],
  ["cap_elec", "Capacitación riesgos eléctricos", "Capacitación riesgos eléctricos"],
  ["cap_def", "Capacitación conducción a la defensiva", "Capacitación Conducción a la defensiva"],
  ["cap_ext", "Capacitación uso extintor portátil", "Capacitacion uso de equipo extintor"],
  ["cap_epp", "Capacitación uso adecuado de EPP", "Capacitacion uso adecuado de EPP"],
  ["cap_opr", "Capacitación OPR", "Capacitacion OPR"],
  ["curso_alt", "Curso de altura", "Curso teorico"],
  ["irl", "Registro de IRL", "Registro de IRL"],
  ["riohs", "Entrega RIOHS", "Registro entrega  Reglamento Interno"],
  ["epp", "Entrega de EPP", "Registro entrega Elementos de protección"],
  ["soldadura", "Certificación soldadura (si aplica)", "Certificación de operador calificado"],
  ["licencia", "Licencia de conducir (conductores)", "Licencia de conducir"],
  ["ex_altura", "Examen de altura física", "Exámen de altura"],
];
export const DOCS_EMP = [
  ["organigrama", "Organigrama", "Organigrama"],
  ["cert_indic", "Certificado indicadores frecuencia/gravedad", "Certificado de Indicadores"],
  ["cert_mutual", "Certificado adhesión mutualidad", "Certificado de adhesión a la mutualidad"],
  ["cert_accid", "Certificado accidentabilidad últimos 12 meses", "Certificado de accidentabilidad"],
  ["carta_riohs", "Carta recepción RIOHS (IT / Seremi)", "Carta de recepción del reglamento interno"],
  ["pol_sst", "Política SST", "Política SST"],
  ["nomina", "Nómina del personal del proyecto", "Nómina del personal"],
  ["epr", "Encargado de Prevención de Riesgos", "Encargado de Prevención de Riesgos"],
  ["matriz_riesgo", "Matriz de evaluación de riesgos", "Matriz de Evaluación"],
  ["difusion_matriz", "Difusión matriz de riesgos", "Difusión Matriz de Evaluación"],
  ["pts", "Procedimientos de trabajo seguro (PTS)", "Procedimientos de trabajo seguro"],
  ["difusion_pts", "Difusión de PTS", "Difusión de Procedimientos de trabajo seguro"],
  ["epp_listado", "Listado EPP por cargo", "Listado elementos de protección personal"],
  ["maq_listado", "Listado equipos y maquinarias", "Listado Equipos y Maquinarias"],
  ["isp", "Certificados ISP de EPP", "Certificados ISP"],
  ["prog_prev", "Programa de prevención de riesgos", "Programa de prevención de riesgos"],
  ["prog_cap", "Programa anual de capacitación", "Programa anual de capacitación"],
];
// Tazki cuenta todos los documentos del trabajador (soldadura incluida) en su %.
const EXCLUIR_PCT_TRAB = [];
const CAPACITACION_KEYS = ["cap_elec", "cap_def", "cap_ext", "cap_epp", "cap_opr", "curso_alt", "ex_altura"];
const BASICO_KEYS = DOCS_TRAB.map((d) => d[0]).filter((k) => !EXCLUIR_PCT_TRAB.includes(k) && !CAPACITACION_KEYS.includes(k));
const SHORT_LABEL = Object.fromEntries(
  [
    ["contrato", "Contrato de trabajo"], ["anexo", "Anexo de contrato"], ["cedula", "Cédula de identidad"],
    ["visa", "Visa de trabajo"], ["cap_elec", "Cap. riesgos eléctricos"], ["cap_def", "Cap. conducción defensiva"],
    ["cap_ext", "Cap. extintor portátil"], ["cap_epp", "Cap. uso de EPP"], ["cap_opr", "Cap. OPR"],
    ["curso_alt", "Curso de altura"], ["irl", "Registro de IRL"], ["riohs", "Entrega RIOHS"],
    ["epp", "Entrega de EPP"], ["soldadura", "Cert. soldadura"], ["licencia", "Licencia de conducir"], ["ex_altura", "Examen de altura"],
  ]
);

export const COLORS = {
  g: [0, 168, 98], blue: [36, 87, 197], amb: [154, 100, 0], red: [198, 40, 40], axis: [150, 150, 150],
  ink: [11, 11, 16], mute: [91, 99, 96], line: [210, 216, 212], mist: [234, 250, 242],
  rowG: [224, 245, 234], rowAmb: [255, 241, 220], rowRed: [252, 224, 224], zebra: [246, 248, 247],
};

// Misma regla que usa Tazki en su columna "Cumplimiento" (verificada fila por fila contra
// las exportaciones de Tazki del 18 dic 2026, sin ninguna diferencia):
//   % = (documentos al día + documentos vencidos) / documentos que aplican
// - "No aplica" (o celda vacía) no entra en el total.
// - Un documento VENCIDO cuenta como cumplido (Tazki lo considera cargado). Los vencidos
//   se siguen mostrando aparte como hallazgo (contarHallazgos / missingDocs).
// - Si todos los documentos son "No aplica", el % es 100 (igual que Tazki).
// - Si no hay ningún estado cargado, el % es null ("Sin datos").
// `vig` = cumplidos (al día + vencidos), `alDia` = solo al día, `apl` = aplicables.
export const ESTADOS_CUMPLE = ["Documento al día", "Documento vencido"];
export function cumpl(docsMap, keys) {
  let vig = 0, apl = 0, alDia = 0, noAplica = 0;
  keys.forEach((k) => {
    const v = docsMap?.[k];
    if (!v) return;
    if (v === "No aplica") { noAplica++; return; }
    apl++;
    if (ESTADOS_CUMPLE.includes(v)) vig++;
    if (v === "Documento al día") alDia++;
  });
  const pct = apl ? Math.round((vig / apl) * 100) : (noAplica ? 100 : null);
  return { vig, apl, alDia, pct };
}
// Igual que Tazki, el % de un grupo (una empresa, o el total) es el PROMEDIO del % de
// cada persona/empresa, no la suma de documentos de todos juntos.
export function promedioPct(pcts) {
  const xs = pcts.filter((p) => p != null);
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}
export function semaforo(pct) {
  if (pct == null) return ["Sin datos", "axis"];
  if (pct >= 100) return ["Acreditado", "g"];
  if (pct >= 70) return ["Aceptable", "blue"];
  if (pct >= 40) return ["Parcial", "amb"];
  if (pct > 0) return ["Crítico", "red"];
  return ["Sin documentos", "red"];
}
function prioridad(pct) {
  if (pct == null) return "Baja";
  if (pct < 40) return "Alta";
  if (pct < 70) return "Media";
  return "Baja";
}
function rowTint(pct) {
  if (pct == null) return null;
  if (pct >= 100) return COLORS.rowG;
  if (pct >= 70) return null;
  if (pct >= 40) return COLORS.rowAmb;
  return COLORS.rowRed;
}
function missingDocs(docsMap) {
  return DOCS_TRAB.filter(([k]) => !EXCLUIR_PCT_TRAB.includes(k))
    .filter(([k]) => ["Falta el documento", "Documento vencido", "Documento rechazado"].includes(docsMap?.[k]))
    .map(([k, label]) => SHORT_LABEL[k] || label);
}
function pct1(n) { return n == null ? "s/d" : `${n.toFixed(1).replace(".", ",")}%`; }

// ---------- cumplimiento "todo o nada" (por persona / por empresa) ----------
// Mismo criterio que la columna "Cumplimiento del certificado" de Tazki y que el donut
// "Cumplimiento documental" de Indicadores: "todo" = ningún documento rechazado ni
// faltante (un vencido sí cuenta como cargado); "nada" = ningún documento cargado (ni al
// día ni vencido); el resto es "parte". El % es cumple-todo / total de personas (o
// empresas). Es el indicador que se reporta (Power BI): se usan todos los registros y
// todos los documentos, soldadura incluida, igual que en Tazki.
export const TRAB_KEYS_TODOS = DOCS_TRAB.map((d) => d[0]); // incluye soldadura
export function statusTally(docsMap, keys) {
  const t = { vig: 0, venc: 0, rech: 0, falta: 0 };
  keys.forEach((k) => {
    const v = docsMap?.[k];
    if (!v || v === "No aplica") return;
    if (v === "Documento al día") t.vig++;
    else if (v === "Documento vencido") t.venc++;
    else if (v === "Documento rechazado") t.rech++;
    else if (v === "Falta el documento") t.falta++;
  });
  return t;
}
export function clasificarCumplimiento(docsMap, keys) {
  const { vig, venc, rech, falta } = statusTally(docsMap, keys);
  if (rech === 0 && falta === 0) return "todo";
  if (vig + venc === 0) return "nada";
  return "parte";
}
export function contarCumplimiento(map, keys) {
  const regs = Object.values(map || {});
  let todo = 0, parte = 0, nada = 0;
  regs.forEach((rec) => {
    const c = clasificarCumplimiento(rec?.docs, keys);
    if (c === "todo") todo++; else if (c === "nada") nada++; else parte++;
  });
  const pct = regs.length ? Math.round((todo / regs.length) * 100) : null;
  return { todo, parte, nada, total: regs.length, pct };
}

// ---------- agregados compartidos (histórico, Indicadores, gráficos en las tablas) ----------
// [clave en el agregado, estado del documento en Doc. Trabajadores / Doc. Empresa, etiqueta]
export const HALLAZGOS = [
  ["venc", "Documento vencido", "Documentos vencidos"],
  ["rech", "Documento rechazado", "Documentos rechazados"],
  ["falt", "Falta el documento", "Documentos faltantes"],
];
export function contarHallazgos(docsMap, keys) {
  const out = Object.fromEntries(HALLAZGOS.map(([k]) => [k, 0]));
  keys.forEach((k) => { const v = docsMap?.[k]; const h = HALLAZGOS.find((x) => x[1] === v); if (h) out[h[0]]++; });
  return out;
}
export const TRAB_KEYS = DOCS_TRAB.map((d) => d[0]).filter((k) => !EXCLUIR_PCT_TRAB.includes(k));
export const EMP_KEYS = DOCS_EMP.map((d) => d[0]);
export const BANDA_KEY = { "Acreditado": "acreditado", "Aceptable": "aceptable", "Parcial": "parcial", "Crítico": "critico", "Sin documentos": "sin_doc", "Sin datos": "sin_datos" };
export const BANDAS = Object.values(BANDA_KEY);

// Calcula, a partir de los datos ya cargados, el mismo agregado que se guarda como "foto"
// diaria en gv_doc_historial y que alimenta la pestaña Indicadores y los gráficos.
// Función pura (sin Firestore) para poder probarla con Node + datos reales.
export function computeAgregados({ contratistas, docTrab, docEmp }) {
  const cs = contratistas;
  const trabajadores = Object.values(docTrab || {});
  const trabPorEmpresa = {};
  trabajadores.forEach((t) => { (trabPorEmpresa[t.contratista_id] ||= []).push(t); });

  const bandasEmp = Object.fromEntries(BANDAS.map((b) => [b, 0]));
  const bandasTrab = Object.fromEntries(BANDAS.map((b) => [b, 0]));
  let gEmpVig = 0, gEmpApl = 0, gTrabVig = 0, gTrabApl = 0, g100 = 0, gParcial = 0, g0 = 0;
  const pctsEmp = [], pctsTrab = [];
  const empresas = {};

  cs.forEach((c) => {
    const re = cumpl(docEmp?.[c._id]?.docs, EMP_KEYS);
    const ws = trabPorEmpresa[c._id] || [];
    let trabVig = 0, trabApl = 0, trab100 = 0, trabParcial = 0, trab0 = 0;
    const pctsTrabEmpresa = [];
    ws.forEach((w) => {
      const r = cumpl(w.docs, TRAB_KEYS);
      trabVig += r.vig; trabApl += r.apl;
      pctsTrabEmpresa.push(r.pct); pctsTrab.push(r.pct);
      if (r.pct === 100) trab100++; else if (r.pct === 0) trab0++; else if (r.pct != null) trabParcial++;
      // bandasTrab bucketea cada TRABAJADOR individual por su propio %, no la empresa
      // (el título del gráfico dice "— N trabajadores", así que las barras deben sumar
      // el total de trabajadores, no el total de empresas).
      bandasTrab[BANDA_KEY[semaforo(r.pct)[0]]]++;
    });
    const trabPct = promedioPct(pctsTrabEmpresa);
    pctsEmp.push(re.pct);
    gEmpVig += re.vig; gEmpApl += re.apl; gTrabVig += trabVig; gTrabApl += trabApl;
    g100 += trab100; gParcial += trabParcial; g0 += trab0;
    bandasEmp[BANDA_KEY[semaforo(re.pct)[0]]]++;
    // Hallazgos documentales (para la Matriz de auditoría en Estadísticas): cuántos
    // documentos de la empresa y de sus trabajadores están vencidos, rechazados o faltan.
    const hall = contarHallazgos(docEmp?.[c._id]?.docs, EMP_KEYS);
    ws.forEach((w) => { const h = contarHallazgos(w.docs, TRAB_KEYS); HALLAZGOS.forEach(([k]) => (hall[k] += h[k])); });
    empresas[c._id] = {
      nombre: c.nombre, hall,
      empVig: re.vig, empApl: re.apl, empPct: re.pct,
      trabVig, trabApl, trabPct, trabN: ws.length, trab100, trabParcial, trab0,
    };
  });

  // Indicador principal "Cumplimiento trabajadores / empresa" (todo o nada): mismo número
  // que los donuts de Indicadores.
  const todoTrab = contarCumplimiento(docTrab, TRAB_KEYS_TODOS);
  const todoEmp = contarCumplimiento(docEmp, EMP_KEYS);

  return {
    fecha: new Date().toISOString().slice(0, 10),
    global: {
      trabTodo: todoTrab.todo, trabTodoN: todoTrab.total, trabTodoPct: todoTrab.pct,
      empTodo: todoEmp.todo, empTodoN: todoEmp.total, empTodoPct: todoEmp.pct,
      empVig: gEmpVig, empApl: gEmpApl, empPct: promedioPct(pctsEmp),
      trabVig: gTrabVig, trabApl: gTrabApl, trabPct: promedioPct(pctsTrab),
      nEmpresas: cs.length, nTrabajadores: trabajadores.length, trab100: g100, trabParcial: gParcial, trab0: g0,
    },
    bandas: { empresa: bandasEmp, trabajadores: bandasTrab },
    empresas,
  };
}

// Cumplimiento global por tipo de documento (de trabajador), para el gráfico 2.7.
export function cumplimientoPorTipoDocumento(docTrab) {
  const trabajadores = Object.values(docTrab || {});
  return TRAB_KEYS.map((k) => {
    const def = DOCS_TRAB.find((d) => d[0] === k);
    let vig = 0, apl = 0;
    trabajadores.forEach((w) => {
      const v = w.docs?.[k];
      if (!v || v === "No aplica") return;
      apl++; if (ESTADOS_CUMPLE.includes(v)) vig++;
    });
    return { key: k, label: SHORT_LABEL[k] || def[1], vig, apl, pct: apl ? Math.round((vig / apl) * 100) : null };
  }).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
}

// ---------- utilidades de dibujo ----------
function newDoc(jsPDFCtor) {
  const doc = new jsPDFCtor({ unit: "mm", format: "a4" });
  doc.setFont("helvetica", "normal");
  return doc;
}
const M = 14; // margen izq/der
const PW = 210, PH = 297;
const HEAD_Y = 14, FOOT_Y = PH - 10;

function chrome(doc, title) {
  doc.setDrawColor(...COLORS.blue);
  doc.setLineWidth(0.4);
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.blue);
  doc.setFont(undefined, "bold");
  doc.text("MASSIVA", M, HEAD_Y);
  doc.setFont(undefined, "normal");
  doc.setTextColor(...COLORS.mute);
  doc.text("|  Informe de Acreditación Documental de Contratistas", M + 16, HEAD_Y);
  if (title) { doc.setTextColor(...COLORS.mute); doc.text(title, PW - M, HEAD_Y, { align: "right" }); }
  doc.line(M, HEAD_Y + 2, PW - M, HEAD_Y + 2);
  doc.setTextColor(...COLORS.ink);
}
function footerLater(doc) {
  const n = doc.getNumberOfPages();
  for (let i = 2; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...COLORS.line);
    doc.line(M, FOOT_Y - 3, PW - M, FOOT_Y - 3);
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.mute);
    doc.text("Acreditación documental por trabajador y empresa contratista", M, FOOT_Y);
    doc.text(`Página ${i - 1} de ${n - 1}`, PW - M, FOOT_Y, { align: "right" });
  }
}
function addPage(doc, title) {
  doc.addPage();
  chrome(doc, title);
  return HEAD_Y + 10;
}

function drawTable(doc, { y, head, rows, colWidths, rowFills = [], fontSize = 8, title }) {
  const totalW = colWidths.reduce((a, b) => a + b, 0);
  const lineH = 3.5;
  doc.setFontSize(fontSize);

  function drawHead(yy) {
    doc.setFont(undefined, "bold"); // medir con la misma tipografía con la que se dibuja
    const headLines = head.map((h, i) => doc.splitTextToSize(String(h), colWidths[i] - 2.8));
    const maxLines = Math.max(1, ...headLines.map((l) => l.length));
    const headH = Math.max(6.2, maxLines * lineH + 2.4);
    doc.setFillColor(...COLORS.blue);
    doc.setTextColor(255, 255, 255);
    doc.rect(M, yy, totalW, headH, "F");
    let x = M;
    headLines.forEach((lines, i) => {
      lines.forEach((line, li) => doc.text(line, x + 1.4, yy + 4.1 + li * lineH));
      x += colWidths[i];
    });
    doc.setFont(undefined, "normal");
    doc.setTextColor(...COLORS.ink);
    return yy + headH;
  }

  if (title) { doc.setFont(undefined, "bold"); doc.setFontSize(10.5); doc.text(title, M, y); doc.setFont(undefined, "normal"); doc.setFontSize(fontSize); y += 5.5; }
  y = drawHead(y);

  rows.forEach((row, ri) => {
    const cellLines = row.map((cell, ci) => doc.splitTextToSize(String(cell ?? ""), colWidths[ci] - 2.8));
    const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
    const rowH = Math.max(6, maxLines * lineH + 2);

    if (y + rowH > FOOT_Y - 6) {
      y = addPage(doc);
      doc.setFontSize(fontSize); // el encabezado de página usa otro tamaño
      y = drawHead(y);
    }
    const fill = rowFills[ri] || (ri % 2 ? COLORS.zebra : [255, 255, 255]);
    doc.setFillColor(...fill);
    doc.rect(M, y, totalW, rowH, "F");
    doc.setDrawColor(...COLORS.line);
    doc.rect(M, y, totalW, rowH);
    let x = M;
    cellLines.forEach((lines, ci) => {
      lines.forEach((line, li) => doc.text(line, x + 1.4, y + 3.3 + li * lineH));
      x += colWidths[ci];
      doc.line(x, y, x, y + rowH);
    });
    y += rowH;
  });
  return y + 4;
}

function parrafo(doc, y, text, opts = {}) {
  doc.setFontSize(opts.size || 9);
  doc.setTextColor(...COLORS.ink);
  const lines = doc.splitTextToSize(text, PW - M * 2);
  if (y + lines.length * 4 > FOOT_Y - 6) y = addPage(doc);
  doc.text(lines, M, y);
  return y + lines.length * 4 + 2;
}

// ---------- construcción del informe ----------
export function buildReport({ jsPDFCtor, contratistas, docTrab, docEmp, fecha, chartImages, historialRef, reuniones }) {
  const doc = newDoc(jsPDFCtor);
  const cs = [...contratistas].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const trabajadores = Object.values(docTrab || {});

  // ---- cálculo agregados ----
  const empRows = cs.map((c) => {
    const r = cumpl(docEmp?.[c._id]?.docs, DOCS_EMP.map((d) => d[0]));
    return { c, ...r };
  });
  const trabKeysCount = DOCS_TRAB.map((d) => d[0]).filter((k) => !EXCLUIR_PCT_TRAB.includes(k));
  const trabPorEmpresa = {};
  trabajadores.forEach((t) => { (trabPorEmpresa[t.contratista_id] ||= []).push(t); });
  const rollupRows = cs.map((c) => {
    const ws = trabPorEmpresa[c._id] || [];
    let vig = 0, apl = 0; const pcts = [];
    ws.forEach((w) => { const r = cumpl(w.docs, trabKeysCount); vig += r.vig; apl += r.apl; pcts.push(r.pct); });
    return { c, vig, apl, pct: promedioPct(pcts), n: ws.length };
  });

  const gEmp = empRows.reduce((a, r) => ({ vig: a.vig + r.vig, apl: a.apl + r.apl }), { vig: 0, apl: 0 });
  const gTrab = rollupRows.reduce((a, r) => ({ vig: a.vig + r.vig, apl: a.apl + r.apl }), { vig: 0, apl: 0 });
  const pctEmpG = promedioPct(empRows.map((r) => r.pct));
  const pctTrabG = promedioPct(trabajadores.filter((t) => cs.some((c) => c._id === t.contratista_id)).map((t) => cumpl(t.docs, trabKeysCount).pct));

  // ---- portada ----
  doc.setFillColor(...COLORS.blue);
  doc.rect(0, 0, PW, 70, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont(undefined, "bold"); doc.setFontSize(22);
  doc.text("Informe de Acreditación Documental", M, 36);
  doc.text("de Contratistas", M, 46);
  doc.setFont(undefined, "normal"); doc.setFontSize(12);
  doc.text("Mandante: Massiva", M, 58);
  doc.setFontSize(10);
  doc.text(`Generado el ${fecha}`, M, 65);
  doc.setTextColor(...COLORS.ink);
  doc.setFontSize(11);
  let y = 86;
  [
    ["Empresas contratistas registradas", `${cs.length}`],
    ["Trabajadores con ficha documental", `${trabajadores.length}`],
    ["Cumplimiento documental de empresa", pct1(pctEmpG)],
    ["Cumplimiento documental de trabajadores", pct1(pctTrabG)],
  ].forEach(([k, v]) => {
    doc.setFont(undefined, "bold"); doc.text(v, M, y);
    doc.setFont(undefined, "normal"); doc.text(k, M + 28, y);
    y += 8;
  });
  doc.setFontSize(8.5); doc.setTextColor(...COLORS.mute);
  doc.text("Metodología (igual que Tazki): % = documentos al día o vencidos / documentos aplicables, excluyendo \"No aplica\".", M, y + 4);
  doc.text("El % de cada empresa y el total son el promedio del % de cada trabajador o empresa. Los vencidos se informan aparte.", M, y + 9);

  // ---- resumen ejecutivo ----
  y = addPage(doc, "Resumen ejecutivo");
  y = parrafo(doc, y + 2,
    `Este informe resume el estado de acreditación documental de las ${cs.length} empresas contratistas de Massiva y de sus ${trabajadores.length} trabajadores con ficha cargada, bajo la misma metodología de cumplimiento que usa la plataforma Tazki.`);

  const bandas = ["Acreditado", "Aceptable", "Parcial", "Crítico", "Sin documentos", "Sin datos"];
  function distribucion(rows) {
    const d = Object.fromEntries(bandas.map((b) => [b, 0]));
    rows.forEach((r) => { d[semaforo(r.pct)[0]]++; });
    return d;
  }
  const dEmp = distribucion(empRows), dTrab = distribucion(rollupRows);
  y = drawTable(doc, {
    y, title: "Distribución de empresas por banda de cumplimiento",
    head: ["Banda", "N° empresas (doc. empresa)", "N° empresas (doc. trabajadores)"],
    rows: bandas.filter((b) => dEmp[b] || dTrab[b]).map((b) => [b, dEmp[b], dTrab[b]]),
    colWidths: [70, 56, 56],
  });

  // ---- gráficos (si vienen renderizados desde el navegador) ----
  if (chartImages) {
    const graficos = [
      ["rankingEmpresa", "Cumplimiento documental por empresa"],
      ["volumenTrabajadores", "Documentos vigentes y faltantes por empresa"],
      ["composicionDotacion", "Composición de la dotación por estado de acreditación"],
      ["dotacionTop15", "Dotación por empresa contratista (15 mayores)"],
      ["brechaGlobal", "Brecha documental global"],
      ["semaforoGlobal", "Semáforo de acreditación"],
      ["cumplimientoTipo", "Cumplimiento por tipo de documento"],
    ];
    let gi = 0;
    graficos.forEach(([key, label]) => {
      const img = chartImages[key];
      if (!img || !img.src) return;
      gi++;
      y = addPage(doc, `2.${gi} ${label}`);
      doc.setFont(undefined, "bold"); doc.setFontSize(13); doc.text(`2.${gi}  ${label}`, M, y); y += 8;
      try {
        const maxW = PW - M * 2, maxH = FOOT_Y - y - 6;
        let w = maxW, h = (img.height / img.width) * w;
        if (h > maxH) { h = maxH; w = (img.width / img.height) * h; }
        doc.addImage(img.src, "PNG", M + (maxW - w) / 2, y, w, h);
      } catch (e) {
        parrafo(doc, y, "(No se pudo incrustar este gráfico en el PDF.)");
      }
    });
  }

  // ---- ranking doc. empresa ----
  y = addPage(doc, "Ranking — Documentación de empresa");
  y = drawTable(doc, {
    y, title: "Cumplimiento documental de empresa (17 documentos), de menor a mayor",
    head: ["Contratista", "Cumplidos/Aplicables", "%", "Estado"],
    rows: [...empRows].sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1)).map((r) => {
      const [label] = semaforo(r.pct);
      return [r.c.nombre, r.apl ? `${r.vig}/${r.apl}` : "s/d", pct1(r.pct), label];
    }),
    rowFills: [...empRows].sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1)).map((r) => rowTint(r.pct)),
    colWidths: [84, 36, 22, 40],
  });

  // ---- ranking doc. trabajadores (rollup) ----
  y = addPage(doc, "Ranking — Documentación de trabajadores");
  const rollupSorted = [...rollupRows].sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1));
  y = drawTable(doc, {
    y, title: "Cumplimiento documental por trabajador, agregado por empresa, de menor a mayor",
    head: ["Contratista", "Trabajadores", "Cumplidos/Aplicables", "%", "Estado"],
    rows: rollupSorted.map((r) => [r.c.nombre, r.n, r.apl ? `${r.vig}/${r.apl}` : "s/d", pct1(r.pct), semaforo(r.pct)[0]]),
    rowFills: rollupSorted.map((r) => rowTint(r.pct)),
    colWidths: [70, 26, 36, 20, 30],
  });

  // ---- evolución semanal y mensual (si hay histórico con antigüedad suficiente) ----
  if (historialRef && (historialRef.semana || historialRef.mes)) {
    y = addPage(doc, "Evolución semanal y mensual");
    y = parrafo(doc, y + 2,
      `Variación del cumplimiento documental de trabajadores por empresa, comparado con la foto guardada hace aproximadamente una semana${historialRef.semana ? ` (${historialRef.semana.fecha})` : " (aún sin datos de hace 7 días)"} y hace un mes${historialRef.mes ? ` (${historialRef.mes.fecha})` : " (aún sin datos de hace 30 días)"}.`);
    const fmtVar = (d) => d == null ? "s/d" : `${d > 0 ? "+" : ""}${d} pts`;
    y = drawTable(doc, {
      y,
      head: ["Contratista", "% hoy", "Variación semanal", "Variación mensual"],
      rows: rollupSorted.map((r) => {
        const antSemana = historialRef.semana?.empresas?.[r.c._id]?.trabPct;
        const antMes = historialRef.mes?.empresas?.[r.c._id]?.trabPct;
        const dSemana = r.pct == null || antSemana == null ? null : r.pct - antSemana;
        const dMes = r.pct == null || antMes == null ? null : r.pct - antMes;
        return [r.c.nombre, pct1(r.pct), fmtVar(dSemana), fmtVar(dMes)];
      }),
      colWidths: [84, 22, 40, 40],
    });
  }

  // ---- reuniones de seguimiento (si ya hay un programa cargado) ----
  if (reuniones) {
    const { hoy, meses, empresas, ranking } = reuniones, suma = (list, k) => list.reduce((s, x) => s + x[k], 0);
    const f = (s) => (s ? s.split("-").reverse().join("-") : "-");
    const cols = ["programada", "realizada", "cancelada", "reagendada", "total"];
    const hasta = meses.filter((m) => m.mes <= hoy.slice(0, 7));
    y = addPage(doc, "Reuniones de seguimiento");
    y = parrafo(doc, y + 2,
      `El programa considera ${suma(meses, "total")} reuniones de seguimiento documental con ${empresas.filter((e) => e.total).length} empresas. A la fecha se han realizado ${suma(empresas, "realizadas")} y cancelado ${suma(empresas, "canceladas")}; ${suma(empresas, "sinReg")} ya pasaron y no tienen resultado registrado.`);
    if (hasta.length) y = drawTable(doc, {
      y, title: "Reuniones por mes, hasta el mes en curso",
      head: ["Mes", "Programadas", "Realizadas", "Canceladas", "Reagendadas", "Total"],
      rows: [...hasta.map((m) => [m.nombre, ...cols.map((k) => m[k])]), ["Total", ...cols.map((k) => suma(hasta, k))]],
      colWidths: [47, 27, 27, 27, 27, 27],
    });
    const RK = "Empresas con más actividad en reuniones";
    if (ranking.length) {
      y = drawTable(doc, {
        y: y + 3, title: RK,
        head: ["N.º", "Contratista", "Realizadas", "Canceladas", "Reagendadas", "Total"],
        rows: ranking.map((x, i) => [i + 1, x.c.nombre, x.realizada, x.cancelada, x.reagendada, x.n]),
        colWidths: [12, 70, 25, 25, 25, 25],
      });
      y = parrafo(doc, y, "Cada reunión cuenta una vez, según su estado actual. Las programadas no suman.", { size: 8 });
    } else y = parrafo(doc, y + 3, `${RK}: aún no hay reuniones con resultado registrado.`);
    if (y > FOOT_Y - 35) y = addPage(doc); // que el título no quede solo al pie
    y = drawTable(doc, {
      y: y + 3, title: "Seguimiento por empresa",
      head: ["Contratista", "Realiz.", "Reag.", "Cancel.", "Asist.", "Próxima", "Docs. vencidos", "Docs. pend.", "Hallazgos abiertos", "Comprom. abiertos", "Alerta"],
      rows: empresas.map((e) => [e.c.nombre, e.realizadas, e.reagendadas, e.canceladas, e.asistencia == null ? "-" : `${e.asistencia}%`, f(e.proxima), e.docs?.venc ?? "s/d", e.docs?.falta ?? "s/d", e.hall, e.comp, e.alerta[0]]),
      rowFills: empresas.map((e) => (e.alerta[1] === "red" ? COLORS.rowRed : e.alerta[1] === "amb" ? COLORS.rowAmb : null)),
      colWidths: [37, 12, 11, 13, 12, 18, 15, 12, 17, 16, 19],
      fontSize: 7.2,
    });
    y = parrafo(doc, y, "Asistencia: reuniones realizadas sobre realizadas más canceladas. Los documentos vencidos y pendientes suman los de la empresa y los de sus trabajadores.", { size: 8 });
  }

  // ---- detalle por contratista ----
  let idx = 0;
  cs.forEach((c) => {
    const ws = (trabPorEmpresa[c._id] || []).map((w) => {
      const r = cumpl(w.docs, trabKeysCount);
      return { w, ...r };
    });
    if (!ws.length) return; // sin trabajadores cargados: no hay detalle que mostrar
    idx++;
    ws.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
    const basicoAgg = ws.reduce((a, r) => { const x = cumpl(r.w.docs, BASICO_KEYS); return { vig: a.vig + x.vig, apl: a.apl + x.apl }; }, { vig: 0, apl: 0 });
    const capAgg = ws.reduce((a, r) => { const x = cumpl(r.w.docs, CAPACITACION_KEYS); return { vig: a.vig + x.vig, apl: a.apl + x.apl }; }, { vig: 0, apl: 0 });
    const pctBasico = basicoAgg.apl ? Math.round((basicoAgg.vig / basicoAgg.apl) * 100) : null;
    const pctCap = capAgg.apl ? Math.round((capAgg.vig / capAgg.apl) * 100) : null;
    const vigT = ws.reduce((a, r) => a + r.vig, 0), aplT = ws.reduce((a, r) => a + r.apl, 0);
    const pctT = promedioPct(ws.map((r) => r.pct));
    const emp = empRows.find((r) => r.c._id === c._id);

    y = addPage(doc, `4.${idx} ${c.nombre}`);
    doc.setFont(undefined, "bold"); doc.setFontSize(13); doc.text(`4.${idx}  ${c.nombre}`, M, y); y += 7;
    doc.setFont(undefined, "normal"); doc.setFontSize(9.5);
    doc.text(`Trabajadores: ${ws.length}    |    Documentos al día o vencidos: ${vigT} de ${aplT}    |    Cumplimiento: ${pct1(pctT)}`, M, y);
    y += 3;
    if (emp) { y += 4; doc.setFontSize(8.5); doc.setTextColor(...COLORS.mute); doc.text(`Documentación de empresa (nivel organizacional): ${emp.apl ? `${emp.vig}/${emp.apl}` : "s/d"} (${pct1(emp.pct)}) — ${semaforo(emp.pct)[0]}`, M, y); doc.setTextColor(...COLORS.ink); }
    y += 6;

    y = drawTable(doc, {
      y,
      head: ["N°", "Trabajador", "RUT", "Docs.", "%", "Estado", "Documentos faltantes"],
      rows: ws.map((r, i) => {
        const [label] = semaforo(r.pct);
        const falt = missingDocs(r.w.docs);
        return [i + 1, r.w.nombre, r.w.rut, r.apl ? `${r.vig}/${r.apl}` : "s/d", pct1(r.pct), label, falt.length ? falt.join("; ") : "Sin observaciones"];
      }),
      rowFills: ws.map((r) => rowTint(r.pct)),
      colWidths: [8, 36, 22, 14, 14, 20, 68],
      fontSize: 7.6,
    });

    const cuenta100 = ws.filter((r) => r.pct === 100).length;
    const cuenta0 = ws.filter((r) => r.pct === 0);
    const nombres0 = cuenta0.map((r) => r.w.nombre);
    y = drawTable(doc, {
      y, title: "Análisis documental",
      head: ["Cumplimiento", "Docs. habilitantes básicos", "Capacitaciones obligatorias", "Trab. 100%", "Trab. 0%", "Prioridad"],
      rows: [[pct1(pctT), pct1(pctBasico), pct1(pctCap), cuenta100, cuenta0.length, prioridad(pctT)]],
      colWidths: [26, 42, 38, 20, 20, 36],
    });

    // brechas más frecuentes
    const brechaCount = {};
    ws.forEach((r) => missingDocs(r.w.docs).forEach((d) => { brechaCount[d] = (brechaCount[d] || 0) + 1; }));
    const topBrechas = Object.entries(brechaCount).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const brecha = aplT - vigT;

    y = parrafo(doc, y, `La empresa presenta un cumplimiento documental de ${pct1(pctT)}, con ${vigT} documentos al día o vencidos sobre ${aplT} aplicables y una brecha de ${brecha} documento${brecha === 1 ? "" : "s"} en una dotación de ${ws.length} trabajador${ws.length === 1 ? "" : "es"}.`);
    let notaDim;
    if (pctBasico != null && pctCap != null) {
      if (pctBasico - pctCap > 20) notaDim = `En documentación habilitante básica alcanza ${pct1(pctBasico)}, mientras que en capacitaciones obligatorias registra ${pct1(pctCap)}: la base contractual/de ingreso está resguardada, pero la formación preventiva se encuentra rezagada.`;
      else if (pctCap - pctBasico > 20) notaDim = `En capacitaciones obligatorias alcanza ${pct1(pctCap)}, mientras que en documentación habilitante básica registra ${pct1(pctBasico)}: conviene reforzar la documentación de ingreso/contractual.`;
      else notaDim = `En documentación habilitante básica alcanza ${pct1(pctBasico)} y en capacitaciones obligatorias ${pct1(pctCap)}; el perfil documental es equilibrado, sin concentración crítica en una dimensión específica.`;
    } else notaDim = `No hay suficientes documentos aplicables cargados para desglosar por dimensión (básicos vs. capacitaciones).`;
    y = parrafo(doc, y, notaDim);
    if (topBrechas.length) y = parrafo(doc, y, `Los documentos con mayor brecha son: ${topBrechas.map(([d, n]) => `${d} (${n} caso${n === 1 ? "" : "s"})`).join(", ")}.`);
    y = parrafo(doc, y, `${cuenta100} trabajador${cuenta100 === 1 ? "" : "es"} cuenta${cuenta100 === 1 ? "" : "n"} con el 100% de su documentación vigente.${nombres0.length ? ` ${nombres0.length} trabajador${nombres0.length === 1 ? "" : "es"} no presenta${nombres0.length === 1 ? "" : "n"} ningún documento cargado: ${nombres0.join(", ")}.` : ""}`);
    const prio = prioridad(pctT);
    const accion = prio === "Alta"
      ? "Acción requerida: intervención urgente — regularizar los documentos faltantes antes de autorizar el ingreso de estos trabajadores a faena."
      : prio === "Media"
        ? "Acción requerida: priorizar el cierre de las brechas identificadas, con foco en los documentos de mayor incidencia, dentro de los próximos 30 días."
        : "Acción requerida: mantener el estándar alcanzado y cerrar las brechas puntuales identificadas, verificando la vigencia de los documentos próximos a vencer.";
    y = parrafo(doc, y, accion);
  });

  footerLater(doc);
  return doc;
}
