// Hallazgos documentales: registro manual (pestaña "Hallazgos", formulario "Nuevo hallazgo")
// y "Matriz de auditoría documental" en Estadísticas (recurrencia por empresa y mes, con
// mapa de calor y mini gráfico de tendencia).
// - gv_hallazgos: un documento por hallazgo registrado
//     { contratista_id, tipo (id en gv_hallazgo_tipos), tipo_nombre (copia del nombre),
//       fecha "YYYY-MM-DD", cantidad (número), obs,
//       cierres: [{ fecha, cantidad }] correcciones del contratista; sin el campo = todo abierto }
// - gv_hallazgo_tipos: la lista de hallazgos que el admin define (botón ⚙️ del formulario).
//   Se siembra una sola vez (doc "_meta") para que borrar todo no la vuelva a llenar.
// - Los 33 criterios del estándar de auditoría (estandar.js) son opciones fijas que se ofrecen
//   junto a esa lista; un hallazgo que usa uno guarda tipo = "std_E01", etc.
// La matriz además suma, por empresa, los hallazgos AUTOMÁTICOS que salen de Doc. Trabajadores
// / Doc. Empresa (documentos vencidos, rechazados y faltantes): historial.js guarda una "foto"
// diaria en gv_doc_historial con empresas[id].hall; cada mes usa la última foto de ese mes
// (estado al cierre) y el mes en curso usa los datos de hoy. Fotos sin "hall" = "—".
// Módulo independiente de app.js (sus propias suscripciones), igual que docs.js y matriz.js.
import { auth, db, onAuthStateChanged, collection, onSnapshot, fbSave, fbDelete, newId } from "/js/firebase-init.js";
import * as HIST from "./historial.js";
import { HALLAZGOS as AUTO } from "./reporte-engine.js";
import { ESTANDAR, ESTANDAR_POR_ID, ESTANDAR_CATEGORIAS, DS44 } from "./estandar.js";

const COL_C = "gv_contratistas", COL_H = "gv_hallazgos", COL_HT = "gv_hallazgo_tipos";
const ADMIN_EMAIL = "jermanperines@gmail.com";
const TIPOS_SEED = ["Firmas faltantes en registros", "Documentos desactualizados", "Contratos sin respaldo anexo"];
const MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const TOP = 10;

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmt = (s) => (s ? s.split("-").reverse().join("-") : "");

let isAdmin = false, C = {}, H = {}, HT = {};
let editH = null, editT = null, verTodas = false, verTodasDs = false, verTodasAb = false, cierreId = null;

const tipos = () => Object.values(HT).filter((t) => !t.meta).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre));
const tipoNombre = (h) => ESTANDAR_POR_ID[h.tipo]?.nombre || HT[h.tipo]?.nombre || h.tipo_nombre || "Hallazgo";
const opciones = (ts, pre = "") => ts.map((t) => `<option value="${pre}${t._id}">${esc(t.nombre)}</option>`).join("");
const DS44_IDS = new Set(DS44.map((c) => c._id));
const conNorma = (ts) => ts.map((c) => (DS44_IDS.has(c._id) ? { ...c, nombre: `${c.nombre} (DS 44)` } : c));
const opcionesEstandar = (pre = "") => ESTANDAR_CATEGORIAS.map((cat) =>
  `<optgroup label="Estándar: ${esc(cat)}">${opciones(conNorma(ESTANDAR.filter((c) => c.categoria === cat)), pre)}</optgroup>`).join("");
// Un hallazgo se cierra por cantidad corregida: abierto = cantidad - lo ya corregido.
const cierresDe = (h) => [...(h.cierres || [])].sort((a, b) => a.fecha.localeCompare(b.fecha));
const cerrados = (h) => Math.min(Number(h.cantidad) || 0, cierresDe(h).reduce((s, c) => s + (Number(c.cantidad) || 0), 0));
const abiertos = (h) => (Number(h.cantidad) || 0) - cerrados(h);
function estadoHtml(h) {
  const c = cerrados(h), a = abiertos(h);
  const [color, txt] = !a ? ["var(--g)", "Cerrado"] : c ? ["var(--v4)", `${c} de ${h.cantidad} corregidos`] : ["var(--red)", "Abierto"];
  return `<span class="hzest"><i style="background:${color}"></i>${txt}</span>`;
}
const empNombre = (id) => C[id]?.nombre || "Sin contratista";

let toastTimer;
function flash(msg) {
  const t = $("toast"), tt = $("toastT");
  if (!t || !tt) return;
  tt.textContent = msg; t.style.display = "flex";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.style.display = "none"), 5000);
}

// ---------------- Pestaña Hallazgos (listado) ----------------
function fillFilters() {
  const cs = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const keep = (sel, html) => { const v = sel.value; sel.innerHTML = html; sel.value = [...sel.options].some((o) => o.value === v) ? v : ""; };
  keep($("hzFC"), `<option value="">Todos los contratistas</option>` + cs.map((c) => `<option value="${c._id}">${esc(c.nombre)}</option>`).join(""));
  keep($("hzFT"), `<option value="">Todos los hallazgos</option>` + opcionesEstandar() + `<optgroup label="Tu lista">${opciones(tipos())}</optgroup>`);
}

function renderList() {
  const fc = $("hzFC").value, ft = $("hzFT").value, d1 = $("hzFD").value, d2 = $("hzFH").value, fe = $("hzFE").value;
  const all = Object.values(H);
  const rows = all
    .filter((h) => (!fc || h.contratista_id === fc) && (!ft || h.tipo === ft) && (!d1 || h.fecha >= d1) && (!d2 || h.fecha <= d2) && (!fe || (fe === "a") === abiertos(h) > 0))
    .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  if (!all.length) {
    $("hzTbl").innerHTML = isAdmin
      ? `<div class="emptyt">Aún no hay hallazgos registrados. <button class="pri" type="button" data-hznew>Registrar el primero</button></div>`
      : `<div class="emptyt">Aún no hay hallazgos registrados.</div>`;
    return;
  }
  if (!rows.length) { $("hzTbl").innerHTML = `<div class="emptyt">Ningún hallazgo coincide con los filtros.</div>`; return; }
  const total = rows.reduce((s, h) => s + (Number(h.cantidad) || 0), 0);
  $("hzTbl").innerHTML = `<p class="sub" style="margin:0 0 8px">${rows.length} registro${rows.length > 1 ? "s" : ""} · ${total} hallazgo${total !== 1 ? "s" : ""} en total · ${rows.reduce((s, h) => s + abiertos(h), 0)} por corregir</p>
<table class="stack"><thead><tr><th>Fecha</th><th>Contratista</th><th>Hallazgo</th><th>Cantidad</th><th>Estado</th><th>Observación</th><th class="admin-only"></th></tr></thead><tbody>${rows
    .map((h) => `<tr><td class="date">${esc(fmt(h.fecha))}</td><td>${esc(empNombre(h.contratista_id))}</td><td><span class="tipo">${esc(tipoNombre(h))}</span></td><td class="n">${Number(h.cantidad) || 0}</td><td>${estadoHtml(h)}</td><td class="desc">${esc(h.obs || "")}</td>
<td class="acts admin-only"><button type="button" data-hzci="${h._id}">${abiertos(h) ? "Cerrar" : "Ver cierre"}</button> <button type="button" data-hzed="${h._id}">Editar</button> <button type="button" data-hzrm="${h._id}">Borrar</button></td></tr>`)
    .join("")}</tbody></table>`;
}

// ---------------- Formulario Nuevo / Editar hallazgo ----------------
function fillForm() {
  const cs = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const vc = $("hC").value, vt = $("hT").value;
  $("hC").innerHTML = `<option value="">Elige un contratista…</option>` + cs.map((c) => `<option value="${c._id}">${esc(c.nombre)}</option>`).join("");
  $("hT").innerHTML = `<option value="">Elige un hallazgo…</option>` + opcionesEstandar() + `<optgroup label="Tu lista">${opciones(tipos())}</optgroup>`
    + (editH && editH.tipo && !HT[editH.tipo] && !ESTANDAR_POR_ID[editH.tipo] ? `<option value="${esc(editH.tipo)}">${esc(editH.tipo_nombre || editH.tipo)} (quitado de la lista)</option>` : "");
  $("hC").value = vc; $("hT").value = vt;
  renderCriterio();
}
// Ayuda bajo el formulario: qué evidencia pide el criterio elegido y su normativa.
function renderCriterio() {
  const c = ESTANDAR_POR_ID[$("hT").value], box = $("hCrit");
  box.hidden = !c;
  box.textContent = c ? `Evidencia esperada: ${c.evidencia}.${c.normativa ? ` Normativa: ${c.normativa}.` : ""}` : "";
}
function openH(h = null, contratistaId = "") {
  if (!isAdmin) return;
  editH = h;
  $("dHt").textContent = h ? "Editar hallazgo" : "Nuevo hallazgo";
  $("hErr").textContent = "";
  fillForm();
  $("hC").value = h?.contratista_id || contratistaId || "";
  $("hT").value = h?.tipo || "";
  renderCriterio();
  $("hF").value = h?.fecha || today();
  $("hQ").value = h ? Number(h.cantidad) || 1 : 1;
  $("hO").value = h?.obs || "";
  $("dH").showModal();
}
$("fmH").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;
  const contratista_id = $("hC").value, tipo = $("hT").value, fecha = $("hF").value, cantidad = parseInt($("hQ").value, 10);
  if (!contratista_id || !tipo || !fecha) { $("hErr").textContent = "Elige contratista, hallazgo y fecha."; return; }
  if (!(cantidad >= 1)) { $("hErr").textContent = "La cantidad debe ser 1 o más."; return; }
  // Se relee de H: las correcciones pudieron cambiar con el formulario abierto.
  const cierres = cierresDe(H[editH?._id] || {}), corregidos = cierres.reduce((s, c) => s + c.cantidad, 0);
  if (cantidad < corregidos) { $("hErr").textContent = `Ya hay ${corregidos} corregidos: la cantidad no puede ser menor.`; return; }
  if (cierres.length && fecha > cierres[0].fecha) { $("hErr").textContent = `La primera corrección es del ${fmt(cierres[0].fecha)}: la fecha no puede ser posterior.`; return; }
  const id = editH?._id || newId(COL_H);
  try {
    await fbSave(COL_H, id, { contratista_id, tipo, tipo_nombre: ESTANDAR_POR_ID[tipo]?.nombre || HT[tipo]?.nombre || editH?.tipo_nombre || "", fecha, cantidad, obs: $("hO").value.trim(), ...(cierres.length ? { cierres } : {}) });
    $("dH").close();
    flash(editH ? "Hallazgo actualizado" : "Hallazgo registrado");
  } catch (err) { $("hErr").textContent = "No se pudo guardar: " + err.message; }
});

// ---------------- Cerrar hallazgo (correcciones por cantidad) ----------------
function renderCierre() {
  const h = H[cierreId];
  if (!h) { $("dCI").close(); return; }
  const a = abiertos(h), cs = cierresDe(h);
  $("ciInfo").textContent = `${empNombre(h.contratista_id)} · ${tipoNombre(h)} · registrado el ${fmt(h.fecha)}`;
  $("ciEst").innerHTML = `${estadoHtml(h)} <small class="note">${a ? `Quedan ${a} por corregir` : `Los ${h.cantidad} están corregidos`}</small>`;
  $("ciList").innerHTML = cs.map((c, i) => `<div class="tiprow"><span class="tipname">${fmt(c.fecha)}<small>${c.cantidad} corregido${c.cantidad !== 1 ? "s" : ""}</small></span>
<button type="button" data-hzcq="${i}">Quitar</button></div>`).join("");
  $("fmCI").hidden = !a;
  $("ciQ").max = a; $("ciF").min = h.fecha; $("ciF").max = today();
}
function openCierre(id) {
  if (!isAdmin) return;
  cierreId = id;
  $("ciErr").textContent = "";
  renderCierre();
  $("ciQ").value = abiertos(H[id]); $("ciF").value = today();
  $("dCI").showModal();
}
async function guardarCierres(cierres, msg) {
  const h = H[cierreId];
  try {
    await fbSave(COL_H, cierreId, { ...h, cierres });
    $("ciErr").textContent = "";
    if (H[cierreId]) { renderCierre(); $("ciQ").value = abiertos(H[cierreId]) || 1; }
    flash(msg);
    return true;
  } catch (err) { $("ciErr").textContent = "No se pudo guardar: " + err.message; return false; }
}
$("fmCI").addEventListener("submit", async (e) => {
  e.preventDefault();
  const h = H[cierreId];
  if (!isAdmin || !h) return;
  const cantidad = parseInt($("ciQ").value, 10), fecha = $("ciF").value, a = abiertos(h);
  if (!(cantidad >= 1 && cantidad <= a)) { $("ciErr").textContent = `Anota entre 1 y ${a}.`; return; }
  if (!fecha || fecha < h.fecha || fecha > today()) { $("ciErr").textContent = `La fecha debe estar entre el ${fmt(h.fecha)} y hoy.`; return; }
  const ok = await guardarCierres([...cierresDe(h), { fecha, cantidad }], cantidad === a ? "Hallazgo cerrado" : "Corrección guardada");
  if (ok && cantidad === a) $("dCI").close();
});

// ---------------- Lista de hallazgos (⚙️) ----------------
function renderTipos() {
  const ts = tipos();
  $("htList").innerHTML = ts.length
    ? ts.map((t) => {
      const n = Object.values(H).filter((h) => h.tipo === t._id).length;
      return `<div class="tiprow"><span class="tipdot" style="background:var(--red)"></span><span class="tipname">${esc(t.nombre)}<small>${n} registro${n !== 1 ? "s" : ""}</small></span>
<button type="button" data-hzte="${t._id}">Editar</button> <button type="button" data-hztd="${t._id}">Quitar</button></div>`;
    }).join("")
    : `<p class="sub">La lista está vacía. Agrega el primer hallazgo abajo.</p>`;
}
function resetTipoForm() { editT = null; $("htN").value = ""; $("htErr").textContent = ""; $("htSubmit").textContent = "Agregar hallazgo"; $("htCancel").hidden = true; }
function openTipos() { if (!isAdmin) return; resetTipoForm(); renderTipos(); $("dHT").showModal(); }
$("hTGear").onclick = openTipos;
$("htCancel").onclick = resetTipoForm;
$("fmHT").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;
  const nombre = $("htN").value.trim();
  if (!nombre) return;
  if (tipos().some((t) => t.nombre.toLowerCase() === nombre.toLowerCase() && t._id !== editT)) { $("htErr").textContent = "Ese hallazgo ya está en la lista."; return; }
  try {
    if (editT) await fbSave(COL_HT, editT, { nombre, orden: HT[editT]?.orden ?? 0 });
    else await fbSave(COL_HT, newId(COL_HT), { nombre, orden: Math.max(-1, ...tipos().map((t) => t.orden ?? 0)) + 1 });
    flash(editT ? "Hallazgo renombrado" : "Hallazgo agregado a la lista");
    resetTipoForm();
  } catch (err) { $("htErr").textContent = "No se pudo guardar: " + err.message; }
});

// ---------------- Ranking anual de hallazgos (Estadísticas) ----------------
// Solo los registrados en "Nuevo hallazgo" (la auditoría en detalle), no los automáticos de
// Tazki. Suma "cantidad" por tipo; a igual cantidad, primero el que afecta a más empresas.
function renderTopHallazgos() {
  const box = $("stTopH"), sel = $("stTopHYear");
  const all = Object.values(H).filter((h) => h.fecha);
  const cur = today().slice(0, 4);
  const years = [...new Set([cur, ...all.map((h) => h.fecha.slice(0, 4))])].sort((a, b) => b.localeCompare(a));
  const y = years.includes(sel.value) ? sel.value : cur;
  sel.innerHTML = years.map((v) => `<option${v === y ? " selected" : ""}>${esc(v)}</option>`).join("");

  const porTipo = {}; // tipo -> { label, n, emp: { contratista: cantidad } }
  all.filter((h) => h.fecha.startsWith(y)).forEach((h) => {
    const n = Number(h.cantidad) || 0;
    if (!n) return;
    const g = (porTipo[h.tipo] ||= { label: tipoNombre(h), n: 0, emp: {} });
    g.n += n;
    g.emp[h.contratista_id] = (g.emp[h.contratista_id] || 0) + n;
  });
  const nEmp = (g) => Object.keys(g.emp).length;
  const rank = Object.values(porTipo).sort((a, b) => b.n - a.n || nEmp(b) - nEmp(a) || a.label.localeCompare(b.label));
  if (!rank.length) {
    box.innerHTML = `<p class="empty">No hay hallazgos registrados en ${esc(y)}. Regístralos con "+ Nuevo hallazgo" y aparecerán aquí.</p>`;
    return;
  }
  const total = rank.reduce((s, g) => s + g.n, 0), top = rank.slice(0, TOP), max = top[0].n;
  const empresas = new Set(rank.flatMap((g) => Object.keys(g.emp))).size;
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  box.innerHTML = top.map((g, i) => {
    const det = Object.entries(g.emp).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => `${empNombre(id)} (${n})`).join(", ");
    const mas = nEmp(g) > 5 ? ` y ${nEmp(g) - 5} más` : "";
    return `<div class="srow wide hzrank" tabindex="0" data-tip="${esc(`${g.label}: ${g.n} de ${total} (${Math.round((g.n / total) * 100)}%). ${det}${mas}`)}">
<span class="sl">${i + 1}. ${esc(g.label)} <small>(${pl(nEmp(g), "empresa", "empresas")})</small></span><span class="strack"><i style="width:${(g.n / max) * 100}%;background:var(--v1)"></i></span><span class="sv">${g.n}</span></div>`;
  }).join("")
    + `<p class="empty" style="margin:10px 0 0">${pl(total, "hallazgo registrado", "hallazgos registrados")} en ${pl(empresas, "empresa", "empresas")} durante ${esc(y)}.${rank.length > TOP ? ` Se muestran los ${TOP} primeros de ${rank.length} tipos.` : ""} Solo cuenta lo que registras en Hallazgos, no los datos automáticos de Tazki.</p>`;
}

// ---------------- Incumplimiento del DS 44 por empresa (Estadísticas) ----------------
// Cuenta CRITERIOS incumplidos (de los que el estándar asocia al DS 44), no documentos: así un
// criterio que falla en Tazki y también en la auditoría manual se cuenta una sola vez, y una
// empresa con muchos trabajadores no queda peor solo por su tamaño. Un criterio falla si:
//  - en Tazki el documento está vencido, rechazado o falta (en trabajadores: a uno o más), o
//  - hay un hallazgo registrado a mano, todavía abierto, con ese criterio en los últimos 12 meses.
const MALOS = AUTO.map((x) => x[1]);
const SEMAFORO = [
  { min: 3, label: "Crítico", rango: "3 o más criterios", color: "var(--red)" },
  { min: 1, label: "Alerta", rango: "1 o 2 criterios", color: "var(--v4)" },
  { min: 0, label: "Cumple", rango: "ninguno", color: "var(--g)" },
];
const nivel = (n) => SEMAFORO.find((s) => n >= s.min);

function evaluarDs44(id, trabajadores, desde, soloManual) {
  const fallas = [];
  let aplican = 0;
  DS44.forEach((c) => {
    const manual = Object.values(H).some((h) => h.contratista_id === id && h.tipo === c._id && h.fecha >= desde && abiertos(h) > 0);
    const regs = soloManual ? [] : c.trabajador ? trabajadores : [HIST.DE[id]];
    const estados = regs.map((r) => r?.docs?.[c.doc]).filter((v) => v && v !== "No aplica");
    const malos = estados.filter((v) => MALOS.includes(v));
    if (manual || estados.length) aplican++;
    if (!manual && !malos.length) return;
    const tz = !malos.length ? "" : c.trabajador ? `${malos.length} de ${estados.length} trabajadores` : malos[0].toLowerCase();
    fallas.push({ codigo: c.codigo, det: `${c.nombre} (${[tz, manual && "en tu auditoría"].filter(Boolean).join("; ")})` });
  });
  return { aplican, fallas };
}

function renderDs44() {
  const box = $("stDs44"), soloManual = $("stDs44Src").value === "m";
  const d = new Date(); d.setFullYear(d.getFullYear() - 1);
  const desde = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const porEmpresa = {};
  Object.values(HIST.DT).forEach((t) => (porEmpresa[t.contratista_id] ||= []).push(t));
  const todas = Object.values(C).map((c) => ({ nombre: c.nombre, ...evaluarDs44(c._id, porEmpresa[c._id] || [], desde, soloManual) }));
  const rows = todas.filter((e) => e.aplican).sort((a, b) => b.fallas.length - a.fallas.length || a.nombre.localeCompare(b.nombre));
  if (!rows.length) {
    const otros = Object.values(H).filter((h) => h.fecha >= desde && abiertos(h) > 0 && !DS44_IDS.has(h.tipo)).length;
    box.innerHTML = `<p class="empty">${soloManual
      ? `No tienes hallazgos abiertos del DS 44 en los últimos 12 meses.${otros ? ` Tienes ${otros} abiertos de otros criterios, que no cuentan aquí: míralos en el ranking y en la matriz.` : ""} Para que una empresa aparezca, usa "+ Nuevo hallazgo" y elige un criterio marcado (DS 44): ${DS44.map((c) => c.codigo).join(", ")}.` : "Aún no hay datos. Importa los Excel en Doc. Trabajadores / Doc. Empresa o registra hallazgos."}</p>`;
    return;
  }
  const sinDatos = todas.length - rows.length;
  const niveles = soloManual ? SEMAFORO.filter((s) => s.min) : SEMAFORO; // sin hallazgo a mano no se sabe si cumple
  const vis = verTodasDs ? rows : rows.slice(0, TOP);
  box.innerHTML = `<div class="semaf">${niveles.map((s) => `<span><i style="background:${s.color}"></i><b>${rows.filter((e) => nivel(e.fallas.length) === s).length}</b> ${s.label} <small class="note">(${s.rango})</small></span>`).join("")}</div>`
    + vis.map((e, i) => {
      const n = e.fallas.length, s = nivel(n);
      const tip = n ? `${e.nombre}: incumple ${e.fallas.map((f) => f.det).join(", ")}` : `${e.nombre}: cumple todos los criterios evaluados`;
      return `<div class="srow wide hzrank" tabindex="0" data-tip="${esc(tip)}">
<span class="sl">${i + 1}. ${esc(e.nombre)} <small>${s.label}</small>${n ? `<br><small>${e.fallas.map((f) => f.codigo).join(", ")}</small>` : ""}</span><span class="strack"><i style="width:${(n / DS44.length) * 100}%;background:${s.color}"></i></span><span class="sv">${n} <small>de ${soloManual ? DS44.length : e.aplican}</small></span></div>`;
    }).join("")
    + `<div class="hz-foot"><p class="empty">Criterios del DS 44 que incumple cada empresa: ${DS44.map((c) => c.codigo).join(", ")}. ${soloManual
      ? "Solo hallazgos abiertos que registraste en los últimos 12 meses."
      : "Un criterio falla si el documento está vencido, rechazado o falta en Tazki (basta un trabajador), o si tienes un hallazgo abierto de los últimos 12 meses."}${sinDatos ? ` ${sinDatos} ${sinDatos === 1 ? "empresa" : "empresas"} sin ${soloManual ? "hallazgos registrados" : "datos"} no ${sinDatos === 1 ? "aparece" : "aparecen"}.` : ""}</p>
  ${rows.length > TOP ? `<button type="button" data-dsmore>${verTodasDs ? `Ver solo las ${TOP} primeras` : `Ver las ${rows.length} empresas`}</button>` : ""}</div>`;
}

// ---------------- Hallazgos abiertos y cerrados por empresa (Estadísticas) ----------------
// Solo los registrados a mano. El año es el del registro del hallazgo, no el de la corrección.
function renderAbiertos() {
  const box = $("stAb"), sel = $("stAbYear");
  const all = Object.values(H).filter((h) => h.fecha && Number(h.cantidad) > 0);
  const cur = today().slice(0, 4);
  const years = [...new Set([cur, ...all.map((h) => h.fecha.slice(0, 4))])].sort((a, b) => b.localeCompare(a));
  const y = years.includes(sel.value) ? sel.value : cur;
  sel.innerHTML = years.map((v) => `<option${v === y ? " selected" : ""}>${esc(v)}</option>`).join("");

  const emp = {}; // contratista -> { ab, ce, dias } (dias = suma de días por documento corregido)
  all.filter((h) => h.fecha.startsWith(y)).forEach((h) => {
    const g = (emp[h.contratista_id] ||= { nombre: empNombre(h.contratista_id), ab: 0, ce: 0, dias: 0 });
    g.ab += abiertos(h); g.ce += cerrados(h);
    cierresDe(h).forEach((c) => { g.dias += Math.round((Date.parse(c.fecha) - Date.parse(h.fecha)) / 864e5) * c.cantidad; });
  });
  const rows = Object.values(emp).sort((a, b) => b.ab - a.ab || b.ce - a.ce || a.nombre.localeCompare(b.nombre));
  if (!rows.length) { box.innerHTML = `<p class="empty">No hay hallazgos registrados en ${esc(y)}.</p>`; return; }
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const ab = sum("ab"), ce = sum("ce"), max = Math.max(...rows.map((r) => r.ab + r.ce));
  const pct = (r) => Math.floor((r.ce / (r.ab + r.ce)) * 100); // 100% solo si está todo cerrado
  const prom = (r) => { const d = Math.round(r.dias / r.ce); return `${d} ${d === 1 ? "día" : "días"}`; };
  const vis = verTodasAb ? rows : rows.slice(0, TOP);
  box.innerHTML = `<div class="semaf"><span><i style="background:var(--red)"></i><b>${ab}</b> Abiertos</span><span><i style="background:var(--g)"></i><b>${ce}</b> Cerrados</span><span><b>${pct({ ab, ce })}%</b> de cierre</span>${ce ? `<span><b>${prom({ ce, dias: sum("dias") })}</b> en corregir, en promedio</span>` : ""}</div>`
    + vis.map((r, i) => {
      const tip = `${r.nombre}: ${r.ab} abiertos, ${r.ce} cerrados (${pct(r)}% de cierre)${r.ce ? `. Tarda ${prom(r)} en promedio` : ""}`;
      return `<div class="srow wide hzrank" tabindex="0" data-tip="${esc(tip)}">
<span class="sl">${i + 1}. ${esc(r.nombre)}<br><small>${r.ab} abierto${r.ab !== 1 ? "s" : ""} · ${r.ce} cerrado${r.ce !== 1 ? "s" : ""}${r.ce ? ` · ${prom(r)}` : ""}</small></span><span class="strack seg">${r.ab ? `<i style="width:${(r.ab / max) * 100}%;background:var(--red)"></i>` : ""}${r.ce ? `<i style="width:${(r.ce / max) * 100}%;background:var(--g)"></i>` : ""}</span><span class="sv">${pct(r)}%</span></div>`;
    }).join("")
    + `<div class="hz-foot"><p class="empty">Hallazgos registrados por ti en ${esc(y)}. El % es lo corregido por cada empresa; los días van desde el registro hasta la corrección. Las correcciones se anotan en Gestión → Hallazgos, con el botón "Cerrar".</p>
  ${rows.length > TOP ? `<button type="button" data-abmore>${verTodasAb ? `Ver solo las ${TOP} primeras` : `Ver las ${rows.length} empresas`}</button>` : ""}</div>`;
}

// ---------------- Matriz de auditoría (Estadísticas) ----------------
function heat(v, max, tip, sinDato = false) {
  if (v == null) return sinDato ? `<td class="hz na" data-tip="${esc(tip)}: sin datos guardados">—</td>` : `<td class="hz na"></td>`;
  if (!v) return `<td class="hz zero" data-tip="${esc(tip)}: 0">0</td>`;
  const p = Math.round(12 + (v / max) * 58); // 12% → 70% de rojo sobre la tarjeta
  const ink = p > 48 ? "var(--bg)" : "var(--ink)";
  return `<td class="hz" data-tip="${esc(tip)}: ${v}" style="background:color-mix(in srgb,var(--red) ${p}%,var(--card));color:${ink}">${v}</td>`;
}
function spark(vals, label) {
  const pts = vals.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (pts.length < 2) return `<span class="hz-trend mute">—</span>`;
  const W = 90, Ht = 26, p = 3;
  const first = pts[0][1], last = pts[pts.length - 1][1];
  const min = Math.min(...pts.map((x) => x[1])), max = Math.max(...pts.map((x) => x[1]));
  const rg = max - min || 1, i0 = pts[0][0], iN = pts[pts.length - 1][0];
  const xy = pts.map(([i, v]) => [p + ((i - i0) / (iN - i0)) * (W - 2 * p), Ht - p - ((v - min) / rg) * (Ht - 2 * p)]);
  const d = last - first;
  const color = d > 0 ? "var(--red)" : d < 0 ? "var(--gd)" : "var(--axis)";
  const txt = d > 0 ? `▲ +${d}` : d < 0 ? `▼ ${d}` : "= 0";
  const tip = `${label}: ${d > 0 ? "empeora" : d < 0 ? "mejora" : "sin cambio"} (${MES[pts[0][0]]} ${first} → ${MES[pts[pts.length - 1][0]]} ${last})`;
  const [ex, ey] = xy[xy.length - 1];
  return `<span class="hz-trend" tabindex="0" data-tip="${esc(tip)}">
<svg viewBox="0 0 ${W} ${Ht}" width="${W}" height="${Ht}" aria-hidden="true"><polyline fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${xy.map((q) => q.map((n) => n.toFixed(1)).join(",")).join(" ")}"/><circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="2.5" fill="${color}"/></svg>
<small>${txt}</small></span>`;
}

// Fotos diarias con hallazgos automáticos; la de hoy se reemplaza por los datos en vivo.
function cierresAuto() {
  const hoy = HIST.agregados;
  const fs = HIST.historial.filter((h) => h.fecha !== hoy?.fecha && h.empresas && Object.values(h.empresas).some((e) => e.hall));
  if (hoy) fs.push(hoy);
  fs.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const m = {}; fs.forEach((f) => (m[f.fecha.slice(0, 7)] = f)); // última foto de cada mes
  return m;
}

function renderMatriz() {
  const box = $("stHall"), selY = $("stHallYear"), selT = $("stHallTipo");
  if (!box) return;
  const all = Object.values(H).filter((h) => h.fecha);
  const cierres = cierresAuto();
  const tv = selT.value;
  selT.innerHTML = `<option value="">Todos los hallazgos</option><optgroup label="Automáticos (Doc. Trabajadores / Empresa)">${AUTO.map(([k, , l]) => `<option value="a:${k}">${esc(l)}</option>`).join("")}</optgroup>`
    + opcionesEstandar("m:") + `<optgroup label="Tu lista">${opciones(tipos(), "m:")}</optgroup>`;
  selT.value = [...selT.options].some((o) => o.value === tv) ? tv : "";
  const ft = selT.value, fKind = ft.slice(0, 1), fId = ft.slice(2);

  const cur = today();
  const years = [...new Set([cur.slice(0, 4), ...all.map((h) => h.fecha.slice(0, 4)), ...Object.keys(cierres).map((k) => k.slice(0, 4))])].sort((a, b) => b.localeCompare(a));
  const y = years.includes(selY.value) ? selY.value : years[0];
  selY.innerHTML = years.map((v) => `<option${v === y ? " selected" : ""}>${v}</option>`).join("");
  // Meses que cuentan: hasta el mes actual (los futuros quedan en blanco).
  const lastM = y < cur.slice(0, 4) ? 11 : y > cur.slice(0, 4) ? -1 : parseInt(cur.slice(5, 7), 10) - 1;

  const grupos = {}; // contratista -> clave de fila -> { label, auto, vals[12] }
  // 1) Automáticos: valor al cierre de cada mes (null si no hay foto con detalle ese mes).
  if (fKind !== "m") {
    MES.forEach((_, m) => {
      const f = cierres[`${y}-${pad(m + 1)}`];
      if (!f || m > lastM) return;
      Object.entries(f.empresas).forEach(([id, e]) => {
        if (!e.hall) return;
        AUTO.forEach(([k, , label]) => {
          if (fKind === "a" && fId !== k) return;
          const g = ((grupos[id] ||= {})["a:" + k] ||= { label, auto: true, ord: AUTO.findIndex((x) => x[0] === k), vals: Array(12).fill(null) });
          g.vals[m] = e.hall[k] || 0;
        });
      });
    });
  }
  // 2) Registrados a mano: suma de cantidades del mes (0 si no hubo registros).
  if (fKind !== "a") {
    all.filter((h) => h.fecha.startsWith(y) && (!ft || h.tipo === fId)).forEach((h) => {
      const m = parseInt(h.fecha.slice(5, 7), 10) - 1;
      const g = ((grupos[h.contratista_id] ||= {})["m:" + h.tipo] ||= { label: tipoNombre(h), auto: false, vals: Array(12).fill(0) });
      g.vals[m] += Number(h.cantidad) || 0;
    });
  }
  const lastVal = (vals) => [...vals].reverse().find((v) => v != null) || 0;
  const empresas = Object.entries(grupos).map(([id, rows]) => {
    const filas = Object.values(rows).filter((r) => r.vals.some((v) => v)).map((r) => {
      // Tendencia: desde el primer mes con dato (automático) o con registros (manual).
      const first = r.vals.findIndex((v) => (r.auto ? v != null : v > 0));
      const vals = r.vals.map((v, i) => (i > lastM ? null : v));
      return { ...r, vals, trend: vals.map((v, i) => (i >= first ? v : null)) };
    }).sort((a, b) => b.auto - a.auto || (a.ord ?? 0) - (b.ord ?? 0) || a.label.localeCompare(b.label));
    // Orden de empresas: hallazgos del último mes con datos (lo que hay "hoy").
    const actual = filas.reduce((s, r) => s + (r.auto ? lastVal(r.vals) : r.vals[Math.max(0, lastM)] || 0), 0);
    return { nombre: C[id]?.nombre || cierres[Object.keys(cierres).pop()]?.empresas[id]?.nombre || "Sin contratista", filas, actual };
  }).filter((e) => e.filas.length).sort((a, b) => b.actual - a.actual || a.nombre.localeCompare(b.nombre));

  if (!empresas.length) {
    box.innerHTML = `<p class="empty">No hay hallazgos en ${esc(y)}${ft ? " para ese tipo" : ""}. Los automáticos aparecen al importar los Excel en Doc. Trabajadores / Doc. Empresa; los demás se registran en Gestión → Hallazgos.</p>`;
    return;
  }
  const vis = verTodas ? empresas : empresas.slice(0, TOP);
  const max = Math.max(1, ...vis.flatMap((e) => e.filas.flatMap((r) => r.vals.filter((v) => v != null))));
  box.innerHTML = `<div class="hz-wrap"><table class="hz-tbl">
<thead><tr><th class="hz-name">Empresa / Hallazgo</th>${MES.map((m) => `<th>${m}</th>`).join("")}<th>Tendencia</th></tr></thead>
<tbody>${vis.map((e) => `<tr class="hz-emp"><td class="hz-name" colspan="14">${esc(e.nombre)} <small>${e.actual} este mes</small></td></tr>
${e.filas.map((r) => `<tr><td class="hz-name hz-sub">${esc(r.label)}${r.auto ? ` <span class="hz-tag" title="Calculado desde Doc. Trabajadores / Doc. Empresa">auto</span>` : ""}</td>${r.vals.map((v, i) => heat(v, max, `${e.nombre} · ${r.label} · ${MES[i]} ${y}`, r.auto && i <= lastM)).join("")}<td>${spark(r.trend, r.label)}</td></tr>`).join("")}`).join("")}
</tbody></table></div>
<div class="hz-foot">
  <p class="empty">Filas <span class="hz-tag">auto</span>: documentos vencidos, rechazados o faltantes (de la empresa y sus trabajadores) al cierre de cada mes, según Doc. Trabajadores / Doc. Empresa; "—" = sin datos guardados ese mes. Demás filas: cantidad registrada a mano en Gestión → Hallazgos. Más rojo = más hallazgos. Tendencia: rojo ▲ = empeora, verde ▼ = mejora.</p>
  ${empresas.length > TOP ? `<button type="button" data-hzmore>${verTodas ? `Ver solo las ${TOP} con más hallazgos` : `Ver las ${empresas.length} empresas`}</button>` : ""}
</div>`;
}

function renderAll() {
  fillFilters();
  renderList();
  if ($("dH").open) fillForm();
  if ($("dHT").open) renderTipos();
  if ($("dCI").open) renderCierre();
  renderTopHallazgos();
  renderDs44();
  renderAbiertos();
  renderMatriz();
}

// ---------------- Eventos ----------------
["hzFC", "hzFT", "hzFE", "hzFD", "hzFH"].forEach((id) => $(id).addEventListener("change", renderList));
$("hzFClear").onclick = () => { $("hzFD").value = ""; $("hzFH").value = ""; renderList(); };
$("stDs44Src").addEventListener("change", renderDs44);
$("stAbYear").addEventListener("change", renderAbiertos);
$("stTopHYear").addEventListener("change", renderTopHallazgos);
$("stHallYear").addEventListener("change", renderMatriz);
$("stHallTipo").addEventListener("change", renderMatriz);
$("hT").addEventListener("change", renderCriterio);
$("bNewH").onclick = () => openH();
HIST.onUpdate(() => { renderDs44(); renderMatriz(); });

document.body.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if ("hznew" in d) return openH();
  if ("dsmore" in d) { verTodasDs = !verTodasDs; return renderDs44(); }
  if ("abmore" in d) { verTodasAb = !verTodasAb; return renderAbiertos(); }
  if ("hzmore" in d) { verTodas = !verTodas; return renderMatriz(); }
  if (d.hzci) return openCierre(d.hzci);
  if (d.hzcq) {
    if (!isAdmin || !H[cierreId] || !confirm("¿Quitar esta corrección? Esa cantidad vuelve a quedar abierta.")) return;
    return void guardarCierres(cierresDe(H[cierreId]).filter((_, i) => i !== Number(d.hzcq)), "Corrección quitada");
  }
  if (d.hzed) return openH(H[d.hzed]);
  if (d.hzrm) {
    if (!isAdmin || !confirm("¿Borrar este hallazgo? No se puede deshacer.")) return;
    try { await fbDelete(COL_H, d.hzrm); flash("Hallazgo borrado"); } catch (err) { flash("No se pudo borrar: " + err.message); }
    return;
  }
  if (d.hzte) { if (!isAdmin) return; editT = d.hzte; $("htN").value = HT[editT]?.nombre || ""; $("htSubmit").textContent = "Guardar nombre"; $("htCancel").hidden = false; $("htN").focus(); return; }
  if (d.hztd) {
    if (!isAdmin) return;
    const n = Object.values(H).filter((h) => h.tipo === d.hztd).length;
    if (!confirm(`¿Quitar "${HT[d.hztd]?.nombre}" de la lista?${n ? ` Los ${n} registros que ya lo usan se mantienen.` : ""}`)) return;
    try { await fbDelete(COL_HT, d.hztd); flash("Hallazgo quitado de la lista"); } catch (err) { flash("No se pudo quitar: " + err.message); }
  }
});

let unsubs = [];
onAuthStateChanged(auth, (u) => {
  unsubs.forEach((f) => f()); unsubs = [];
  C = {}; H = {}; HT = {};
  if (!u) return;
  isAdmin = u.email === ADMIN_EMAIL;
  const ready = { c: false, h: false, ht: false };
  const go = () => { if (ready.c && ready.h && ready.ht) renderAll(); };
  unsubs.push(onSnapshot(collection(db, COL_C), (s) => { C = {}; s.forEach((d) => (C[d.id] = { _id: d.id, ...d.data() })); ready.c = true; go(); }, () => {}));
  unsubs.push(onSnapshot(collection(db, COL_H), (s) => { H = {}; s.forEach((d) => (H[d.id] = { _id: d.id, ...d.data() })); ready.h = true; go(); }, () => {}));
  unsubs.push(onSnapshot(collection(db, COL_HT), async (s) => {
    HT = {}; s.forEach((d) => (HT[d.id] = { _id: d.id, ...d.data() }));
    if (!s.size && isAdmin) {
      // Primera vez: siembra la lista con los ejemplos de la matriz original.
      try {
        await Promise.all(TIPOS_SEED.map((n, i) => fbSave(COL_HT, "h" + pad(i + 1), { nombre: n, orden: i })));
        await fbSave(COL_HT, "_meta", { meta: true });
      } catch (e) { /* sin permisos: se queda vacía */ }
    }
    ready.ht = true; go();
  }, () => {}));
});
