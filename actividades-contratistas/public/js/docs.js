// Documentación de trabajadores y empresas contratistas (acreditación SST tipo Massiva).
// Módulo independiente de app.js: usa sus propias suscripciones a Firestore para no
// tocar el código existente de Actividades. Requiere las colecciones gv_doc_trab y
// gv_doc_emp, con reglas de Firestore agregadas a mano en Firebase Console (ver PR).
import { auth, db, onAuthStateChanged, collection, onSnapshot, fbSave } from "/js/firebase-init.js";
import * as XLSX from "https://cdn.sheetjs.com/xlsx-latest/package/xlsx.mjs";

const COL_C = "gv_contratistas";
const COL_DT = "gv_doc_trab";
const COL_DE = "gv_doc_emp";
const ADMIN_EMAIL = "jermanperines@gmail.com";
let isAdmin = true;

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ESTADOS_DOC = ["Documento al día", "Documento vencido", "Documento rechazado", "Falta el documento", "No aplica"];
const ESTADO_DOC_COLOR = {
  "Documento al día": "var(--g)",
  "Documento vencido": "var(--amb)",
  "Documento rechazado": "var(--red)",
  "Falta el documento": "var(--mute)",
  "No aplica": "var(--axis)",
};

// [clave, etiqueta visible, prefijo para reconocer la columna en el Excel]
const DOCS_TRAB = [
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
const DOCS_TRAB_EXCLUIR_PCT = ["soldadura"];

const DOCS_EMP = [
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

let C = {}, DT = {}, DE = {};
let unsubC = null, unsubDT = null, unsubDE = null;

let toastTimer;
function flash(msg) {
  const t = $("toast"), tt = $("toastT");
  if (!t || !tt) { alert(msg); return; }
  tt.textContent = msg; t.style.display = "flex";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.style.display = "none"), 6000);
}

function cumpl(docsMap, defs, excluir = []) {
  const keys = defs.map((d) => d[0]).filter((k) => !excluir.includes(k));
  let vig = 0, apl = 0;
  keys.forEach((k) => {
    const v = docsMap?.[k];
    if (!v || v === "No aplica") return;
    apl++;
    if (v === "Documento al día") vig++;
  });
  return { vig, apl, pct: apl ? Math.round((vig / apl) * 100) : null };
}
function semaforo(pct) {
  if (pct == null) return ["Sin datos", "var(--axis)"];
  if (pct >= 100) return ["Acreditado", "var(--g)"];
  if (pct >= 70) return ["Aceptable", "var(--blue)"];
  if (pct >= 40) return ["Parcial", "var(--amb)"];
  if (pct > 0) return ["Crítico", "var(--red)"];
  return ["Sin documentos", "var(--red)"];
}
function barraPct(pct, color, extra) {
  if (pct == null) return `<span class="sub">Sin datos</span>`;
  return `<div class="srow" style="margin:0"><span class="strack" style="flex:1"><i style="width:${pct}%;background:${color}"></i></span><span class="sv">${pct}%${extra ? ` <small>${esc(extra)}</small>` : ""}</span></div>`;
}

// ---------- Doc. Empresa ----------
function renderDE() {
  const box = $("tblDE"); if (!box) return;
  const list = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!list.length) { box.innerHTML = `<p class="empty">Aún no hay contratistas cargados en la app.</p>`; return; }
  const rows = list.map((c) => {
    const { vig, apl, pct } = cumpl(DE[c._id]?.docs, DOCS_EMP);
    const [estLabel, color] = semaforo(pct);
    return { c, vig, apl, pct, estLabel, color };
  }).sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1));
  box.innerHTML = `<table class="stack"><thead><tr><th>Contratista</th><th>Cumplimiento</th><th>Estado</th><th class="admin-only"></th></tr></thead><tbody>${rows
    .map(({ c, vig, apl, pct, estLabel, color }) => `<tr>
  <td><b>${esc(c.nombre)}</b></td>
  <td>${barraPct(pct, color, pct != null ? `(${vig}/${apl})` : "")}</td>
  <td><span class="docbadge" style="background:${color}">${esc(estLabel)}</span></td>
  <td class="acts admin-only"><button data-edde="${c._id}">Editar</button></td></tr>`)
    .join("")}</tbody></table>`;
}

function openDE(contratistaId) {
  if (!isAdmin) return;
  const c = C[contratistaId]; if (!c) return;
  const cur = DE[contratistaId]?.docs || {};
  $("dDEt").textContent = `Documentación de empresa · ${c.nombre}`;
  $("dDEgrid").innerHTML = DOCS_EMP.map(([k, label]) => `<label class="docrow">${esc(label)}<select data-k="${k}">${ESTADOS_DOC
    .map((e) => `<option${cur[k] === e ? " selected" : ""}>${e}</option>`).join("")}</select></label>`).join("");
  $("dDE").dataset.id = contratistaId;
  $("dDE").showModal();
}

// ---------- Doc. Trabajadores ----------
function rutKey(rut) { return String(rut || "").replace(/\./g, "").trim().toUpperCase(); }

function fillDTFilters() {
  const sel = $("fDTC"); if (!sel) return;
  const v = sel.value;
  const cs = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  sel.innerHTML = `<option value="">Todos los contratistas</option>` + cs.map((c) => `<option value="${c._id}">${esc(c.nombre)}</option>`).join("");
  sel.value = C[v] ? v : "";
}

function renderDT() {
  const boxResumen = $("tblDTResumen"), boxLista = $("tblDT");
  if (!boxResumen || !boxLista) return;
  const workers = Object.values(DT);
  if (!workers.length) {
    boxResumen.innerHTML = `<p class="empty">Aún no hay trabajadores cargados.</p>`;
    boxLista.innerHTML = "";
    return;
  }
  const porC = {};
  workers.forEach((w) => {
    const { vig, apl } = cumpl(w.docs, DOCS_TRAB, DOCS_TRAB_EXCLUIR_PCT);
    const k = w.contratista_id || "_sin";
    porC[k] = porC[k] || { vig: 0, apl: 0, n: 0 };
    porC[k].vig += vig; porC[k].apl += apl; porC[k].n++;
  });
  const resumen = Object.entries(porC).map(([id, v]) => {
    const nombre = id === "_sin" ? "Sin contratista asignado" : (C[id]?.nombre || "Contratista eliminado");
    const pct = v.apl ? Math.round((v.vig / v.apl) * 100) : null;
    return { nombre, ...v, pct };
  }).sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1));
  boxResumen.innerHTML = `<table class="stack"><thead><tr><th>Contratista</th><th>Trab.</th><th>Cumplimiento documental (agregado)</th></tr></thead><tbody>${resumen
    .map((r) => { const [, color] = semaforo(r.pct); return `<tr>
  <td>${esc(r.nombre)}</td><td class="n">${r.n}</td>
  <td>${barraPct(r.pct, color, r.pct != null ? `(${r.vig}/${r.apl})` : "")}</td></tr>`; }).join("")}</tbody></table>`;

  const q = ($("fDTQ")?.value || "").trim().toLowerCase();
  const fc = $("fDTC")?.value || "";
  let rows = workers.filter((w) => (!fc || w.contratista_id === fc) && (!q || [w.nombre, w.rut, C[w.contratista_id]?.nombre].join(" ").toLowerCase().includes(q)));
  rows.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  boxLista.innerHTML = rows.length ? `<table class="stack"><thead><tr><th>Trabajador</th><th>RUT</th><th>Contratista</th><th>Cumplimiento</th><th class="admin-only"></th></tr></thead><tbody>${rows
    .map((w) => {
      const { vig, apl, pct } = cumpl(w.docs, DOCS_TRAB, DOCS_TRAB_EXCLUIR_PCT);
      const [estLabel, color] = semaforo(pct);
      return `<tr>
  <td>${esc(w.nombre)}</td><td class="date">${esc(w.rut)}</td><td>${esc(C[w.contratista_id]?.nombre || "—")}</td>
  <td>${pct == null ? "—" : `<span class="docbadge" style="background:${color}">${pct}% · ${esc(estLabel)} (${vig}/${apl})</span>`}</td>
  <td class="acts admin-only"><button data-eddt="${w._id}">Editar</button></td></tr>`;
    }).join("")}</tbody></table>` : `<p class="emptyt">Ningún trabajador coincide con el filtro.</p>`;
}

function openDT(id) {
  if (!isAdmin) return;
  const w = id ? DT[id] : null;
  const cur = w?.docs || {};
  $("dDTt").textContent = w ? `Documentación de trabajador · ${w.nombre}` : "Nuevo trabajador";
  $("dDTnombre").value = w?.nombre || "";
  $("dDTrut").value = w?.rut || "";
  $("dDTareas").value = w?.areas || "";
  $("dDTcontratista").innerHTML = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre))
    .map((c) => `<option value="${c._id}"${w?.contratista_id === c._id ? " selected" : ""}>${esc(c.nombre)}</option>`).join("");
  $("dDTgrid").innerHTML = DOCS_TRAB.map(([k, label]) => `<label class="docrow">${esc(label)}<select data-k="${k}">${ESTADOS_DOC
    .map((e) => `<option${cur[k] === e ? " selected" : ""}>${e}</option>`).join("")}</select></label>`).join("");
  $("dDT").dataset.id = w?._id || "";
  $("dDT").showModal();
}

// ---------- Guardado de los modales ----------
$("fmDE")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("dDE").dataset.id;
  const docs = {};
  $("dDEgrid").querySelectorAll("select[data-k]").forEach((s) => (docs[s.dataset.k] = s.value));
  try { await fbSave(COL_DE, id, { contratista_id: id, docs }); $("dDE").close(); flash("Documentación de empresa guardada"); }
  catch (err) { flash("No se pudo guardar: " + err.message); }
});

$("fmDT")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const rut = $("dDTrut").value.trim();
  if (!rut) { flash("Falta el RUT."); return; }
  const id = $("dDT").dataset.id || rutKey(rut);
  const docs = {};
  $("dDTgrid").querySelectorAll("select[data-k]").forEach((s) => (docs[s.dataset.k] = s.value));
  try {
    await fbSave(COL_DT, id, {
      nombre: $("dDTnombre").value.trim(), rut, areas: $("dDTareas").value.trim(),
      contratista_id: $("dDTcontratista").value, docs,
    });
    $("dDT").close(); flash("Documentación de trabajador guardada");
  } catch (err) { flash("No se pudo guardar: " + err.message); }
});

document.body.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.edde) return openDE(d.edde);
  if (d.eddt) return openDT(d.eddt);
});
$("bNewDT")?.addEventListener("click", () => openDT());
["fDTQ", "fDTC"].forEach((i) => $(i)?.addEventListener("input", renderDT));

// ---------- Importar Excel (mismo formato que exporta Tazki) ----------
function normHead(s) { return String(s ?? "").replace(/^"+|"+$/g, "").replace(/\s+/g, " ").trim().toLowerCase(); }
function normName(s) { return String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase(); }
function matchContratista(nombreExcel) {
  const n = normName(nombreExcel);
  for (const c of Object.values(C)) if (normName(c.nombre) === n) return c;
  const n2 = n.replace(/\s+/g, "");
  for (const c of Object.values(C)) if (normName(c.nombre).replace(/\s+/g, "") === n2) return c;
  return null;
}
function mapHeaders(headerRow, defs) {
  const norm = headerRow.map(normHead);
  const idx = {};
  defs.forEach(([k, , prefix]) => { idx[k] = norm.findIndex((h) => h.startsWith(normHead(prefix))); });
  return idx;
}
async function leerExcel(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
}

async function importTrabajadores(file) {
  const rows = await leerExcel(file);
  const header = rows[0];
  const iNombre = header.findIndex((h) => normHead(h).startsWith("colaborador"));
  const iRut = header.findIndex((h) => normHead(h).startsWith("rut"));
  const iEmpresa = header.findIndex((h) => normHead(h).startsWith("empresa"));
  const iAreas = header.findIndex((h) => normHead(h).startsWith("área") || normHead(h).startsWith("area"));
  const idx = mapHeaders(header, DOCS_TRAB);
  let ok = 0; const sinEmpresa = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]; if (!row || !row.length) continue;
    const nombre = row[iNombre], rut = row[iRut], empresaNombre = row[iEmpresa];
    if (!nombre || !rut) continue;
    const c = matchContratista(empresaNombre);
    if (!c) { sinEmpresa.push(`${nombre} (${empresaNombre})`); continue; }
    const docs = {};
    DOCS_TRAB.forEach(([k]) => { const i = idx[k]; if (i != null && i >= 0) docs[k] = row[i] || ""; });
    await fbSave(COL_DT, rutKey(rut), {
      nombre: String(nombre).trim(), rut: String(rut).trim(),
      areas: String(row[iAreas] || "").trim(), contratista_id: c._id, docs,
    });
    ok++;
  }
  flash(`Importados ${ok} trabajadores.${sinEmpresa.length ? ` ${sinEmpresa.length} sin empresa reconocida — revisa la consola.` : ""}`);
  if (sinEmpresa.length) console.warn("Trabajadores sin contratista reconocido:", sinEmpresa);
}

async function importEmpresas(file) {
  const rows = await leerExcel(file);
  const header = rows[0];
  const iNombre = header.findIndex((h) => normHead(h).startsWith("contratista"));
  const idx = mapHeaders(header, DOCS_EMP);
  let ok = 0; const sinMatch = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]; if (!row || !row.length) continue;
    const nombre = row[iNombre]; if (!nombre) continue;
    const c = matchContratista(nombre);
    if (!c) { sinMatch.push(nombre); continue; }
    const docs = {};
    DOCS_EMP.forEach(([k]) => { const i = idx[k]; if (i != null && i >= 0) docs[k] = row[i] || ""; });
    await fbSave(COL_DE, c._id, { contratista_id: c._id, docs });
    ok++;
  }
  flash(`Importadas ${ok} empresas.${sinMatch.length ? ` Sin coincidencia: ${sinMatch.join(", ")}` : ""}`);
}

$("impTrab")?.addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  flash("Importando trabajadores…");
  try { await importTrabajadores(f); } catch (err) { flash("Error al importar: " + err.message); }
  e.target.value = "";
});
$("impEmp")?.addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  flash("Importando empresas…");
  try { await importEmpresas(f); } catch (err) { flash("Error al importar: " + err.message); }
  e.target.value = "";
});

// ---------- Init ----------
onAuthStateChanged(auth, (user) => {
  if (!user) return;
  isAdmin = user.email === ADMIN_EMAIL;
  if (unsubC) unsubC();
  if (unsubDT) unsubDT();
  if (unsubDE) unsubDE();
  unsubC = onSnapshot(collection(db, COL_C), (snap) => {
    C = {}; snap.docs.forEach((d) => (C[d.id] = d.data()));
    fillDTFilters(); renderDE(); renderDT();
  });
  unsubDT = onSnapshot(collection(db, COL_DT), (snap) => {
    DT = {}; snap.docs.forEach((d) => (DT[d.id] = d.data()));
    renderDT();
  }, () => flash("No se pudo conectar gv_doc_trab (¿agregaste la regla de Firestore?)."));
  unsubDE = onSnapshot(collection(db, COL_DE), (snap) => {
    DE = {}; snap.docs.forEach((d) => (DE[d.id] = d.data()));
    renderDE();
  }, () => flash("No se pudo conectar gv_doc_emp (¿agregaste la regla de Firestore?)."));
});
