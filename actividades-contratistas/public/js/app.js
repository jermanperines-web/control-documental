(() => {
const TIPOS = [
  ["rev", "Revisión de documentos", "N.º de documentos"],
  ["gen", "Generación de documentos", "Documento a generar"],
  ["reu", "Reunión de seguimiento", "Modalidad o lugar"],
  ["cap", "Capacitación Tazki", "N.º de asistentes"],
];
const ESTADOS = ["Pendiente", "En curso", "Con observaciones", "Completada"];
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

let C = {}, A = {};

async function api(path, opts) {
  const r = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    ...opts,
  });
  if (r.status === 401) { location.href = "/login.html"; throw new Error("sin sesión"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Error de red.");
  return j;
}

let toastTimer;
function flash(msg) {
  $("toastT").textContent = msg;
  $("toast").style.display = "flex";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").style.display = "none"; }, 5000);
}

async function loadAll() {
  const [cs, as] = await Promise.all([api("/api/contratistas"), api("/api/actividades")]);
  C = {}; cs.contratistas.forEach((c) => (C[c.id] = c));
  A = {}; as.actividades.forEach((a) => (A[a.id] = a));
}

async function loadResumen() {
  const r = await api("/api/resumen");
  $("kLate").textContent = r.vencidas;
  $("kLateTxt").textContent = r.vencidas === 1 ? "actividad vencida" : "actividades vencidas";
  $("kOpen").textContent = r.abiertas;
  $("kWeek").textContent = r.enSemana;
  $("kDone").textContent = r.completadasMes;
  const max = Math.max(1, ...r.porTipo.map((t) => t.total));
  $("bars").innerHTML =
    r.porTipo
      .map((t) => {
        const o = t.total - t.completadas;
        return `<div class="r" title="${t.completadas} completadas, ${o} abiertas"><span>${esc(tipoN(t.tipo))}</span><span class="t"><i style="width:${(t.completadas / max) * 100}%"></i><i style="width:${(o / max) * 100}%"></i></span><span class="v">${t.completadas}/${t.total}</span></div>`;
      })
      .join("") + `<div style="font-size:13px;opacity:.85;margin-top:8px">Barra sólida: completadas · tenue: abiertas</div>`;
  $("next").innerHTML = r.proximas.length
    ? r.proximas
        .map(
          (a) =>
            `<li><span class="d">${esc(fmt(a.fecha))}</span><span>${esc(a.descripcion)}<small>${esc(tipoN(a.tipo))} · ${esc(a.contratista_nombre)}${a.estado !== "Completada" && a.fecha < today() ? " · vencida" : ""}</small></span></li>`
        )
        .join("")
    : `<li class="empty">No hay actividades abiertas con fecha.</li>`;
}

function isOpen(a) { return a.estado !== "Completada"; }
function isLate(a) { return a.vencida ?? (isOpen(a) && a.fecha && a.fecha < today()); }

function fillSelects() {
  const cs = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const v = $("fC").value;
  $("fC").innerHTML = `<option value="">Todos los contratistas</option>` + cs.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join("");
  $("fC").value = C[v] ? v : "";
}

function renderA() {
  const q = $("fQ").value.trim().toLowerCase(), ft = $("fT").value, fe = $("fE").value, fc = $("fC").value;
  let rows = Object.values(A).filter(
    (a) =>
      (!ft || a.tipo === ft) &&
      (!fc || String(a.contratista_id) === fc) &&
      (!fe || (fe === "abiertas" ? isOpen(a) : fe === "vencidas" ? isLate(a) : a.estado === fe)) &&
      (!q || [a.descripcion, a.notas, a.detalle, C[a.contratista_id]?.nombre].join(" ").toLowerCase().includes(q))
  );
  rows.sort((a, b) => isOpen(b) - isOpen(a) || (a.fecha || "").localeCompare(b.fecha || ""));
  if (!Object.keys(A).length) {
    $("tblA").innerHTML = `<div class="emptyt">Aún no hay actividades. ${Object.keys(C).length ? "" : ""}<button class="pri" id="emptNewA">Registra la primera actividad</button></div>`;
    $("emptNewA")?.addEventListener("click", () => openA());
    return;
  }
  if (!rows.length) { $("tblA").innerHTML = `<div class="emptyt">Ninguna actividad coincide con los filtros.</div>`; return; }
  $("tblA").innerHTML = `<table class="stack"><thead><tr><th>Fecha</th><th>Tipo</th><th>Contratista</th><th>Descripción</th><th>Estado</th><th></th></tr></thead><tbody>${rows
    .map(
      (a) => `<tr>
  <td class="date">${esc(fmt(a.fecha))}${isLate(a) ? '<span class="late">Vencida</span>' : ""}</td>
  <td><span class="tipo">${esc(tipoN(a.tipo))}</span></td>
  <td>${esc(C[a.contratista_id]?.nombre || "—")}</td>
  <td class="desc">${esc(a.descripcion)}${a.detalle ? `<small>${esc(tipoDet(a.tipo))}: ${esc(a.detalle)}</small>` : ""}${a.notas ? `<small>${esc(a.notas)}</small>` : ""}</td>
  <td><select class="est" data-e="${esc(a.estado)}" data-id="${a.id}" aria-label="Estado">${ESTADOS.map((e) => `<option${e === a.estado ? " selected" : ""}>${e}</option>`).join("")}</select></td>
  <td class="acts"><button data-ed="${a.id}">Editar</button> <button data-rm="${a.id}">Borrar</button></td></tr>`
    )
    .join("")}</tbody></table>`;
}

function renderC() {
  const list = Object.values(C).sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!list.length) {
    $("tblC").innerHTML = `<div class="emptyt">Aún no hay contratistas. <button class="pri" id="emptNewC">Agregar contratista</button></div>`;
    $("emptNewC")?.addEventListener("click", () => openC());
    return;
  }
  $("tblC").innerHTML = `<table class="stack"><thead><tr><th>Contratista</th><th>RUT</th><th>Mandante</th><th>Contacto</th><th>Acreditación</th><th>Abiertas</th><th>Vencidas</th><th></th></tr></thead><tbody>${list
    .map(
      (c) => `<tr><td><b>${esc(c.nombre)}</b></td><td class="date">${esc(c.rut)}</td><td>${esc(c.mandante)}</td><td>${esc(c.contacto)}${c.correo ? `<small style="display:block;color:var(--mute)">${esc(c.correo)}</small>` : ""}</td><td>${esc(c.acreditacion)}</td><td class="n">${c.abiertas ?? 0}</td><td class="n">${c.vencidas ?? 0}</td>
  <td class="acts"><button data-ver="${c.id}">Ver actividades</button> <button data-edc="${c.id}">Editar</button> <button data-rmc="${c.id}">Borrar</button></td></tr>`
    )
    .join("")}</tbody></table>`;
}

async function renderAll() {
  fillSelects(); renderA(); renderC(); await loadResumen();
}

$("fT").innerHTML += TIPOS.map((t) => `<option value="${t[0]}">${t[1]}</option>`).join("");
$("fE").innerHTML += ESTADOS.map((e) => `<option>${e}</option>`).join("");
$("aT").innerHTML = TIPOS.map((t) => `<option value="${t[0]}">${t[1]}</option>`).join("");
$("aE").innerHTML = ESTADOS.map((e) => `<option>${e}</option>`).join("");
["fQ", "fT", "fE", "fC"].forEach((i) => $(i).addEventListener("input", renderA));
const setDet = () => {
  const t = TIPOS.find((t) => t[0] === $("aT").value);
  $("aXl").firstChild.textContent = t[2];
  $("aX").type = t[0] === "cap" || t[0] === "rev" ? "number" : "text";
};
$("aT").addEventListener("change", setDet);

let editA = null, editC = null;
function openA(a) {
  if (!Object.keys(C).length) { flash("Primero agrega un contratista"); openC(); return; }
  editA = a || null;
  $("aErr").textContent = "";
  $("dAt").textContent = a ? "Editar actividad" : "Nueva actividad";
  $("aC").innerHTML = Object.values(C).sort((x, y) => x.nombre.localeCompare(y.nombre)).map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join("");
  $("aT").value = a?.tipo || "rev"; setDet();
  $("aC").value = a?.contratista_id || $("fC").value || $("aC").options[0]?.value || "";
  $("aD").value = a?.descripcion || "";
  $("aF").value = a?.fecha || today();
  $("aE").value = a?.estado || "Pendiente";
  $("aX").value = a?.detalle || "";
  $("aN").value = a?.notas || "";
  $("dA").showModal(); $("aD").focus();
}
function openC(c) {
  editC = c || null;
  $("cErr").textContent = "";
  $("dCt").textContent = c ? "Editar contratista" : "Nuevo contratista";
  $("cN").value = c?.nombre || ""; $("cR").value = c?.rut || ""; $("cM").value = c?.mandante || "";
  $("cP").value = c?.contacto || ""; $("cE").value = c?.correo || ""; $("cA").value = c?.acreditacion || "En proceso";
  $("dC").showModal(); $("cN").focus();
}

$("fmA").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = { tipo: $("aT").value, contratista_id: Number($("aC").value), descripcion: $("aD").value.trim(), fecha: $("aF").value, estado: $("aE").value, detalle: $("aX").value.trim(), notas: $("aN").value.trim() };
  try {
    if (editA) await api(`/api/actividades/${editA.id}`, { method: "PUT", body: JSON.stringify(body) });
    else await api("/api/actividades", { method: "POST", body: JSON.stringify(body) });
    $("dA").close(); await loadAll(); await renderAll();
    flash(editA ? "Actividad actualizada" : "Actividad registrada");
  } catch (err) { $("aErr").textContent = err.message; }
});

$("fmC").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = { nombre: $("cN").value.trim(), rut: $("cR").value.trim(), mandante: $("cM").value.trim(), contacto: $("cP").value.trim(), correo: $("cE").value.trim(), acreditacion: $("cA").value };
  try {
    if (editC) await api(`/api/contratistas/${editC.id}`, { method: "PUT", body: JSON.stringify(body) });
    else await api("/api/contratistas", { method: "POST", body: JSON.stringify(body) });
    $("dC").close(); await loadAll(); await renderAll();
    flash(editC ? "Contratista actualizado" : "Contratista agregado");
  } catch (err) { $("cErr").textContent = err.message; }
});

document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => b.closest("dialog").close()));
$("bNewA").onclick = () => openA();
$("bNewC").onclick = () => openC();

function tab(v) {
  const m = { a: ["tA", "vA"], c: ["tC", "vC"], r: ["tR", "vR"] };
  for (const k in m) { $(m[k][0]).setAttribute("aria-selected", k === v); $(m[k][1]).hidden = k !== v; }
  try { history.replaceState(null, "", "#" + ({ a: "actividades", c: "contratistas", r: "reporte" }[v])); } catch (e) {}
  if (v === "r") renderR();
}
$("tA").onclick = () => tab("a"); $("tC").onclick = () => tab("c"); $("tR").onclick = () => tab("r");

document.body.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.ed) return openA(A[d.ed]);
  if (d.rm) {
    if (!confirm("¿Borrar esta actividad? No se puede deshacer.")) return;
    try { await api(`/api/actividades/${d.rm}`, { method: "DELETE" }); await loadAll(); await renderAll(); flash("Actividad borrada"); }
    catch (err) { flash(err.message); }
    return;
  }
  if (d.edc) return openC(C[d.edc]);
  if (d.ver) { tab("a"); $("fC").value = d.ver; renderA(); return; }
  if (d.rmc) {
    if (!confirm("¿Borrar este contratista?")) return;
    try { await api(`/api/contratistas/${d.rmc}`, { method: "DELETE" }); await loadAll(); await renderAll(); flash("Contratista borrado"); }
    catch (err) { flash(err.message); }
  }
});

document.body.addEventListener("change", async (e) => {
  const s = e.target;
  if (s.classList.contains("est") && s.dataset.id) {
    const a = A[s.dataset.id]; if (!a) return;
    try { await api(`/api/actividades/${a.id}`, { method: "PUT", body: JSON.stringify({ estado: s.value }) }); await loadAll(); await renderAll(); }
    catch (err) { flash(err.message); s.value = a.estado; }
  }
});

// Reporte semanal
const monday = (s) => { const [y, m, d] = s.split("-").map(Number); const dt = new Date(y, m - 1, d); return addDays(s, -((dt.getDay() + 6) % 7)); };
let wk = monday(today());
let rText = "";
async function renderR() {
  const r = await api(`/api/reporte?semana=${wk}`);
  rText = r.texto;
  $("rS").textContent = `Semana del ${fmt(r.semana.inicio)} al ${fmt(r.semana.fin)} · se presenta el viernes ${fmt(r.semana.viernes)}`;
  $("rK").innerHTML = r.resumen.map((x) => `<div><b>${x.cantidad}</b><span>${esc(x.nombre)}</span>${x.unidad ? `<small>${x.unidad.total} ${esc(x.unidad.etiqueta)}</small>` : ""}</div>`).join("");
  const item = (a) => `<li><b>${esc(a.contratista_nombre)}</b> · ${esc(a.descripcion)}<small>${esc(fmt(a.fecha_fin || a.fecha))}${a.detalle ? " · " + esc(tipoDet(a.tipo)) + ": " + esc(a.detalle) : ""}${a.estado !== "Completada" ? " · " + esc(a.estado) + (a.vencida ? " (vencida)" : "") : ""}${a.notas ? " · " + esc(a.notas) : ""}</small></li>`;
  const byT = (list) => TIPOS.map(([k, n]) => { const x = list.filter((a) => a.tipo === k); return x.length ? `<h4>${n} (${x.length})</h4><ul>${x.map(item).join("")}</ul>` : ""; }).join("");
  $("rB").innerHTML = `<div class="rsec"><h3>Realizado en la semana</h3>${r.realizado.length ? byT(r.realizado) : '<p class="sub">No hay actividades completadas esta semana.</p>'}
  <h3>En curso, con observaciones o pendientes</h3>${r.enCurso.length ? byT(r.enCurso) : '<p class="sub">Nada pendiente.</p>'}
  <h3>Planificado para la próxima semana (${esc(fmt(r.semana.proximaInicio))} al ${esc(fmt(r.semana.proximaFin))})</h3>${r.planificado.length ? byT(r.planificado) : '<p class="sub">Sin actividades programadas.</p>'}</div>`;
}
$("rPrev").onclick = () => { wk = addDays(wk, -7); renderR(); };
$("rNext").onclick = () => { wk = addDays(wk, 7); renderR(); };
$("rHoy").onclick = () => { wk = monday(today()); renderR(); };
$("rCopy").onclick = async () => {
  try { await navigator.clipboard.writeText(rText); flash("Reporte copiado: pégalo en tu correo, Teams o Word"); }
  catch (e) { flash("No se pudo copiar. Selecciona el texto del reporte y cópialo a mano."); }
};

$("logout").onclick = async () => { await api("/api/auth/logout", { method: "POST" }); location.href = "/login.html"; };

if (location.hash === "#contratistas") tab("c");
else if (location.hash === "#reporte") tab("r");

(async () => {
  try {
    const me = await api("/api/auth/me");
    if (!me.user) { location.href = "/login.html"; return; }
    $("whoName").textContent = me.user.nombre;
    await loadAll();
    await renderAll();
  } catch (e) { /* api() ya redirige en 401 */ }
})();
})();
