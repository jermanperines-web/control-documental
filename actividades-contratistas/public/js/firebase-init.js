// Proyecto Firebase propio y separado para esta app ("actividades-contratistas"):
// no comparte nada con el Sistema de Control Documental. El acceso lo controla
// Firebase Authentication: solo entran las cuentas que crees a mano en
// Firebase Console → Authentication → Users.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore, collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot,
  query, where, updateDoc, deleteField,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCg4GbujQgV5QO3GChNtMENsIBMby3V4Nw",
  authDomain: "actividades-contratistas.firebaseapp.com",
  projectId: "actividades-contratistas",
  storageBucket: "actividades-contratistas.firebasestorage.app",
  messagingSenderId: "697637701482",
  appId: "1:697637701482:web:b944ed6d525689d625c713",
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export {
  collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot,
  query, where, updateDoc, deleteField,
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
