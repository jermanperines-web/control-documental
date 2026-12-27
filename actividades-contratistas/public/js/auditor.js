// "Auditar documento" (Hallazgos, solo administrador): sube un documento, la función
// auditarDocumento (carpeta functions/) lo revisa con Claude contra la lista cerrada de puntos
// de su tipo, y aquí se revisa, corrige y aprueba. Al aprobar se guarda UN hallazgo en
// gv_hallazgos, igual que con "+ Nuevo hallazgo". El archivo no se guarda en ninguna parte.
import { app, auth, onAuthStateChanged, fbSave, newId } from "/js/firebase-init.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";
import * as HIST from "./historial.js";
import { ESTANDAR_POR_ID } from "./estandar.js";

const ADMIN_EMAIL = "jermanperines@gmail.com";
const MAX_BYTES = 20 * 1024 * 1024;
// [tipo en functions/reglas.js, criterio del estándar, nombre]. functions/test revisa que
// coincida con las reglas.
export const AUDITABLES = [
  ["E04", "E04", "Nómina de personal"],
  ["E05", "E05", "Reglamento interno completo (RIOHS)"],
  ["E05R", "E05", "Respaldos de ingreso del RIOHS (SEREMI y DT)"],
  ["E09", "E09", "Matriz de riesgos (MIPER)"],
  ["E10", "E10", "Difusión de la matriz de riesgos"],
  ["E11", "E11", "Procedimiento de trabajo seguro (PTS)"],
  ["E13", "E13", "Estudio de EPP por cargo"],
  ["E15", "E15", "Listado de equipos y maquinarias"],
  ["E16", "E16", "Programa anual de capacitación"],
  ["E17", "E17", "Programa anual de prevención"],
  ["T04", "T04", "IRL de un trabajador"],
  ["T05", "T05", "Entrega del RIOHS al trabajador"],
  ["T06", "T06", "Entrega de EPP al trabajador"],
];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
let toastTimer;
function flash(msg) {
  $("toastT").textContent = msg; $("toast").style.display = "flex";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").style.display = "none"), 5000);
}

let isAdmin = false, R = null, sel = {}, editada = false, reloj = null;
// R = resultado en revisión: { ...respuesta de la función, contratista_id, archivo }

// Grupo en que se muestra un punto: "" si cumple o no aplica.
const grupo = (x) => (x.estado === "no_cumple" ? x.nivel : x.estado === "por_confirmar" ? "pc" : "");
const GRUPOS = [["ley", "Incumple", "au-no"], ["mej", "Por mejorar", "au-pc"], ["pc", "Por confirmar", "au-pc"]];
const titulo = (x) => (x.estado === "no_cumple" ? x.falta : x.nombre);

function observacion() {
  const lineas = GRUPOS.map(([g, nombre]) => {
    const ps = R.puntos.filter((x) => grupo(x) === g && sel[x.id]);
    return ps.length ? `${nombre}:\n${ps.map((x) => `- ${titulo(x)}${x.detalle ? `: ${x.detalle.replace(/\.$/, "")}` : ""}${x.pagina ? ` (${/^\d/.test(x.pagina) ? "pág. " : ""}${x.pagina})` : ""}`).join("\n")}` : "";
  }).filter(Boolean);
  if (!lineas.length) return "";
  return [R.trabajador && R.codigo[0] === "T" ? `Trabajador: ${R.trabajador}` : "", ...lineas].filter(Boolean).join("\n");
}

const VERDICTO = { ley: ["No cumple", "au-no"], mej: ["Por mejorar", "au-pc"], pc: ["Por confirmar", "au-pc"], "": ["Cumple", "au-si"] };
function render() {
  const mal = GRUPOS.flatMap(([g, nombre, cls]) => R.puntos.filter((x) => grupo(x) === g).map((x) => ({ x, nombre, cls })));
  const bien = R.puntos.filter((x) => x.estado === "cumple"), na = R.puntos.filter((x) => x.estado === "no_aplica");
  const [ver, vcls] = !R.corresponde ? ["Otro documento", "au-pc"] : VERDICTO[GRUPOS.map((g) => g[0]).find((g) => R.puntos.some((x) => grupo(x) === g)) || ""];
  const pag = (x) => (x.pagina ? `${/^\d/.test(x.pagina) ? "Pág. " : ""}${esc(x.pagina)}` : "");
  const avisos = [...(R.corresponde ? [] : [`El archivo no parece ser "${R.documento}"${R.documento_detectado ? `, sino: ${R.documento_detectado}` : ""}. Revisa si elegiste bien el tipo.`]), ...R.avisos];
  $("auRes").innerHTML = `<div class="auhead"><h3>${esc(ESTANDAR_POR_ID["std_" + R.codigo].nombre)}</h3><span class="auest ${vcls}">${ver}</span></div>
<p class="sub" style="margin:4px 0 0">${esc([HIST.C[R.contratista_id]?.nombre, R.trabajador, R.archivo].filter(Boolean).join(" · "))}</p>
${R.empresa ? `<p class="note" style="margin:2px 0 0">Empresa que aparece en el documento: ${esc(R.empresa)}</p>` : ""}
${avisos.map((a) => `<p class="auaviso">${esc(a)}</p>`).join("")}
${mal.length ? `<h4>Lo que encontró</h4><ul class="aupts">${mal.map(({ x, nombre, cls }) => `<li><input type="checkbox" id="aup_${x.id}" data-aup="${x.id}" ${sel[x.id] ? "checked" : ""}><label for="aup_${x.id}">${esc(titulo(x))}${x.detalle ? `<small>${esc(x.detalle)}</small>` : ""}${x.cita ? `<small>“${esc(x.cita)}”</small>` : ""}<small class="${cls}">${nombre}</small></label><span class="aupg">${pag(x)}</span></li>`).join("")}</ul>` : `<p>Cumple todos los puntos revisados. No hay nada que registrar.</p>`}
${bien.length ? `<details><summary>Lo que sí cumple (${bien.length})</summary><ul class="aupts">${bien.map((x) => `<li><span class="au-si" aria-hidden="true">✓</span><span>${esc(x.nombre)}${x.cita ? `<small>“${esc(x.cita)}”</small>` : ""}</span><span class="aupg">${pag(x)}</span></li>`).join("")}</ul></details>` : ""}
${na.length ? `<details><summary>No aplica (${na.length})</summary><ul class="aupts">${na.map((x) => `<li><span aria-hidden="true">–</span><span>${esc(x.nombre)}${x.detalle ? `<small>${esc(x.detalle)}</small>` : ""}</span><span></span></li>`).join("")}</ul></details>` : ""}
${mal.length ? `<label>Observación que se guardará<textarea id="auObs" rows="8" maxlength="5000"></textarea></label>` : ""}
<p class="err" id="auErr2" role="alert"></p>
<div class="row">${mal.length ? `<button type="button" data-au="no">Descartar</button><button type="button" class="pri" data-au="ok">Aprobar y registrar</button>` : `<button type="button" class="pri" data-au="no">Auditar otro</button>`}</div>
<p class="note" style="margin:8px 0 0">La IA puede equivocarse: revisa antes de aprobar.${R.costo_usd ? ` Costo aproximado: US$ ${R.costo_usd.toFixed(2).replace(".", ",")}.` : ""}</p>`;
  if (mal.length) $("auObs").value = observacion();
}

function mostrar(que) { for (const id of ["fmAu", "auWait", "auRes"]) $(id).hidden = id !== que; }
// Vuelve al formulario: conserva contratista y tipo, y suelta el archivo.
function otro() { R = null; $("auRes").innerHTML = ""; $("auF").value = ""; $("auErr").textContent = ""; mostrar("fmAu"); }

function llenar() {
  const v = $("auC").value;
  $("auC").innerHTML = `<option value="">Elige un contratista…</option>` + Object.values(HIST.C).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((c) => `<option value="${esc(c._id)}">${esc(c.nombre)}</option>`).join("");
  $("auC").value = v;
}
const opts = (pre) => AUDITABLES.filter(([t]) => t[0] === pre).map(([t, c, n]) => `<option value="${t}">${c} · ${esc(n)}</option>`).join("");
$("auD").innerHTML = `<option value="">Elige un tipo…</option><optgroup label="Empresa">${opts("E")}</optgroup><optgroup label="Trabajador">${opts("T")}</optgroup>`;

$("bAu").onclick = () => { if (!isAdmin) return; llenar(); $("dAu").showModal(); };

const base64 = (f) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => no(new Error("No se pudo leer el archivo."));
  r.readAsDataURL(f);
});
function mensaje(e) {
  if (e.code === "functions/deadline-exceeded") return "El agente tardó demasiado. Reintenta o divide el documento.";
  if (["functions/not-found", "functions/internal", "functions/unauthenticated"].includes(e.code)) return "No se pudo conectar con el agente. Puede que todavía no esté publicado.";
  return e.message || "No se pudo auditar el documento.";
}

$("fmAu").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;
  const f = $("auF").files[0], contratista_id = $("auC").value, tipo = $("auD").value;
  if (!f || !contratista_id || !tipo) { $("auErr").textContent = "Elige contratista, tipo y archivo."; return; }
  if (f.size > MAX_BYTES) { $("auErr").textContent = "El archivo pesa más de 20 MB. Redúcelo o divídelo."; return; }
  $("auErr").textContent = "";
  const t0 = Date.now();
  const tic = () => { $("auSeg").textContent = `${Math.floor((Date.now() - t0) / 60000)}:${pad(Math.floor((Date.now() - t0) / 1000) % 60)}`; };
  $("auWait").innerHTML = `<p class="auload"><i aria-hidden="true"></i><span>Revisando <b>${esc(f.name)}</b>. Puede tardar unos minutos; no cierres la página. <span id="auSeg" aria-hidden="true"></span></span></p>`;
  tic(); reloj = setInterval(tic, 1000);
  mostrar("auWait");
  try {
    const personas = tipo === "E04" ? Object.values(HIST.DT).filter((t) => t.contratista_id === contratista_id).map((t) => ({ nombre: t.nombre || "", rut: t.rut || "" })) : [];
    const llamar = httpsCallable(getFunctions(app, "us-central1"), "auditarDocumento", { timeout: 540000 });
    const { data } = await llamar({ tipo, nombre: f.name, archivo: await base64(f), contratista: HIST.C[contratista_id].nombre, personas });
    R = { ...data, contratista_id, archivo: f.name };
    // Lo dudoso y lo de un documento equivocado parte sin marcar: solo se registra si él lo decide.
    sel = Object.fromEntries(R.puntos.map((x) => [x.id, x.estado === "no_cumple" && R.corresponde]));
    editada = false;
    $("auF").value = "";
    render(); mostrar("auRes");
    if (!$("dAu").open) flash("Auditoría lista: ábrela en Auditar documento");
  } catch (err) {
    $("auErr").textContent = mensaje(err); mostrar("fmAu");
    if (!$("dAu").open) flash("No se pudo auditar el documento");
  } finally { clearInterval(reloj); }
});

$("auRes").addEventListener("change", (e) => {
  const id = e.target.dataset.aup;
  if (!id) return;
  if (editada && !confirm("Ya corregiste la observación a mano. ¿Rehacerla con los puntos marcados?")) { e.target.checked = sel[id]; return; }
  sel[id] = e.target.checked; editada = false;
  $("auObs").value = observacion();
});
$("auRes").addEventListener("input", (e) => { if (e.target.id === "auObs") editada = true; });
$("auRes").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-au]");
  if (!b || !isAdmin || !R) return;
  if (b.dataset.au === "no") return otro();
  const obs = $("auObs").value.trim();
  if (!obs) { $("auErr2").textContent = "Marca al menos un punto o escribe la observación."; return; }
  b.disabled = true;
  try {
    const tipo = "std_" + R.codigo;
    await fbSave("gv_hallazgos", newId("gv_hallazgos"), { contratista_id: R.contratista_id, tipo, tipo_nombre: ESTANDAR_POR_ID[tipo].nombre, fecha: today(), cantidad: 1, obs });
    otro(); flash("Hallazgo registrado");
  } catch (err) { b.disabled = false; $("auErr2").textContent = "No se pudo guardar: " + err.message; }
});

onAuthStateChanged(auth, (u) => { isAdmin = u?.email === ADMIN_EMAIL; if (!isAdmin) { $("dAu").close(); otro(); } });
HIST.onUpdate(() => { if ($("dAu").open) llenar(); });
