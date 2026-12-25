// Datos compartidos del programa de reuniones: una sola suscripción que usan la sección
// Reuniones, Inicio, la ficha del contratista, el reporte semanal y el informe PDF.
// gv_reuniones tiene UN documento por contratista ({ contratista_id, reuniones: { id: {...} } }):
// así abrir la app lee unas 35 fichas y no las 500 y tantas reuniones del año.
import {
  auth, db, onAuthStateChanged, collection, doc, onSnapshot, setDoc, fbDelete, deleteField,
} from "/js/firebase-init.js";

const COL = "gv_reuniones";
let DOCS = {}, lista = [];
export let listo = false, error = null;
const listeners = new Set();
export function onReuniones(fn) { listeners.add(fn); if (listo || error) fn(); }
const notify = () => listeners.forEach((fn) => fn());

export const reuniones = () => lista;
export const reunionesDe = (id) => lista.filter((r) => r.contratista_id === id);

// Escribe solo las reuniones indicadas (mismo contratista); las demás no se tocan.
function guardar(contratista_id, cambios) {
  return setDoc(doc(db, COL, contratista_id), { _id: contratista_id, contratista_id, reuniones: cambios, _updatedAt: new Date().toISOString() }, { merge: true });
}
export function guardarReuniones(rs) {
  const por = {};
  rs.forEach(({ _id, contratista_id, ...r }) => ((por[contratista_id] ||= {})[_id] = r));
  return Promise.all(Object.entries(por).map(([c, m]) => guardar(c, m)));
}
export const borrarReunion = (r) => guardar(r.contratista_id, { [r._id]: deleteField() });
export const borrarReunionesDe = (id) => (DOCS[id] ? fbDelete(COL, id) : Promise.resolve());

let unsub = null;
onAuthStateChanged(auth, (u) => {
  unsub?.(); unsub = null; DOCS = {}; lista = []; listo = false; error = null;
  if (!u) return;
  unsub = onSnapshot(collection(db, COL), (snap) => {
    DOCS = {}; snap.forEach((d) => (DOCS[d.id] = d.data()));
    lista = Object.entries(DOCS).flatMap(([c, d]) => Object.entries(d.reuniones || {}).map(([id, r]) => ({ ...r, _id: id, contratista_id: c })));
    listo = true; error = null; notify();
  }, (e) => { error = e; notify(); });
});
