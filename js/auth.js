import { auth, db } from "./firebase.js";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  doc, setDoc, getDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// ── STATE ─────────────────────────────────────────
let currentRole = 'student';

// ── ROLE ──────────────────────────────────────────
window.setRole = function(role) {
  currentRole = role;

  document.getElementById('roleStudent').classList.remove('active');
  document.getElementById('roleAdmin').classList.remove('active');
  document.getElementById('role' + role.charAt(0).toUpperCase() + role.slice(1)).classList.add('active');

  const loginTitles = {
    student: ['Student Login', 'Welcome back! Enter your credentials'],
    admin:   ['Admin Login',   'Government portal — authorized access only']
  };
  document.getElementById('loginTitle').textContent    = loginTitles[role][0];
  document.getElementById('loginSubtitle').textContent = loginTitles[role][1];

  const regTitles = { student: 'Register as Student', admin: 'Register as Admin' };
  document.getElementById('registerTitle').textContent = regTitles[role];

  document.getElementById('studentFields').style.display = role === 'student' ? '' : 'none';
  document.getElementById('adminFields').style.display   = role === 'admin'   ? '' : 'none';
  document.getElementById('tabRegister').style.display   = role === 'student' ? '' : 'none';

  if (role === 'admin') {
    switchTab('login');
  }

  clearAlert();
}

// ── TABS ──────────────────────────────────────────
window.switchTab = function(tab) {
  document.getElementById('viewLogin').classList.toggle('active', tab === 'login');
  document.getElementById('viewRegister').classList.toggle('active', tab === 'register');
  document.getElementById('tabLogin').classList.toggle('active', tab === 'login');
  document.getElementById('tabRegister').classList.toggle('active', tab === 'register');
  clearAlert();
}

// ── PASSWORD TOGGLE ───────────────────────────────
window.togglePw = function(id, btn) {
  const inp = document.getElementById(id);
  inp.type = inp.type === 'password' ? 'text' : 'password';
  btn.textContent = inp.type === 'password' ? '👁️' : '🙈';
}

// ── PASSWORD STRENGTH ─────────────────────────────
window.checkStrength = function() {
  const pw = document.getElementById('regPassword').value;
  const bars = ['ps1','ps2','ps3','ps4'].map(id => document.getElementById(id));
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const colors = ['#EF4444','#F59E0B','#3B82F6','#10B981'];
  bars.forEach((b, i) => {
    b.style.background = i < score ? colors[score - 1] : 'var(--border)';
  });
}

// ── VALIDATION HELPERS ────────────────────────────
window.clearErr = function(id) {
  const inp = document.getElementById(id);
  if (inp) inp.classList.remove('error');
  const key = 'err' + id.charAt(0).toUpperCase() + id.slice(1);
  const err = document.getElementById(key);
  if (err) err.classList.remove('show');
}

function showErr(id, msg) {
  const inp = document.getElementById(id);
  if (inp) inp.classList.add('error');
  const key = 'err' + id.charAt(0).toUpperCase() + id.slice(1);
  const err = document.getElementById(key);
  if (err && msg) err.textContent = msg;
  if (err) err.classList.add('show');
  return false;
}

function showAlert(msg, type = 'error') {
  const box = document.getElementById('alertBox');
  document.getElementById('alertMsg').textContent = msg;
  document.getElementById('alertIcon').textContent = type === 'error' ? '⚠️' : '✅';
  box.className = 'alert-box show ' + type;
}

function clearAlert() {
  document.getElementById('alertBox').classList.remove('show','error','success');
}

function setLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  const labels = { loginBtn: 'Login to ScholarTrack', registerBtn: 'Create Account' };
  btn.classList.toggle('loading', loading);
  btn.innerHTML = loading
    ? '<span class="spinner"></span> Please wait...'
    : labels[btnId];
}

// ── FIREBASE ERROR MESSAGES ───────────────────────
const FB_ERRORS = {
  'auth/user-not-found':         'No account found with this email.',
  'auth/wrong-password':         'Incorrect password. Please try again.',
  'auth/invalid-credential':     'Invalid email or password.',
  'auth/too-many-requests':      'Too many attempts. Try again later.',
  'auth/email-already-in-use':   'This email is already registered. Please login.',
  'auth/weak-password':          'Password too weak. Use at least 8 characters.',
  'auth/network-request-failed': 'Network error. Check your connection.',
};

// ── LOGIN ─────────────────────────────────────────
window.handleLogin = async function() {
  clearAlert();
  const email    = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  let valid = true;

  if (!email || !/\S+@\S+\.\S+/.test(email)) valid = showErr('loginEmail');
  if (!password) valid = showErr('loginPassword');
  if (!valid) return;

  setLoading('loginBtn', true);
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);

    // Firestore se role fetch karo — reliable
    const userSnap = await getDoc(doc(db, 'users', cred.user.uid));
    const role = userSnap.exists() ? userSnap.data().role : 'student';

    if (role !== currentRole) {
      await signOut(auth);
      const actual = role === 'admin' ? 'admin' : 'student';
      showAlert(`This is a ${actual} account. Please select the correct login role.`);
      return;
    }

    showAlert('Login successful! Redirecting...', 'success');

    setTimeout(() => {
      if (role === 'admin') {
        window.location.href = 'admin-dashboard.html';
      } else {
        window.location.href = 'student-dashboard.html';
      }
    }, 1200);

  } catch (err) {
    showAlert(FB_ERRORS[err.code] || err.message);
  } finally {
    setLoading('loginBtn', false);
  }
}

// ── REGISTER ─────────────────────────────────────
window.handleRegister = async function() {
  clearAlert();

  if (currentRole !== 'student') {
    showAlert('Admin accounts must be created by the project owner in Firebase.');
    switchTab('login');
    return;
  }

  const firstName = document.getElementById('regFirstName').value.trim();
  const lastName  = document.getElementById('regLastName').value.trim();
  const email     = document.getElementById('regEmail').value.trim();
  const password  = document.getElementById('regPassword').value;
  const confirm   = document.getElementById('regConfirm').value;
  let valid = true;

  if (!firstName) valid = showErr('regFirstName');
  if (!lastName)  valid = showErr('regLastName');
  if (!email || !/\S+@\S+\.\S+/.test(email)) valid = showErr('regEmail', 'Enter a valid email');
  if (password.length < 8) valid = showErr('regPassword');
  if (password !== confirm) valid = showErr('regConfirm');
  if (currentRole === 'student' && !document.getElementById('regPRN').value.trim()) {
    valid = showErr('regPRN');
  }
  if (!valid) return;

  setLoading('registerBtn', true);
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);

    const userData = {
      uid: cred.user.uid,
      firstName, lastName, email,
      role: currentRole,
      createdAt: serverTimestamp(),
    };

    if (currentRole === 'student') {
      userData.prn            = document.getElementById('regPRN').value.trim();
      userData.college        = document.getElementById('regCollege').value;
      userData.documentStatus = 'not_submitted';
      userData.slotBooked     = false;
    } else {
      userData.employeeId = document.getElementById('regEmpId').value.trim();
      userData.department = document.getElementById('regDept').value.trim();
      userData.status     = 'pending_approval';
    }

    await setDoc(doc(db, 'users', cred.user.uid), userData);

    showAlert('Account created! Please login now.', 'success');
    setTimeout(() => switchTab('login'), 1800);
  } catch (err) {
    showAlert(FB_ERRORS[err.code] || err.message);
  } finally {
    setLoading('registerBtn', false);
  }
}
