import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, setDoc, getDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const CLOUD_NAME = "deo8fnbug";
const UPLOAD_PRESET = "ml_default";

const DOC_KEYS = ['aadhaar', 'income', 'caste', 'marksheet', 'bank', 'photo'];
const uploadedFiles = {};
let currentUser = null;

// ── AUTH CHECK ────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;

  const userDoc = await getDoc(doc(db, 'users', user.uid));
  let profile = {};
  if (userDoc.exists()) {
    profile = userDoc.data();
    if (profile.role !== 'student') {
      window.location.href = profile.role === 'admin' ? 'admin-dashboard.html' : 'index.html';
      return;
    }
    document.getElementById('userName').textContent = profile.firstName + ' ' + profile.lastName;
    document.getElementById('userAvatar').textContent = profile.firstName.charAt(0).toUpperCase();
  }

  loadExistingDocs(user.uid, profile);
});

// ── LOAD EXISTING ─────────────────────────────────
async function loadExistingDocs(uid, profile = {}) {
  try {
    const snap = await getDoc(doc(db, 'documents', uid));
    if (!snap.exists()) return;
    const data = snap.data();

    const status = data.overallStatus || 'not_submitted';
    const statusEl = document.getElementById('overallStatus');

    if (profile.slotBooked && profile.slotDate && profile.slotTime) {
      statusEl.innerHTML = '<span class="status-dot approved"></span><span>Slot Booked</span>';
      statusEl.style.borderColor = 'rgba(16,185,129,0.4)';
      hideUploadFlow();
      showBookedState(profile);
    } else if (status === 'approved') {
      statusEl.innerHTML = '<span class="status-dot approved"></span><span>Documents Approved ✅</span>';
      statusEl.style.borderColor = 'rgba(16,185,129,0.4)';
      hideUploadFlow();
      showSlotBookingBtn();
    } else if (status === 'rejected') {
      const reason = data.rejectionReason || 'No reason provided';
      statusEl.innerHTML = '<span class="status-dot rejected"></span><span>Documents Rejected ❌</span>';
      statusEl.style.borderColor = 'rgba(239,68,68,0.4)';
      showRejectionBanner(reason);
    } else if (status === 'pending') {
      statusEl.innerHTML = '<span class="status-dot pending"></span><span>Submitted — Under Review</span>';
      hideUploadFlow();
      showPendingState(data);
    }

    DOC_KEYS.forEach(key => {
      if (data[key] && data[key].url) {
        uploadedFiles[key] = data[key].url;
        setUploaded(key, data[key].fileName || 'Uploaded');
      }
    });
    updateCount();
  } catch (err) {
    console.error('Load error:', err);
  }
}

// ── SLOT BOOKING BUTTON ───────────────────────────
function showSlotBookingBtn() {
  document.getElementById('dashboardTitle').textContent = 'Documents Approved';
  document.getElementById('dashboardSubtitle').textContent = 'Your documents are approved. Book your visit slot to complete the process.';
  const navSlotLink = document.getElementById('navSlotLink');
  if (navSlotLink) navSlotLink.style.display = 'inline-flex';

  document.getElementById('studentState').innerHTML = `
    <div class="student-state-card approved-state">
      <div class="state-visual">✅</div>
      <div class="state-content">
        <span class="state-label">Approved</span>
        <h2>You are eligible for slot booking</h2>
        <p>Select a convenient date and time for college visit verification. Admin will see your confirmed booking automatically.</p>
        <div class="state-grid">
          <div><strong>Approved</strong><span>Documents</span></div>
          <div><strong>Open</strong><span>Slot Booking</span></div>
          <div><strong>Next</strong><span>College Visit</span></div>
        </div>
        <button class="submit-btn state-action" type="button" onclick="openSlotBooking()">Book Your Slot</button>
      </div>
    </div>`;
}

function hideUploadFlow() {
  const docsGrid = document.querySelector('.docs-grid');
  const submitSection = document.querySelector('.submit-section');
  if (docsGrid) docsGrid.style.display = 'none';
  if (submitSection) submitSection.style.display = 'none';
}

function showPendingState(data) {
  document.getElementById('dashboardTitle').textContent = 'Verification In Progress';
  document.getElementById('dashboardSubtitle').textContent = 'Your documents are submitted. The admin team will review them soon.';
  document.getElementById('studentState').innerHTML = `
    <div class="student-state-card pending-state">
      <div class="state-visual">⏳</div>
      <div class="state-content">
        <span class="state-label">Submitted successfully</span>
        <h2>Documents are under review</h2>
        <p>You do not need to upload again. Once approved, the slot booking option will unlock automatically.</p>
        <div class="state-grid">
          <div><strong>6/6</strong><span>Documents</span></div>
          <div><strong>Pending</strong><span>Admin Review</span></div>
          <div><strong>${formatDate(data.submittedAt)}</strong><span>Submitted On</span></div>
        </div>
      </div>
    </div>`;
}

function showBookedState(profile) {
  document.getElementById('dashboardTitle').textContent = 'Slot Confirmed';
  document.getElementById('dashboardSubtitle').textContent = 'Your visit booking is complete. Keep your original documents ready.';
  const navSlotLink = document.getElementById('navSlotLink');
  if (navSlotLink) navSlotLink.style.display = 'inline-flex';
  document.getElementById('studentState').innerHTML = `
    <div class="student-state-card booked-state">
      <div class="state-visual">🎉</div>
      <div class="state-content">
        <span class="state-label">Booking confirmed</span>
        <h2>Your college visit slot is booked</h2>
        <p>This booking is visible to the admin team. Bring all original documents to the scholarship office.</p>
        <div class="state-grid">
          <div><strong>${formatDateText(profile.slotDate)}</strong><span>Date</span></div>
          <div><strong>${escapeHTML(profile.slotTime)}</strong><span>Time</span></div>
          <div><strong>Ground Floor</strong><span>Office</span></div>
        </div>
        <button class="submit-btn state-action" type="button" onclick="openSlotBooking()">View / Cancel Slot</button>
      </div>
    </div>`;
}

window.openSlotBooking = function() {
  window.location.assign('slot-booking.html');
}

// ── REJECTION BANNER ──────────────────────────────
function showRejectionBanner(reason) {
  const alert = document.getElementById('dashAlert');
  const safeReason = escapeHTML(reason);
  alert.innerHTML = `
    <strong>❌ Documents Rejected</strong><br>
    <span style="font-size:13px">Reason: ${safeReason}</span><br>
    <span style="font-size:12px; color:var(--text-muted)">Please re-upload correct documents and resubmit.</span>
  `;
  alert.className = 'dash-alert error';
  alert.style.display = 'block';
  alert.style.lineHeight = '1.8';
}

// ── TRIGGER FILE INPUT ────────────────────────────
window.triggerUpload = function(key) {
  document.getElementById('file-' + key).click();
}

// ── HANDLE FILE SELECT ────────────────────────────
window.handleFile = function(key, input) {
  const file = input.files[0];
  if (!file) return;

  const maxMB = key === 'photo' ? 2 : 5;
  if (file.size > maxMB * 1024 * 1024) {
    showDashAlert(`File too large! Max ${maxMB}MB allowed.`, 'error');
    return;
  }

  uploadFile(key, file);
}

// ── UPLOAD TO CLOUDINARY ──────────────────────────
async function uploadFile(key, file) {
  if (!currentUser) {
    showDashAlert('Not logged in!', 'error');
    return;
  }

  document.getElementById('progress-' + key).style.display = 'block';
  document.getElementById('uploadArea-' + key).style.pointerEvents = 'none';
  document.getElementById('fill-' + key).style.width = '0%';
  document.getElementById('progressText-' + key).textContent = 'Uploading...';

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', UPLOAD_PRESET);
  formData.append('folder', `scholartrack/${currentUser.uid}`);

  try {
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
      { method: 'POST', body: formData }
    );

    document.getElementById('fill-' + key).style.width = '100%';
    document.getElementById('progressText-' + key).textContent = 'Uploading... 100%';

    if (!response.ok) throw new Error('Upload failed: ' + response.status);

    const res = await response.json();
    const url = res.secure_url;
    uploadedFiles[key] = url;

    await setDoc(doc(db, 'documents', currentUser.uid), {
      [key]: {
        url,
        fileName: file.name,
        fileType: file.type,
        uploadedAt: serverTimestamp(),
        status: 'pending'
      },
      updatedAt: serverTimestamp(),
      uid: currentUser.uid
    }, { merge: true });

    document.getElementById('progress-' + key).style.display = 'none';
    document.getElementById('uploadArea-' + key).style.pointerEvents = '';
    setUploaded(key, file.name);
    updateCount();
    showDashAlert(key.charAt(0).toUpperCase() + key.slice(1) + ' uploaded successfully!', 'success');

  } catch (err) {
    console.error('Upload error:', err);
    showDashAlert('Upload failed: ' + err.message, 'error');
    document.getElementById('progress-' + key).style.display = 'none';
    document.getElementById('uploadArea-' + key).style.pointerEvents = '';
  }
}

// ── SET UPLOADED STATE ────────────────────────────
function setUploaded(key, fileName) {
  document.getElementById('placeholder-' + key).style.display = 'none';
  document.getElementById('preview-' + key).style.display = 'flex';
  document.getElementById('previewName-' + key).textContent = fileName.length > 28 ? fileName.substring(0, 28) + '...' : fileName;
  document.getElementById('badge-' + key).textContent = '✓ Uploaded';
  document.getElementById('badge-' + key).className = 'doc-badge uploaded';
  document.getElementById('card-' + key).classList.add('is-uploaded');
}

// ── REMOVE FILE ───────────────────────────────────
window.removeFile = function(key, event) {
  event.stopPropagation();
  delete uploadedFiles[key];
  document.getElementById('file-' + key).value = '';
  document.getElementById('placeholder-' + key).style.display = 'flex';
  document.getElementById('preview-' + key).style.display = 'none';
  document.getElementById('badge-' + key).textContent = 'Required';
  document.getElementById('badge-' + key).className = 'doc-badge';
  document.getElementById('card-' + key).classList.remove('is-uploaded');
  updateCount();
}

// ── UPDATE COUNT ──────────────────────────────────
function updateCount() {
  const count = Object.keys(uploadedFiles).length;
  document.getElementById('uploadCount').textContent = count;
  const btn = document.getElementById('submitBtn');
  if (btn) btn.disabled = count < 6;
}

// ── SUBMIT ────────────────────────────────────────
window.handleSubmit = async function() {
  const btn = document.getElementById('submitBtn');
  btn.disabled = true;
  btn.textContent = 'Submitting...';

  try {
    await setDoc(doc(db, 'documents', currentUser.uid), {
      submittedAt: serverTimestamp(),
      overallStatus: 'pending',
      uid: currentUser.uid
    }, { merge: true });

    await setDoc(doc(db, 'users', currentUser.uid), {
      documentStatus: 'pending'
    }, { merge: true });

    document.getElementById('overallStatus').innerHTML = '<span class="status-dot pending"></span><span>Submitted — Under Review</span>';
    showDashAlert('Documents submitted! Admin will verify shortly.', 'success');
    btn.textContent = '✓ Submitted';
  } catch (err) {
    showDashAlert('Submit failed: ' + err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Submit for Verification';
  }
}

// ── LOGOUT ────────────────────────────────────────
window.handleLogout = async function() {
  await signOut(auth);
  window.location.href = 'index.html';
}

// ── ALERT ─────────────────────────────────────────
function showDashAlert(msg, type) {
  const el = document.getElementById('dashAlert');
  el.textContent = msg;
  el.className = 'dash-alert ' + type;
  el.style.display = 'block';
  if (type === 'success') {
    setTimeout(() => { el.style.display = 'none'; }, 4000);
  }
}

function formatDate(timestamp) {
  if (!timestamp?.seconds) return 'Today';
  return new Date(timestamp.seconds * 1000).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function formatDateText(dateStr) {
  if (!dateStr) return 'Booked';
  const date = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(date.getTime())) return escapeHTML(dateStr);
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
