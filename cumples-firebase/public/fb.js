// Único punto de contacto con el SDK de Firebase (versión fijada; se carga desde el CDN oficial de Google).
// Para actualizar el SDK, cambia el número de versión en estas 3 líneas.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.8.1/firebase-app.js';
import {
  initializeAuth, browserSessionPersistence, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged, updateProfile, reauthenticateWithCredential, EmailAuthProvider, deleteUser,
  sendPasswordResetEmail, updatePassword
} from 'https://www.gstatic.com/firebasejs/11.8.1/firebase-auth.js';
import {
  getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, where, writeBatch, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.8.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

// Con "firebase emulators:start" la web se sirve en localhost:5000 y todo va a los emuladores locales (sin tocar la nube).
export const emuladores = ['localhost', '127.0.0.1'].includes(location.hostname) && location.port === '5000';

const app = initializeApp(emuladores ? { ...firebaseConfig, apiKey: 'demo-key', projectId: 'demo-cumples' } : firebaseConfig);
// La sesión dura lo que la pestaña: una visita nueva vuelve a pedir usuario y contraseña.
export const auth = initializeAuth(app, { persistence: browserSessionPersistence });
auth.languageCode = 'es'; // los correos de Firebase (recuperar contraseña) salen en español
export const db = getFirestore(app);
if (emuladores) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, updateProfile,
  reauthenticateWithCredential, EmailAuthProvider, deleteUser, sendPasswordResetEmail, updatePassword,
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, where, writeBatch, serverTimestamp
};
