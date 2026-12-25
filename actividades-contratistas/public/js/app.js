import {
  auth, db, onAuthStateChanged, signOut,
  collection, onSnapshot, fbSave, fbDelete, newId,
} from "/js/firebase-init.js";
import { onReuniones, reuniones, reunionesDe, borrarReunionesDe, guardarReuniones } from "/js/reuniones-datos.js";
import { programarEmpresa } from "/js/reuniones-engine.js";
import { donut, lollipop, lineChart, gauge, bullets, treemap, initTooltips } from "/js/statcharts.js";

const COL_C = "gv_contratistas";
const COL_A = "gv_actividades";
const COL_T = "gv_tipos";
const COL_DG = "gv_docgen";
const ADMIN_EMAIL = "jermanperines@gmail.com";
let isAdmin = true;

// Tipos iniciales: se usan como valor por defecto hasta que llegue la primera
// instantánea de Firestore, y para sembrar la colección gv_tipos si está vacía.
const TIPOS_SEED = [
  ["rev", "Revisión de documentos", "N.º de documentos"],
  ["gen", "Generación de documentos", "Documento generado"],
  ["reu", "Reunión de seguimiento", "Modalidad o lugar"],
  ["cap", "Capacitación Tazki", "N.º de asistentes"],
  ["reu_sem", "Reunión semanal de avances", "Temas tratados"],
  ["rep_tazki", "Reporte estado documental Tazki", "Resumen enviado"],
];
let TIPOS = TIPOS_SEED;
const paletteSlot = (i) => "v" + ((i % 8) + 1);
const ESTADOS = ["Pendiente", "En curso", "Con observaciones", "Completada"];
// Documentos iniciales de "Generación de documentos": valor por defecto hasta que
// llegue la primera instantánea de Firestore, y semilla de gv_docgen si está vacía.
const DOC_GEN_SEED = [
  "Reglamento Interno de Higiene y Seguridad (RIOHS)",
  "Política SST",
  "Programa de prevención de riesgos",
  "Programa anual de capacitación",
  "Procedimientos de trabajo seguro para actividades a subcontratar",
  "Difusión de Procedimientos de trabajo seguro",
  "Matriz de Evaluación y control de Riesgos de Salud y Seguridad Laboral",
  "Difusión Matriz de Evaluación y control de Riesgos",
  "Listado elementos de protección personal por cargo",
  "Listado Equipos y Maquinarias a utilizar",
  "Organigrama",
  "Otro",
];
let DOC_GEN = DOC_GEN_SEED;
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return ymd(new Date(y, m - 1, d + n)); };
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fmt = (s) => { if (!s) return ""; const [y, m, d] = s.split("-").map(Number); return `${d} ${MES[m - 1]}${y !== new Date().getFullYear() ? " " + y : ""}`; };
const tipoN = (k) => (TIPOS.find((t) => t[0] === k) || [k, k])[1];
const tipoDet = (k) => (TIPOS.find((t) => t[0] === k) || [])[2] || "Detalle";

let C = {}, A = {}, T = {}, DG = {};
let unsubC = null, unsubA = null, unsubT = null, unsubDG = null;

function rebuildTipos() {
  const entries = Object.entries(T);
  if (!entries.length) return;
  entries.sort((a, b) => (a[1].orden ?? 0) - (b[1].orden ?? 0));
  TIPOS = entries.map(([k, v]) => [k, v.nombre, v.detalle || "Detalle"]);
  TIPO_COLOR = Object.fromEntries(entries.map(([k, v]) => [k, `var(--${v.color || "v1"})`]));
}

let toastTimer;
function flash(msg) {
  $("toastT").textContent = msg;
  $("toast").style.display = "flex";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").style.display = "none"; }, 5000);
}

function isOpen(a) { return a.estado !== "Completada"; }
function isLate(a) { return isOpen(a) && a.fecha && a.fecha < today(); }

// Pantalla de inicio: saludo con el resumen y la agenda (atrasadas, hoy, próximos 7 días).
const ICONO = {
  rev: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  gen: "M4 20l1-5L16 4l4 4L9 19zM14 6l4 4",
  reu: "M4 20v-2a5 5 0 0 1 10 0v2M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M17 20v-2a5 5 0 0 0-2-4M15 4a3 3 0 0 1 0 6",
  cap: "M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5",
  rep_tazki: "M4 20V10M10 20V4M16 20v-7M21 20H3",
};
ICONO.reu_sem = ICONO.reu;
const ICONO_OTRO = "M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1";
const AG_MAX = 5;
const actividades = (n) => `${n} actividad${n === 1 ? "" : "es"}`;
function agItem(a) {
  const tag = isAdmin ? "button" : "div";
  return `<li><${tag} class="agi"${isAdmin ? ` type="button" data-ed="${esc(a._id)}"` : ""} style="--c:${TIPO_COLOR[a.tipo] || "var(--v1)"}"><i><svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="${ICONO[a.tipo] || ICONO_OTRO}"/></svg></i><span><b>${esc(a.descripcion)}</b><small>${esc(C[a.contratista_id]?.nombre || "Sin contratista")} · ${esc(a.estado)}</small></span><em>${esc(fmt(a.fecha))}</em></${tag}></li>`;
}
function agBloque(titulo, list, filtro, vacio, late) {
  const mas = list.length > AG_MAX ? `<button type="button" data-lista="${filtro}">Ver las ${list.length}</button>` : "";
  return `<div class="agh${late ? " atras" : ""}"><h3>${titulo} <small>${list.length}</small></h3>${mas}</div>`
    + (list.length ? `<ul class="ags${late ? " atras" : ""}">${list.slice(0, AG_MAX).map(agItem).join("")}</ul>` : `<p class="agv">${vacio}</p>`);
}
// Saludo según el reloj del dispositivo, con un mensaje breve que rota cada hora.
const SALUDOS = {
  dia: ["¡Buenos días!", ["Que tengas una excelente jornada.", "Un buen momento para ordenar las prioridades del día.", "Empecemos con energía: paso a paso se avanza.", "Un café y a revisar la agenda."]],
  tarde: ["¡Buenas tardes!", ["Que siga bien la jornada.", "Una pausa corta también ayuda a rendir mejor.", "Buen momento para revisar cómo va el día.", "Vamos bien, sigamos avanzando."]],
  noche: ["¡Buenas noches!", ["Que tengas un buen descanso.", "Lo que falte puede esperar hasta mañana.", "Gracias por el trabajo de hoy.", "Descansar también es prevención."]],
};
let saludoDia = "";
function renderSaludo() {
  const d = new Date(), h = d.getHours();
  const [hola, frases] = SALUDOS[h < 6 || h >= 20 ? "noche" : h < 12 ? "dia" : "tarde"];
  $("hola").textContent = hola;
  $("frase").textContent = frases[(d.getDate() + h) % frases.length];
  saludoDia = today();
  renderReloj(d);
}
// Reloj de Inicio: esfera con agujas, hora y fecha del dispositivo.
function renderReloj(d) {
  const s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
  [["rjH", h * 30], ["rjM", m * 6], ["rjS", s * 6]].forEach(([id, g]) => $(id).setAttribute("transform", `rotate(${g} 50 50)`));
  const hora = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if ($("rjHora").textContent !== hora) $("rjHora").textContent = hora;
  const fecha = d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  if ($("rjFecha").textContent !== fecha) $("rjFecha").textContent = fecha;
}
// Mantiene el reloj y el saludo al día aunque la página quede abierta; si cambió la fecha, también la agenda.
function refrescarSaludo() {
  if (document.hidden || !saludoDia) return;
  if (saludoDia !== today()) renderPanel(); else renderSaludo();
}
renderSaludo();
setInterval(refrescarSaludo, 1000);
document.addEventListener("visibilitychange", refrescarSaludo);
function renderPanel() {
  const all = Object.values(A), t = today(), w = addDays(t, 7), mes = t.slice(0, 7);
  const open = all.filter(isOpen).sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""));
  const late = open.filter(isLate), hoy = open.filter((a) => a.fecha === t), prox = open.filter((a) => a.fecha > t && a.fecha <= w);
  const done = all.filter((a) => a.estado === "Completada" && (a.fecha_fin || a.fecha || "").startsWith(mes)).length;
  renderSaludo();
  const partes = [];
  if (late.length) partes.push(`${late.length} atrasada${late.length === 1 ? "" : "s"}`);
  if (hoy.length) partes.push(`${hoy.length} para hoy`);
  if (prox.length) partes.push(`${prox.length} para los próximos 7 días`);
  const lista = partes.length > 1 ? partes.slice(0, -1).join(", ") + " y " + partes.at(-1) : partes[0];
  $("resumen").textContent = !all.length ? "Aún no hay actividades registradas."
    : (open.length ? `Hay ${actividades(open.length)} abierta${open.length === 1 ? "" : "s"}${lista ? `: ${lista}` : ""}.` : "No queda ninguna actividad abierta.")
      + (done ? ` Este mes se ${done === 1 ? "completó" : "completaron"} ${done}.` : "");
  $("agLate").innerHTML = agBloque("Atrasadas", late, "vencidas", "Nada atrasado. ¡Buen trabajo!", late.length > 0);
  $("agHoy").innerHTML = agBloque("Hoy", hoy, "hoy", "No hay actividades para hoy.");
  $("agProx").innerHTML = agBloque("Próximos 7 días", prox, "prox", "No hay actividades en los próximos 7 días.");
  const max = Math.max(1, ...TIPOS.map(([k]) => all.filter((a) => a.tipo === k).length));
  $("bars").innerHTML =
    TIPOS.map(([k, n]) => {
      const x = all.filter((a) => a.tipo === k), d = x.filter((a) => !isOpen(a)).length, o = x.length - d;
      return `<div class="r" title="${d} completadas, ${o} abiertas"><span>${esc(n)}</span><span class="t"><i style="width:${(d / max) * 100}%"></i><i style="width:${(o / max) * 100}%"></i></span><span class="v">${d}/${x.length}</span></div>`;
    }).join("") + `<p class="note" style="margin:10px 0 0">Barra sólida: completadas · tenue: abiertas</p>`;
}
// "Ver las N" abre Actividades con el filtro que corresponde al bloque.
function verLista(f) {
  const t = today();
  ["fQ", "fT", "fC"].forEach((i) => ($(i).value = ""));
  $("fE").value = f === "vencidas" ? "vencidas" : "abiertas";
  $("fDesde").value = f === "vencidas" ? "" : f === "hoy" ? t : addDays(t, 1);
  $("fHasta").value = f === "vencidas" ? "" : f === "hoy" ? t : addDays(t, 7);
  document.querySelector("#vA .fechas").open = f !== "vencidas";
  tab("a"); renderA();
}

function fillSelects() {
  const cs = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const v = $("fC").value;
  $("fC").innerHTML = `<option value="">Todos los contratistas</option>` + cs.map((c) => `<option value="${c._id}">${esc(c.nombre)}</option>`).join("");
  $("fC").value = C[v] ? v : "";
}

function renderA() {
  const q = $("fQ").value.trim().toLowerCase(), ft = $("fT").value, fe = $("fE").value, fc = $("fC").value;
  const fDesde = $("fDesde").value, fHasta = $("fHasta").value;
  const inRange = (a) => {
    if (!fDesde && !fHasta) return true;
    const ds = [a.fecha, a.fecha_fin].filter(Boolean);
    return ds.length > 0 && ds.some((d) => (!fDesde || d >= fDesde) && (!fHasta || d <= fHasta));
  };
  let rows = Object.values(A).filter(
    (a) =>
      (!ft || a.tipo === ft) &&
      (!fc || a.contratista_id === fc) &&
      (!fe || (fe === "abiertas" ? isOpen(a) : fe === "vencidas" ? isLate(a) : a.estado === fe)) &&
      inRange(a) &&
      (!q || [a.descripcion, a.notas, a.detalle, C[a.contratista_id]?.nombre].join(" ").toLowerCase().includes(q))
  );
  rows.sort((a, b) => isOpen(b) - isOpen(a) || (a.fecha || "").localeCompare(b.fecha || ""));
  if (!Object.keys(A).length) {
    $("tblA").innerHTML = isAdmin
      ? `<div class="emptyt">Aún no hay actividades. <button class="pri" id="emptNewA">Registra la primera actividad</button></div>`
      : `<div class="emptyt">Aún no hay actividades.</div>`;
    $("emptNewA")?.addEventListener("click", () => openA());
    return;
  }
  if (!rows.length) { $("tblA").innerHTML = `<div class="emptyt">Ninguna actividad coincide con los filtros.</div>`; return; }
  $("tblA").innerHTML = `<table class="stack"><thead><tr><th>Fecha</th><th>Tipo</th><th>Contratista</th><th>Descripción</th><th>Estado</th><th class="admin-only"></th></tr></thead><tbody>${rows
    .map(
      (a) => `<tr>
  <td class="date">${esc(fmt(a.fecha))}${isLate(a) ? '<span class="late">Vencida</span>' : ""}</td>
  <td><span class="tipo" style="--c:${TIPO_COLOR[a.tipo] || "var(--v1)"}">${esc(tipoN(a.tipo))}</span></td>
  <td>${esc(C[a.contratista_id]?.nombre || "—")}</td>
  <td class="desc">${esc(a.descripcion)}${a.detalle ? `<small>${esc(tipoDet(a.tipo))}: ${esc(a.detalle)}</small>` : ""}${a.notas ? `<small>${esc(a.notas)}</small>` : ""}</td>
  <td>${isAdmin ? `<select class="est" data-e="${esc(a.estado)}" data-id="${a._id}" aria-label="Estado">${ESTADOS.map((e) => `<option${e === a.estado ? " selected" : ""}>${e}</option>`).join("")}</select>` : esc(a.estado)}</td>
  <td class="acts admin-only"><button data-ed="${a._id}">Editar</button> <button data-rm="${a._id}">Borrar</button></td></tr>`
    )
    .join("")}</tbody></table>`;
}

function renderC() {
  const list = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!list.length) {
    $("tblC").innerHTML = isAdmin
      ? `<div class="emptyt">Aún no hay contratistas. <button class="pri" id="emptNewC">Agregar contratista</button></div>`
      : `<div class="emptyt">Aún no hay contratistas.</div>`;
    $("emptNewC")?.addEventListener("click", () => openC());
    return;
  }
  $("tblC").innerHTML = `<table class="stack"><thead><tr><th>Contratista</th><th>RUT</th><th>Mandante</th><th>Contacto</th><th>Acreditación</th><th>Abiertas</th><th>Vencidas</th><th></th></tr></thead><tbody>${list
    .map((c) => {
      const x = Object.values(A).filter((a) => a.contratista_id === c._id);
      return `<tr><td><b>${esc(c.nombre)}</b></td><td class="date">${esc(c.rut)}</td><td>${esc(c.mandante)}</td><td>${esc(c.contacto)}${c.correo ? `<small style="display:block;color:var(--mute)">${esc(c.correo)}</small>` : ""}</td><td>${esc(c.acreditacion)}</td><td class="n">${x.filter(isOpen).length}</td><td class="n">${x.filter(isLate).length}</td>
  <td class="acts"><button data-ver="${c._id}">Ver perfil</button> <span class="admin-only"><button data-edc="${c._id}">Editar</button> <button data-rmc="${c._id}">Borrar</button></span></td></tr>`;
    })
    .join("")}</tbody></table>`;
}

let TIPO_COLOR = Object.fromEntries(TIPOS_SEED.map(([k], i) => [k, `var(--${paletteSlot(i)})`]));
const ESTADO_COLOR = { Pendiente: "var(--axis)", "En curso": "var(--blue)", "Con observaciones": "var(--amb)", Completada: "var(--g)" };
function srow(label, value, max, color, pct, wide) {
  return `<div class="srow${wide ? " wide" : ""}"><span class="sl">${esc(label)}</span><span class="strack"><i style="width:${max ? (value / max) * 100 : 0}%;background:${color}"></i></span><span class="sv">${value}${pct != null ? ` <small>(${pct}%)</small>` : ""}</span></div>`;
}
function renderStats() {
  const all = Object.values(A);
  if (!all.length) {
    ["stTipo", "stEstado", "stTop", "stMes", "stRank", "stPlazo", "stDocs"].forEach((id) => ($(id).innerHTML = `<p class="empty">Aún no hay actividades registradas.</p>`));
    $("stYear").innerHTML = "";
    return;
  }
  const total = all.length;
  const byTipo = TIPOS.map(([k, n]) => [n, all.filter((a) => a.tipo === k).length, TIPO_COLOR[k]]);
  // Treemap: el área muestra qué tipo concentra el trabajo (el ranking ordenado ya está
  // abajo en barras horizontales). Los tipos sin actividades se listan aparte.
  const ceroTipo = byTipo.filter((x) => !x[1]).map((x) => x[0]);
  $("stTipo").innerHTML = treemap(byTipo.map(([n, v, c]) => ({ label: n, value: v, color: c })), { aspect: 16 / 11 })
    + (ceroTipo.length ? `<p class="empty" style="margin:10px 0 0">Sin actividades: ${ceroTipo.map(esc).join(", ")}.</p>` : "");

  // Dona: 4 estados fijos, total al centro.
  $("stEstado").innerHTML = donut(ESTADOS.map((e) => ({ label: e, value: all.filter((a) => a.estado === e).length, color: ESTADO_COLOR[e] })));

  const porC = {};
  all.forEach((a) => { porC[a.contratista_id] = (porC[a.contratista_id] || 0) + 1; });
  const top = Object.entries(porC).map(([id, v]) => [C[id]?.nombre || "Sin contratista", v]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  $("stTop").innerHTML = top.length ? lollipop(top.map(([n, v]) => ({ label: n, value: v }))) : `<p class="empty">Sin datos.</p>`;

  const now = new Date(), meses = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); meses.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); }
  const porMes = meses.map((m) => [`${MES[parseInt(m.slice(5)) - 1]} ${m.slice(0, 4)}`, all.filter((a) => a.estado === "Completada" && (a.fecha_fin || "").startsWith(m)).length]);
  // Serie de tiempo: siempre de izquierda a derecha (líneas con puntos).
  $("stMes").innerHTML = lineChart(porMes.map(([n, v]) => ({ label: n, value: v })));

  const years = [...new Set(all.map((a) => (a.fecha || "").slice(0, 4)).filter(Boolean))].sort((a, b) => b.localeCompare(a));
  const curYear = String(new Date().getFullYear());
  const keepYear = years.includes($("stYear").value) ? $("stYear").value : years.includes(curYear) ? curYear : years[0];
  $("stYear").innerHTML = years.map((y) => `<option${y === keepYear ? " selected" : ""}>${y}</option>`).join("");
  renderRank();
}

function renderRank() {
  const year = $("stYear").value;
  const rows = Object.values(A).filter((a) => (a.fecha || "").startsWith(year));
  const total = rows.length;
  const rank = TIPOS.map(([k, n]) => [n, rows.filter((a) => a.tipo === k).length, TIPO_COLOR[k]]).sort((a, b) => b[1] - a[1]);
  const maxRank = Math.max(1, ...rank.map((x) => x[1]));
  $("stRank").innerHTML = total
    ? rank.map(([n, v, c], i) => srow(`${i + 1}. ${n}`, v, maxRank, c, Math.round((v / total) * 100), true)).join("")
    : `<p class="empty">No hay actividades registradas en ${esc(year)}.</p>`;

  // A tiempo = completada con fecha_fin <= fecha (programada). Usa el año elegido arriba.
  $("stPlazoY").textContent = year ? `(${year}, según fecha programada)` : "";
  const comp = rows.filter((a) => a.estado === "Completada" && a.fecha && a.fecha_fin);
  const okN = comp.filter((a) => a.fecha_fin <= a.fecha).length;
  const tardeN = comp.length - okN;
  const vencN = rows.filter(isLate).length;
  const PLAZO_META = 80;
  const pctOk = comp.length ? Math.round((okN / comp.length) * 100) : 0;
  const colPct = (p) => (p >= PLAZO_META ? "var(--g)" : "var(--red)");
  const porTipo = TIPOS.map(([k, n]) => {
    const c = comp.filter((a) => a.tipo === k);
    const ok = c.filter((a) => a.fecha_fin <= a.fecha).length;
    return [n, ok, c.length];
  }).filter((x) => x[2]).sort((a, b) => b[1] / b[2] - a[1] / a[2]);
  $("stPlazo").innerHTML = comp.length || vencN
    ? `<div class="plazo">
  <div class="plazo-g">${gauge(comp.length ? pctOk : null, { meta: PLAZO_META, color: comp.length ? colPct(pctOk) : "var(--axis)" })}</div>
  <div class="kpis plazo-k">
    <div><b>${okN}</b><span>completadas a tiempo</span></div>
    <div><b style="color:${tardeN ? "var(--red)" : "inherit"}">${tardeN}</b><span>completadas fuera de plazo</span></div>
    <div><b style="color:${vencN ? "var(--red)" : "inherit"}">${vencN}</b><span>vencidas sin completar</span></div>
  </div>
</div>
${porTipo.length ? bullets(porTipo.map(([n, ok, t]) => { const p = Math.round((ok / t) * 100); return { label: n, sub: `${ok} de ${t}`, pct: p, color: colPct(p) }; }), { meta: PLAZO_META }) : ""}
<p class="empty" style="margin:10px 0 0">La línea vertical marca la meta de ${PLAZO_META}% a tiempo. En rojo: bajo la meta, o actividades atrasadas.</p>`
    : `<p class="empty">No hay actividades completadas ni vencidas en ${esc(year)}.</p>`;

  const gens = Object.values(A).filter((a) => a.tipo === "gen" && a.detalle);
  const porDoc = {};
  gens.forEach((a) => { porDoc[a.detalle] = (porDoc[a.detalle] || 0) + 1; });
  const docRank = Object.entries(porDoc).sort((a, b) => b[1] - a[1]);
  const maxDoc = Math.max(1, ...docRank.map((x) => x[1]));
  $("stDocs").innerHTML = docRank.length
    ? docRank.map(([n, v], i) => srow(`${i + 1}. ${n}`, v, maxDoc, "var(--v2)", null, true)).join("")
    : `<p class="empty">Aún no hay actividades de "Generación de documentos" con un documento elegido.</p>`;
}
$("stYear").addEventListener("change", renderRank);
initTooltips($("vE"));

function renderAll() { fillSelects(); renderPanel(); renderA(); renderC(); if (!$("vR").hidden) renderR(); if (!$("vE").hidden) renderStats(); if ($("dDocs").open) renderDocList(); }

function fillTipoFilter() {
  const v = $("fT").value;
  $("fT").innerHTML = `<option value="">Todos los tipos</option>` + TIPOS.map((t) => `<option value="${t[0]}">${esc(t[1])}</option>`).join("");
  $("fT").value = TIPOS.some((t) => t[0] === v) ? v : "";
}
function fillTipoA() { $("aT").innerHTML = TIPOS.map((t) => `<option value="${t[0]}">${esc(t[1])}</option>`).join(""); }
fillTipoFilter();
$("fE").innerHTML += ESTADOS.map((e) => `<option>${e}</option>`).join("");
fillTipoA();
$("aE").innerHTML = ESTADOS.map((e) => `<option>${e}</option>`).join("");
["fQ", "fT", "fE", "fC", "fDesde", "fHasta"].forEach((i) => $(i).addEventListener("input", renderA));
$("fClear").onclick = () => { $("fDesde").value = ""; $("fHasta").value = ""; renderA(); };
function getDet() { return ($("aT").value === "gen" ? $("aXs") : $("aX")).value.trim(); }
function setDetVal(v) { if ($("aT").value === "gen") { if (v && ![...$("aXs").options].some((o) => o.value === v)) $("aXs").innerHTML += `<option>${esc(v)}</option>`; $("aXs").value = v || DOC_GEN[0]; } else { $("aX").value = v || ""; } }
const setDet = () => {
  const t = TIPOS.find((t) => t[0] === $("aT").value) || ["", "", "Detalle"];
  $("aXl").firstChild.textContent = t[2];
  const isGen = t[0] === "gen";
  $("aX").hidden = isGen; $("aXsRow").hidden = !isGen;
  if (isGen) $("aXs").innerHTML = DOC_GEN.map((d) => `<option>${esc(d)}</option>`).join("");
  else $("aX").type = t[0] === "cap" || t[0] === "rev" ? "number" : "text";
};
$("aT").addEventListener("change", () => { setDet(); setDetVal(""); });

// Gestión de documentos generados (solo admin): agregar, editar y quitar.
// Las actividades guardan el nombre del documento como texto en "detalle", así
// que borrar una opción no afecta las actividades ya registradas.
const genActs = (nombre) => Object.values(A).filter((a) => a.tipo === "gen" && a.detalle === nombre);
const dgSorted = () => Object.entries(DG).sort((a, b) => (a[1].orden ?? 0) - (b[1].orden ?? 0));
function rebuildDocGen() {
  DOC_GEN = dgSorted().map(([, v]) => v.nombre);
}
function refreshDocSelect() {
  if (!$("dA").open || $("aT").value !== "gen") return;
  const v = $("aXs").value;
  setDet(); setDetVal(v);
}
let editDG = null;
function resetDocForm() {
  editDG = null;
  $("dgN").value = ""; $("dgErr").textContent = "";
  $("dgSubmit").textContent = "Agregar documento";
  $("dgCancelEdit").hidden = true;
}
function renderDocList() {
  const entries = dgSorted();
  $("dgList").innerHTML = entries.length
    ? entries.map(([k, v]) => {
        const c = genActs(v.nombre).length;
        return `<div class="tiprow"><span class="tipname">${esc(v.nombre)}</span><span class="tipcount">${c} actividad${c === 1 ? "" : "es"}</span><span class="tipacts"><button type="button" data-edd="${esc(k)}">Editar</button><button type="button" data-rmd="${esc(k)}">Borrar</button></span></div>`;
      }).join("")
    : `<p class="empty">Sin documentos todavía.</p>`;
}
function openDocs() {
  if (!isAdmin) return;
  resetDocForm();
  renderDocList();
  $("dDocs").showModal();
}
$("aXGear").onclick = openDocs;
$("dgCancelEdit").onclick = resetDocForm;
$("dgList").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.edd && DG[d.edd]) {
    editDG = d.edd;
    $("dgN").value = DG[d.edd].nombre;
    $("dgSubmit").textContent = "Guardar cambios"; $("dgCancelEdit").hidden = false;
    $("dgN").focus();
  }
  if (d.rmd && DG[d.rmd]) {
    const label = DG[d.rmd].nombre, n = genActs(label).length;
    const msg = n
      ? `¿Borrar "${label}"? ${n} actividad${n > 1 ? "es" : ""} ya registrada${n > 1 ? "s" : ""} seguirán mostrando este documento, pero ya no podrás elegirlo para actividades nuevas. No se puede deshacer.`
      : `¿Borrar "${label}"? No se puede deshacer.`;
    if (!confirm(msg)) return;
    if (editDG === d.rmd) resetDocForm();
    try { await fbDelete(COL_DG, d.rmd); flash("Documento borrado"); } catch (err) { flash("No se pudo borrar: " + err.message); }
  }
});
$("fmDoc").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = $("dgN").value.trim();
  if (!nombre) { $("dgErr").textContent = "Falta el nombre."; return; }
  const dup = Object.entries(DG).some(([k, v]) => k !== editDG && v.nombre.toLowerCase() === nombre.toLowerCase());
  if (dup) { $("dgErr").textContent = "Ese documento ya está en la lista."; return; }
  try {
    if (editDG) {
      const prev = DG[editDG] || {};
      await fbSave(COL_DG, editDG, { nombre, orden: prev.orden ?? 0 });
      // Las actividades que usaban el nombre anterior pasan al nombre nuevo,
      // para que el ranking de documentos y los reportes no se separen en dos.
      const viejas = prev.nombre && prev.nombre !== nombre ? genActs(prev.nombre) : [];
      for (const a of viejas) await fbSave(COL_A, a._id, { ...a, detalle: nombre });
      flash(viejas.length ? `Documento actualizado (y ${viejas.length} actividad${viejas.length > 1 ? "es" : ""})` : "Documento actualizado");
    } else {
      const orden = Math.max(-1, ...Object.values(DG).map((v) => v.orden ?? 0)) + 1;
      await fbSave(COL_DG, newId(COL_DG), { nombre, orden });
      flash("Documento agregado");
    }
    resetDocForm();
  } catch (err) { $("dgErr").textContent = "No se pudo guardar: " + err.message; }
});

// Gestión de tipos de actividad (solo admin): agregar, editar y quitar.
let editT = null;
function resetTipoForm() {
  editT = null;
  $("tpN").value = ""; $("tpD").value = ""; $("tpErr").textContent = "";
  $("tpSubmit").textContent = "Agregar tipo";
  $("tpCancelEdit").hidden = true;
}
function renderTipList() {
  if (!$("tipList")) return;
  const counts = {};
  Object.values(A).forEach((a) => (counts[a.tipo] = (counts[a.tipo] || 0) + 1));
  $("tipList").innerHTML = TIPOS.length
    ? TIPOS.map(([k, n, d]) => {
        const c = counts[k] || 0;
        return `<div class="tiprow"><span class="tipdot" style="background:${TIPO_COLOR[k] || "var(--v1)"}"></span><span class="tipname">${esc(n)}<small>${esc(d)}</small></span><span class="tipcount">${c} actividad${c === 1 ? "" : "es"}</span><span class="tipacts"><button type="button" data-edt="${esc(k)}">Editar</button><button type="button" data-rmt="${esc(k)}">Borrar</button></span></div>`;
      }).join("")
    : `<p class="empty">Sin tipos todavía.</p>`;
}
function openTipos() {
  if (!isAdmin) return;
  resetTipoForm();
  renderTipList();
  $("dTipos").showModal();
}
$("aTGear").onclick = openTipos;
$("tpCancelEdit").onclick = resetTipoForm;
$("tipList").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.edt) {
    const t = TIPOS.find((t) => t[0] === d.edt); if (!t) return;
    editT = t[0];
    $("tpN").value = t[1]; $("tpD").value = t[2] === "Detalle" ? "" : t[2];
    $("tpSubmit").textContent = "Guardar cambios"; $("tpCancelEdit").hidden = false;
    $("tpN").focus();
  }
  if (d.rmt) {
    const n = Object.values(A).filter((a) => a.tipo === d.rmt).length;
    const label = tipoN(d.rmt);
    const msg = n
      ? `¿Borrar el tipo "${label}"? ${n} actividad${n > 1 ? "es" : ""} ya registrada${n > 1 ? "s" : ""} seguirán mostrando este tipo, pero ya no podrás elegirlo para actividades nuevas. No se puede deshacer.`
      : `¿Borrar el tipo "${label}"? No se puede deshacer.`;
    if (!confirm(msg)) return;
    if (editT === d.rmt) resetTipoForm();
    try { await fbDelete(COL_T, d.rmt); flash("Tipo borrado"); } catch (err) { flash("No se pudo borrar: " + err.message); }
  }
});
$("fmTipo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = $("tpN").value.trim(), detalle = $("tpD").value.trim();
  if (!nombre) { $("tpErr").textContent = "Falta el nombre."; return; }
  try {
    if (editT) {
      const prev = T[editT] || {};
      await fbSave(COL_T, editT, { nombre, detalle, color: prev.color || "v1", orden: prev.orden ?? 0 });
      flash("Tipo actualizado");
    } else {
      const key = newId(COL_T);
      const orden = Object.keys(T).length;
      await fbSave(COL_T, key, { nombre, detalle, color: paletteSlot(orden), orden });
      flash("Tipo agregado");
    }
    resetTipoForm();
  } catch (err) { $("tpErr").textContent = "No se pudo guardar: " + err.message; }
});

let editA = null, editC = null, profileId = null;
function openA(a, presetC) {
  if (!isAdmin) return;
  if (!Object.keys(C).length) { flash("Primero agrega un contratista"); openC(); return; }
  editA = a || null;
  $("aErr").textContent = "";
  $("dAt").textContent = a ? "Editar actividad" : "Nueva actividad";
  $("aC").innerHTML = Object.values(C).sort((x, y) => x.nombre.localeCompare(y.nombre)).map((c) => `<option value="${c._id}">${esc(c.nombre)}</option>`).join("");
  fillTipoA();
  $("aT").value = (a?.tipo && TIPOS.some((t) => t[0] === a.tipo)) ? a.tipo : (TIPOS[0]?.[0] || "rev");
  setDet(); setDetVal(a?.detalle || "");
  $("aC").value = a?.contratista_id || presetC || $("fC").value || $("aC").options[0]?.value || "";
  $("aD").value = a?.descripcion || "";
  $("aF").value = a?.fecha || today();
  $("aE").value = a?.estado || "Pendiente";
  $("aN").value = a?.notas || "";
  $("dA").showModal(); $("aD").focus();
}
function openC(c) {
  if (!isAdmin) return;
  editC = c || null;
  $("cErr").textContent = "";
  $("dCt").textContent = c ? "Editar contratista" : "Nuevo contratista";
  $("cN").value = c?.nombre || ""; $("cR").value = c?.rut || ""; $("cM").value = c?.mandante || ""; $("cS").value = c?.sede || "";
  $("cP").value = c?.contacto || ""; $("cE").value = c?.correo || ""; $("cA").value = c?.acreditacion || "En proceso";
  // Solo al crear: ofrece sumarlo al programa de reuniones, si hay uno con fechas futuras.
  const rs = c ? [] : programarEmpresa("", reuniones(), today());
  $("cReL").hidden = !rs.length; $("cRe").checked = rs.length > 0;
  if (rs.length) $("cReT").textContent = `Sumar al programa de reuniones (${rs.length} ${rs.length === 1 ? "fecha" : "fechas"}, la primera el ${fmt(rs[0].fecha)})`;
  $("dC").showModal(); $("cN").focus();
}

function openP(c) {
  if (!c) return;
  profileId = c._id;
  $("pNombre").textContent = c.nombre;
  $("pRut").textContent = c.rut || "—";
  $("pMandante").textContent = c.mandante || "—";
  $("pSede").textContent = c.sede ? ` · Sede ${c.sede}` : "";
  $("pContacto").textContent = c.contacto || "—";
  $("pCorreo").textContent = c.correo || "";
  $("pAcred").textContent = c.acreditacion || "—";
  const rows = Object.values(A).filter((a) => a.contratista_id === c._id).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  $("pOpen").textContent = rows.filter(isOpen).length;
  $("pLate").textContent = rows.filter(isLate).length;
  $("pDone").textContent = rows.filter((a) => a.estado === "Completada").length;
  $("pList").innerHTML = rows.length
    ? `<table class="stack"><thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Estado</th></tr></thead><tbody>${rows
        .map(
          (a) => `<tr>
  <td class="date">${esc(fmt(a.fecha))}${isLate(a) ? '<span class="late">Vencida</span>' : ""}</td>
  <td><span class="tipo" style="--c:${TIPO_COLOR[a.tipo] || "var(--v1)"}">${esc(tipoN(a.tipo))}</span></td>
  <td class="desc">${esc(a.descripcion)}${a.detalle ? `<small>${esc(tipoDet(a.tipo))}: ${esc(a.detalle)}</small>` : ""}${a.notas ? `<small>${esc(a.notas)}</small>` : ""}</td>
  <td>${esc(a.estado)}</td></tr>`
        )
        .join("")}</tbody></table>`
    : `<p class="sub">Aún no hay actividades registradas para este contratista.</p>`;
  $("dP").showModal();
  document.dispatchEvent(new CustomEvent("perfil:abierto", { detail: c._id }));
}

function finFor(estado, fechaFinActual, fecha) {
  if (estado !== "Completada") return null;
  return fechaFinActual || today() || fecha;
}

$("fmA").addEventListener("submit", async (e) => {
  e.preventDefault();
  const tipo = $("aT").value, contratista_id = $("aC").value, descripcion = $("aD").value.trim(), fecha = $("aF").value, estado = $("aE").value;
  if (!descripcion) { $("aErr").textContent = "Falta la descripción."; return; }
  const id = editA?._id || newId(COL_A);
  const fecha_fin = finFor(estado, editA?.fecha_fin, fecha);
  try {
    await fbSave(COL_A, id, { tipo, contratista_id, descripcion, fecha, estado, detalle: getDet(), notas: $("aN").value.trim(), fecha_fin });
    $("dA").close();
    flash(editA ? "Actividad actualizada" : "Actividad registrada");
  } catch (err) { $("aErr").textContent = "No se pudo guardar: " + err.message; }
});

$("fmC").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = $("cN").value.trim();
  if (!nombre) { $("cErr").textContent = "Falta la razón social."; return; }
  const id = editC?._id || newId(COL_C);
  try {
    await fbSave(COL_C, id, { nombre, rut: $("cR").value.trim(), mandante: $("cM").value.trim(), sede: $("cS").value.trim(), contacto: $("cP").value.trim(), correo: $("cE").value.trim(), acreditacion: $("cA").value });
    // La ficha ya quedó guardada: si fallan las reuniones se avisa, sin dejar el formulario
    // abierto (guardar de nuevo crearía el contratista dos veces).
    let msg = editC ? "Contratista actualizado" : "Contratista agregado";
    if (!editC && !$("cReL").hidden && $("cRe").checked) {
      const rs = programarEmpresa(id, reuniones(), today());
      try { await guardarReuniones(rs); msg += ` con ${rs.length} ${rs.length === 1 ? "reunión" : "reuniones"}`; }
      catch (e2) { msg += ", pero no se agendaron sus reuniones. Hazlo en Reuniones, Por empresa, con el botón Agendar."; }
    }
    $("dC").close();
    flash(msg);
  } catch (err) { $("cErr").textContent = "No se pudo guardar: " + err.message; }
});

document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => b.closest("dialog").close()));
$("bNewA").onclick = $("bNewA2").onclick = () => openA();
$("bNewC").onclick = () => openC();
$("pNewA").onclick = () => { if (!isAdmin) return; $("dP").close(); openA(null, profileId); };
$("pEdit").onclick = () => { if (!isAdmin) return; $("dP").close(); openC(C[profileId]); };
$("pSeeAll").onclick = () => { $("dP").close(); tab("a"); $("fC").value = profileId; renderA(); };

const marca = (id, on) => { if (on) $(id).setAttribute("aria-current", "page"); else $(id).removeAttribute("aria-current"); };
function tab(v) {
  const m = { o: ["tO", "vO"], a: ["tA", "vA"], c: ["tC", "vC"], re: ["tRe", "vRe"], h: ["tH", "vH"], e: ["tE", "vE"], r: ["tR", "vR"], dt: ["tDT", "vDT"], de: ["tDE", "vDE"], i: ["tI", "vI"], m: ["tM", "vM"] };
  for (const k in m) { marca(m[k][0], k === v); $(m[k][1]).hidden = k !== v; }
  const enDoc = ["dt", "de", "i"].includes(v), enRep = ["r", "e"].includes(v);
  marca("gD", enDoc); marca("gR", enRep);
  $("sD").hidden = !enDoc; $("sR").hidden = !enRep;
  const act = document.querySelector(".menu [aria-current]"), menu = act.parentElement;
  menu.scrollLeft = act.offsetLeft - menu.offsetLeft - 16;
  try { history.replaceState(null, "", "#" + ({ o: "inicio", a: "actividades", c: "contratistas", re: "reuniones", h: "hallazgos", e: "estadisticas", r: "reporte", dt: "doc-trabajadores", de: "doc-empresa", i: "indicadores", m: "matriz" }[v])); } catch (e) {}
  if (v === "r") renderR();
  if (v === "e") renderStats();
  if (v === "i") document.dispatchEvent(new CustomEvent("tab:indicadores"));
  if (v === "dt" || v === "de") document.dispatchEvent(new CustomEvent("tab:doc-shown", { detail: v }));
  if (v === "re") document.dispatchEvent(new CustomEvent("tab:reuniones"));
  if (v === "m") document.dispatchEvent(new CustomEvent("tab:matriz"));
}
$("tO").onclick = () => tab("o"); $("gD").onclick = () => tab("dt"); $("gR").onclick = () => tab("r");
$("tA").onclick = () => tab("a"); $("tC").onclick = () => tab("c"); $("tRe").onclick = () => tab("re"); $("tH").onclick = () => tab("h"); $("tE").onclick = () => tab("e"); $("tR").onclick = () => tab("r");
$("tDT").onclick = () => tab("dt"); $("tDE").onclick = () => tab("de"); $("tI").onclick = () => tab("i"); $("tM").onclick = () => tab("m");

document.body.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.ir) { tab(d.ir); window.scrollTo(0, 0); return; }
  if (d.lista) { verLista(d.lista); window.scrollTo(0, 0); return; }
  if (d.ed) return openA(A[d.ed]);
  if (d.rm) {
    if (!isAdmin) return;
    if (!confirm("¿Borrar esta actividad? No se puede deshacer.")) return;
    try { await fbDelete(COL_A, d.rm); flash("Actividad borrada"); } catch (err) { flash("No se pudo borrar: " + err.message); }
    return;
  }
  if (d.edc) return openC(C[d.edc]);
  if (d.ver) return openP(C[d.ver]);
  if (d.rmc) {
    if (!isAdmin) return;
    const n = Object.values(A).filter((a) => a.contratista_id === d.rmc).length;
    if (n) { flash(`No se puede borrar: tiene ${n} actividad${n > 1 ? "es" : ""} registrada${n > 1 ? "s" : ""}.`); return; }
    const nr = reunionesDe(d.rmc).length;
    if (!confirm(nr ? `¿Borrar este contratista y sus ${nr} reuniones de seguimiento? No se puede deshacer.` : "¿Borrar este contratista?")) return;
    try { await fbDelete(COL_C, d.rmc); await borrarReunionesDe(d.rmc); flash("Contratista borrado"); } catch (err) { flash("No se pudo borrar: " + err.message); }
  }
});

document.body.addEventListener("change", async (e) => {
  const s = e.target;
  if (s.classList.contains("est") && s.dataset.id) {
    if (!isAdmin) return;
    const a = A[s.dataset.id]; if (!a) return;
    const fecha_fin = finFor(s.value, a.fecha_fin, a.fecha);
    try { await fbSave(COL_A, a._id, { ...a, estado: s.value, fecha_fin }); }
    catch (err) { flash("No se pudo guardar: " + err.message); s.value = a.estado; }
  }
});

// Reporte semanal
const monday = (s) => { const [y, m, d] = s.split("-").map(Number); const dt = new Date(y, m - 1, d); return addDays(s, -((dt.getDay() + 6) % 7)); };
let wk = monday(today());
let rText = "";
// Las reuniones del programa entran al reporte como "Reunión de seguimiento", sin copiarlas a
// Actividades. Si ese día ya hay una actividad de reunión con la misma empresa, no se repite.
function reunionesComoActividades() {
  const ya = new Set(Object.values(A).filter((a) => a.tipo === "reu").map((a) => `${a.contratista_id}|${a.fecha}`));
  return reuniones().filter((r) => C[r.contratista_id] && r.estado !== "cancelada" && !ya.has(`${r.contratista_id}|${r.fecha}`)).map((r) => ({
    tipo: "reu", contratista_id: r.contratista_id, descripcion: r.tema, fecha: r.fecha, detalle: r.modalidad === "Por confirmar" ? "" : r.modalidad,
    notas: r.obs, estado: r.estado === "realizada" ? "Completada" : "Pendiente", fecha_fin: r.estado === "realizada" ? r.fecha : null,
  }));
}
onReuniones(() => { if (!$("vR").hidden) renderR(); });
const UNID = { rev: ["documento revisado", "documentos revisados"], cap: ["asistente", "asistentes"] };
function renderR() {
  const ini = wk, fin = addDays(wk, 6), fri = addDays(wk, 4), nIni = addDays(wk, 7), nFin = addDays(wk, 13);
  const all = [...Object.values(A), ...reunionesComoActividades()], inW = (s) => s && s >= ini && s <= fin;
  // El tipo "reu" se pudo quitar de la lista; si hay reuniones, igual se muestran.
  const tipos = TIPOS.some(([k]) => k === "reu") || !reuniones().length ? TIPOS : [...TIPOS, TIPOS_SEED.find(([k]) => k === "reu")];
  const done = all.filter((a) => a.estado === "Completada" && inW(a.fecha_fin || a.fecha));
  const prog = all.filter((a) => isOpen(a) && a.fecha && a.fecha <= fin && (a.estado !== "Pendiente" || inW(a.fecha) || a.fecha < ini));
  const plan = all.filter((a) => isOpen(a) && a.fecha >= nIni && a.fecha <= nFin);
  const cn = (a) => C[a.contratista_id]?.nombre || "Sin contratista";
  const rango = `${fmt(ini)} al ${fmt(fin)}`;
  $("rS").textContent = `Semana del ${rango} · se presenta el viernes ${fmt(fri)}`;
  $("rK").innerHTML = tipos.map(([k, n]) => {
    const x = done.filter((a) => a.tipo === k), u = UNID[k], tot = x.reduce((s, a) => s + (parseInt(a.detalle) || 0), 0);
    return `<div><b>${x.length}</b><span>${esc(n)}</span>${u && tot ? `<small>${tot} ${tot === 1 ? u[0] : u[1]}</small>` : ""}</div>`;
  }).join("");
  const item = (a) => `<li><b>${esc(cn(a))}</b> · ${esc(a.descripcion)}<small>${esc(fmt(a.fecha_fin || a.fecha))}${a.detalle ? " · " + esc(tipoDet(a.tipo)) + ": " + esc(a.detalle) : ""}${a.estado !== "Completada" ? " · " + esc(a.estado) + (isLate(a) ? " (vencida)" : "") : ""}${a.notas ? " · " + esc(a.notas) : ""}</small></li>`;
  const byT = (list) => tipos.map(([k, n]) => { const x = list.filter((a) => a.tipo === k); return x.length ? `<h4>${esc(n)} (${x.length})</h4><ul>${x.map(item).join("")}</ul>` : ""; }).join("");
  const sort = (l) => [...l].sort((a, b) => (a.fecha_fin || a.fecha || "").localeCompare(b.fecha_fin || b.fecha || ""));
  $("rB").innerHTML = `<div class="rsec"><h3>Realizado en la semana</h3>${done.length ? byT(sort(done)) : '<p class="sub">No hay actividades completadas esta semana.</p>'}
  <h3>En curso, con observaciones o pendientes</h3>${prog.length ? byT(sort(prog)) : '<p class="sub">Nada pendiente.</p>'}
  <h3>Planificado para la próxima semana (${esc(fmt(nIni))} al ${esc(fmt(nFin))})</h3>${plan.length ? byT(sort(plan)) : '<p class="sub">Sin actividades programadas.</p>'}</div>`;
  const tl = (a) => `  - ${cn(a)}: ${a.descripcion}${a.detalle ? ` (${tipoDet(a.tipo)}: ${a.detalle})` : ""}${a.estado !== "Completada" ? ` [${a.estado}${isLate(a) ? ", vencida" : ""}]` : ""}${a.notas ? `. ${a.notas}` : ""}`;
  const tt = (list) => tipos.map(([k, n]) => { const xs = list.filter((a) => a.tipo === k); return xs.length ? `${n} (${xs.length})\n${xs.map(tl).join("\n")}` : ""; }).filter(Boolean).join("\n") || "  Sin registros.";
  rText = `REPORTE DE GESTIÓN SEMANAL\nSemana del ${rango}\n\nRESUMEN\n${tipos.map(([k, n]) => { const x = done.filter((a) => a.tipo === k), u = UNID[k], tot = x.reduce((s, a) => s + (parseInt(a.detalle) || 0), 0); return `- ${n}: ${x.length}${u && tot ? ` (${tot} ${tot === 1 ? u[0] : u[1]})` : ""}`; }).join("\n")}\n\nREALIZADO EN LA SEMANA\n${tt(sort(done))}\n\nEN CURSO / PENDIENTE\n${tt(sort(prog))}\n\nPLANIFICADO PRÓXIMA SEMANA\n${tt(sort(plan))}\n`;
}
$("rPrev").onclick = () => { wk = addDays(wk, -7); renderR(); };
$("rNext").onclick = () => { wk = addDays(wk, 7); renderR(); };
$("rHoy").onclick = () => { wk = monday(today()); renderR(); };
$("rCopy").onclick = async () => {
  try { await navigator.clipboard.writeText(rText); flash("Reporte copiado: pégalo en tu correo, Teams o Word"); }
  catch (e) { flash("No se pudo copiar. Selecciona el texto del reporte y cópialo a mano."); }
};

document.addEventListener("click", (e) => { if (!e.target.closest("#cuenta")) $("cuenta").open = false; });
$("logout").onclick = async () => { await signOut(auth); location.href = "/login.html"; };

if (location.hash === "#contratistas") tab("c");
else if (location.hash === "#estadisticas") tab("e");
else if (location.hash === "#reporte") tab("r");
else if (location.hash === "#doc-trabajadores") tab("dt");
else if (location.hash === "#doc-empresa") tab("de");
else if (location.hash === "#indicadores") tab("i");
else if (location.hash === "#matriz") tab("m");
else if (location.hash === "#hallazgos") tab("h");
else if (location.hash === "#reuniones") tab("re");
else if (location.hash === "#actividades") tab("a");

onAuthStateChanged(auth, async (user) => {
  if (!user) { location.href = "/login.html"; return; }
  isAdmin = user.email === ADMIN_EMAIL;
  document.body.classList.toggle("is-user", !isAdmin);
  $("whoName").textContent = user.email;
  $("roleTag").textContent = isAdmin ? "Administrador" : "Usuario";

  if (unsubC) unsubC();
  if (unsubA) unsubA();
  if (unsubT) unsubT();
  if (unsubDG) unsubDG();
  let gotC = false, gotA = false;
  const ready = () => { if (gotC && gotA) $("sync").textContent = "Guardado en la nube"; };
  unsubC = onSnapshot(
    collection(db, COL_C),
    (snap) => { C = {}; snap.docs.forEach((d) => (C[d.id] = d.data())); gotC = true; renderAll(); ready(); },
    () => flash("No se pudo conectar con la base de datos.")
  );
  unsubA = onSnapshot(
    collection(db, COL_A),
    (snap) => { A = {}; snap.docs.forEach((d) => (A[d.id] = d.data())); gotA = true; renderAll(); ready(); },
    () => flash("No se pudo conectar con la base de datos.")
  );
  unsubT = onSnapshot(
    collection(db, COL_T),
    async (snap) => {
      if (!snap.docs.length) {
        if (!isAdmin) return;
        for (let i = 0; i < TIPOS_SEED.length; i++) {
          const [k, nombre, detalle] = TIPOS_SEED[i];
          await fbSave(COL_T, k, { nombre, detalle, color: paletteSlot(i), orden: i }).catch(() => {});
        }
        return;
      }
      T = {}; snap.docs.forEach((d) => (T[d.id] = d.data()));
      rebuildTipos();
      fillTipoFilter(); fillTipoA(); renderTipList();
      renderAll();
    },
    () => flash("No se pudo conectar con la base de datos.")
  );
  unsubDG = onSnapshot(
    collection(db, COL_DG),
    async (snap) => {
      // "_meta" marca que la lista ya se sembró una vez: así, si el admin borra
      // todos los documentos, la lista queda vacía en vez de volver a la inicial.
      if (!snap.docs.length) {
        if (!isAdmin) return;
        for (let i = 0; i < DOC_GEN_SEED.length; i++) {
          await fbSave(COL_DG, "d" + pad(i + 1), { nombre: DOC_GEN_SEED[i], orden: i }).catch(() => {});
        }
        await fbSave(COL_DG, "_meta", { meta: true }).catch(() => {});
        return;
      }
      DG = {}; snap.docs.forEach((d) => { if (!d.data().meta) DG[d.id] = d.data(); });
      rebuildDocGen();
      refreshDocSelect();
      if ($("dDocs").open) renderDocList();
    },
    () => flash("No se pudo conectar con la base de datos.")
  );
});
