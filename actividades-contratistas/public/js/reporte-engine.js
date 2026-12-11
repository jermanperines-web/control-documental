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
  ["soldadura", "Certificación soldadura (si aplica, no cuenta en el %)", "Certificación de operador calificado"],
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
const EXCLUIR_PCT_TRAB = ["soldadura"];
const CAPACITACION_KEYS = ["cap_elec", "cap_def", "cap_ext", "cap_epp", "cap_opr", "curso_alt", "ex_altura"];
const BASICO_KEYS = DOCS_TRAB.map((d) => d[0]).filter((k) => !EXCLUIR_PCT_TRAB.includes(k) && !CAPACITACION_KEYS.includes(k));
const SHORT_LABEL = Object.fromEntries(
  [
    ["contrato", "Contrato de trabajo"], ["anexo", "Anexo de contrato"], ["cedula", "Cédula de identidad"],
    ["visa", "Visa de trabajo"], ["cap_elec", "Cap. riesgos eléctricos"], ["cap_def", "Cap. conducción defensiva"],
    ["cap_ext", "Cap. extintor portátil"], ["cap_epp", "Cap. uso de EPP"], ["cap_opr", "Cap. OPR"],
    ["curso_alt", "Curso de altura"], ["irl", "Registro de IRL"], ["riohs", "Entrega RIOHS"],
    ["epp", "Entrega de EPP"], ["licencia", "Licencia de conducir"], ["ex_altura", "Examen de altura"],
  ]
);

export const COLORS = {
  g: [0, 168, 98], blue: [36, 87, 197], amb: [154, 100, 0], red: [198, 40, 40], axis: [150, 150, 150],
  ink: [11, 11, 16], mute: [91, 99, 96], line: [210, 216, 212], mist: [234, 250, 242],
  rowG: [224, 245, 234], rowAmb: [255, 241, 220], rowRed: [252, 224, 224], zebra: [246, 248, 247],
};

export function cumpl(docsMap, keys) {
  let vig = 0, apl = 0;
  keys.forEach((k) => {
    const v = docsMap?.[k];
    if (!v || v === "No aplica") return;
    apl++;
    if (v === "Documento al día") vig++;
  });
  return { vig, apl, pct: apl ? Math.round((vig / apl) * 100) : null };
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
export function buildReport({ jsPDFCtor, contratistas, docTrab, docEmp, fecha }) {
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
    let vig = 0, apl = 0;
    ws.forEach((w) => { const r = cumpl(w.docs, trabKeysCount); vig += r.vig; apl += r.apl; });
    return { c, vig, apl, pct: apl ? Math.round((vig / apl) * 100) : null, n: ws.length };
  });

  const gEmp = empRows.reduce((a, r) => ({ vig: a.vig + r.vig, apl: a.apl + r.apl }), { vig: 0, apl: 0 });
  const gTrab = rollupRows.reduce((a, r) => ({ vig: a.vig + r.vig, apl: a.apl + r.apl }), { vig: 0, apl: 0 });
  const pctEmpG = gEmp.apl ? Math.round((gEmp.vig / gEmp.apl) * 100) : null;
  const pctTrabG = gTrab.apl ? Math.round((gTrab.vig / gTrab.apl) * 100) : null;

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
  doc.text("Metodología: % = documentos vigentes / documentos aplicables, excluyendo \"No aplica\".", M, y + 4);
  doc.text("La certificación de soldadura se registra pero no se contabiliza en el porcentaje (aplica solo a algunos oficios).", M, y + 9);

  // ---- resumen ejecutivo ----
  y = addPage(doc, "Resumen ejecutivo");
  y = parrafo(doc, y + 2,
    `Este informe resume el estado de acreditación documental de las ${cs.length} empresas contratistas de Massiva y de sus ${trabajadores.length} trabajadores con ficha cargada, bajo la misma metodología de vigentes/aplicables usada mes a mes.`);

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

  // ---- ranking doc. empresa ----
  y = addPage(doc, "Ranking — Documentación de empresa");
  y = drawTable(doc, {
    y, title: "Cumplimiento documental de empresa (17 documentos), de menor a mayor",
    head: ["Contratista", "Vigentes/Aplicables", "%", "Estado"],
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
    head: ["Contratista", "Trabajadores", "Vigentes/Aplicables", "%", "Estado"],
    rows: rollupSorted.map((r) => [r.c.nombre, r.n, r.apl ? `${r.vig}/${r.apl}` : "s/d", pct1(r.pct), semaforo(r.pct)[0]]),
    rowFills: rollupSorted.map((r) => rowTint(r.pct)),
    colWidths: [70, 26, 36, 20, 30],
  });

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
    const pctT = aplT ? Math.round((vigT / aplT) * 100) : null;
    const emp = empRows.find((r) => r.c._id === c._id);

    y = addPage(doc, `3.${idx} ${c.nombre}`);
    doc.setFont(undefined, "bold"); doc.setFontSize(13); doc.text(`3.${idx}  ${c.nombre}`, M, y); y += 7;
    doc.setFont(undefined, "normal"); doc.setFontSize(9.5);
    doc.text(`Trabajadores: ${ws.length}    |    Documentos vigentes: ${vigT} de ${aplT}    |    Cumplimiento: ${pct1(pctT)}`, M, y);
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

    y = parrafo(doc, y, `La empresa presenta un cumplimiento documental de ${pct1(pctT)}, con ${vigT} documentos vigentes sobre ${aplT} aplicables y una brecha de ${brecha} documento${brecha === 1 ? "" : "s"} en una dotación de ${ws.length} trabajador${ws.length === 1 ? "" : "es"}.`);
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
