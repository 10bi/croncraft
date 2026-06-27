/* ═══════════════════════════════════════════════════════
   CRONCRAFT — MAIN SCRIPT
   Handles: visual builder, expression generation,
   human-readable output, next-run calculation,
   presets, parse-from-text, export, theme toggle
═══════════════════════════════════════════════════════ */

'use strict';

// ── FIELD DEFINITIONS ─────────────────────────────────
const FIELDS = {
  minute:  { min: 0,  max: 59, label: 'minute',  names: null },
  hour:    { min: 0,  max: 23, label: 'hour',    names: null },
  day:     { min: 1,  max: 31, label: 'day',     names: null },
  month:   { min: 1,  max: 12, label: 'month',   names: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'] },
  weekday: { min: 0,  max: 6,  label: 'weekday', names: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'] },
};

// ── PRESETS ────────────────────────────────────────────
const PRESETS = [
  { name: 'Every minute',        expr: '* * * * *' },
  { name: 'Every 5 minutes',     expr: '*/5 * * * *' },
  { name: 'Every 15 minutes',    expr: '*/15 * * * *' },
  { name: 'Every 30 minutes',    expr: '*/30 * * * *' },
  { name: 'Every hour',          expr: '0 * * * *' },
  { name: 'Every 6 hours',       expr: '0 */6 * * *' },
  { name: 'Daily at midnight',   expr: '0 0 * * *' },
  { name: 'Daily at noon',       expr: '0 12 * * *' },
  { name: 'Weekdays at 9am',     expr: '0 9 * * 1-5' },
  { name: 'Mon, Wed, Fri 8am',   expr: '0 8 * * 1,3,5' },
  { name: 'Every Sunday midnight', expr: '0 0 * * 0' },
  { name: '1st of every month',  expr: '0 0 1 * *' },
  { name: 'Quarterly (Jan/Apr/Jul/Oct)', expr: '0 0 1 1,4,7,10 *' },
  { name: 'Every year (Jan 1)',  expr: '0 0 1 1 *' },
];

// ── STATE ──────────────────────────────────────────────
// Each field stores its current cron part string
const state = {
  minute:  '*',
  hour:    '*',
  day:     '*',
  month:   '*',
  weekday: '*',
};

// ── DOM REFS ───────────────────────────────────────────
const cronOutput    = document.getElementById('cronOutput');
const humanReadable = document.getElementById('humanReadable');
const copyBtn       = document.getElementById('copyBtn');
const exportBtn     = document.getElementById('exportBtn');
const parseInput    = document.getElementById('parseInput');
const parseBtn      = document.getElementById('parseBtn');
const parseError    = document.getElementById('parseError');
const nextRunsEl    = document.getElementById('nextRuns');
const presetsGrid   = document.getElementById('presetsGrid');
const tzNote        = document.getElementById('tzNote');
const themeToggle   = document.getElementById('themeToggle');
const toast         = document.getElementById('toast');

// ═══════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════
function init() {
  buildPresetsGrid();
  initAllFieldPanels();
  initTabs();
  initThemeToggle();
  initCopyExport();
  initParseBtn();
  updateOutput();
  renderTimezone();
}

// ═══════════════════════════════════════════════════════
// PRESETS
// ═══════════════════════════════════════════════════════
function buildPresetsGrid() {
  presetsGrid.innerHTML = PRESETS.map(p => `
    <button class="preset-btn" data-expr="${p.expr}" title="Apply: ${p.expr}">
      <span class="preset-name">${p.name}</span>
      <span class="preset-expr">${p.expr}</span>
    </button>
  `).join('');

  presetsGrid.addEventListener('click', e => {
    const btn = e.target.closest('.preset-btn');
    if (!btn) return;
    applyExpression(btn.dataset.expr);
    showToast(`Preset applied`);
  });
}

// ═══════════════════════════════════════════════════════
// TABS
// ═══════════════════════════════════════════════════════
function initTabs() {
  const tabs    = document.querySelectorAll('.tab-btn');
  const panels  = document.querySelectorAll('.field-panel');
  const bpParts = document.querySelectorAll('.bp');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const field = tab.dataset.field;
      tabs.forEach(t => { t.classList.remove('active'); t.setAttribute('aria-selected','false'); });
      panels.forEach(p => p.classList.remove('active'));
      bpParts.forEach(b => b.classList.remove('active-bp'));

      tab.classList.add('active');
      tab.setAttribute('aria-selected','true');
      document.getElementById(`panel-${field}`).classList.add('active');
      document.getElementById(`bp-${field}`).classList.add('active-bp');
    });
  });

  // Activate first bp
  document.getElementById('bp-minute').classList.add('active-bp');
}

// ═══════════════════════════════════════════════════════
// FIELD PANELS — BUILD & WIRE
// ═══════════════════════════════════════════════════════
function initAllFieldPanels() {
  Object.keys(FIELDS).forEach(field => {
    initFieldPanel(field);
  });
}

/**
 * Wire up a single field panel:
 * - listens to radio type change
 * - renders appropriate config UI
 */
function initFieldPanel(field) {
  const typeInputs = document.querySelectorAll(`input[name="${field}-type"]`);
  const configEl   = document.getElementById(`${field}-config`);

  typeInputs.forEach(input => {
    input.addEventListener('change', () => {
      renderFieldConfig(field, input.value, configEl);
    });
  });

  // Render initial (every = *)
  renderFieldConfig(field, 'every', configEl);
}

/**
 * Render the config UI for a given field + type
 */
function renderFieldConfig(field, type, configEl) {
  const def = FIELDS[field];
  configEl.innerHTML = '';

  if (type === 'every') {
    state[field] = '*';
    configEl.innerHTML = `<p style="font-size:13px;color:var(--text-muted);padding:6px 0">Runs on every ${def.label}.</p>`;
    updateOutput();
    return;
  }

  if (type === 'specific') {
    renderChipGrid(field, configEl);
    return;
  }

  if (type === 'range') {
    renderRangeConfig(field, configEl);
    return;
  }

  if (type === 'step') {
    renderStepConfig(field, configEl);
    return;
  }
}

// ── CHIP GRID ──────────────────────────────────────────
function renderChipGrid(field, configEl) {
  const def = FIELDS[field];
  const selected = new Set();

  const grid = document.createElement('div');
  grid.className = 'chip-grid';

  const count = def.max - def.min + 1;
  for (let i = def.min; i <= def.max; i++) {
    const chip = document.createElement('button');
    chip.className = 'chip' + (def.names ? ' wide' : '');
    chip.textContent = def.names ? def.names[i - def.min] : String(i).padStart(2, '0');
    chip.dataset.val = i;
    chip.title = def.names ? `${def.names[i - def.min]} (${i})` : i;

    chip.addEventListener('click', () => {
      if (selected.has(i)) {
        selected.delete(i);
        chip.classList.remove('selected');
      } else {
        selected.add(i);
        chip.classList.add('selected');
      }
      state[field] = selected.size ? [...selected].sort((a,b)=>a-b).join(',') : '*';
      updateOutput();
    });

    grid.appendChild(chip);
  }

  configEl.appendChild(grid);

  // Reset state: if nothing selected → *
  state[field] = '*';
  updateOutput();
}

// ── RANGE CONFIG ───────────────────────────────────────
function renderRangeConfig(field, configEl) {
  const def = FIELDS[field];

  const row = document.createElement('div');
  row.className = 'range-row';
  row.innerHTML = `
    <label>From</label>
    <input class="number-input" id="range-from-${field}" type="number" min="${def.min}" max="${def.max}" value="${def.min}" />
    <span class="range-sep">—</span>
    <label>To</label>
    <input class="number-input" id="range-to-${field}" type="number" min="${def.min}" max="${def.max}" value="${def.max}" />
  `;

  configEl.appendChild(row);

  const fromEl = row.querySelector(`#range-from-${field}`);
  const toEl   = row.querySelector(`#range-to-${field}`);

  function update() {
    const from = clamp(parseInt(fromEl.value)||def.min, def.min, def.max);
    const to   = clamp(parseInt(toEl.value)||def.max, def.min, def.max);
    state[field] = from <= to ? `${from}-${to}` : `${to}-${from}`;
    updateOutput();
  }

  fromEl.addEventListener('input', update);
  toEl.addEventListener('input', update);
  update();
}

// ── STEP CONFIG ────────────────────────────────────────
function renderStepConfig(field, configEl) {
  const def = FIELDS[field];
  const defaultStep = field === 'minute' ? 15 : field === 'hour' ? 6 : field === 'day' ? 7 : field === 'month' ? 3 : 1;

  const row = document.createElement('div');
  row.className = 'step-row';
  row.innerHTML = `
    <label>Every</label>
    <input class="number-input" id="step-val-${field}" type="number" min="1" max="${def.max}" value="${defaultStep}" />
    <label>${def.label}s</label>
  `;

  configEl.appendChild(row);

  const stepEl = row.querySelector(`#step-val-${field}`);

  function update() {
    const step = clamp(parseInt(stepEl.value)||1, 1, def.max);
    state[field] = `*/${step}`;
    updateOutput();
  }

  stepEl.addEventListener('input', update);
  update();
}

// ═══════════════════════════════════════════════════════
// OUTPUT — EXPRESSION + HUMAN READABLE + BREAKDOWN
// ═══════════════════════════════════════════════════════
function updateOutput() {
  const expr = `${state.minute} ${state.hour} ${state.day} ${state.month} ${state.weekday}`;
  cronOutput.textContent = expr;

  // Animate
  cronOutput.classList.remove('updated');
  void cronOutput.offsetWidth; // reflow
  cronOutput.classList.add('updated');

  // Update breakdown
  ['minute','hour','day','month','weekday'].forEach(f => {
    document.getElementById(`bpv-${f}`).textContent = state[f];
  });

  // Human readable
  humanReadable.textContent = toHumanReadable(state);

  // Next runs
  renderNextRuns(expr);
}

// ═══════════════════════════════════════════════════════
// HUMAN-READABLE TRANSLATION
// ═══════════════════════════════════════════════════════
const MONTH_LONG  = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WDAY_LONG   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

function toHumanReadable(s) {
  const { minute, hour, day, month, weekday } = s;

  try {
    const mDesc  = fieldDesc(minute,  0, 59, 'minute');
    const hDesc  = fieldDesc(hour,    0, 23, 'hour');
    const dDesc  = fieldDesc(day,     1, 31, 'day of the month');
    const moDesc = fieldDesc(month,   1, 12, 'month', MONTH_LONG);
    const wdDesc = fieldDesc(weekday, 0,  6, 'weekday', WDAY_LONG);

    // Build sentence
    let parts = [];

    // Time portion
    if (minute === '*' && hour === '*') {
      parts.push('Every minute');
    } else if (minute === '*') {
      parts.push(`Every minute of ${hDesc}`);
    } else if (hour === '*') {
      parts.push(`At minute ${minute} of every hour`);
    } else {
      // Specific time
      if (!minute.includes('*') && !minute.includes('/') && !minute.includes('-') && !minute.includes(',') &&
          !hour.includes('*') && !hour.includes('/') && !hour.includes('-') && !hour.includes(',')) {
        const h = parseInt(hour), m = parseInt(minute);
        parts.push(`At ${formatTime(h, m)}`);
      } else {
        parts.push(`At ${mDesc} past ${hDesc}`);
      }
    }

    // Day/month/weekday
    const hasDayLimit  = day !== '*';
    const hasMonLimit  = month !== '*';
    const hasWdayLimit = weekday !== '*';

    if (hasDayLimit || hasMonLimit) {
      let when = '';
      if (hasDayLimit) when += ` on ${dDesc}`;
      if (hasMonLimit) when += ` in ${moDesc}`;
      parts.push(when.trim());
    }
    if (hasWdayLimit) {
      parts.push(`on ${wdDesc}`);
    }

    return parts.join(', ');
  } catch(e) {
    return 'Custom expression';
  }
}

function fieldDesc(expr, min, max, unit, names) {
  if (expr === '*') return `every ${unit}`;

  if (expr.startsWith('*/')) {
    const step = expr.slice(2);
    return `every ${step} ${unit}s`;
  }

  if (expr.includes('/')) {
    const [base, step] = expr.split('/');
    return `every ${step} ${unit}s starting from ${namedVal(parseInt(base), names)}`;
  }

  if (expr.includes('-')) {
    const [from, to] = expr.split('-').map(Number);
    return `${namedVal(from, names)} through ${namedVal(to, names)}`;
  }

  if (expr.includes(',')) {
    const vals = expr.split(',').map(Number);
    const named = vals.map(v => namedVal(v, names));
    if (named.length === 2) return named.join(' and ');
    return named.slice(0,-1).join(', ') + ', and ' + named[named.length-1];
  }

  return namedVal(parseInt(expr), names);
}

function namedVal(n, names) {
  if (names && names[n - (names.length > 7 ? 1 : 0)]) {
    // month: 1-indexed; weekday: 0-indexed
    const idx = names.length === 12 ? n - 1 : n;
    return names[idx] || String(n);
  }
  return String(n);
}

function formatTime(h, m) {
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 || 12;
  const mm = String(m).padStart(2, '0');
  return `${hh}:${mm} ${ampm}`;
}

// ═══════════════════════════════════════════════════════
// NEXT RUNS CALCULATION
// ═══════════════════════════════════════════════════════
function renderNextRuns(expr) {
  const runs = getNextRuns(expr, 5);
  if (!runs || !runs.length) {
    nextRunsEl.innerHTML = `<p style="font-size:12px;color:var(--danger)">Could not calculate next runs</p>`;
    return;
  }

  const now = Date.now();
  nextRunsEl.innerHTML = runs.map((d, i) => {
    const rel = relativeTime(d, now);
    return `
      <div class="run-item">
        <span class="run-date">${formatDateFull(d)}</span>
        <span class="run-rel">${rel}</span>
      </div>
    `;
  }).join('');
}

/**
 * Compute the next N execution times for a cron expression.
 * Pure JS — no library. Handles: * , - / for all fields.
 */
function getNextRuns(expr, count) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return [];

  const [mPart, hPart, dPart, moPart, wdPart] = parts;

  const results = [];
  let d = new Date();
  d.setSeconds(0);
  d.setMilliseconds(0);
  d.setMinutes(d.getMinutes() + 1); // start from next minute

  const limit = 100000; // max iterations
  let iter = 0;

  while (results.length < count && iter < limit) {
    iter++;

    const mo = d.getMonth() + 1; // 1-12
    const dom = d.getDate();      // 1-31
    const h   = d.getHours();     // 0-23
    const mi  = d.getMinutes();   // 0-59
    const wd  = d.getDay();       // 0-6

    const moMatch  = matchField(moPart,  mo, 1, 12);
    const domMatch = matchField(dPart,  dom, 1, 31);
    const wdMatch  = matchField(wdPart,  wd, 0, 6);
    const hMatch   = matchField(hPart,    h, 0, 23);
    const miMatch  = matchField(mPart,   mi, 0, 59);

    // Day match: if both day-of-month and day-of-week are restricted, use OR (POSIX-like)
    const dayMatch = (dPart === '*' && wdPart === '*') ? true
                   : (dPart !== '*' && wdPart !== '*') ? (domMatch || wdMatch)
                   : (dPart !== '*') ? domMatch
                   : wdMatch;

    if (moMatch && dayMatch && hMatch && miMatch) {
      results.push(new Date(d));
    }

    d.setMinutes(d.getMinutes() + 1);
  }

  return results;
}

/**
 * Returns true if value matches a cron field expression.
 * Supports: * , - /
 */
function matchField(expr, value, min, max) {
  if (expr === '*') return true;

  // Handle lists first
  const parts = expr.split(',');
  return parts.some(part => matchSinglePart(part.trim(), value, min, max));
}

function matchSinglePart(part, value, min, max) {
  if (part === '*') return true;

  if (part.includes('/')) {
    const [base, step] = part.split('/');
    const s = parseInt(step);
    const b = base === '*' ? min : parseInt(base);
    if (isNaN(s) || isNaN(b)) return false;
    if (value < b) return false;
    return (value - b) % s === 0;
  }

  if (part.includes('-')) {
    const [from, to] = part.split('-').map(Number);
    return value >= from && value <= to;
  }

  return parseInt(part) === value;
}

function formatDateFull(d) {
  const days  = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const mons  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dd = String(d.getDate()).padStart(2,'0');
  const hh = String(d.getHours()).padStart(2,'0');
  const mm = String(d.getMinutes()).padStart(2,'0');
  return `${days[d.getDay()]} ${dd} ${mons[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

function relativeTime(d, now) {
  const diff = d - now;
  const secs = Math.round(diff / 1000);
  if (secs < 60)  return `in ${secs}s`;
  const mins = Math.round(secs / 60);
  if (mins < 60)  return `in ${mins}m`;
  const hrs  = Math.round(mins / 60);
  if (hrs  < 24)  return `in ${hrs}h`;
  const days = Math.round(hrs  / 24);
  return `in ${days}d`;
}

// ═══════════════════════════════════════════════════════
// PARSE EXPRESSION → UPDATE BUILDER
// ═══════════════════════════════════════════════════════
function initParseBtn() {
  parseBtn.addEventListener('click', () => {
    parseAndApply(parseInput.value.trim());
  });
  parseInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') parseAndApply(parseInput.value.trim());
  });
}

function parseAndApply(expr) {
  if (!expr) return;
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    showParseError('Must have exactly 5 fields (minute hour day month weekday)');
    return;
  }

  const [minute, hour, day, month, weekday] = parts;

  // Basic validate
  if (!isValidPart(minute,0,59) || !isValidPart(hour,0,23) ||
      !isValidPart(day,1,31) || !isValidPart(month,1,12) || !isValidPart(weekday,0,6)) {
    showParseError('One or more fields are out of range');
    return;
  }

  parseError.classList.add('hidden');
  applyExpression(expr);
  showToast('Expression parsed successfully');
}

function applyExpression(expr) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return;
  [state.minute, state.hour, state.day, state.month, state.weekday] = parts;

  // Reset all field panels to 'every' and re-render
  ['minute','hour','day','month','weekday'].forEach((f, i) => {
    const val = parts[i];

    // Determine type
    let type = 'every';
    if (val !== '*') {
      if (val.startsWith('*/') || val.includes('/')) type = 'step';
      else if (val.includes('-') && !val.includes(',')) type = 'range';
      else if (val.includes(',')) type = 'specific';
      else type = 'specific';
    }

    // Set radio
    const radio = document.querySelector(`input[name="${f}-type"][value="${type}"]`);
    if (radio) {
      radio.checked = true;
      // Trigger re-render
      const configEl = document.getElementById(`${f}-config`);
      renderFieldConfig(f, type, configEl);

      // If specific, auto-select chips
      if (type === 'specific' && val !== '*') {
        autoSelectChips(f, val, configEl);
      }
      // If range, fill inputs
      if (type === 'range' && val.includes('-')) {
        const [from, to] = val.split('-');
        const fromEl = configEl.querySelector(`#range-from-${f}`);
        const toEl   = configEl.querySelector(`#range-to-${f}`);
        if (fromEl) fromEl.value = from;
        if (toEl)   toEl.value   = to;
      }
      // If step, fill input
      if (type === 'step') {
        const step = val.includes('/') ? val.split('/')[1] : val;
        const stepEl = configEl.querySelector(`#step-val-${f}`);
        if (stepEl) stepEl.value = step;
      }

      state[f] = val;
    }
  });

  updateOutput();
}

function autoSelectChips(field, val, configEl) {
  const nums = val.split(',').map(Number);
  const chips = configEl.querySelectorAll('.chip');
  chips.forEach(chip => {
    if (nums.includes(parseInt(chip.dataset.val))) {
      chip.classList.add('selected');
    }
  });
}

function isValidPart(part, min, max) {
  if (part === '*') return true;
  if (part.startsWith('*/')) {
    const n = parseInt(part.slice(2));
    return !isNaN(n) && n >= 1;
  }
  if (part.includes('/')) {
    const [, s] = part.split('/');
    return !isNaN(parseInt(s));
  }
  const nums = part.replace(/-/g, ',').split(',').map(Number);
  return nums.every(n => !isNaN(n) && n >= min && n <= max);
}

function showParseError(msg) {
  parseError.textContent = msg;
  parseError.classList.remove('hidden');
  setTimeout(() => parseError.classList.add('hidden'), 4000);
}

// ═══════════════════════════════════════════════════════
// COPY & EXPORT
// ═══════════════════════════════════════════════════════
function initCopyExport() {
  copyBtn.addEventListener('click', () => {
    const expr = cronOutput.textContent;
    navigator.clipboard.writeText(expr).then(() => {
      copyBtn.classList.add('copied');
      copyBtn.textContent = '✓ Copied!';
      setTimeout(() => {
        copyBtn.classList.remove('copied');
        copyBtn.innerHTML = `
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
          Copy`;
      }, 2000);
      showToast('Copied to clipboard');
    });
  });

  exportBtn.addEventListener('click', () => {
    const expr = cronOutput.textContent;
    const runs = getNextRuns(expr, 5);
    const data = {
      expression:   expr,
      human:        humanReadable.textContent,
      fields: {
        minute:  state.minute,
        hour:    state.hour,
        day:     state.day,
        month:   state.month,
        weekday: state.weekday,
      },
      next_runs: runs.map(d => d.toISOString()),
      generated: new Date().toISOString(),
    };
    downloadJSON(data, 'cron-expression.json');
    showToast('Exported as JSON');
  });
}

function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ═══════════════════════════════════════════════════════
// THEME TOGGLE
// ═══════════════════════════════════════════════════════
function initThemeToggle() {
  const saved = localStorage.getItem('croncraft-theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);

  themeToggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('croncraft-theme', next);
  });
}

// ═══════════════════════════════════════════════════════
// TIMEZONE NOTE
// ═══════════════════════════════════════════════════════
function renderTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    tzNote.textContent = `Times shown in your local timezone: ${tz}`;
  } catch(e) {
    tzNote.textContent = 'Times shown in local timezone';
  }
}

// ═══════════════════════════════════════════════════════
// TOAST
// ═══════════════════════════════════════════════════════
let toastTimer;
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

// ═══════════════════════════════════════════════════════
// UTILS
// ═══════════════════════════════════════════════════════
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

// ── START ──
init();
