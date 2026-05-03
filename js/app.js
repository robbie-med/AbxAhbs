/* ══════════════════════════════════════════════
   Antibiotic Armory — Main App
   ══════════════════════════════════════════════ */

const COLOR_MAP = {
  blue:       '#3b82f6',
  teal:       '#14b8a6',
  purple:     '#a855f7',
  red:        '#ef4444',
  orange:     '#f97316',
  yellow:     '#eab308',
  brown:      '#a16207',
  green:      '#22c55e',
  'teal-purple': '#a855f7',
};

const AXIS_COLORS = {
  Activity:     '#22c55e',
  Site:         '#14b8a6',
  Stewardship:  '#3b82f6',
  Safety:       '#ef4444',
  Regimen:      '#f97316',
};

// ── State ───────────────────────────────────────
let state = {
  antibiotics: [],
  bugs: [],
  cases: [],
  currentCase: null,
  loadout: [],       // [{drug, dose, interval, route}]
  duration: '',
  timer: 0,
  timerInterval: null,
  timerMax: 45,
  mode: 'armory',
  bugTags: [],
  progress: { casesCompleted: 0, scores: [], level: 1 },
  cultureDropShown: false,
  culturePhase: false,
  draggedDrug: null,
  sessionCaseQueue: [],
};

// ── Boot ─────────────────────────────────────────
async function boot() {
  const [ab, bg, cs] = await Promise.all([
    fetch('data/antibiotics.json').then(r => r.json()),
    fetch('data/bugs.json').then(r => r.json()),
    fetch('data/cases.json').then(r => r.json()),
  ]);
  state.antibiotics = ab;
  state.bugs = bg;
  state.cases = cs;

  loadProgress();
  renderStartScreen();
  setupDragGhost();
}

// ── Progress / LocalStorage ──────────────────────
function loadProgress() {
  const saved = localStorage.getItem('armory_progress');
  if (saved) {
    try { state.progress = JSON.parse(saved); } catch(e) {}
  }
}
function saveProgress() {
  localStorage.setItem('armory_progress', JSON.stringify(state.progress));
}

// ── Start Screen ─────────────────────────────────
function renderStartScreen() {
  const el = document.getElementById('progress-fill');
  const total = state.cases.length;
  const done = state.progress.casesCompleted;
  if (el) el.style.width = `${Math.min(100, (done / total) * 100)}%`;
  const countEl = document.getElementById('progress-count');
  if (countEl) countEl.textContent = `${done} / ${total} cases`;

  showScreen('start-screen');
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

// ── Case Selection ────────────────────────────────
function startSession(mode) {
  // Build queue of cases filtered/shuffled by mode
  let pool = state.cases.filter(c => {
    if (mode === 'armory')  return c.mode === 'armory';
    if (mode === 'culture') return c.mode === 'culture_drop';
    if (mode === 'bug')     return c.mode === 'bug_drill';
    return true; // random
  });

  if (mode === 'random') pool = state.cases.slice();

  // Filter by level
  pool = pool.filter(c => c.level <= state.progress.level + 1);
  if (pool.length === 0) pool = state.cases.slice();

  state.sessionCaseQueue = shuffle(pool);
  nextCase();
}

function nextCase() {
  if (state.sessionCaseQueue.length === 0) {
    renderStartScreen();
    notify('Session complete!', 'success');
    return;
  }
  const c = state.sessionCaseQueue.shift();
  loadCase(c);
}

function loadCase(c) {
  state.currentCase = c;
  state.loadout = [];
  state.duration = '';
  state.cultureDropShown = false;
  state.culturePhase = false;
  state.mode = c.mode;

  // Pre-populate loadout for culture_drop / bug_drill de-escalation cases
  if (c.currentRegimen && c.mode !== 'armory') {
    state.culturePhase = true;
  }

  // Bug tags
  state.bugTags = (c.likelyBugs || []).map(bid => {
    const bug = state.bugs.find(b => b.id === bid);
    return { id: bid, displayName: bug ? bug.displayName : bid, color: bug ? bug.preferredColor : 'teal', covered: false };
  });

  // Timer
  clearInterval(state.timerInterval);
  state.timerMax = c.mode === 'bug_drill' ? 30 : 45;
  state.timer = state.timerMax;

  showScreen('game-screen');
  renderGame();

  // Show culture drop immediately for culture_drop cases
  if (c.cultureEvent && (c.cultureEvent.time === 'at_start' || c.mode === 'culture_drop')) {
    showCultureBanner(c.cultureEvent);
  }

  startTimer();
}

// ── Game Render ────────────────────────────────────
function renderGame() {
  renderCasePanel();
  renderVitals();
  renderBugStrip();
  renderShelf();
  renderLoadout();
  renderLegend();
}

function renderCasePanel() {
  const c = state.currentCase;
  document.getElementById('case-mode').textContent = modeLabel(c.mode);
  document.getElementById('case-summary').textContent = c.summary;
  document.getElementById('case-task').textContent = c.task;

  const cr = document.getElementById('case-constraints');
  cr.innerHTML = '';
  (c.constraints || []).forEach(con => {
    const tag = document.createElement('span');
    tag.className = 'constraint-tag';
    tag.textContent = con;
    cr.appendChild(tag);
  });

  // Hide culture banner
  document.getElementById('culture-banner').classList.remove('visible');
}

function modeLabel(m) {
  return { armory: 'Armory Drill', culture_drop: 'Culture Drop', bug_drill: 'Bug Drill' }[m] || m;
}

function renderVitals() {
  const v = state.currentCase.vitals;
  if (!v) return;

  setVital('vt-temp', v.temp, t => t >= 38 ? 'abnormal' : 'normal', `${v.temp}°C`);
  setVital('vt-hr', v.hr, h => h > 100 ? 'abnormal' : 'normal', `${v.hr}`);
  setVital('vt-rr', v.rr, r => r > 20 ? 'abnormal' : 'normal', `${v.rr}`);
  setVital('vt-bp', v.bp, () => {
    const sys = parseInt(v.bp);
    return sys < 90 ? 'abnormal' : sys < 100 ? 'borderline' : 'normal';
  }, v.bp);
  setVital('vt-spo2', v.spo2, s => s < 92 ? 'abnormal' : s < 95 ? 'borderline' : 'normal', `${v.spo2}%`);
}

function setVital(id, val, classifyFn, display) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = display;
  el.className = 'vital-value ' + classifyFn(val);
}

function renderBugStrip() {
  const strip = document.getElementById('bug-tag-strip');
  strip.innerHTML = '';
  if (state.bugTags.length === 0) {
    strip.innerHTML = '<span style="color:var(--muted);font-size:0.78rem">No specific organisms listed</span>';
    return;
  }
  state.bugTags.forEach(bt => {
    const tag = document.createElement('span');
    tag.className = `bug-tag bug-bg-${bt.color}`;
    tag.id = `bug-tag-${bt.id}`;
    tag.textContent = bt.displayName;
    strip.appendChild(tag);
  });
}

function renderShelf() {
  const shelf = document.getElementById('shelf-tiles-root');
  shelf.innerHTML = '';

  const groups = {};
  state.antibiotics.forEach(ab => {
    if (!groups[ab.class]) groups[ab.class] = [];
    groups[ab.class].push(ab);
  });

  const order = ['Penicillin','Cephalosporin','Carbapenem','MRSA Agent','Atypical Agent','Fluoroquinolone','Anaerobe Agent','UTI Agent'];
  order.forEach(cls => {
    if (!groups[cls]) return;
    const group = document.createElement('div');
    group.className = 'shelf-class-group';

    const lbl = document.createElement('div');
    lbl.className = 'shelf-class-label';
    const ab0 = groups[cls][0];
    lbl.style.color = COLOR_MAP[ab0.classColor] || 'var(--muted)';
    lbl.textContent = cls;
    group.appendChild(lbl);

    const tiles = document.createElement('div');
    tiles.className = 'shelf-tiles';

    groups[cls].forEach(ab => {
      tiles.appendChild(makeDrugTile(ab));
    });

    group.appendChild(tiles);
    shelf.appendChild(group);
  });
}

function makeDrugTile(ab) {
  const tile = document.createElement('div');
  tile.className = `drug-tile class-${ab.classColor}`;
  tile.dataset.drugId = ab.id;
  tile.draggable = true;

  // QTc warning
  const hasQtIssue = ab.qtRisk && (state.currentCase.constraints||[]).some(c => c.toLowerCase().includes('qtc'));
  if (hasQtIssue) tile.classList.add('warning-qt');

  // Stewardship hints
  if (ab.id === 'meropenem' || ab.id === 'ertapenem') tile.classList.add('reserved');

  const name = document.createElement('div');
  name.className = 'tile-name';
  name.textContent = ab.displayName;

  const cls = document.createElement('div');
  cls.className = 'tile-class';
  cls.textContent = ab.class;

  const bar = document.createElement('div');
  bar.className = 'tile-color-bar';
  bar.style.background = COLOR_MAP[ab.classColor] || '#666';

  // Tooltip
  const tt = document.createElement('div');
  tt.className = 'tile-tooltip';
  const flags = ab.flags.length ? `<br>⚠ ${ab.flags.join(', ')}` : '';
  tt.innerHTML = `<strong>Covers:</strong> ${ab.coverage.slice(0,4).join(', ')}<br><strong>Misses:</strong> ${ab.misses.slice(0,3).join(', ')}${flags}`;

  tile.appendChild(name);
  tile.appendChild(cls);
  tile.appendChild(bar);
  tile.appendChild(tt);

  // Drag events
  tile.addEventListener('dragstart', e => onDragStart(e, ab));
  tile.addEventListener('dragend', e => onDragEnd(e, tile));

  // Click to add (mobile friendly)
  tile.addEventListener('click', () => addDrugToLoadout(ab));

  return tile;
}

// ── Loadout ────────────────────────────────────────
function renderLoadout() {
  const zone = document.getElementById('loadout-drop-zone');
  const empty = document.getElementById('loadout-empty');
  zone.innerHTML = '';
  zone.appendChild(empty);

  if (state.loadout.length === 0) {
    empty.style.display = 'flex';
  } else {
    empty.style.display = 'none';
    state.loadout.forEach((entry, idx) => renderLoadoutSlot(zone, entry, idx));
  }

  renderDurationDial();
}

function renderLoadoutSlot(parent, entry, idx) {
  const ab = state.antibiotics.find(a => a.id === entry.drug);
  if (!ab) return;

  const slot = document.createElement('div');
  slot.className = 'loadout-slot';
  slot.style.borderLeftColor = COLOR_MAP[ab.classColor] || 'transparent';
  slot.style.borderLeftWidth = '3px';

  const nameRow = document.createElement('div');
  nameRow.className = 'slot-drug-name';

  const dot = document.createElement('div');
  dot.className = 'slot-color-dot';
  dot.style.background = COLOR_MAP[ab.classColor] || '#666';

  const nameTxt = document.createElement('span');
  nameTxt.textContent = ab.displayName;

  const rmBtn = document.createElement('button');
  rmBtn.className = 'slot-remove';
  rmBtn.innerHTML = '&#10005;';
  rmBtn.title = 'Remove';
  rmBtn.addEventListener('click', () => removeDrug(idx));

  nameRow.appendChild(dot);
  nameRow.appendChild(nameTxt);
  nameRow.appendChild(rmBtn);
  slot.appendChild(nameRow);

  const controls = document.createElement('div');
  controls.className = 'slot-controls';

  // Dose dial
  controls.appendChild(makeDial('Dose', ab.doses, entry.dose, val => updateEntry(idx, 'dose', val)));

  // Interval dial
  controls.appendChild(makeDial('Interval', ab.intervals, entry.interval, val => updateEntry(idx, 'interval', val)));

  // Route toggle
  const rtWrap = document.createElement('div');
  rtWrap.className = 'dial-wrap';
  const rtLbl = document.createElement('div');
  rtLbl.className = 'dial-label';
  rtLbl.textContent = 'Route';
  const rt = document.createElement('div');
  rt.className = 'route-toggle';
  ab.routes.forEach(r => {
    const btn = document.createElement('button');
    btn.className = 'route-btn' + (entry.route === r ? ' active' : '');
    btn.textContent = r;
    btn.addEventListener('click', () => {
      updateEntry(idx, 'route', r);
      renderLoadout();
    });
    rt.appendChild(btn);
  });
  rtWrap.appendChild(rtLbl);
  rtWrap.appendChild(rt);
  controls.appendChild(rtWrap);

  slot.appendChild(controls);
  parent.appendChild(slot);
}

function makeDial(label, options, current, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'dial-wrap';

  const lbl = document.createElement('div');
  lbl.className = 'dial-label';
  lbl.textContent = label;

  const dial = document.createElement('div');
  dial.className = 'dial';

  const single = options.length <= 1;

  const up = document.createElement('button');
  up.className = 'dial-btn';
  up.textContent = '▲';
  if (single) { up.disabled = true; up.style.opacity = '0.25'; up.style.cursor = 'default'; }

  const valEl = document.createElement('div');
  valEl.className = 'dial-value';
  valEl.textContent = current || options[0] || '—';

  const dn = document.createElement('button');
  dn.className = 'dial-btn';
  dn.textContent = '▼';
  if (single) { dn.disabled = true; dn.style.opacity = '0.25'; dn.style.cursor = 'default'; }

  let idx = options.indexOf(current);
  if (idx < 0) idx = 0;

  function update(newIdx) {
    if (single) return;
    idx = ((newIdx % options.length) + options.length) % options.length;
    valEl.textContent = options[idx];
    valEl.classList.add('dial-flash');
    setTimeout(() => valEl.classList.remove('dial-flash'), 220);
    onChange(options[idx]);
  }

  // ▲ = higher value (increment index), ▼ = lower value (decrement index)
  up.addEventListener('click', e => { e.stopPropagation(); update(idx + 1); });
  dn.addEventListener('click', e => { e.stopPropagation(); update(idx - 1); });

  dial.addEventListener('wheel', e => {
    e.preventDefault();
    e.stopPropagation();
    update(idx + (e.deltaY > 0 ? -1 : 1));
  }, { passive: false });

  dial.appendChild(up);
  dial.appendChild(valEl);
  dial.appendChild(dn);
  wrap.appendChild(lbl);
  wrap.appendChild(dial);
  return wrap;
}

function renderDurationDial() {
  const row = document.getElementById('duration-row');
  const existing = document.getElementById('duration-dial-wrap');
  if (existing) existing.remove();

  const durations = ['—','1 day','2 days','3 days','4 days','5 days','6 days','7 days','10 days','14 days','21 days','28 days','42 days'];
  const wrap = makeDial('Duration', durations, state.duration || '—', val => {
    state.duration = val === '—' ? '' : val;
  });
  wrap.id = 'duration-dial-wrap';
  row.insertBefore(wrap, row.querySelector('#submit-btn'));
}

function updateEntry(idx, key, val) {
  if (state.loadout[idx]) state.loadout[idx][key] = val;
}

function removeDrug(idx) {
  state.loadout.splice(idx, 1);
  renderLoadout();
}

function addDrugToLoadout(ab) {
  if (state.loadout.length >= 3) {
    notify('Max 3 drugs in loadout', 'warn');
    return;
  }
  if (state.loadout.find(e => e.drug === ab.id)) {
    notify(`${ab.displayName} already in loadout`, 'warn');
    return;
  }
  state.loadout.push({
    drug: ab.id,
    dose: ab.doses[0] || '',
    interval: ab.intervals[0] || '',
    route: ab.routes[0] || 'IV',
  });
  renderLoadout();
}

// ── Drag & Drop ────────────────────────────────────
function setupDragGhost() {
  const ghost = document.getElementById('drag-ghost');
  document.addEventListener('dragover', e => {
    e.preventDefault();
    ghost.style.left = (e.clientX + 14) + 'px';
    ghost.style.top  = (e.clientY + 10) + 'px';
  });
}

function onDragStart(e, ab) {
  state.draggedDrug = ab;
  e.dataTransfer.effectAllowed = 'copy';
  e.dataTransfer.setData('text/plain', ab.id);
  setTimeout(() => {
    const tile = e.target;
    tile.classList.add('dragging');
    const ghost = document.getElementById('drag-ghost');
    ghost.textContent = ab.displayName;
    ghost.style.display = 'block';
    ghost.style.borderColor = COLOR_MAP[ab.classColor] || '#666';
  }, 0);
}

function onDragEnd(e, tile) {
  tile.classList.remove('dragging');
  document.getElementById('drag-ghost').style.display = 'none';
  state.draggedDrug = null;
}

function setupDropZone() {
  const zone = document.getElementById('loadout-drop-zone');
  const empty = document.getElementById('loadout-empty');

  zone.addEventListener('dragover', e => {
    e.preventDefault();
    empty.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => {
    empty.classList.remove('drag-over');
  });
  zone.addEventListener('drop', e => {
    e.preventDefault();
    empty.classList.remove('drag-over');
    if (state.draggedDrug) addDrugToLoadout(state.draggedDrug);
  });
}

// ── Legend ─────────────────────────────────────────
function renderLegend() {
  const legend = document.getElementById('legend-chips');
  const classes = [
    ['Penicillins','blue'], ['Cephalosporins','teal'], ['Carbapenems','purple'],
    ['MRSA','red'], ['Atypicals','orange'], ['Fluoroquinolones','yellow'],
    ['Anaerobes','brown'], ['UTI','green'],
  ];
  legend.innerHTML = '';
  classes.forEach(([name, color]) => {
    const chip = document.createElement('div');
    chip.className = 'legend-chip';
    const dot = document.createElement('div');
    dot.className = 'legend-dot';
    dot.style.background = COLOR_MAP[color];
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(name));
    legend.appendChild(chip);
  });
}

// ── Timer ──────────────────────────────────────────
function startTimer() {
  const bar = document.getElementById('timer-bar');
  bar.style.width = '100%';
  bar.className = '';

  state.timerInterval = setInterval(() => {
    state.timer--;
    const pct = (state.timer / state.timerMax) * 100;
    bar.style.width = pct + '%';
    if (pct < 33) bar.className = 'danger';
    else if (pct < 55) bar.className = 'warn';
    else bar.className = '';

    if (state.timer <= 0) {
      clearInterval(state.timerInterval);
      // Auto-trigger culture drop if configured
      if (!state.cultureDropShown && state.currentCase.cultureEvent && state.currentCase.cultureEvent.time === 'post_submit') {
        showCultureBanner(state.currentCase.cultureEvent);
      } else {
        submitLoadout(true); // time expired
      }
    }
  }, 1000);
}

function stopTimer() {
  clearInterval(state.timerInterval);
  state.timer = 0;
  document.getElementById('timer-bar').style.width = '0%';
}

// ── Culture Drop ───────────────────────────────────
function showCultureBanner(event) {
  state.cultureDropShown = true;
  state.culturePhase = true;

  const banner = document.getElementById('culture-banner');
  banner.classList.add('visible');

  const org = state.bugs.find(b => b.id === event.organism);
  const orgName = org ? org.displayName : event.organism;
  const orgColor = org ? org.preferredColor : 'teal';

  document.getElementById('culture-organism').innerHTML =
    `<span class="clr-${orgColor}" style="font-weight:700">${orgName}</span>`;

  const suscGrid = document.getElementById('culture-susc');
  suscGrid.innerHTML = '';
  if (event.susceptibilities) {
    Object.entries(event.susceptibilities).forEach(([drug, result]) => {
      const ab = state.antibiotics.find(a => a.id === drug);
      const chip = document.createElement('span');
      chip.className = `susc-chip ${result}`;
      chip.textContent = `${ab ? ab.displayName : drug}: ${result}`;
      suscGrid.appendChild(chip);
    });
  }

  document.getElementById('culture-task').textContent = event.task || '';
  document.getElementById('case-task').textContent = event.task || state.currentCase.task;

  // Update case task
  if (event.task) {
    document.getElementById('case-task').textContent = event.task;
  }
}

// ── Submit ─────────────────────────────────────────
function submitLoadout(timedOut = false) {
  stopTimer();

  if (state.loadout.length === 0 && !timedOut) {
    notify('Add at least one drug to your loadout', 'warn');
    startTimer();
    return;
  }

  const result = score();
  showFeedback(result, timedOut);
}

// ── Scoring Engine ─────────────────────────────────
function score() {
  const c = state.currentCase;
  const loadout = state.loadout;
  const antibiotics = state.antibiotics;

  // Activity: are bugs covered?
  let activityScore = 5;
  let covered = {};
  const likelyBugs = state.bugTags.map(bt => bt.id);

  likelyBugs.forEach(bid => {
    const bug = state.bugs.find(b => b.id === bid);
    if (!bug) { covered[bid] = false; return; }
    const isCovered = loadout.some(entry => {
      const ab = antibiotics.find(a => a.id === entry.drug);
      if (!ab) return false;
      return ab.coverage.some(cov =>
        cov.toLowerCase().includes(bug.displayName.toLowerCase()) ||
        bug.displayName.toLowerCase().includes(cov.toLowerCase()) ||
        (bug.preferredClasses || []).includes(ab.class)
      );
    });
    covered[bid] = isCovered;
  });

  const coveredCount = Object.values(covered).filter(Boolean).length;
  const totalBugs = likelyBugs.length || 1;
  if (coveredCount === 0 && totalBugs > 0) activityScore = 0;
  else activityScore = Math.round((coveredCount / totalBugs) * 5);

  // Safety
  let safetyScore = 5;
  const constraints = (c.constraints || []).map(s => s.toLowerCase());
  const hasQtc = constraints.some(s => s.includes('qtc') || s.includes('amiodarone'));
  const hasPcnAllergy = constraints.some(s => s.includes('pcn') || s.includes('penicillin'));
  const renalImpaired = constraints.some(s => s.includes('crcl'));
  const isPregnant = constraints.some(s => s.includes('pregnan'));

  loadout.forEach(entry => {
    const ab = antibiotics.find(a => a.id === entry.drug);
    if (!ab) return;
    if (hasQtc && ab.qtRisk) safetyScore -= 3;
    if (hasPcnAllergy && (ab.class === 'Penicillin')) safetyScore -= 2;
    if (isPregnant) {
      if (ab.id === 'doxycycline' || ab.id === 'levofloxacin' || ab.id === 'ciprofloxacin') safetyScore -= 3;
    }
    if (renalImpaired && ab.renalAdjust) {
      // Penalize only if dose not adjusted (simplified: just flag)
    }
    // Nitrofurantoin + CrCl < 30
    if (ab.id === 'nitrofurantoin') {
      const crclMatch = constraints.find(s => s.includes('crcl'));
      if (crclMatch) {
        const n = parseInt(crclMatch.match(/\d+/));
        if (n && n < 30) safetyScore -= 3;
      }
    }
  });
  safetyScore = Math.max(0, safetyScore);

  // Stewardship
  let stewardshipScore = 5;
  const bestIds = (c.bestRegimen || []).map(r => r.drug);
  const usedIds = loadout.map(e => e.drug);

  // Penalize overly broad choices when narrower alternatives exist
  const broadIds = ['meropenem', 'pip_tazo', 'cefepime'];
  usedIds.forEach(id => {
    if (broadIds.includes(id) && !bestIds.includes(id)) stewardshipScore -= 2;
  });
  stewardshipScore = Math.max(0, stewardshipScore);

  // Site / Regimen
  let regimenScore = 5;
  // Check if best regimen drugs are present
  const drugMatchCount = bestIds.filter(id => usedIds.includes(id)).length;
  const bestCount = bestIds.length || 1;
  const regimenMatch = drugMatchCount / bestCount;
  regimenScore = Math.round(regimenMatch * 3) + (state.duration ? 2 : 0);
  regimenScore = Math.min(5, regimenScore);

  // Site score
  let siteScore = 5;
  // Daptomycin for pneumonia
  if (usedIds.includes('daptomycin') && (c.syndrome || '').toLowerCase().includes('pna') || (c.syndrome || '').toLowerCase().includes('pneumonia')) {
    siteScore -= 3;
  }
  // Nitrofurantoin for non-UTI
  if (usedIds.includes('nitrofurantoin') && !['UTI','Cystitis'].includes(c.syndrome)) {
    siteScore -= 3;
  }
  siteScore = Math.max(0, siteScore);

  // Update bug tag coverage
  state.bugTags.forEach(bt => {
    bt.covered = !!covered[bt.id];
  });

  const total = activityScore + siteScore + stewardshipScore + safetyScore + regimenScore;
  const maxTotal = 25;
  const pct = (total / maxTotal) * 100;

  return {
    scores: {
      Activity:    activityScore,
      Site:        siteScore,
      Stewardship: stewardshipScore,
      Safety:      safetyScore,
      Regimen:     regimenScore,
    },
    total,
    maxTotal,
    pct,
    pass: pct >= 60,
    covered,
  };
}

// ── Feedback Screen ────────────────────────────────
function showFeedback(result, timedOut) {
  const c = state.currentCase;

  // Update progress
  state.progress.casesCompleted++;
  state.progress.scores.push(result.pct);
  const avg = state.progress.scores.slice(-10).reduce((a,b)=>a+b,0) / Math.min(10, state.progress.scores.length);
  if (avg >= 70 && state.progress.level < 6) state.progress.level++;
  saveProgress();

  // Build feedback screen
  const screen = document.getElementById('feedback-screen');
  screen.innerHTML = '';

  // Header
  const header = document.createElement('div');
  header.className = 'fb-header';
  const h2 = document.createElement('h2');
  h2.textContent = 'Result';
  const overall = document.createElement('div');
  const overallClass = result.pct >= 80 ? 'pass' : result.pct >= 50 ? 'partial' : 'fail';
  overall.className = `fb-overall ${overallClass}`;
  overall.textContent = result.pct >= 80 ? 'Excellent' : result.pct >= 60 ? 'Acceptable' : result.pct >= 40 ? 'Needs Work' : 'Fail';
  if (timedOut) {
    const badge = document.createElement('span');
    badge.style.cssText = 'background:rgba(239,68,68,0.2);color:#fca5a5;padding:4px 10px;border-radius:6px;font-size:0.78rem;font-weight:700;';
    badge.textContent = 'TIME EXPIRED';
    header.appendChild(badge);
  }
  header.appendChild(h2);
  header.appendChild(overall);
  screen.appendChild(header);

  // Grid: chosen + best
  const grid = document.createElement('div');
  grid.className = 'fb-grid';

  // Chosen
  const chosenCard = document.createElement('div');
  chosenCard.className = 'fb-card';
  chosenCard.innerHTML = '<h4>Your Loadout</h4>';
  if (state.loadout.length === 0) {
    chosenCard.innerHTML += '<p style="color:var(--muted)">No drugs selected</p>';
  } else {
    state.loadout.forEach(e => {
      const ab = state.antibiotics.find(a => a.id === e.drug);
      const d = document.createElement('div');
      d.className = 'fb-regimen-item';
      d.style.color = COLOR_MAP[ab ? ab.classColor : 'teal'] || 'var(--text)';
      d.textContent = `${ab ? ab.displayName : e.drug} ${e.dose} ${e.route} ${e.interval}`;
      chosenCard.appendChild(d);
    });
    if (state.duration) {
      const dur = document.createElement('div');
      dur.className = 'fb-regimen-item';
      dur.style.color = 'var(--muted)';
      dur.textContent = `Duration: ${state.duration}`;
      chosenCard.appendChild(dur);
    } else {
      const dur = document.createElement('div');
      dur.style.cssText = 'font-size:0.78rem;color:#fca5a5;margin-top:6px';
      dur.textContent = '⚠ Duration not set (-1)';
      chosenCard.appendChild(dur);
    }
  }
  grid.appendChild(chosenCard);

  // Best regimen
  const bestCard = document.createElement('div');
  bestCard.className = 'fb-card';
  bestCard.innerHTML = '<h4>Best Regimen</h4>';
  (c.bestRegimen || []).forEach(r => {
    const ab = state.antibiotics.find(a => a.id === r.drug);
    const d = document.createElement('div');
    d.className = 'fb-regimen-item';
    d.style.color = COLOR_MAP[ab ? ab.classColor : 'teal'] || 'var(--text)';
    d.textContent = `${ab ? ab.displayName : r.drug} ${r.dose} ${r.route} ${r.interval}`;
    bestCard.appendChild(d);
  });
  if (c.duration) {
    const dur = document.createElement('div');
    dur.className = 'fb-regimen-item';
    dur.style.color = 'var(--muted)';
    dur.textContent = `Duration: ${c.duration}`;
    bestCard.appendChild(dur);
  }
  grid.appendChild(bestCard);
  screen.appendChild(grid);

  // Score bars
  const scoreCard = document.createElement('div');
  scoreCard.className = 'fb-card';
  scoreCard.style.marginBottom = '16px';
  scoreCard.innerHTML = '<h4>Score</h4>';
  Object.entries(result.scores).forEach(([axis, val]) => {
    const row = document.createElement('div');
    row.className = 'score-axis';
    row.innerHTML = `
      <div class="axis-name">${axis}</div>
      <div class="axis-bar"><div class="axis-fill" style="width:0%;background:${AXIS_COLORS[axis]||'#64748b'}"></div></div>
      <div class="axis-score">${val}/5</div>
    `;
    scoreCard.appendChild(row);
    setTimeout(() => {
      row.querySelector('.axis-fill').style.width = `${(val/5)*100}%`;
    }, 80);
  });
  const totalRow = document.createElement('div');
  totalRow.style.cssText = 'margin-top:10px;font-size:0.9rem;font-weight:700;text-align:right;';
  totalRow.textContent = `Total: ${result.total} / ${result.maxTotal}`;
  scoreCard.appendChild(totalRow);
  screen.appendChild(scoreCard);

  // Teaching
  if (c.teaching) {
    const teach = document.createElement('div');
    teach.className = 'fb-teaching';
    teach.innerHTML = `<h4>Teaching Point</h4><p>${c.teaching}</p>`;
    screen.appendChild(teach);
  }

  // Pitfalls
  if (c.pitfalls && c.pitfalls.length) {
    const pitCard = document.createElement('div');
    pitCard.className = 'fb-card';
    pitCard.style.marginBottom = '16px';
    pitCard.innerHTML = '<h4>Common Pitfalls</h4>';
    const ul = document.createElement('ul');
    ul.className = 'fb-pitfall-list';
    c.pitfalls.forEach(p => {
      // Highlight if user made this pitfall
      const li = document.createElement('li');
      li.textContent = p;
      ul.appendChild(li);
    });
    pitCard.appendChild(ul);
    screen.appendChild(pitCard);
  }

  // Bug tag visual feedback
  if (state.bugTags.length) {
    const bugFb = document.createElement('div');
    bugFb.className = 'fb-card';
    bugFb.style.marginBottom = '16px';
    bugFb.innerHTML = '<h4>Coverage</h4>';
    const tagRow = document.createElement('div');
    tagRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;';
    state.bugTags.forEach(bt => {
      const tag = document.createElement('span');
      const colorClass = bt.color === 'teal-purple' ? 'teal-purple' : bt.color;
      tag.className = `bug-tag bug-bg-${colorClass}`;
      tag.textContent = `${bt.covered ? '✓' : '✗'} ${bt.displayName}`;
      if (!bt.covered) tag.style.opacity = '0.5';
      tagRow.appendChild(tag);
    });
    bugFb.appendChild(tagRow);
    screen.appendChild(bugFb);
  }

  // Culture drop feedback
  if (c.cultureEvent && state.cultureDropShown) {
    const cultureEv = c.cultureEvent;
    const cultCard = document.createElement('div');
    cultCard.className = 'fb-teaching';
    cultCard.style.borderColor = 'rgba(168,85,247,0.3)';
    const org = state.bugs.find(b => b.id === cultureEv.organism);
    const orgName = org ? org.displayName : cultureEv.organism;
    cultCard.innerHTML = `<h4>Culture Drop Teaching</h4><p>${cultureEv.teaching || ''}</p>`;
    const bestDe = state.antibiotics.find(a => a.id === cultureEv.bestDeescalation);
    if (bestDe) {
      const p2 = document.createElement('p');
      p2.style.marginTop = '8px';
      p2.innerHTML = `Best de-escalation: <strong style="color:${COLOR_MAP[bestDe.classColor]}">${bestDe.displayName}</strong>`;
      cultCard.appendChild(p2);
    }
    screen.appendChild(cultCard);
  }

  // Actions
  const actions = document.createElement('div');
  actions.className = 'fb-actions';

  const nextBtn = document.createElement('button');
  nextBtn.className = 'fb-btn fb-btn-primary';
  nextBtn.textContent = 'Next Case →';
  nextBtn.addEventListener('click', nextCase);

  const menuBtn = document.createElement('button');
  menuBtn.className = 'fb-btn fb-btn-secondary';
  menuBtn.textContent = 'Main Menu';
  menuBtn.addEventListener('click', renderStartScreen);

  actions.appendChild(nextBtn);
  actions.appendChild(menuBtn);
  screen.appendChild(actions);

  showScreen('feedback-screen');
}

// ── Notifications ──────────────────────────────────
function notify(msg, type = 'info') {
  const wrap = document.getElementById('notif-wrap');
  const n = document.createElement('div');
  n.className = `notif ${type}`;
  n.textContent = msg;
  wrap.appendChild(n);
  setTimeout(() => n.remove(), 3500);
}

// ── Utils ──────────────────────────────────────────
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Init ───────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  boot();

  // Mode card buttons
  document.querySelectorAll('[data-mode]').forEach(btn => {
    btn.addEventListener('click', () => startSession(btn.dataset.mode));
  });

  // Submit button
  document.getElementById('submit-btn').addEventListener('click', () => submitLoadout(false));

  // Drop zone setup (after DOM ready)
  setupDropZone();
});
