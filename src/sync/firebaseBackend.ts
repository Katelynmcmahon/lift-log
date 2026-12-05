/* Firebase adapter for the sync engine. The config values are public identifiers, not secrets:
   access is protected by sign-in plus the Firestore security rules (firestore.rules). */
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail
} from 'firebase/auth';
import { initializeFirestore, collection, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import type { Backend } from './sync';

const firebaseConfig = {
  apiKey: 'AIzaSyCjPNba4jCz0B9OMZjGCAq54rAWuTxTnvQ',
  authDomain: 'gym-data-7bd1b.firebaseapp.com',
  projectId: 'gym-data-7bd1b',
  storageBucket: 'gym-data-7bd1b.firebasestorage.app',
  messagingSenderId: '970361889761',
  appId: '1:970361889761:web:720bf31db32e0f8eb2a8a0'
};

export function createFirebaseBackend(): Backend {
  const app = initializeApp(firebaseConfig);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  const fs = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  return {
    onAuth: cb => { onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null)); },
    signIn: async (e, p) => { await signInWithEmailAndPassword(auth, e, p); },
    signUp: async (e, p) => { await createUserWithEmailAndPassword(auth, e, p); },
    signOut: () => signOut(auth),
    resetPassword: e => sendPasswordResetEmail(auth, e),
    listen: (uid, coll, onChanges, onError) => onSnapshot(collection(fs, 'users', uid, coll),
      snap => onChanges(snap.docChanges().map(ch => ({
        type: ch.type, id: ch.doc.id, data: ch.type === 'removed' ? undefined : ch.doc.data(), pendingWrites: ch.doc.metadata.hasPendingWrites
      }))), onError),
    listenGarmin: (uid, onChanges, onError) => onSnapshot(collection(fs, 'users', uid, 'garmin'),
      snap => onChanges(snap.docChanges().map(ch => ({ id: ch.doc.id, data: ch.type === 'removed' ? undefined : ch.doc.data() }))), onError),
    listenGarminActivities: (uid, onChanges, onError) => onSnapshot(collection(fs, 'users', uid, 'garmin_activities'),
      snap => onChanges(snap.docChanges().map(ch => ({ id: ch.doc.id, data: ch.type === 'removed' ? undefined : ch.doc.data() }))), onError),
    write: (uid, coll, id, data) => setDoc(doc(fs, 'users', uid, coll, id), data),
    remove: (uid, coll, id) => deleteDoc(doc(fs, 'users', uid, coll, id))
  };
}
