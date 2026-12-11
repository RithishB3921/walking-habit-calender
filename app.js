/* ============================================================
   Walking Habit Calendar — App Logic
   ============================================================ */

'use strict';

// ── Constants ──────────────────────────────────────────────
const STORAGE_KEY   = 'walkingHabit_v1';
const DEFAULT_GOAL  = 30;
const MONTH_NAMES   = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December'
];
const DAY_ABBR      = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// ── State ───────────────────────────────────────────────────
let state = {
  entries: {},      // { "YYYY-MM-DD": minutes }
  goal:    DEFAULT_GOAL,
  year:    new Date().getFullYear(),
  month:   new Date().getMonth(),   // 0-based
};

// ── Persistence ─────────────────────────────────────────────
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      state.entries = saved.entries || {};
      state.goal    = Number(saved.goal) || DEFAULT_GOAL;
    }
  } catch (_) { /* corrupt data — start fresh */ }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    entries: state.entries,
    goal:    state.goal,
  }));
}

// ── Date helpers ────────────────────────────────────────────
function toKey(year, month, day) {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function todayKey() {
  const t = new Date();
  return toKey(t.getFullYear(), t.getMonth(), t.getDate());
}

function formatDateLong(year, month, day) {
  const d = new Date(year, month, day);
  return d.toLocaleDateString('en-US', { weekday:'long', year:'numeric', month:'long', day:'numeric' });
}

// Returns days in a month
function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

// Returns the weekday (0=Sun) of the first day of the month
function firstDayOfMonth(year, month) {
  return new Date(year, month, 1).getDay();
}

// ── Render: Calendar ────────────────────────────────────────
function renderCalendar() {
  const grid  = document.getElementById('calendarGrid');
  const label = document.getElementById('monthLabel');

  label.textContent = `${MONTH_NAMES[state.month]} ${state.year}`;

  // Remove existing day cells (keep the 7 header cells)
  const headers = Array.from(grid.querySelectorAll('.day-header'));
  grid.innerHTML = '';
  headers.forEach(h => grid.appendChild(h));

  const totalDays  = daysInMonth(state.year, state.month);
  const startDay   = firstDayOfMonth(state.year, state.month);
  const todayStr   = todayKey();

  // Leading empty cells
  for (let i = 0; i < startDay; i++) {
    const empty = document.createElement('div');
    empty.className = 'day-cell day-empty';
    empty.setAttribute('aria-hidden', 'true');
    grid.appendChild(empty);
  }

  // Day cells
  for (let d = 1; d <= totalDays; d++) {
    const key     = toKey(state.year, state.month, d);
    const mins    = state.entries[key];
    const hasEntry = mins !== undefined;
    const isToday = (key === todayStr);
    const metGoal = hasEntry && mins >= state.goal;

    const cell = document.createElement('div');
    cell.className = 'day-cell';
    if (isToday)   cell.classList.add('today');
    if (hasEntry)  cell.classList.add('logged');
    if (metGoal)   cell.classList.add('goal-met');

    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('tabindex', '0');
    cell.setAttribute('aria-label',
      `${formatDateLong(state.year, state.month, d)}${hasEntry ? `, ${mins} minutes logged` : ', no entry'}`
    );

    const numEl = document.createElement('span');
    numEl.className = 'day-number';
    numEl.textContent = d;
    cell.appendChild(numEl);

    if (hasEntry) {
      const minEl = document.createElement('span');
      minEl.className = 'day-minutes';
      minEl.textContent = `${mins} min`;
      cell.appendChild(minEl);

      const badge = document.createElement('span');
      badge.className = 'day-badge';
      badge.textContent = metGoal ? '✓ Goal' : 'Logged';
      cell.appendChild(badge);
    }

    cell.addEventListener('click', () => openLogModal(state.year, state.month, d));
    cell.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLogModal(state.year, state.month, d); }
    });

    grid.appendChild(cell);
  }
}

// ── Render: Stats ────────────────────────────────────────────
function renderStats() {
  const todayStr = todayKey();
  const todayMins = state.entries[todayStr] || 0;
  const goal      = state.goal;

  // Today's progress
  document.getElementById('todayMinutes').textContent = todayMins;
  document.getElementById('goalMinutes').textContent  = goal;

  const pct  = Math.min(100, Math.round((todayMins / goal) * 100));
  const fill = document.getElementById('progressBarFill');
  const wrap = document.getElementById('progressBarWrap');
  fill.style.width = `${pct}%`;
  fill.classList.toggle('complete', todayMins >= goal);
  wrap.setAttribute('aria-valuenow', pct);

  const statusEl = document.getElementById('goalStatus');
  if (todayMins === 0) {
    statusEl.textContent = 'No entry yet for today.';
  } else if (todayMins >= goal) {
    statusEl.textContent = `🎉 Goal reached! ${todayMins - goal > 0 ? `+${todayMins - goal} min extra` : 'Exactly on target'}`;
  } else {
    const left = goal - todayMins;
    statusEl.textContent = `${left} min to go — keep walking!`;
  }

  // Month stats
  const monthKeys = Object.keys(state.entries).filter(k => {
    const [y, m] = k.split('-').map(Number);
    return y === state.year && (m - 1) === state.month;
  });

  const total    = monthKeys.reduce((s, k) => s + state.entries[k], 0);
  const days     = monthKeys.length;
  const avg      = days > 0 ? Math.round(total / days) : 0;
  const goalDays = monthKeys.filter(k => state.entries[k] >= goal).length;

  document.getElementById('statTotal').textContent    = total;
  document.getElementById('statDays').textContent     = days;
  document.getElementById('statAvg').textContent      = avg;
  document.getElementById('statGoalDays').textContent = goalDays;

  renderChart();
}

// ── Render: Weekly Bar Chart ─────────────────────────────────
function renderChart() {
  const chartEl  = document.getElementById('barChart');
  const legendEl = document.getElementById('chartLegend');
  chartEl.innerHTML  = '';
  legendEl.innerHTML = '';

  // Build the 7-day window ending today (or last day of shown month)
  const today = new Date();
  const isCurrentMonth = (state.year === today.getFullYear() && state.month === today.getMonth());
  const refDate = isCurrentMonth
    ? new Date(today)
    : new Date(state.year, state.month + 1, 0); // last day of month

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(refDate);
    d.setDate(refDate.getDate() - i);
    const key = toKey(d.getFullYear(), d.getMonth(), d.getDate());
    days.push({
      key,
      label: DAY_ABBR[d.getDay()],
      mins:  state.entries[key] || 0,
      isToday: key === todayKey(),
    });
  }

  const maxMins = Math.max(...days.map(d => d.mins), state.goal, 1);

  days.forEach(({ key, label, mins, isToday }) => {
    const metGoal = mins >= state.goal;
    const heightPct = Math.round((mins / maxMins) * 100);

    const wrap = document.createElement('div');
    wrap.className = 'chart-bar-wrap';

    const bar = document.createElement('div');
    bar.className = 'chart-bar';
    if (metGoal)  bar.classList.add('goal-met-bar');
    if (isToday)  bar.classList.add('today-bar');
    bar.style.height = mins > 0 ? `${heightPct}%` : '3px';
    bar.style.opacity = mins > 0 ? '1' : '0.25';
    bar.setAttribute('title', `${label}: ${mins} min`);
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `${label}: ${mins} minutes`);

    const lbl = document.createElement('div');
    lbl.className = 'chart-bar-label';
    lbl.textContent = label;

    wrap.appendChild(bar);
    wrap.appendChild(lbl);
    chartEl.appendChild(wrap);
  });

  // Legend
  const legendItems = [
    { color: 'var(--accent)',  label: 'Logged' },
    { color: 'var(--success)', label: 'Goal met' },
  ];
  legendItems.forEach(({ color, label }) => {
    const item = document.createElement('div');
    item.className = 'legend-item';
    const dot = document.createElement('div');
    dot.className = 'legend-dot';
    dot.style.background = color;
    const txt = document.createElement('span');
    txt.textContent = label;
    item.appendChild(dot);
    item.appendChild(txt);
    legendEl.appendChild(item);
  });
}

// ── Full render ──────────────────────────────────────────────
function render() {
  renderCalendar();
  renderStats();
}

// ── Modal: Log entry ─────────────────────────────────────────
let _modalYear, _modalMonth, _modalDay;

function openLogModal(year, month, day) {
  _modalYear  = year;
  _modalMonth = month;
  _modalDay   = day;

  const key = toKey(year, month, day);
  const existing = state.entries[key];

  const overlay  = document.getElementById('modalOverlay');
  const title    = document.getElementById('modalTitle');
  const dateEl   = document.getElementById('modalDate');
  const input    = document.getElementById('minutesInput');
  const delBtn   = document.getElementById('btnDelete');
  const errorEl  = document.getElementById('fieldError');

  title.textContent   = existing !== undefined ? 'Edit Entry' : 'Log Walking';
  dateEl.textContent  = formatDateLong(year, month, day);
  input.value         = existing !== undefined ? existing : '';
  errorEl.textContent = '';
  input.classList.remove('error');
  delBtn.hidden = (existing === undefined);

  overlay.hidden = false;
  // Focus the input after the browser paints
  requestAnimationFrame(() => input.focus());
}

function closeLogModal() {
  document.getElementById('modalOverlay').hidden = true;
}

function saveLogEntry() {
  const input   = document.getElementById('minutesInput');
  const errorEl = document.getElementById('fieldError');
  const raw     = input.value.trim();
  const mins    = Number(raw);

  errorEl.textContent = '';
  input.classList.remove('error');

  if (raw === '') {
    errorEl.textContent = 'Please enter the number of minutes.';
    input.classList.add('error');
    input.focus();
    return;
  }
  if (!Number.isInteger(mins) || mins < 1) {
    errorEl.textContent = 'Please enter a whole number greater than 0.';
    input.classList.add('error');
    input.focus();
    return;
  }
  if (mins > 1440) {
    errorEl.textContent = 'Cannot exceed 1440 minutes (24 hours).';
    input.classList.add('error');
    input.focus();
    return;
  }

  const key = toKey(_modalYear, _modalMonth, _modalDay);
  state.entries[key] = mins;
  saveState();
  closeLogModal();
  render();
}

function deleteLogEntry() {
  const key = toKey(_modalYear, _modalMonth, _modalDay);
  delete state.entries[key];
  saveState();
  closeLogModal();
  render();
}

// ── Modal: Goal ──────────────────────────────────────────────
function openGoalModal() {
  const overlay = document.getElementById('goalModalOverlay');
  const input   = document.getElementById('goalInput');
  const errorEl = document.getElementById('goalError');

  input.value         = state.goal;
  errorEl.textContent = '';
  input.classList.remove('error');
  overlay.hidden = false;
  requestAnimationFrame(() => input.focus());
}

function closeGoalModal() {
  document.getElementById('goalModalOverlay').hidden = true;
}

function saveGoal() {
  const input   = document.getElementById('goalInput');
  const errorEl = document.getElementById('goalError');
  const raw     = input.value.trim();
  const mins    = Number(raw);

  errorEl.textContent = '';
  input.classList.remove('error');

  if (raw === '') {
    errorEl.textContent = 'Please enter a goal in minutes.';
    input.classList.add('error');
    input.focus();
    return;
  }
  if (!Number.isInteger(mins) || mins < 1) {
    errorEl.textContent = 'Please enter a whole number greater than 0.';
    input.classList.add('error');
    input.focus();
    return;
  }
  if (mins > 1440) {
    errorEl.textContent = 'Cannot exceed 1440 minutes (24 hours).';
    input.classList.add('error');
    input.focus();
    return;
  }

  state.goal = mins;
  saveState();
  closeGoalModal();
  render();
}

// ── Month navigation ─────────────────────────────────────────
function prevMonth() {
  if (state.month === 0) { state.month = 11; state.year--; }
  else { state.month--; }
  render();
}

function nextMonth() {
  if (state.month === 11) { state.month = 0; state.year++; }
  else { state.month++; }
  render();
}

// ── Print ────────────────────────────────────────────────────
function printSummary() {
  window.print();
}

// ── Wire up event listeners ───────────────────────────────────
function initEvents() {
  // Month navigation
  document.getElementById('btnPrevMonth').addEventListener('click', prevMonth);
  document.getElementById('btnNextMonth').addEventListener('click', nextMonth);

  // Log modal
  document.getElementById('btnSave').addEventListener('click', saveLogEntry);
  document.getElementById('btnDelete').addEventListener('click', deleteLogEntry);
  document.getElementById('btnCancel').addEventListener('click', closeLogModal);
  document.getElementById('modalClose').addEventListener('click', closeLogModal);

  // Save on Enter in the minutes input
  document.getElementById('minutesInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') saveLogEntry();
    if (e.key === 'Escape') closeLogModal();
  });

  // Goal modal
  document.getElementById('btnGoal').addEventListener('click', openGoalModal);
  document.getElementById('btnGoalSave').addEventListener('click', saveGoal);
  document.getElementById('btnGoalCancel').addEventListener('click', closeGoalModal);
  document.getElementById('goalModalClose').addEventListener('click', closeGoalModal);

  document.getElementById('goalInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') saveGoal();
    if (e.key === 'Escape') closeGoalModal();
  });

  // Print
  document.getElementById('btnPrint').addEventListener('click', printSummary);

  // Close modals on overlay click
  document.getElementById('modalOverlay').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeLogModal();
  });
  document.getElementById('goalModalOverlay').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeGoalModal();
  });

  // Global Escape key
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!document.getElementById('modalOverlay').hidden)     closeLogModal();
      if (!document.getElementById('goalModalOverlay').hidden) closeGoalModal();
    }
  });
}

// ── Bootstrap ────────────────────────────────────────────────
loadState();
initEvents();
render();
