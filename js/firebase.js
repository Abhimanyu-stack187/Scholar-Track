import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBJTh-di_zLh9HX2AA4S4qBmZe6YG1qbFw",
  authDomain: "schloar-31c8f.firebaseapp.com",
  projectId: "schloar-31c8f",
  storageBucket: "schloar-31c8f.firebasestorage.app",
  messagingSenderId: "484260596154",
  appId: "1:484260596154:web:879980d931a15d08757583",
  measurementId: "G-5T8DM39LL4"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export { app };