// Sección "Reuniones": programa de reuniones de seguimiento documental con los contratistas
// (programa, calendario, seguimiento por empresa y resumen mensual), más los bloques de
// reuniones en Inicio y en la ficha del contratista.
// - Las reglas están en reuniones-engine.js y los datos en reuniones-datos.js (gv_reuniones).
// - El estado documental sale de lo importado en Documentos (historial.js) y los hallazgos
//   abiertos de gv_hallazgos: aquí no se escriben a mano.
// - Un compromiso crea una tarea en Prioridades (gv_matriz); la reunión guarda solo su id.
import { auth, db, onAuthStateChanged, collection, doc, onSnapshot, query, where, setDoc, updateDoc, newId } from "/js/firebase-init.js";
import * as HIST from "./historial.js";
import * as D from "./reuniones-datos.js";
import {
  ESTADOS, ESTADO_N, ESTADO_COLOR, POR_CONFIRMAR, TEMA, FERIADOS, porHacer, sinRegistrar, porFecha, aplicarCambio,
  documentosDe, hallazgosAbiertos, seguimiento, rankingActividad, resumenMensual, leerPrograma, programarEmpresa,
} from "./reuniones-engine.js";
import { donut, initTooltips } from "./statcharts.js";
import { ESTANDAR_POR_ID } from "./estandar.js";

const COL_C = "gv_contratistas", COL_H = "gv_hallazgos", COL_M = "gv_matriz";
const ADMIN_EMAIL = "jermanperines@gmail.com";
const MANDANTE = "Massiva", SEDE = "Bodega Colina";
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const partes = (s) => s.split("-").map(Number);
const fmt = (s) => { if (!s) return ""; const [y, m, d] = partes(s); return `${d} ${MES[m - 1]}${y !== new Date().getFullYear() ? " " + y : ""}`; };
const diaCorto = (s) => { const [y, m, d] = partes(s); return new Date(y, m - 1, d).toLocaleDateString("es-CL", { weekday: "short" }).replace(".", ""); };
const mesN = (k) => `${MESES[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

let me = "", isAdmin = false, C = {}, H = {}, M = {};
let calY = new Date().getFullYear(), calM = new Date().getMonth(), calSel = null;
let editR = null, comps = [], impo = null, perfilId = null, verMes = today().slice(0, 7);

let toastTimer;
function flash(msg) {
  $("toastT").textContent = msg; $("toast").style.display = "flex";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").style.display = "none"), 6000);
}
const errTxt = (err) => (String(err?.code).includes("permission") ? "la base de datos no lo permitió (¿están publicadas las reglas nuevas?)." : err?.message || err);
const nombre = (id) => C[id]?.nombre || "Contratista eliminado";
const bloqueado = (id) => C[id]?.acreditacion === "Bloqueado";
const activas = () => D.reuniones().filter((r) => C[r.contratista_id]);
const buscar = (k) => { const [c, id] = k.split("|"); return D.reuniones().find((r) => r.contratista_id === c && r._id === id); };
const clave = (r) => esc(`${r.contratista_id}|${r._id}`);
const contratistas = () => Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
const chip = (e) => `<span class="tipo" style="--c:${ESTADO_COLOR[e]}">${ESTADO_N[e]}</span>`;
const movida = (r) => (r.reagendos?.length ? `Antes: ${r.reagendos.map((x) => fmt(x.de)).join(", ")}` : "");
const avisos = (r) =>
  (sinRegistrar(r, today()) ? `<span class="late">Sin registrar</span>` : "") +
  (bloqueado(r.contratista_id) && porHacer(r) ? `<span class="late">Empresa bloqueada: confirmar</span>` : "");

// ---------------- Programa ----------------
function fillFiltros() {
  const keep = (sel, html, def = "") => { const v = sel.value; sel.innerHTML = html; sel.value = [...sel.options].some((o) => o.value === v) ? v : def; };
  keep($("reC"), `<option value="">Todos los contratistas</option>` + contratistas().map((c) => `<option value="${esc(c._id)}">${esc(c.nombre)}</option>`).join(""));
  const meses = [...new Set([today().slice(0, 7), ...activas().map((r) => r.fecha.slice(0, 7))])].sort();
  $("reM").innerHTML = `<option value="">Todos los meses</option>` + meses.map((m) => `<option value="${m}">${mesN(m)}</option>`).join("");
  $("reM").value = meses.includes(verMes) ? verMes : "";
}
function renderPrograma() {
  const all = activas(), hoy = today();
  const fc = $("reC").value, fe = $("reE").value, fm = $("reM").value;
  const rows = all.filter((r) => (!fc || r.contratista_id === fc) && (!fm || r.fecha.startsWith(fm))
    && (!fe || (fe === "sinreg" ? sinRegistrar(r, hoy) : r.estado === fe))).sort(porFecha);
  if (!rows.length) { $("reTbl").innerHTML = `<div class="emptyt">Ninguna reunión coincide con los filtros.</div>`; return; }
  $("reTbl").innerHTML = `<p class="sub">${pl(rows.length, "reunión", "reuniones")}</p>
<table class="stack"><thead><tr><th>Fecha</th><th>Contratista</th><th>Horario y lugar</th><th>Estado</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr>
<td class="date">${esc(diaCorto(r.fecha))} ${esc(fmt(r.fecha))}${avisos(r)}</td>
<td class="desc"><b>${esc(nombre(r.contratista_id))}</b>${[movida(r), r.obs, r.compromisos?.length ? pl(r.compromisos.length, "compromiso", "compromisos") : ""].filter(Boolean).map((x) => `<small>${esc(x)}</small>`).join("")}</td>
<td class="desc">${r.horario === POR_CONFIRMAR && r.modalidad === POR_CONFIRMAR ? `<small>${POR_CONFIRMAR}</small>` : `${esc(r.horario)}<small>${esc(r.modalidad)}</small>`}</td>
<td>${isAdmin ? `<select class="est rest" style="--c:${ESTADO_COLOR[r.estado]}" data-reest="${clave(r)}" aria-label="Estado de la reunión con ${esc(nombre(r.contratista_id))}">${ESTADOS.map(([k, n]) => `<option value="${k}"${k === r.estado ? " selected" : ""}>${n}</option>`).join("")}</select>` : chip(r.estado)}</td>
<td class="acts"><button type="button" data-reop="${clave(r)}">${isAdmin ? "Abrir" : "Ver"}</button></td></tr>`).join("")}</tbody></table>`;
}
function renderKpis() {
  const all = activas(), hoy = today(), mes = hoy.slice(0, 7);
  const sr = all.filter((r) => sinRegistrar(r, hoy)).length, mm = all.filter((r) => r.fecha.startsWith(mes));
  const n = (e) => all.filter((r) => r.estado === e).length;
  $("reK").innerHTML = [
    [all.filter((r) => porHacer(r) && r.fecha === hoy).length, "para hoy"],
    [mm.filter((r) => porHacer(r) && r.fecha >= hoy).length, "quedan este mes"],
    [n("realizada"), "realizadas en total"],
    [n("cancelada"), "canceladas en total"],
  ].map(([v, t]) => `<div><b>${v}</b><span>${t}</span></div>`).join("")
    + `<div${sr ? ` class="alerta"` : ""}><b>${sr}</b><span>sin registrar</span>${sr ? `<button type="button" data-resinreg>Ver cuáles</button>` : ""}</div>`;
  const rk = rankingActividad(contratistas(), all), lideres = rk.filter((x) => x.n === rk[0].n);
  $("reTop").innerHTML = !rk.length ? `Empresa con más actividad: aún no hay reuniones con resultado anotado.`
    : `Empresa con más actividad: <b>${esc(lideres[0].c.nombre)}</b>${lideres.length > 1 ? ` y ${lideres.length - 1} más, con ${pl(rk[0].n, "reunión", "reuniones")} cada una` : `, con ${pl(rk[0].n, "reunión", "reuniones")}`}. <button type="button" class="relink" data-rerank>Ver ranking</button>`;
}

// ---------------- Calendario (lunes a viernes) ----------------
function renderCal() {
  $("reCalT").textContent = `${MESES[calM]} ${calY}`;
  const dia = {};
  activas().sort(porFecha).forEach((r) => (dia[r.fecha] ||= []).push(r));
  const off = (new Date(calY, calM, 1).getDay() + 6) % 7, dim = new Date(calY, calM + 1, 0).getDate(), hoy = today();
  let h = ["Lun", "Mar", "Mié", "Jue", "Vie"].map((d) => `<div class="mx-dow">${d}</div>`).join("");
  for (let i = 0; i < Math.ceil((off + dim) / 7) * 7; i++) {
    if (i % 7 > 4) continue;
    const d = new Date(calY, calM, i - off + 1), k = ymd(d);
    if (d.getMonth() !== calM) { h += `<div class="mx-day vacio"></div>`; continue; }
    const x = dia[k] || [], fer = FERIADOS[k];
    h += `<button type="button" class="mx-day${k === hoy ? " today" : ""}${k === calSel ? " sel" : ""}${fer ? " feriado" : ""}" data-reday="${k}" aria-label="${d.getDate()} de ${MESES[calM]}${fer ? `, feriado ${esc(fer)}` : ""}, ${pl(x.length, "reunión", "reuniones")}">
<span class="mx-dn">${d.getDate()}</span>${fer ? `<span class="mx-more">${esc(fer)}</span>` : ""}
${x.slice(0, 4).map((r) => `<span class="rechip" style="--c:${ESTADO_COLOR[r.estado]}" title="${esc(nombre(r.contratista_id))}: ${ESTADO_N[r.estado]}">${esc(nombre(r.contratista_id))}</span>`).join("")}
${x.length > 4 ? `<span class="mx-more">+${x.length - 4} más</span>` : ""}</button>`;
  }
  $("reCal").innerHTML = h;
  if (!calSel) { $("reDay").innerHTML = `<p class="note">Elige un día para ver sus reuniones.</p>`; return; }
  const [y, m, d] = partes(calSel), x = dia[calSel] || [];
  $("reDay").innerHTML = `<div class="mx-daybox"><h3>${esc(new Date(y, m - 1, d).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }))}</h3>
${x.length ? `<ul class="ags">${x.map(item).join("")}</ul>` : `<p class="sub">Sin reuniones este día.</p>`}
${isAdmin ? `<button type="button" data-renew="${calSel}">+ Agendar en este día</button>` : ""}</div>`;
}
// Tarjeta de una reunión (calendario, Inicio).
function item(r) {
  const [, m, d] = partes(r.fecha);
  return `<li><button type="button" class="agi" data-reop="${clave(r)}" style="--c:${ESTADO_COLOR[r.estado]}"><i class="refecha"><b>${d}</b><small>${MES[m - 1]}</small></i><span><b>${esc(nombre(r.contratista_id))}</b><small>${ESTADO_N[r.estado]} · ${r.horario === POR_CONFIRMAR ? "horario por confirmar" : esc(r.horario)}</small>${avisos(r)}</span></button></li>`;
}

// ---------------- Seguimiento por empresa ----------------
const segDatos = () => seguimiento({ contratistas: contratistas(), reuniones: activas(), docTrab: HIST.DT, docEmp: HIST.DE, hallazgos: H, tareas: M, hoy: today() });
function renderSeg() {
  const rows = segDatos(), v = (x) => (x == null ? `<span class="note">s/d</span>` : x);
  const niveles = [["red", "con documentos vencidos"], ["amb", "por cancelaciones o reagendas"], ["g", "sin alerta"]];
  $("reSeg").innerHTML = `<div class="semaf">${niveles.map(([k, t]) => `<span><i style="background:var(--${k})"></i><b>${rows.filter((r) => r.alerta[1] === k).length}</b> ${t}</span>`).join("")}</div>
<div class="retbl"><table class="stack"><thead><tr><th>Empresa</th><th>Alerta</th><th class="n">Realizadas</th><th class="n">Reagendadas</th><th class="n">Canceladas</th><th class="n">Asistencia</th><th>Próxima reunión</th><th class="n">Vencidos</th><th class="n">Pendientes</th><th class="n">Rechazados</th><th class="n">Al día</th><th class="n">Hallazgos abiertos</th><th class="n">Compromisos abiertos</th></tr></thead><tbody>${rows.map((r) => `<tr>
<td><button type="button" class="relink" data-ver="${esc(r.c._id)}">${esc(r.c.nombre)}</button></td>
<td><span class="hzest"><i style="background:var(--${r.alerta[1]})"></i>${r.alerta[0]}</span></td>
<td class="n">${r.total || !isAdmin ? `${r.realizadas} <small class="note">de ${r.total}</small>` : `<button type="button" class="relink" data-resumar="${esc(r.c._id)}">Agendar</button>`}</td><td class="n">${r.reagendadas}</td><td class="n">${r.canceladas}</td>
<td class="n">${r.asistencia == null ? "—" : r.asistencia + "%"}</td><td class="date">${esc(fmt(r.proxima)) || "—"}</td>
<td class="n">${v(r.docs?.venc)}</td><td class="n">${v(r.docs?.falta)}</td><td class="n">${v(r.docs?.rech)}</td><td class="n">${v(r.docs?.vig)}</td>
<td class="n">${r.hall}</td><td class="n">${r.comp}</td></tr>`).join("")}</tbody></table></div>
<p class="note">Asistencia: realizadas sobre realizadas más canceladas. Reagendadas: reuniones que cambiaron de fecha al menos una vez. Los documentos (de la empresa y sus trabajadores) son los importados en Documentos: "Pendientes" son los que faltan. Alerta roja: tiene documentos vencidos. Amarilla: 2 o más reuniones canceladas o reagendadas.</p>`;
}

// Agenda de una vez las reuniones de una empresa que todavía no tiene ninguna.
async function sumarAlPrograma(id) {
  if (!isAdmin || D.reunionesDe(id).length) return;
  const rs = programarEmpresa(id, D.reuniones(), today());
  if (!rs.length) { flash("El programa no tiene fechas futuras. Agrega la reunión con + Nueva reunión."); return; }
  if (!confirm(`¿Agendar ${pl(rs.length, "reunión", "reuniones")} con ${nombre(id)}? La primera sería el ${fmt(rs[0].fecha)} y la última el ${fmt(rs.at(-1).fecha)}.`)) return;
  try { await D.guardarReuniones(rs); flash(`${nombre(id)}: ${pl(rs.length, "reunión agendada", "reuniones agendadas")}`); }
  catch (err) { flash("No se pudo guardar: " + errTxt(err)); }
}

// ---------------- Resumen: ranking de empresas y totales por mes ----------------
const TOP = 10, ACTIVIDAD = ESTADOS.filter(([k]) => k !== "programada");
let verTodas = false;
function ranking(all) {
  const rk = rankingActividad(contratistas(), all), max = rk[0]?.n || 1, sin = contratistas().length - rk.length;
  const filas = (verTodas ? rk : rk.slice(0, TOP)).map((x, i) => {
    const det = ACTIVIDAD.filter(([k]) => x[k]).map(([k, n]) => `${n}s ${x[k]}`).join(", ");
    return `<div class="srow wide hzrank" tabindex="0" data-tip="${esc(`${x.c.nombre}: ${det}`)}"><span class="sl">${i + 1}. ${esc(x.c.nombre)}</span><span class="strack seg">${ACTIVIDAD.map(([k, , c]) => (x[k] ? `<i style="width:${(x[k] / max) * 100}%;background:${c}"></i>` : "")).join("")}</span><span class="sv">${x.n}</span></div>`;
  }).join("");
  return `<div class="card rerank"><h3>Empresas con más actividad en reuniones</h3>${!rk.length
    ? `<p class="empty">Aún no hay reuniones con resultado anotado. En Programa, cambia el estado de cada una a Realizada, Reagendada o Cancelada y la empresa aparecerá aquí.</p>`
    : `${filas}<div class="legend">${ACTIVIDAD.map(([, n, c]) => `<span><i style="background:${c}"></i>${n}s</span>`).join("")}</div>
${rk.length > TOP ? `<button type="button" class="relink" data-retodas>${verTodas ? `Ver solo las ${TOP} primeras` : `Ver las ${rk.length} empresas`}</button>` : ""}
<p class="note">Cuenta las reuniones realizadas, reagendadas y canceladas; las programadas no suman.${sin ? ` ${pl(sin, "empresa todavía no tiene", "empresas todavía no tienen")} actividad.` : ""}</p>`}</div>`;
}
function renderRes() {
  const all = activas(), meses = resumenMensual(all), max = Math.max(1, ...meses.map((m) => m.total));
  $("reRes").innerHTML = `${ranking(all)}<div class="stats"><div class="card"><h3>Distribución total</h3>${donut(ESTADOS.map(([k, n, c]) => ({ label: n + "s", value: all.filter((r) => r.estado === k).length, color: c })), { centerLabel: "reuniones" })}</div>
<div class="card"><h3>Reuniones por mes</h3>${meses.map((m) => `<div class="srow" tabindex="0" data-tip="${esc(`${mesN(m.mes)}: ${ESTADOS.map(([k, n]) => `${n} ${m[k]}`).join(", ")}`)}"><span class="sl">${mesN(m.mes)}</span><span class="strack seg">${ESTADOS.map(([k, , c]) => (m[k] ? `<i style="width:${(m[k] / max) * 100}%;background:${c}"></i>` : "")).join("")}</span><span class="sv">${m.total}</span></div>`).join("")}</div></div>
<div class="retbl"><table class="stack"><thead><tr><th>Mes</th>${ESTADOS.map(([, n]) => `<th class="n">${n}s</th>`).join("")}<th class="n">Total</th></tr></thead><tbody>${meses.map((m) => `<tr><td>${mesN(m.mes)}</td>${ESTADOS.map(([k]) => `<td class="n">${m[k]}</td>`).join("")}<td class="n"><b>${m.total}</b></td></tr>`).join("")}</tbody></table></div>
<p class="note">Este resumen también sale en el informe PDF (Documentos → Empresas).</p>`;
}

// ---------------- Inicio y ficha del contratista ----------------
function renderInicio() {
  const box = $("agReu"), hoy = today(), all = activas();
  if (!all.length) { box.innerHTML = ""; return; }
  const prox = all.filter((r) => porHacer(r) && r.fecha >= hoy).sort(porFecha).slice(0, 4);
  const sr = all.filter((r) => sinRegistrar(r, hoy)).length;
  box.innerHTML = `<div class="agh"><h3>Próximas reuniones</h3><button type="button" data-ir="re">Ver programa</button></div>`
    + (prox.length ? `<ul class="ags">${prox.map(item).join("")}</ul>` : `<p class="agv">No quedan reuniones programadas.</p>`)
    + (sr ? `<p class="agv resr">${pl(sr, "reunión ya pasó y no tiene resultado anotado", "reuniones ya pasaron y no tienen resultado anotado")}. <button type="button" data-resinreg>Registrarlas</button></p>` : "");
}
function renderPerfil() {
  if (!perfilId || !$("dP").open) return;
  const rs = D.reunionesDe(perfilId).sort(porFecha), hoy = today(), n = (e) => rs.filter((r) => r.estado === e).length;
  const prox = rs.find((r) => porHacer(r) && r.fecha >= hoy), hechas = rs.filter((r) => !porHacer(r) || sinRegistrar(r, hoy)).reverse().slice(0, 6);
  $("pReu").innerHTML = !rs.length ? "" : `<h3 style="font-size:18px;margin:0 0 8px">Reuniones de seguimiento</h3>
<p class="sub" style="margin:0 0 8px">${pl(n("realizada"), "realizada", "realizadas")} de ${rs.length}, ${pl(n("cancelada"), "cancelada", "canceladas")}. ${prox ? `Próxima: ${esc(diaCorto(prox.fecha))} ${esc(fmt(prox.fecha))}.` : "Sin próximas fechas."}</p>
${hechas.length ? `<ul class="relist">${hechas.map((r) => `<li><span>${esc(fmt(r.fecha))}</span>${chip(r.estado)}<small>${sinRegistrar(r, hoy) ? "Sin registrar" : esc(r.obs)}</small></li>`).join("")}</ul>` : ""}`;
}
document.addEventListener("perfil:abierto", (e) => { perfilId = e.detail; renderPerfil(); });

// ---------------- Formulario de reunión ----------------
function renderContexto() {
  const id = $("reFC").value, box = $("reCtx");
  if (!id) { box.innerHTML = ""; return; }
  const d = documentosDe(id, Object.values(HIST.DT).filter((w) => w.contratista_id === id), HIST.DE);
  const hs = Object.values(H).filter((h) => h.contratista_id === id && hallazgosAbiertos(h) > 0);
  const previos = D.reunionesDe(id).filter((r) => r._id !== editR?._id).flatMap((r) => r.compromisos || []).filter((c) => M[c.id] && M[c.id].estado !== "completada");
  box.innerHTML = `<h3>Para revisar con la empresa</h3>
<p>${d ? `<b>${d.venc}</b> documentos vencidos, <b>${d.falta}</b> pendientes y <b>${d.rech}</b> rechazados.` : "Aún no hay documentos importados de esta empresa."}</p>
${hs.length ? `<p>Hallazgos abiertos:</p><ul>${hs.slice(0, 5).map((h) => `<li>${esc(ESTANDAR_POR_ID[h.tipo]?.nombre || h.tipo_nombre || "Hallazgo")} (${hallazgosAbiertos(h)})</li>`).join("")}${hs.length > 5 ? `<li>y ${hs.length - 5} más</li>` : ""}</ul>` : `<p>Sin hallazgos abiertos.</p>`}
${previos.length ? `<p>Compromisos anteriores sin cumplir:</p><ul>${previos.map((c) => `<li>${esc(c.texto)}${c.fecha ? ` (para el ${esc(fmt(c.fecha))})` : ""}</li>`).join("")}</ul>` : ""}`;
}
function renderComps() {
  const estado = (c) => (!c.id ? "se crea al guardar" : !M[c.id] ? (isAdmin ? "borrada de Prioridades" : "") : M[c.id].estado === "completada" ? "cumplido" : "abierto");
  $("reCL").innerHTML = comps.map((c, i) => `<div class="tiprow"><span class="tipname">${esc(c.texto)}<small>${[c.fecha && `Para el ${fmt(c.fecha)}`, estado(c)].filter(Boolean).map(esc).join(" · ")}</small></span>${isAdmin ? `<button type="button" data-recq="${i}">Quitar</button>` : ""}</div>`).join("")
    || `<p class="note" style="margin:0">Sin compromisos.</p>`;
}
function openR(r, preset = {}) {
  if (!r && !isAdmin) return;
  editR = r || null;
  const x = r || { contratista_id: "", fecha: "", horario: "", modalidad: "", tema: TEMA, responsable: activas()[0]?.responsable || "", asistentes: "", estado: "programada", obs: "", ...preset };
  comps = [...(x.compromisos || [])];
  $("reFt").textContent = r ? "Reunión de seguimiento" : "Nueva reunión";
  $("reErr").textContent = "";
  $("reFC").innerHTML = `<option value="">Elige un contratista…</option>` + contratistas().map((c) => `<option value="${esc(c._id)}">${esc(c.nombre)}</option>`).join("");
  $("reFC").value = x.contratista_id;
  $("reFF").value = x.fecha;
  $("reFE").innerHTML = ESTADOS.map(([k, n]) => `<option value="${k}">${n}</option>`).join("");
  $("reFE").value = x.estado;
  const conf = (s) => (s === POR_CONFIRMAR ? "" : s || "");
  $("reFH").value = conf(x.horario); $("reFL").value = conf(x.modalidad);
  $("reFT").value = x.tema || ""; $("reFR").value = x.responsable || ""; $("reFA").value = x.asistentes || ""; $("reFO").value = x.obs || "";
  $("reFMov").textContent = r ? movida(r) : "";
  $("reCT").value = ""; $("reCF").value = "";
  ["reFF", "reFE", "reFH", "reFL", "reFT", "reFR", "reFA", "reFO"].forEach((id) => ($(id).disabled = !isAdmin));
  $("reFC").disabled = !!r || !isAdmin;
  $("reRm").hidden = !r;
  renderContexto(); renderComps();
  $("dRe").showModal();
}
function sumarComp() {
  const texto = $("reCT").value.trim();
  if (!texto) return;
  comps.push({ id: "", texto, fecha: $("reCF").value });
  $("reCT").value = ""; $("reCF").value = "";
  renderComps();
}
async function crearTarea(c, contratistaId) {
  const id = newId(COL_M), ahora = new Date().toISOString();
  await setDoc(doc(db, COL_M, id), {
    texto: `${nombre(contratistaId)}: ${c.texto}`.slice(0, 200), cuadrante: "q2", fecha: c.fecha || "", duenio: me, creadoPor: me,
    delegadoA: "", delegadoNombre: "", estado: "pendiente", evidencia: "", completadaEn: "", participantes: [me],
    creado: ahora, actualizadoPor: me, _id: id, _updatedAt: ahora,
  });
  c.id = id; // queda en `comps`: si luego falla el guardado, reintentar no duplica la tarea
}
$("fmRe").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;
  sumarComp(); // por si quedó un compromiso escrito sin agregar
  const contratista_id = $("reFC").value;
  if (!contratista_id) { $("reErr").textContent = "Elige un contratista."; return; }
  const t = (id) => $(id).value.trim();
  // Se relee la reunión: pudo cambiar con el formulario abierto.
  const prev = editR && (D.reunionesDe(contratista_id).find((r) => r._id === editR._id) || editR);
  const { data, error } = aplicarCambio(prev, {
    fecha: $("reFF").value, horario: t("reFH") || POR_CONFIRMAR, modalidad: t("reFL") || POR_CONFIRMAR, tema: t("reFT"),
    responsable: t("reFR"), asistentes: t("reFA"), estado: $("reFE").value, obs: t("reFO"), ciclo: prev?.ciclo || 0,
  }, today());
  if (error) { $("reErr").textContent = error; return; }
  if (FERIADOS[data.fecha] && data.fecha !== prev?.fecha && !confirm(`El ${fmt(data.fecha)} es feriado (${FERIADOS[data.fecha]}). ¿Agendar igual?`)) return;
  const btn = $("reSave"); btn.disabled = true;
  try {
    for (const c of comps) if (!c.id) await crearTarea(c, contratista_id);
    await D.guardarReuniones([{ ...data, _id: prev?._id || "n" + newId(COL_M), contratista_id, compromisos: comps }]);
    $("dRe").close();
    flash(data.estado === "reagendada" && data.fecha !== prev?.fecha ? `Reunión reagendada para el ${fmt(data.fecha)}` : "Reunión guardada");
  } catch (err) { $("reErr").textContent = "No se pudo guardar: " + errTxt(err); renderComps(); } finally { btn.disabled = false; }
});
$("reCAdd").onclick = sumarComp;
$("reCT").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sumarComp(); } });
$("reFC").addEventListener("change", renderContexto);
$("reRm").onclick = async () => {
  if (!isAdmin || !editR) return;
  if (!confirm(`¿Borrar esta reunión con ${nombre(editR.contratista_id)}? Si no se hizo, es mejor marcarla como Cancelada para que cuente en el seguimiento. No se puede deshacer.`)) return;
  try { await D.borrarReunion(editR); $("dRe").close(); flash("Reunión borrada"); } catch (err) { $("reErr").textContent = "No se pudo borrar: " + errTxt(err); }
};

// ---------------- Cargar el Excel del programa ----------------
const normM = (s) => String(s || "").trim().toLowerCase();
async function leerExcel(file) {
  const XLSX = await import("https://cdn.sheetjs.com/xlsx-latest/package/xlsx.mjs");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const hoja = wb.SheetNames.find((n) => normM(n).startsWith("programa")) || wb.SheetNames[0];
  return leerPrograma(XLSX.utils.sheet_to_json(wb.Sheets[hoja], { header: 1, defval: "", raw: true }), Object.values(C));
}
$("reImpB").onclick = () => $("reImp").click();
$("reImp").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f || !isAdmin) return;
  if (!D.listo) { flash("Espera a que carguen las reuniones y vuelve a intentarlo."); return; }
  flash("Leyendo el Excel…");
  try {
    const r = await leerExcel(f);
    const ya = new Set(D.reuniones().map((x) => `${x.contratista_id}|${x._id}`));
    const nuevas = r.reuniones.filter((x) => !ya.has(`${x.contratista_id}|${x._id}`));
    const con = new Set([...r.reuniones, ...D.reuniones()].map((x) => x.contratista_id));
    const sin = contratistas().filter((c) => !con.has(c._id));
    const mand = contratistas().filter((c) => normM(c.mandante) === normM(SEDE));
    impo = { ...r, nuevas, mand };
    $("riInfo").innerHTML = `<p>${nuevas.length ? `Se agregarán <b>${pl(nuevas.length, "reunión", "reuniones")}</b> de ${pl(new Set(nuevas.map((x) => x.contratista_id)).size, "empresa", "empresas")}.` : "El Excel no trae reuniones nuevas."}</p>
${r.reuniones.length > nuevas.length ? `<p>${pl(r.reuniones.length - nuevas.length, "ya estaba en la app y no se toca", "ya estaban en la app y no se tocan")}, aunque el Excel diga otra cosa.</p>` : ""}
${r.sinEmpresa.length ? `<p class="err">No se cargan, porque la empresa no está en Contratistas: ${r.sinEmpresa.map(esc).join(", ")}.</p>` : ""}
${r.filasMalas ? `<p class="err">${pl(r.filasMalas, "fila sin fecha o estado válido no se carga", "filas sin fecha o estado válido no se cargan")}.</p>` : ""}`;
    $("riSin").innerHTML = sin.length ? `<p>Estas empresas no tienen reuniones. Marca las que quieras sumar: tendrán una por ciclo desde hoy, en el día con menos reuniones.</p>`
      + sin.map((c) => `<label class="recheck"><input type="checkbox" value="${esc(c._id)}"${c.acreditacion === "Bloqueado" ? "" : " checked"}> ${esc(c.nombre)}${c.acreditacion === "Bloqueado" ? " (bloqueada)" : ""}</label>`).join("") : "";
    $("riMandL").hidden = !mand.length; $("riMand").checked = !!mand.length;
    $("riMandT").textContent = `Corregir ${pl(mand.length, "contratista", "contratistas")}: mandante ${MANDANTE}, sede ${SEDE}`;
    $("riErr").textContent = "";
    $("toast").style.display = "none";
    $("dRI").showModal();
  } catch (err) { console.error(err); flash("No se pudo leer el Excel: " + (err.message || err)); }
});
$("fmRI").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin || !impo) return;
  // Una por una, para que cada empresa considere los días que ocupó la anterior.
  const extra = [];
  $("riSin").querySelectorAll("input:checked").forEach((i) => extra.push(...programarEmpresa(i.value, [...D.reuniones(), ...impo.nuevas, ...extra], today())));
  const btn = $("riOk"); btn.disabled = true;
  try {
    await D.guardarReuniones([...impo.nuevas, ...extra]);
    // updateDoc: cambia solo estos dos datos de cada ficha.
    if ($("riMand").checked) for (const c of impo.mand) await updateDoc(doc(db, COL_C, c._id), { mandante: MANDANTE, sede: SEDE, _updatedAt: new Date().toISOString() });
    $("dRI").close();
    const n = impo.nuevas.length + extra.length;
    flash(n ? `Programa cargado: ${pl(n, "reunión nueva", "reuniones nuevas")}.` : "Listo: no había reuniones nuevas.");
  } catch (err) { $("riErr").textContent = "No se pudo cargar completo: " + errTxt(err) + " Puedes repetir la carga: no se duplica nada."; } finally { btn.disabled = false; }
});

// ---------------- Vistas y eventos ----------------
let vista = "programa";
function setVista(v) {
  vista = v;
  document.querySelectorAll("[data-rev]").forEach((b) => b.setAttribute("aria-selected", b.dataset.rev === v));
  document.querySelectorAll("[data-rep]").forEach((p) => (p.hidden = p.dataset.rep !== v));
  renderSeccion();
}
function renderSeccion() {
  if ($("vRe").hidden) return;
  const hay = activas().length > 0;
  $("reBody").hidden = !hay; $("reVacio").hidden = hay;
  if (!hay) {
    $("reVacio").textContent = D.error ? "No se pudo abrir el programa: " + errTxt(D.error) : !D.listo ? "Cargando reuniones…"
      : isAdmin ? "Aún no hay reuniones. Carga tu Excel del programa con el botón de arriba, o agrega la primera a mano." : "Aún no hay reuniones programadas.";
    return;
  }
  renderKpis();
  ({ programa: () => { fillFiltros(); renderPrograma(); }, calendario: renderCal, empresas: renderSeg, resumen: renderRes })[vista]();
}
function renderAll() {
  renderInicio(); renderPerfil(); renderSeccion();
  if ($("dRe").open) { renderContexto(); renderComps(); }
}
document.querySelectorAll("[data-rev]").forEach((b) => (b.onclick = () => setVista(b.dataset.rev)));
document.addEventListener("tab:reuniones", renderSeccion);
["reC", "reE"].forEach((id) => $(id).addEventListener("change", renderPrograma));
$("reM").addEventListener("change", () => { verMes = $("reM").value; renderPrograma(); });
$("bNewRe").onclick = () => openR(null, { fecha: vista === "calendario" && calSel ? calSel : "" });
const moverMes = (n) => { const d = new Date(calY, calM + n, 1); calY = d.getFullYear(); calM = d.getMonth(); calSel = null; renderCal(); };
$("reCalPrev").onclick = () => moverMes(-1); $("reCalNext").onclick = () => moverMes(1);
$("reCalHoy").onclick = () => { const d = new Date(); calY = d.getFullYear(); calM = d.getMonth(); calSel = today(); renderCal(); };

document.body.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.reop) { const r = buscar(d.reop); if (r) openR(r); return; }
  if (d.reday) { calSel = d.reday; return renderCal(); }
  if (d.renew) return openR(null, { fecha: d.renew });
  if (d.resumar) return void sumarAlPrograma(d.resumar);
  if ("rerank" in d) { setVista("resumen"); return $("reRes").scrollIntoView({ block: "start" }); }
  if ("retodas" in d) { verTodas = !verTodas; return renderRes(); }
  if (d.recq) { comps.splice(Number(d.recq), 1); return renderComps(); }
  if ("resinreg" in d) {
    if ($("vRe").hidden) $("tRe").click();
    verMes = ""; setVista("programa");
    $("reC").value = ""; $("reE").value = "sinreg"; renderPrograma();
    window.scrollTo(0, 0);
  }
});
$("reTbl").addEventListener("change", async (e) => {
  const k = e.target.dataset.reest, r = k && buscar(k);
  if (!isAdmin || !r) return;
  const estado = e.target.value;
  if (estado === "reagendada") { e.target.value = r.estado; openR(r); $("reErr").textContent = "Elige la nueva fecha y guarda: quedará como Reagendada."; $("reFF").focus(); return; }
  const { data, error } = aplicarCambio(r, { ...r, estado }, today());
  if (error) { flash(error); e.target.value = r.estado; return; }
  try { await D.guardarReuniones([data]); flash(`${nombre(r.contratista_id)}: ${ESTADO_N[estado].toLowerCase()}`); }
  catch (err) { flash("No se pudo guardar: " + errTxt(err)); e.target.value = r.estado; }
});
initTooltips($("vRe"));
D.onReuniones(renderAll);
HIST.onUpdate(renderAll);

// Para el informe PDF (reporte.js): null si todavía no hay programa.
export function datosInforme() {
  const rs = activas();
  return rs.length ? { hoy: today(), meses: resumenMensual(rs).map((m) => ({ ...m, nombre: mesN(m.mes) })), empresas: segDatos(), ranking: rankingActividad(contratistas(), rs) } : null;
}

let unsubs = [];
onAuthStateChanged(auth, (u) => {
  unsubs.forEach((f) => f()); unsubs = []; C = {}; H = {}; M = {};
  if (!u) return;
  me = (u.email || "").toLowerCase(); isAdmin = me === ADMIN_EMAIL;
  const oir = (ref, fn) => unsubs.push(onSnapshot(ref, (s) => { const m = {}; s.forEach((d) => (m[d.id] = { ...d.data(), _id: d.id })); fn(m); renderAll(); }, () => {}));
  oir(collection(db, COL_C), (m) => (C = m));
  oir(collection(db, COL_H), (m) => (H = m));
  oir(isAdmin ? collection(db, COL_M) : query(collection(db, COL_M), where("participantes", "array-contains", me)), (m) => (M = m));
});
