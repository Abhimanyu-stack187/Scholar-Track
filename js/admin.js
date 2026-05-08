import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  collection, getDocs, doc, getDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let allStudents = [];
let allSlots = [];
let currentStudentUid = null;
let docDecisions = {}; // { aadhaar: 'approved', income: 'rejected', ... }

const DOC_LABELS = {
  aadhaar:   { label: 'Aadhaar Card',       icon: '🪪' },
  income:    { label: 'Income Certificate', icon: '📋' },
  caste:     { label: 'Caste Certificate',  icon: '📜' },
  marksheet: { label: 'Latest Marksheet',   icon: '📊' },
  bank:      { label: 'Bank Passbook',      icon: '🏦' },
  photo:     { label: 'Passport Photo',     icon: '🖼️' },
};

// ── AUTH CHECK ────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }

  const userSnap = await getDoc(doc(db, 'users', user.uid));
  if (!userSnap.exists() || userSnap.data().role !== 'admin') {
    window.location.href = 'index.html';
    return;
  }

  const data = userSnap.data();
  document.getElementById('userName').textContent = (data.firstName || 'Admin') + ' ' + (data.lastName || '');
  document.getElementById('userAvatar').textContent = (data.firstName || 'A').charAt(0).toUpperCase();

  loadStudents();
});

// ── LOAD STUDENTS ─────────────────────────────────
async function loadStudents() {
  try {
    document.getElementById('studentsList').innerHTML = `
      <div class="loading-state">
        <span class="loading-spinner"></span>
        <p>Loading students...</p>
      </div>`;

    const usersSnap = await getDocs(collection(db, 'users'));
    const students  = [];

    usersSnap.forEach(d => {
      if (d.data().role === 'student') students.push({ uid: d.id, ...d.data() });
    });

    const docsSnap = await getDocs(collection(db, 'documents'));
    const docsMap  = {};
    docsSnap.forEach(d => { docsMap[d.id] = d.data(); });

    allStudents = students.map(s => ({ ...s, documents: docsMap[s.uid] || null }));

    const slotsSnap = await getDocs(collection(db, 'slots'));
    allSlots = [];
    slotsSnap.forEach(d => {
      const slot = d.data();
      if (!slot.cancelled) allSlots.push({ id: d.id, ...slot });
    });

    updateStats();
    renderStudents(allStudents);
    renderSlots();
  } catch (err) {
    document.getElementById('studentsList').innerHTML = `
      <div class="empty-state"><span>❌</span><p>Error: ${err.message}</p></div>`;
  }
}

// ── STATS ─────────────────────────────────────────
function updateStats() {
  let pending = 0, approved = 0, rejected = 0;
  allStudents.forEach(s => {
    const st = s.documents?.overallStatus || 'not_submitted';
    if (st === 'pending')  pending++;
    if (st === 'approved') approved++;
    if (st === 'rejected') rejected++;
  });
  document.getElementById('statPending').textContent  = pending;
  document.getElementById('statApproved').textContent = approved;
  document.getElementById('statRejected').textContent = rejected;
}

// ── RENDER STUDENTS ───────────────────────────────
function renderStudents(students) {
  const container = document.getElementById('studentsList');
  if (students.length === 0) {
    container.innerHTML = `<div class="empty-state"><span>📭</span><p>No students found</p></div>`;
    return;
  }

  container.innerHTML = students.map(s => {
    const firstName   = escapeHTML(s.firstName || 'Unknown');
    const lastName    = escapeHTML(s.lastName  || '');
    const status      = s.documents?.overallStatus || 'not_submitted';
    const submittedAt = s.documents?.submittedAt
      ? new Date(s.documents.submittedAt.seconds * 1000).toLocaleDateString('en-IN')
      : '—';
    const docCount = s.documents
      ? Object.keys(DOC_LABELS).filter(k => s.documents[k]?.url).length : 0;
    const prn = escapeHTML(s.prn || '—');
    const college = escapeHTML(s.college || '—');
    const email = escapeHTML(s.email || '—');

    return `
      <div class="student-card" onclick="openModal('${s.uid}')">
        <div class="student-left">
          <div class="student-avatar">${firstName.charAt(0)}${lastName.charAt(0)}</div>
          <div class="student-info">
            <h3>${firstName} ${lastName}</h3>
            <p>${prn} • ${college}</p>
            <p class="student-email">${email}</p>
          </div>
        </div>
        <div class="student-right">
          <div class="doc-count-badge">${docCount}/6 docs</div>
          <div class="submitted-date">Submitted: ${submittedAt}</div>
          <div class="status-badge ${status}">${getStatusLabel(status)}</div>
          <div class="view-btn">View →</div>
        </div>
      </div>`;
  }).join('');
}

function getStatusLabel(status) {
  return { not_submitted: 'Not Submitted', pending: 'Pending Review', approved: 'Approved', rejected: 'Partially Rejected' }[status] || status;
}

// ── FILTER ────────────────────────────────────────
window.filterStudents = function(filter, btn) {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderStudents(filter === 'all' ? allStudents : allStudents.filter(s => {
    return (s.documents?.overallStatus || 'not_submitted') === filter;
  }));
}

// ── OPEN MODAL ────────────────────────────────────
window.loadStudents = loadStudents;

window.switchAdminView = function(view) {
  const showBookings = view === 'bookings';
  document.getElementById('verificationPanel').classList.toggle('active', !showBookings);
  document.getElementById('bookingsPanel').classList.toggle('active', showBookings);
  document.getElementById('viewVerificationBtn').classList.toggle('active', !showBookings);
  document.getElementById('viewBookingsBtn').classList.toggle('active', showBookings);
}

function renderSlots() {
  const container = document.getElementById('slotsList');
  if (!container) return;

  if (allSlots.length === 0) {
    container.innerHTML = `<div class="empty-state"><span>📅</span><p>No booked slots yet</p></div>`;
    return;
  }

  const sortedSlots = [...allSlots].sort((a, b) => {
    const dateCompare = String(a.date || '').localeCompare(String(b.date || ''));
    if (dateCompare !== 0) return dateCompare;
    return String(a.time || '').localeCompare(String(b.time || ''));
  });

  container.innerHTML = sortedSlots.map(slot => {
    const student = allStudents.find(s => s.uid === slot.uid) || {};
    const studentName = escapeHTML(`${student.firstName || 'Student'} ${student.lastName || ''}`.trim());
    const email = escapeHTML(student.email || 'No email');
    const prn = escapeHTML(student.prn || 'No PRN');
    const college = escapeHTML(student.college || 'No college');
    const date = escapeHTML(formatSlotDate(slot.date));
    const time = escapeHTML(slot.time || 'No time');

    return `
      <div class="slot-card">
        <div>
          <h3>${studentName}</h3>
          <p>${prn} • ${college}</p>
          <p class="student-email">${email}</p>
        </div>
        <div class="slot-card-right">
          <div class="status-badge approved">${date}</div>
          <div class="doc-count-badge">${time}</div>
        </div>
      </div>`;
  }).join('');
}

function formatSlotDate(dateStr) {
  if (!dateStr) return 'No date';
  const date = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    weekday: 'short',
  });
}

window.openModal = function(uid) {
  currentStudentUid = uid;
  docDecisions = {};

  const student = allStudents.find(s => s.uid === uid);
  if (!student) return;

  document.getElementById('modalStudentName').textContent = (student.firstName || '') + ' ' + (student.lastName || '');
  document.getElementById('modalStudentInfo').textContent = (student.prn || '—') + ' • ' + (student.college || '—');

  // Overall status
  const overallStatus = student.documents?.overallStatus;
  const statusEl = document.getElementById('modalOverallStatus');
  if (overallStatus === 'approved') {
    statusEl.innerHTML = `<div class="modal-status-badge approved">✅ All Documents Approved</div>`;
  } else if (overallStatus === 'rejected') {
    statusEl.innerHTML = `<div class="modal-status-badge rejected">❌ Some Documents Rejected</div>`;
  } else if (overallStatus === 'pending') {
    statusEl.innerHTML = `<div class="modal-status-badge pending">⏳ Pending Verification</div>`;
  } else {
    statusEl.innerHTML = '';
  }

  const docsContainer = document.getElementById('modalDocs');
  if (!student.documents) {
    docsContainer.innerHTML = '<p style="color:var(--text-muted); text-align:center; padding:20px">No documents submitted yet</p>';
    document.getElementById('modalActions').style.display = 'none';
    document.getElementById('modalOverlay').classList.add('show');
    document.body.style.overflow = 'hidden';
    return;
  }

  // Pre-fill decisions from existing data
  Object.keys(DOC_LABELS).forEach(key => {
    const docData = student.documents[key];
    if (docData) {
      docDecisions[key] = docData.status || 'pending';
    }
  });

  docsContainer.innerHTML = Object.entries(DOC_LABELS).map(([key, info]) => {
    const docData  = student.documents[key];
    const hasDoc   = docData?.url;
    const curStatus = docData?.status || 'pending';
    const rejReason = escapeHTML(docData?.rejectionReason || '');

    return `
      <div class="modal-doc-item" id="docitem-${key}">
        <div class="modal-doc-top">
          <div class="modal-doc-left">
            <span class="modal-doc-icon">${info.icon}</span>
            <span class="modal-doc-label">${info.label}</span>
          </div>
          <div class="modal-doc-right">
            ${hasDoc
              ? `<a href="${docData.url}" target="_blank" class="view-doc-btn">View 🔗</a>`
              : `<span class="no-doc-badge">Not Uploaded</span>`
            }
          </div>
        </div>

        ${hasDoc ? `
          <div class="doc-decision-row">
            <button class="doc-decision-btn approve ${curStatus === 'approved' ? 'active' : ''}"
              onclick="setDocDecision('${key}', 'approved', this)">
              ✅ Approve
            </button>
            <button class="doc-decision-btn reject ${curStatus === 'rejected' ? 'active' : ''}"
              onclick="setDocDecision('${key}', 'rejected', this)">
              ❌ Reject
            </button>
          </div>
          <div class="doc-rejection-reason" id="reason-${key}" style="display:${curStatus === 'rejected' ? 'block' : 'none'}">
            <input type="text" id="reasonInput-${key}" placeholder="Enter rejection reason..."
              value="${rejReason}"
              style="width:100%; padding:10px 12px; background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.3); border-radius:10px; color:var(--text); font-family:'DM Sans',sans-serif; font-size:13px; outline:none;">
          </div>
        ` : ''}
      </div>`;
  }).join('');

  document.getElementById('modalActions').style.display = 'flex';
  document.getElementById('modalOverlay').classList.add('show');
  document.body.style.overflow = 'hidden';
}

// ── SET DOC DECISION ──────────────────────────────
window.setDocDecision = function(key, decision, btn) {
  docDecisions[key] = decision;

  // Update buttons
  const row = btn.parentElement;
  row.querySelectorAll('.doc-decision-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');

  // Show/hide reason input
  const reasonEl = document.getElementById('reason-' + key);
  if (reasonEl) {
    reasonEl.style.display = decision === 'rejected' ? 'block' : 'none';
  }
}

// ── SAVE VERIFICATION ─────────────────────────────
window.saveVerification = async function() {
  if (!currentStudentUid) return;

  const btn = document.getElementById('saveVerificationBtn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const student = allStudents.find(s => s.uid === currentStudentUid);
    const updateData = { updatedAt: serverTimestamp(), uid: currentStudentUid };

    let allApproved  = true;
    let anyRejected  = false;
    let allDecided   = true;

    Object.keys(DOC_LABELS).forEach(key => {
      const docData = student.documents?.[key];
      if (!docData?.url) return;

      const decision = docDecisions[key] || 'pending';
      if (decision === 'pending') { allDecided = false; }
      if (decision === 'rejected') { anyRejected = true; allApproved = false; }

      const reasonInput = document.getElementById('reasonInput-' + key);
      const reason = decision === 'rejected' ? (reasonInput?.value?.trim() || '') : '';

      updateData[key] = {
        ...docData,
        status: decision,
        rejectionReason: reason,
      };
    });

    if (!allDecided) {
      showDashAlert('Please approve or reject all uploaded documents!', 'error');
      btn.disabled = false;
      btn.textContent = '💾 Save Verification';
      return;
    }

    // Set overall status
    if (anyRejected) {
      updateData.overallStatus = 'rejected';
    } else if (allApproved) {
      updateData.overallStatus = 'approved';
    }

    updateData.verifiedAt = serverTimestamp();

    await setDoc(doc(db, 'documents', currentStudentUid), updateData, { merge: true });

    await setDoc(doc(db, 'users', currentStudentUid), {
      documentStatus: updateData.overallStatus
    }, { merge: true });

    showDashAlert(anyRejected ? 'Some documents rejected!' : 'All documents approved! ✅', anyRejected ? 'error' : 'success');
    closeModal();
    loadStudents();

  } catch (err) {
    showDashAlert('Error: ' + err.message, 'error');
    btn.disabled = false;
    btn.textContent = '💾 Save Verification';
  }
}

window.closeModal = function() {
  document.getElementById('modalOverlay').classList.remove('show');
  document.body.style.overflow = '';
  currentStudentUid = null;
  docDecisions = {};
}

window.handleLogout = async function() {
  await signOut(auth);
  window.location.href = 'index.html';
}

function showDashAlert(msg, type) {
  const el = document.getElementById('dashAlert');
  el.textContent = msg;
  el.className = 'dash-alert ' + type;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 4000);
}

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
