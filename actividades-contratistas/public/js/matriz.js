// Matriz de Eisenhower (Hacer / Programar / Delegar / Eliminar) con calendario y
// panel de delegación, integrada al login de la app.
//
// Dos interfaces según la cuenta que inicia sesión:
// - Administrador (ADMIN_EMAIL): ve la matriz de todas las personas, puede asignar
//   tareas en la matriz de otra persona, editar o borrar cualquier tarea, y tiene la
//   vista "Equipo" con el avance de cada uno.
// - Usuario: trabaja en su propia matriz (crear, mover, editar, borrar sus tareas,
//   agendar y delegar). En las tareas que le asignó el administrador u otra persona
//   solo puede actualizar el avance: marcar hecha, estado y evidencia.
// Los permisos también se exigen en el servidor con las reglas de Firestore
// (ver firestore.rules.snippet.txt), no solo ocultando botones.
import {
  auth, db, onAuthStateChanged, collection, doc, onSnapshot, query, where,
  setDoc, updateDoc, deleteDoc, newId,
} from "/js/firebase-init.js";

const COL_T = "gv_matriz";
const COL_U = "gv_matriz_usuarios";
const ADMIN_EMAIL = "jermanperines@gmail.com";
const ALL = "__todos__";

const QUADS = ["q1", "q2", "q3", "q4"];
const QN = { q1: "Hacer", q2: "Programar", q3: "Delegar", q4: "Eliminar" };
const QD = { q1: "Urgente e importante", q2: "Importante, no urgente", q3: "Urgente, no importante", q4: "Ni urgente ni importante" };
const ST = { pendiente: "Pendiente", en_progreso: "En progreso", completada: "Completada" };
const PROGRESS_KEYS = ["estado", "evidencia", "completadaEn", "actualizadoPor", "_updatedAt"];

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const fmt = (s) => { if (!s) return ""; const [y, m, d] = s.split("-").map(Number); return `${d} ${MES[m - 1]}${y !== new Date().getFullYear() ? " " + y : ""}`; };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

let me = "", isAdmin = false;
let T = {}, U = {};
let who = "";            // matriz que se está viendo (correo) o ALL (solo admin)
let view = "matriz";
let calY = new Date().getFullYear(), calM = new Date().getMonth(), calSel = null;
let editing = null;      // tarea abierta en el diálogo (null = nueva)
let unsubT = null, unsubU = null;

let toastTimer;
function flash(msg) {
  $("toastT").textContent = msg;
  $("toast").style.display = "flex";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").style.display = "none"; }, 5000);
}

// ---------- Personas y permisos ----------
const nameOf = (email) => {
  if (!email) return "";
  if (email === ADMIN_EMAIL && !isAdmin) return "Administrador";
  const u = U[email];
  return (u && u.nombre) || email.split("@")[0];
};
function people() {
  const set = new Set(Object.keys(U));
  set.add(me);
  if (isAdmin) Object.values(T).forEach((t) => { if (t.duenio) set.add(t.duenio); if (t.delegadoA) set.add(t.delegadoA); });
  return [...set].filter(Boolean).sort((a, b) => (a === me ? -1 : b === me ? 1 : nameOf(a).localeCompare(nameOf(b))));
}
const canEditAll = (t) => isAdmin || t.creadoPor === me;
const canProgress = (t) => isAdmin || (t.participantes || []).includes(me);
const isDone = (t) => t.estado === "completada";
const isLate = (t) => !isDone(t) && t.fecha && t.fecha < today();
const isDelegated = (t) => t.cuadrante === "q3" || !!t.delegadoA || !!t.delegadoNombre;
const delegName = (t) => (t.delegadoA ? nameOf(t.delegadoA) : t.delegadoNombre || "");
const target = () => (isAdmin && who !== ALL ? who : me);

// Tareas que se ven en la matriz / KPIs
function scope() {
  const all = Object.values(T);
  if (isAdmin && who === ALL) return all;
  return all.filter((t) => t.duenio === target());
}
// Tareas del calendario: la matriz visible + lo que me delegaron
function calScope() {
  const s = scope();
  if (isAdmin && who === ALL) return s;
  const extra = Object.values(T).filter((t) => t.delegadoA === target() && t.duenio !== target());
  return s.concat(extra);
}
function delScope() {
  const all = Object.values(T);
  if (isAdmin) return all.filter(isDelegated);
  return all.filter((t) => (t.duenio === me && isDelegated(t)) || t.delegadoA === me);
}

// ---------- Guardado ----------
async function saveFull(t) {
  const dueno = (t.duenio || me).toLowerCase();
  const delA = (t.delegadoA || "").toLowerCase();
  const data = {
    texto: t.texto, cuadrante: t.cuadrante, fecha: t.fecha || "",
    duenio: dueno, creadoPor: t.creadoPor || me,
    delegadoA: delA, delegadoNombre: delA ? "" : (t.delegadoNombre || ""),
    estado: t.estado || "pendiente", evidencia: t.evidencia || "",
    completadaEn: t.estado === "completada" ? (t.completadaEn || today()) : "",
    participantes: [...new Set([dueno, delA].filter(Boolean))],
    creado: t.creado || new Date().toISOString(),
    actualizadoPor: me,
    _id: t._id, _updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, COL_T, t._id), data);
}
async function saveProgress(t, patch) {
  const p = { ...patch, actualizadoPor: me, _updatedAt: new Date().toISOString() };
  if ("estado" in p) p.completadaEn = p.estado === "completada" ? (t.completadaEn || today()) : "";
  Object.keys(p).forEach((k) => { if (!PROGRESS_KEYS.includes(k)) delete p[k]; });
  await updateDoc(doc(db, COL_T, t._id), p);
}
async function guard(fn, okMsg) {
  try { await fn(); if (okMsg) flash(okMsg); }
  catch (err) {
    console.error(err);
    flash(String(err && err.code).includes("permission") ? "No tienes permiso para hacer ese cambio." : "No se pudo guardar: " + (err.message || err));
    renderAll();
  }
}
async function addQuick(texto, cuadrante, extra = {}) {
  const t = { _id: newId(COL_T), texto, cuadrante, duenio: target(), creadoPor: me, estado: "pendiente", ...extra };
  await guard(() => saveFull(t), target() !== me ? `Tarea asignada a ${nameOf(target())}` : "");
}

// ---------- Render ----------
function renderAll() {
  if (!me) return;
  renderWho();
  renderMatrix();
  renderCal();
  renderDel();
  if (isAdmin) renderTeam();
}

function renderWho() {
  if (!isAdmin) return;
  const sel = $("mxWho"), cur = who;
  sel.innerHTML = people().map((e) => `<option value="${esc(e)}">${e === me ? "Mi matriz" : esc(nameOf(e)) + " · " + esc(e)}</option>`).join("")
    + `<option value="${ALL}">Todas las personas</option>`;
  sel.value = cur;
  if (sel.value !== cur) { who = me; sel.value = me; }
  const t = target();
  $("mxSub").textContent = who === ALL
    ? "Vista general: tareas de todas las personas. Las tareas nuevas se agregan a tu matriz."
    : t === me ? "Tu matriz. Elige a otra persona arriba para ver su avance o asignarle tareas."
      : `Matriz de ${nameOf(t)}. Lo que agregues aquí le aparece como tarea asignada por ti.`;
  $("mxQBtn").textContent = t === me || who === ALL ? "Agregar" : `Asignar a ${nameOf(t)}`;
}

function taskLi(t, opts = {}) {
  const drag = canEditAll(t) && !opts.noDrag;
  const badges = [];
  if (opts.showQuad) badges.push(`<span class="mx-b mx-${t.cuadrante}">${QN[t.cuadrante]}</span>`);
  if (t.fecha) badges.push(`<span class="mx-b${isLate(t) ? " late" : ""}" title="Agendada">📅 ${esc(fmt(t.fecha))}${isLate(t) ? " · vencida" : ""}</span>`);
  if ((isAdmin && who === ALL) || t.duenio !== target()) badges.push(`<span class="mx-b" title="Matriz de">🗂 ${esc(nameOf(t.duenio))}</span>`);
  if (t.creadoPor && t.creadoPor !== t.duenio) badges.push(`<span class="mx-b asg" title="Asignada por ${esc(t.creadoPor)}">Asignada por ${esc(t.creadoPor === ADMIN_EMAIL ? "administrador" : nameOf(t.creadoPor))}</span>`);
  if (delegName(t)) badges.push(`<span class="mx-b" title="Delegada a">👤 ${esc(delegName(t))}</span>`);
  if (isDelegated(t) || t.estado === "en_progreso") badges.push(`<span class="mx-b st-${t.estado}">${ST[t.estado] || "Pendiente"}</span>`);
  if ((t.evidencia || "").trim()) badges.push(`<span class="mx-b" title="${esc(t.evidencia)}">📎 Evidencia</span>`);
  return `<li class="mx-task${isDone(t) ? " done" : ""}" ${drag ? 'draggable="true"' : ""} data-mxid="${esc(t._id)}">
    <button type="button" class="mx-chk" data-mxchk="${esc(t._id)}" aria-label="${isDone(t) ? "Marcar pendiente" : "Marcar hecha"}" ${canProgress(t) ? "" : "disabled"}>${isDone(t) ? "✓" : ""}</button>
    <div class="mx-body"><span class="mx-txt">${esc(t.texto)}</span>${badges.length ? `<div class="mx-meta">${badges.join("")}</div>` : ""}</div>
    <button type="button" class="mx-ed" data-mxed="${esc(t._id)}" aria-label="Abrir tarea" title="Abrir / editar">✎</button>
  </li>`;
}
const sortTasks = (l) => [...l].sort((a, b) => (isDone(a) - isDone(b)) || (a.fecha || "9999").localeCompare(b.fecha || "9999") || (a.creado || "").localeCompare(b.creado || ""));

function kpiHtml(items) {
  return items.map(([label, val, cls]) => `<div class="mx-kpi"><span>${label}</span><b class="${cls || ""}">${val}</b></div>`).join("");
}

function renderMatrix() {
  const list = scope();
  const done = list.filter(isDone).length, late = list.filter(isLate).length;
  $("mxKpis").innerHTML = kpiHtml([
    ["Total tareas", list.length], ["Completadas", done, "ok"], ["Pendientes", list.length - done, "warn"],
    ["Vencidas", late, late ? "bad" : ""], ["Cumplimiento", pct(done, list.length) + "<small>%</small>"],
  ]);
  $("mxProg").innerHTML = QUADS.map((q) => {
    const x = list.filter((t) => t.cuadrante === q), d = x.filter(isDone).length;
    return `<div><div class="mx-ph"><span class="mx-c-${q}">${QN[q]} (${q.toUpperCase()})</span><span>${d}/${x.length}</span></div><div class="mx-track"><i class="mx-bg-${q}" style="width:${pct(d, x.length)}%"></i></div></div>`;
  }).join("");
  $("mxGrid").innerHTML = QUADS.map((q) => {
    const x = sortTasks(list.filter((t) => t.cuadrante === q));
    return `<section class="mx-q mx-${q}" data-mxquad="${q}">
      <div class="mx-qh"><span class="mx-qb">${q.toUpperCase()}</span><div><b>${QN[q]}</b><small>${QD[q]}</small></div><span class="mx-qn">${x.length}</span></div>
      <ul class="mx-list">${x.map((t) => taskLi(t)).join("") || `<li class="mx-empty">Sin tareas</li>`}</ul>
      <button type="button" class="mx-add" data-mxadd="${q}">+ Agregar tarea</button>
    </section>`;
  }).join("");
}

function renderCal() {
  $("mxCalT").textContent = `${MESES[calM]} ${calY}`;
  const tasks = calScope();
  const byDay = {};
  tasks.forEach((t) => { if (t.fecha) (byDay[t.fecha] = byDay[t.fecha] || []).push(t); });
  const first = new Date(calY, calM, 1), off = (first.getDay() + 6) % 7;
  const dim = new Date(calY, calM + 1, 0).getDate(), cells = Math.ceil((off + dim) / 7) * 7, tk = today();
  let h = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => `<div class="mx-dow">${d}</div>`).join("");
  for (let i = 0; i < cells; i++) {
    const d = new Date(calY, calM, i - off + 1), k = ymd(d), x = byDay[k] || [];
    h += `<button type="button" class="mx-day${d.getMonth() !== calM ? " other" : ""}${k === tk ? " today" : ""}${k === calSel ? " sel" : ""}" data-mxday="${k}" aria-label="${d.getDate()} ${MESES[d.getMonth()]}, ${x.length} tareas">
      <span class="mx-dn">${d.getDate()}</span>
      ${x.slice(0, 3).map((t) => `<span class="mx-chip mx-bg-${t.cuadrante}${isDone(t) ? " done" : ""}" title="${QN[t.cuadrante]}: ${esc(t.texto)}">${esc(t.texto)}</span>`).join("")}
      ${x.length > 3 ? `<span class="mx-more">+${x.length - 3} más</span>` : ""}
    </button>`;
  }
  $("mxCal").innerHTML = h;
  if (!calSel) { $("mxDay").innerHTML = `<p class="note">💡 Haz clic en un día para ver sus tareas. Las tareas con fecha aparecen aquí.</p>`; return; }
  const [y, m, d] = calSel.split("-").map(Number);
  const title = new Date(y, m - 1, d).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const x = sortTasks(byDay[calSel] || []);
  $("mxDay").innerHTML = `<div class="mx-daybox"><h3>${esc(title)}</h3><ul class="mx-list">${x.map((t) => taskLi(t, { showQuad: true, noDrag: true })).join("") || `<li class="mx-empty">Sin tareas este día.</li>`}</ul></div>`;
}

function renderDel() {
  const sel = $("mxDelF"), cur = sel.value;
  const opts = isAdmin
    ? [["", "Todas las delegaciones"], ...people().map((e) => [e, "Delegadas a " + (e === me ? "mí" : nameOf(e))]), ["__ext__", "Delegadas a personas sin cuenta"]]
    : [["", "Todas"], ["mias", "Delegadas por mí"], ["ami", "Delegadas a mí"]];
  sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
  sel.value = opts.some(([v]) => v === cur) ? cur : "";
  const f = sel.value;
  let items = delScope();
  if (f === "mias") items = items.filter((t) => t.duenio === me);
  else if (f === "ami") items = items.filter((t) => t.delegadoA === me);
  else if (f === "__ext__") items = items.filter((t) => !t.delegadoA);
  else if (f) items = items.filter((t) => t.delegadoA === f);
  const done = items.filter(isDone).length, prog = items.filter((t) => t.estado === "en_progreso").length;
  const ev = items.filter((t) => (t.evidencia || "").trim()).length;
  $("mxDelK").innerHTML = kpiHtml([
    ["Total delegadas", items.length], ["Completadas", done, "ok"], ["En progreso", prog, "warn"],
    ["Con evidencia", ev], ["Cumplimiento", pct(done, items.length) + "<small>%</small>"],
  ]);
  const ppl = people();
  $("mxDel").innerHTML = sortTasks(items).map((t) => {
    const full = canEditAll(t), prg = canProgress(t);
    const delSel = full
      ? `<select data-mxdel="${esc(t._id)}"><option value="">— Sin cuenta / nadie —</option>${ppl.map((e) => `<option value="${esc(e)}"${t.delegadoA === e ? " selected" : ""}>${esc(e === me ? "Yo" : nameOf(e))}</option>`).join("")}</select>
         ${t.delegadoA ? "" : `<input data-mxdeln="${esc(t._id)}" value="${esc(t.delegadoNombre || "")}" placeholder="Nombre de la persona" maxlength="80">`}`
      : `<p>${esc(delegName(t) || "—")}</p>`;
    const stSel = prg
      ? `<select data-mxst="${esc(t._id)}">${Object.entries(ST).map(([k, l]) => `<option value="${k}"${t.estado === k ? " selected" : ""}>${l}</option>`).join("")}</select>`
      : `<p>${ST[t.estado] || "Pendiente"}</p>`;
    const evF = prg
      ? `<textarea data-mxev="${esc(t._id)}" rows="2" maxlength="2000" placeholder="Qué se hizo, enlace al documento, correo enviado…">${esc(t.evidencia || "")}</textarea>`
      : `<p>${esc(t.evidencia || "—")}</p>`;
    return `<li class="mx-dcard${isDone(t) ? " done" : ""}">
      <div class="mx-dtop"><div><b>${esc(t.texto)}</b><div class="mx-meta"><span class="mx-b mx-${t.cuadrante}">${QN[t.cuadrante]}</span>${t.fecha ? `<span class="mx-b${isLate(t) ? " late" : ""}">📅 ${esc(fmt(t.fecha))}${isLate(t) ? " · vencida" : ""}</span>` : ""}<span class="mx-b">🗂 ${esc(t.duenio === me ? "Mi matriz" : nameOf(t.duenio))}</span></div></div>
      <button type="button" class="mx-ed" data-mxed="${esc(t._id)}" aria-label="Abrir tarea">✎</button></div>
      <div class="mx-dfields">
        <label>Delegado a${delSel}</label>
        <label>Estado${stSel}</label>
        <label class="wide">Evidencia de lo realizado${evF}</label>
      </div>
    </li>`;
  }).join("") || `<li class="mx-empty">No hay tareas delegadas. Agrega una tarea en Q3 (Delegar) o asigna "Delegar a" en cualquier tarea.</li>`;
}

function renderTeam() {
  const all = Object.values(T);
  const rows = people().map((e) => {
    const x = all.filter((t) => t.duenio === e), d = x.filter(isDone).length, late = x.filter(isLate).length;
    const dl = all.filter((t) => t.delegadoA === e && !isDone(t)).length;
    const last = U[e]?.ultimoAcceso ? fmt(U[e].ultimoAcceso.slice(0, 10)) : "—";
    const r = pct(d, x.length);
    return `<tr><td><b>${esc(e === me ? nameOf(e) + " (tú)" : nameOf(e))}</b><small class="mx-mail">${esc(e)}</small></td>
      <td class="n">${x.length}</td><td class="n">${d}</td><td class="n">${x.length - d}</td><td class="n${late ? " mx-c-q1" : ""}">${late}</td>
      <td><div class="mx-rate"><div class="mx-track"><i style="width:${r}%;background:var(--g)"></i></div><span>${r}%</span></div></td>
      <td class="n">${dl}</td><td class="date">${esc(last)}</td>
      <td><button type="button" data-mxsee="${esc(e)}">Ver matriz</button></td></tr>`;
  }).join("");
  $("mxTeam").innerHTML = `<table class="stack"><thead><tr><th>Persona</th><th>Tareas</th><th>Completadas</th><th>Pendientes</th><th>Vencidas</th><th>Cumplimiento</th><th>Delegadas pendientes</th><th>Último acceso</th><th></th></tr></thead><tbody>${rows}</tbody></table>
  <p class="note" style="margin-top:10px">Una persona aparece aquí desde la primera vez que inicia sesión. Las cuentas se crean en Firebase Console → Authentication → Users.</p>`;
}

// ---------- Diálogo ----------
function openTask(t, preset = {}) {
  editing = t || null;
  const x = t || { texto: "", cuadrante: "q1", fecha: "", duenio: target(), creadoPor: me, estado: "pendiente", evidencia: "", delegadoA: "", delegadoNombre: "", ...preset };
  const full = !t || canEditAll(t), prg = !t || canProgress(t);
  $("dMt").textContent = t ? (full ? "Editar tarea" : "Avance de la tarea") : "Nueva tarea";
  $("dMinfo").textContent = t && !full
    ? `Esta tarea te la asignó ${x.creadoPor === ADMIN_EMAIL ? "el administrador" : nameOf(x.creadoPor)}: puedes actualizar el estado y la evidencia.`
    : !t && x.duenio !== me ? `Se agregará a la matriz de ${nameOf(x.duenio)}.` : "";
  $("mT").value = x.texto; $("mQ").value = x.cuadrante; $("mF").value = x.fecha || "";
  $("mE").value = x.estado || "pendiente"; $("mEv").value = x.evidencia || "";
  const ppl = people();
  $("mOwn").innerHTML = ppl.map((e) => `<option value="${esc(e)}">${esc(e === me ? "Mi matriz" : nameOf(e) + " · " + e)}</option>`).join("");
  $("mOwn").value = x.duenio;
  $("mOwnL").hidden = !isAdmin;
  $("mDel").innerHTML = `<option value="">— Nadie / persona sin cuenta —</option>` + ppl.filter((e) => e !== x.duenio).map((e) => `<option value="${esc(e)}">${esc(e === me ? "Yo" : nameOf(e))}</option>`).join("");
  $("mDel").value = x.delegadoA || "";
  $("mDelN").value = x.delegadoNombre || "";
  $("mDelNL").hidden = !!$("mDel").value;
  ["mT", "mQ", "mF", "mOwn", "mDel", "mDelN"].forEach((id) => ($(id).disabled = !full));
  ["mE", "mEv"].forEach((id) => ($(id).disabled = !prg));
  $("mRm").hidden = !t || !canEditAll(t);
  $("mErr").textContent = "";
  $("dM").showModal();
  if (full) $("mT").focus();
}
$("mDel").onchange = () => { $("mDelNL").hidden = !!$("mDel").value; };
$("fmM").addEventListener("submit", async (e) => {
  e.preventDefault();
  const t = editing;
  const texto = $("mT").value.trim();
  if (!texto) { $("mErr").textContent = "Escribe la tarea."; return; }
  if (t && !canEditAll(t)) {
    await guard(() => saveProgress(t, { estado: $("mE").value, evidencia: $("mEv").value.trim() }), "Avance guardado");
  } else {
    const delA = $("mDel").value;
    const data = {
      ...(t || { _id: newId(COL_T), creadoPor: me }),
      texto, cuadrante: $("mQ").value, fecha: $("mF").value,
      duenio: isAdmin ? $("mOwn").value : (t ? t.duenio : me),
      delegadoA: delA, delegadoNombre: delA ? "" : $("mDelN").value.trim(),
      estado: $("mE").value, evidencia: $("mEv").value.trim(),
    };
    if (data.delegadoA === data.duenio) data.delegadoA = "";
    await guard(() => saveFull(data), t ? "Tarea guardada" : data.duenio !== me ? `Tarea asignada a ${nameOf(data.duenio)}` : "Tarea agregada");
  }
  $("dM").close();
});
$("mRm").onclick = async () => {
  const t = editing; if (!t || !canEditAll(t)) return;
  if (!confirm("¿Eliminar esta tarea? No se puede deshacer.")) return;
  await guard(() => deleteDoc(doc(db, COL_T, t._id)), "Tarea eliminada");
  $("dM").close();
};

// ---------- Eventos ----------
function setView(v) {
  view = v;
  document.querySelectorAll("[data-mxv]").forEach((b) => b.setAttribute("aria-selected", b.dataset.mxv === v));
  document.querySelectorAll("[data-mxp]").forEach((p) => (p.hidden = p.dataset.mxp !== v));
}
document.querySelectorAll("[data-mxv]").forEach((b) => (b.onclick = () => setView(b.dataset.mxv)));
$("mxWho").onchange = () => { who = $("mxWho").value; renderAll(); };
$("mxQuick").addEventListener("submit", async (e) => {
  e.preventDefault();
  const txt = $("mxQText").value.trim(); if (!txt) return;
  $("mxQText").value = "";
  await addQuick(txt, $("mxQQuad").value);
  $("mxQText").focus();
});
$("mxCalPrev").onclick = () => { calM--; if (calM < 0) { calM = 11; calY--; } renderCal(); };
$("mxCalNext").onclick = () => { calM++; if (calM > 11) { calM = 0; calY++; } renderCal(); };
$("mxCalHoy").onclick = () => { const n = new Date(); calY = n.getFullYear(); calM = n.getMonth(); calSel = today(); renderCal(); };
$("mxCalAdd").onclick = () => openTask(null, { fecha: calSel || today(), cuadrante: "q2" });
$("mxDelAdd").onclick = () => openTask(null, { cuadrante: "q3" });
$("mxDelF").onchange = () => renderDel();

$("vM").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.mxadd) return openTask(null, { cuadrante: d.mxadd });
  if (d.mxed) return T[d.mxed] && openTask(T[d.mxed]);
  if (d.mxday) { calSel = d.mxday; return renderCal(); }
  if (d.mxsee) { who = d.mxsee; setView("matriz"); return renderAll(); }
  if (d.mxchk) {
    const t = T[d.mxchk]; if (!t || !canProgress(t)) return;
    return guard(() => saveProgress(t, { estado: isDone(t) ? "pendiente" : "completada" }));
  }
});
$("vM").addEventListener("change", async (e) => {
  const s = e.target, d = s.dataset;
  const id = d.mxst || d.mxev || d.mxdel || d.mxdeln; if (!id) return;
  const t = T[id]; if (!t) return;
  if (d.mxst) return guard(() => saveProgress(t, { estado: s.value }), "Estado actualizado");
  if (d.mxev) return guard(() => saveProgress(t, { evidencia: s.value.trim() }), "Evidencia guardada");
  if (!canEditAll(t)) return;
  if (d.mxdel !== undefined && d.mxdel) {
    const v = s.value === t.duenio ? "" : s.value;
    return guard(() => saveFull({ ...t, delegadoA: v, delegadoNombre: v ? "" : t.delegadoNombre }), "Delegación actualizada");
  }
  if (d.mxdeln) return guard(() => saveFull({ ...t, delegadoNombre: s.value.trim() }), "Delegación actualizada");
});

// Arrastrar y soltar entre cuadrantes
let dragId = null;
$("mxGrid").addEventListener("dragstart", (e) => {
  const li = e.target.closest && e.target.closest(".mx-task[draggable]"); if (!li) return;
  dragId = li.dataset.mxid; li.classList.add("dragging");
  e.dataTransfer.setData("text/plain", dragId); e.dataTransfer.effectAllowed = "move";
});
$("mxGrid").addEventListener("dragend", () => {
  dragId = null;
  document.querySelectorAll(".mx-q").forEach((q) => q.classList.remove("over"));
  document.querySelectorAll(".mx-task.dragging").forEach((q) => q.classList.remove("dragging"));
});
$("mxGrid").addEventListener("dragover", (e) => {
  const q = e.target.closest(".mx-q"); if (!q || !dragId) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "move";
  document.querySelectorAll(".mx-q").forEach((x) => x.classList.toggle("over", x === q));
});
$("mxGrid").addEventListener("drop", (e) => {
  const q = e.target.closest(".mx-q"); if (!q) return;
  e.preventDefault();
  const t = T[dragId || e.dataTransfer.getData("text/plain")];
  q.classList.remove("over");
  if (!t || !canEditAll(t) || t.cuadrante === q.dataset.mxquad) return;
  T[t._id] = { ...t, cuadrante: q.dataset.mxquad };
  renderAll();
  guard(() => saveFull(T[t._id]));
});

document.addEventListener("tab:matriz", () => {
  renderAll();
  // La pestaña queda bajo el panel verde: bajar hasta la matriz para que se vea.
  requestAnimationFrame(() => $("vM").scrollIntoView({ behavior: "smooth", block: "start" }));
});

// Importar el .json que descarga "💾 Exportar" del prototipo (matriz-eisenhower.html).
// Formato: { q1: [{ id, text, done, date, delegate, status, evidence }], q2: [...], ... }
$("mxImp").onclick = () => $("mxImpF").click();
$("mxImpF").addEventListener("change", async (e) => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { flash("El archivo no es un .json válido."); return; }
  const dueno = target();
  const safe = (x) => String(x || "").replace(/[^A-Za-z0-9_-]/g, "_");
  const byName = (n) => people().find((p) => p.split("@")[0].toLowerCase() === n.toLowerCase() || nameOf(p).toLowerCase() === n.toLowerCase());
  const tasks = [];
  QUADS.forEach((q) => (Array.isArray(data[q]) ? data[q] : []).forEach((t) => {
    if (!t || typeof t.text !== "string" || !t.text.trim()) return;
    const estado = t.done || t.status === "completada" ? "completada" : t.status === "en_progreso" ? "en_progreso" : "pendiente";
    const delA = t.delegate ? byName(t.delegate.trim()) : "";
    tasks.push({
      _id: `imp_${safe(dueno.split("@")[0])}_${safe(t.id) || Math.random().toString(36).slice(2, 10)}`,
      texto: t.text.trim().slice(0, 200), cuadrante: q, fecha: /^\d{4}-\d{2}-\d{2}$/.test(t.date || "") ? t.date : "",
      duenio: dueno, creadoPor: me, estado, evidencia: String(t.evidence || "").slice(0, 2000),
      delegadoA: delA && delA !== dueno ? delA : "", delegadoNombre: delA ? "" : String(t.delegate || "").trim().slice(0, 80),
    });
  }));
  if (!tasks.length) { flash("El archivo no tiene tareas del prototipo."); return; }
  const dest = dueno === me ? "tu matriz" : "la matriz de " + nameOf(dueno);
  if (!confirm(`Se importarán ${tasks.length} tareas a ${dest}. Si ya importaste este archivo antes, las mismas tareas se actualizan (no se duplican). ¿Continuar?`)) return;
  let ok = 0, fail = 0;
  for (const t of tasks) { try { await saveFull(t); ok++; } catch (err) { console.error(err); fail++; } }
  flash(`Importadas ${ok} tareas${fail ? `, ${fail} no se pudieron guardar` : ""}.`);
});

// ---------- Sesión ----------
onAuthStateChanged(auth, async (user) => {
  if (!user) return;
  me = (user.email || "").toLowerCase();
  isAdmin = me === ADMIN_EMAIL;
  who = me;
  document.querySelectorAll("#vM .mx-admin").forEach((el) => (el.hidden = !isAdmin));
  // Directorio de personas (para delegar y para la vista Equipo)
  try {
    await setDoc(doc(db, COL_U, user.uid), { email: me, nombre: user.displayName || me.split("@")[0], ultimoAcceso: new Date().toISOString() }, { merge: true });
  } catch (err) { console.warn("No se pudo registrar el acceso en la matriz", err); }
  if (unsubT) unsubT();
  if (unsubU) unsubU();
  unsubU = onSnapshot(collection(db, COL_U), (snap) => {
    U = {}; snap.docs.forEach((d) => { const u = d.data(); if (u.email) U[u.email] = u; });
    renderAll();
  }, (err) => console.warn("Matriz: directorio", err));
  const q = isAdmin ? collection(db, COL_T) : query(collection(db, COL_T), where("participantes", "array-contains", me));
  unsubT = onSnapshot(q, (snap) => {
    T = {}; snap.docs.forEach((d) => (T[d.id] = { ...d.data(), _id: d.id }));
    renderAll();
  }, (err) => { console.error(err); flash("Matriz: no se pudo conectar con la base de datos (¿publicaste las reglas nuevas?)."); });
});
