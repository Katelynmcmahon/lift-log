export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail
} from 'firebase/auth';
export { initializeFirestore, collection, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
