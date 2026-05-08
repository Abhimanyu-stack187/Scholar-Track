import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  doc, getDoc, setDoc, updateDoc, serverTimestamp,
  collection, query, where, getDocs
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const MAX_PER_SLOT = 5;

const TIME_SLOTS = [
  '9:00 AM - 10:00 AM',
  '10:00 AM - 11:00 AM',
  '11:00 AM - 12:00 PM',
  '1:00 PM - 2:00 PM',
  '2:00 PM - 3:00 PM',
  '3:00 PM - 4:00 PM',
  '4:00 PM - 5:00 PM',
];

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

let currentUser = null;
let selectedDate = null;
let selectedTime = null;
let slotCounts   = {};
let availableDates = [];

// ── AUTH CHECK ────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;

  const userSnap = await getDoc(doc(db, 'users', user.uid));
  if (!userSnap.exists()) { window.location.href = 'index.html'; return; }

  const data = userSnap.data();
  document.getElementById('userName').textContent = (data.firstName || '') + ' ' + (data.lastName || '');
  document.getElementById('userAvatar').textContent = (data.firstName || 'S').charAt(0).toUpperCase();

  const docsSnap = await getDoc(doc(db, 'documents', user.uid));
  const docsStatus = docsSnap.exists() ? docsSnap.data().overallStatus : '';
  const isApproved = data.documentStatus === 'approved' || docsStatus === 'approved';

  if (!isApproved) {
    window.location.href = 'student-dashboard.html';
    return;
  }

  if (data.documentStatus !== 'approved' && docsStatus === 'approved') {
    await updateDoc(doc(db, 'users', user.uid), {
      documentStatus: 'approved'
    });
  }

  if (data.slotBooked && data.slotDate && data.slotTime) {
    showBookedCard(data.slotDate, data.slotTime);
    return;
  }

  generateCalendar();
});

// ── GENERATE CALENDAR ─────────────────────────────
function generateCalendar() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dates = [];
  let d = new Date(today);
  d.setDate(d.getDate() + 1);

  while (dates.length < 18) {
    const day = d.getDay();
    if (day !== 0) {
      dates.push(new Date(d));
    }
    d.setDate(d.getDate() + 1);
  }

  availableDates = dates;

  const grid = document.getElementById('dateGrid');
  grid.innerHTML = '';

  dates.forEach(date => {
    const dateStr = date.toISOString().split('T')[0];
    const day     = date.getDay();
    const isSat   = day === 6;

    const cell = document.createElement('div');
    cell.className = 'cal-cell' + (isSat ? ' sat' : '');
    cell.innerHTML = `
      <span class="date-day">${DAYS[day].slice(0, 3)}</span>
      <strong>${date.getDate()}</strong>
      <span class="date-month">${MONTHS_SHORT[date.getMonth()]}</span>
    `;
    cell.onclick = () => selectDate(dateStr, date, cell);
    grid.appendChild(cell);
  });
}

// ── SELECT DATE ───────────────────────────────────
window.selectDate = async function(dateStr, dateObj, el) {
  document.querySelectorAll('.cal-cell').forEach(c => c.classList.remove('active'));
  el.classList.add('active');

  selectedDate = dateStr;
  selectedTime = null;

  const label = `${DAYS[dateObj.getDay()]}, ${dateObj.getDate()} ${MONTHS_SHORT[dateObj.getMonth()]} ${dateObj.getFullYear()}`;
  document.getElementById('selectedDateLabel').textContent = label;
  document.getElementById('timeSection').style.display = 'block';
  document.getElementById('confirmSection').style.display = 'none';

  await loadSlotCounts(dateStr);
  renderTimeSlots();
}

// ── LOAD SLOT COUNTS ──────────────────────────────
async function loadSlotCounts(dateStr) {
  slotCounts = {};
  try {
    const q    = query(collection(db, 'slots'), where('date', '==', dateStr));
    const snap = await getDocs(q);
    snap.forEach(d => {
      const data = d.data();
      if (data.cancelled) return;
      const key = data.time;
      slotCounts[key] = (slotCounts[key] || 0) + 1;
    });
  } catch (err) {
    console.error('Slot count error:', err);
  }
}

// ── RENDER TIME SLOTS ─────────────────────────────
function renderTimeSlots() {
  const list = document.getElementById('timeGrid');
  list.innerHTML = TIME_SLOTS.map(time => {
    const count  = slotCounts[time] || 0;
    const isFull = count >= MAX_PER_SLOT;
    const left   = MAX_PER_SLOT - count;

    return `
      <div class="time-item ${isFull ? 'full' : 'available'}" ${isFull ? '' : `onclick="selectTime('${time}', this)"`}>
        <div class="time-item-left">
          <span class="time-dot ${isFull ? 'full' : 'open'}"></span>
          <span class="time-name">${time}</span>
        </div>
        <div class="time-item-right">
          ${isFull
            ? `<span class="time-tag full">Full</span>`
            : `<span class="time-tag open">${left} left</span>`
          }
        </div>
      </div>`;
  }).join('');
}

// ── SELECT TIME ───────────────────────────────────
window.selectTime = function(time, el) {
  document.querySelectorAll('.time-item').forEach(t => t.classList.remove('selected'));
  el.classList.add('selected');
  selectedTime = time;

  const d = new Date(selectedDate + 'T00:00:00');
  const dateLabel = `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;

  document.getElementById('confirmDate').textContent = dateLabel;
  document.getElementById('confirmTime').textContent = time;
  document.getElementById('confirmSection').style.display = 'block';
}

// ── CONFIRM BOOKING ───────────────────────────────
window.confirmBooking = async function() {
  if (!selectedDate || !selectedTime) return;

  const btn = document.getElementById('confirmBtn');
  btn.disabled = true;
  btn.textContent = 'Booking...';

  try {
    await loadSlotCounts(selectedDate);
    const count = slotCounts[selectedTime] || 0;
    if (count >= MAX_PER_SLOT) {
      showAlert('This slot is now full! Please select another.', 'error');
      btn.disabled = false;
      btn.textContent = 'Confirm Booking';
      renderTimeSlots();
      return;
    }

    const slotId = getSlotId(currentUser.uid, selectedDate, selectedTime);
    await setDoc(doc(db, 'slots', slotId), {
      uid: currentUser.uid,
      date: selectedDate,
      time: selectedTime,
      cancelled: false,
      bookedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'users', currentUser.uid), {
      slotBooked: true,
      slotDate: selectedDate,
      slotTime: selectedTime,
    });

    showBookedCard(selectedDate, selectedTime);
    showAlert('Slot booked successfully!', 'success');

  } catch (err) {
    showAlert('Booking failed: ' + err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Confirm Booking';
  }
}

// ── SHOW BOOKED CARD ──────────────────────────────
function showBookedCard(dateStr, time) {
  document.getElementById('bookingSection').style.display = 'none';
  document.getElementById('bookedCard').style.display = 'block';

  const d = new Date(dateStr + 'T00:00:00');
  const dateLabel = `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

  document.getElementById('bookedDetails').innerHTML = `
    <div class="booked-row"><span>📅 Date</span><strong>${dateLabel}</strong></div>
    <div class="booked-row"><span>🕐 Time</span><strong>${time}</strong></div>
    <div class="booked-row"><span>📍 Location</span><strong>Scholarship Office, Ground Floor</strong></div>
    <div class="booked-row"><span>📋 Note</span><strong>Bring original documents</strong></div>
  `;
}

// ── CANCEL SLOT ───────────────────────────────────
window.cancelSlot = async function() {
  if (!confirm('Are you sure you want to cancel your slot?')) return;

  try {
    const userSnap = await getDoc(doc(db, 'users', currentUser.uid));
    const data = userSnap.data();
    const slotDate = data.slotDate;
    const slotTime = data.slotTime;

    // Delete slot from slots collection
    const slotId = getSlotId(currentUser.uid, slotDate, slotTime);
    await setDoc(doc(db, 'slots', slotId), { cancelled: true }, { merge: true });

    await updateDoc(doc(db, 'users', currentUser.uid), {
      slotBooked: false,
      slotDate: '',
      slotTime: '',
    });

    document.getElementById('bookedCard').style.display = 'none';
    document.getElementById('bookingSection').style.display = 'block';
    selectedDate = null;
    selectedTime = null;
    generateCalendar();
    showAlert('Slot cancelled successfully.', 'success');

  } catch (err) {
    showAlert('Cancel failed: ' + err.message, 'error');
  }
}

// ── LOGOUT ────────────────────────────────────────
window.handleLogout = async function() {
  await signOut(auth);
  window.location.href = 'index.html';
}

// ── ALERT ─────────────────────────────────────────
function showAlert(msg, type) {
  const el = document.getElementById('dashAlert');
  el.textContent = msg;
  el.className = 'dash-alert ' + type;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 4000);
}

function getSlotId(uid, date, time) {
  return `${uid}_${date}_${time.replace(/[^a-z0-9]/gi, '')}`;
}
