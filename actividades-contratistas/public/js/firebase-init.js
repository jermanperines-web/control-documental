// Mismo proyecto Firebase que el Sistema de Control Documental (control-documental-e19e0),
// en colecciones nuevas y separadas ("gv_contratistas", "gv_actividades") para no tocar
// los datos de ese sistema. El acceso a esta app exige que tu cuenta tenga rol "admin"
// en la colección "usuarios" (la misma que usa el Sistema de Control Documental).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore, collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyARX_p5OPlsCSuS_iscsvIt34NQATwMftc",
  authDomain: "control-documental-e19e0.firebaseapp.com",
  projectId: "control-documental-e19e0",
  storageBucket: "control-documental-e19e0.firebasestorage.app",
  messagingSenderId: "957236629451",
  appId: "1:957236629451:web:6fbd356c6ce4c72adfb04e",
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export {
  collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot,
  signInWithEmailAndPassword, signOut, onAuthStateChanged,
};

// Mismas convenciones fbSave/fbGet/fbGetAll/fbDelete que el Sistema de Control Documental.
export async function fbSave(coleccion, id, data) {
  await setDoc(doc(db, coleccion, id), { ...data, _id: id, _updatedAt: new Date().toISOString() });
}
export async function fbDelete(coleccion, id) {
  await deleteDoc(doc(db, coleccion, id));
}
export async function fbGetAll(coleccion) {
  const snap = await getDocs(collection(db, coleccion));
  return snap.docs.map((d) => d.data());
}
export async function fbGet(coleccion, id) {
  const snap = await getDoc(doc(db, coleccion, id));
  return snap.exists() ? snap.data() : null;
}
export function newId(coleccion) {
  return doc(collection(db, coleccion)).id;
}

// Verifica que el uid tenga rol "admin" y esté activo en la colección "usuarios"
// (la misma que usa el Sistema de Control Documental: ahí se da o quita acceso).
export async function checkAdminAccess(uid) {
  const perfil = await fbGet("usuarios", uid);
  if (!perfil || perfil.activo === false || perfil.rol !== "admin") return null;
  return perfil;
}
