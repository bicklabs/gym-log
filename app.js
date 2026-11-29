'use strict';
/* =====================================================================
   Gym Log — single-file vanilla JS app. All data lives in localStorage.
   Canonical storage units: kg (body + lifts), ml (water), km (cardio).
   The lb/oz/mi vs kg/ml/km setting only affects display and input.
   ===================================================================== */

/* ---------- small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const pad = n => String(n).padStart(2, '0');
const n1 = (v, d = 1) => Number.isFinite(v) ? String(+v.toFixed(d)) : '–';
const sum = a => a.reduce((x, y) => x + y, 0);
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYS_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const dk = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => dk(new Date());
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return dk(d); };
const dayIdx = s => (parseD(s).getDay() + 6) % 7;            // Mon = 0
const weekStart = s => addDays(s, -dayIdx(s));
const fmtDate = (s, o) => parseD(s).toLocaleDateString(undefined, o || { month: 'short', day: 'numeric' });
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);

/* ---------- units ---------- */
const imp = () => S.settings.units === 'imperial';
const KG = 2.20462262, OZ = 29.5735296, MI = 0.621371192;
const kgD = kg => imp() ? kg * KG : kg;            // kg -> display
const kgS = v => imp() ? v / KG : v;               // display -> kg
const mlD = ml => imp() ? ml / OZ : ml;
const mlS = v => imp() ? v * OZ : v;
const kmD = km => imp() ? km * MI : km;
const kmS = v => imp() ? v / MI : v;
const wU = () => imp() ? 'lb' : 'kg';
const vU = () => imp() ? 'oz' : 'ml';
const dU = () => imp() ? 'mi' : 'km';
const fmtPace = m => { if (!Number.isFinite(m)) return '–'; let mm = Math.floor(m), ss = Math.round((m - mm) * 60); if (ss === 60) { mm++; ss = 0; } return `${mm}:${pad(ss)}`; };

/* ---------- state ---------- */
const KEY = 'gymlog.v1';
function defaultPlan() {
  const d = (name, ex) => ({ name, exercises: ex.map(([name, sets, reps]) => ({ name, sets, reps })) });
  return [
    d('Push', [['Bench Press', 4, '6-8'], ['Overhead Press', 3, '8-10'], ['Incline Dumbbell Press', 3, '8-12'], ['Lateral Raise', 3, '12-15'], ['Triceps Pushdown', 3, '10-12']]),
    d('Pull', [['Deadlift', 3, '5'], ['Pull-Up', 4, '6-10'], ['Barbell Row', 3, '8-10'], ['Face Pull', 3, '12-15'], ['Biceps Curl', 3, '10-12']]),
    d('Legs', [['Squat', 4, '6-8'], ['Romanian Deadlift', 3, '8-10'], ['Leg Press', 3, '10-12'], ['Leg Curl', 3, '10-12'], ['Calf Raise', 4, '12-15']]),
    d('Rest', []),
    d('Upper', [['Incline Bench Press', 3, '8-10'], ['Lat Pulldown', 3, '8-12'], ['Seated Cable Row', 3, '10-12'], ['Dumbbell Shoulder Press', 3, '10-12']]),
    d('Lower', [['Front Squat', 3, '6-8'], ['Hip Thrust', 3, '8-10'], ['Walking Lunge', 3, '10-12'], ['Hanging Leg Raise', 3, '10-15']]),
    d('Rest', [])
  ];
}
const defaults = () => ({
  settings: { units: 'imperial', waterGoalMl: 2840, proteinGoal: 150 },
  plan: defaultPlan(), workouts: [], cardio: [], weights: [], water: {}, protein: {}, draft: null
});
function load() {
  try {
    const j = JSON.parse(localStorage.getItem(KEY));
    if (j && typeof j === 'object') { const d = defaults(); return { ...d, ...j, settings: { ...d.settings, ...(j.settings || {}) } }; }
  } catch (e) { /* ignore */ }
  return defaults();
}
let S = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save — storage full or blocked'); } }

const ui = {
  tab: 'today', sub: null, selDate: today(),
  liftEx: null, liftMetric: 'e1rm',
  cardioMetric: 'minutes', cardioType: 'All',
  bodyRange: 90, fuelRange: 14, fuelDate: today()
};

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1900);
}

/* ---------- data helpers ---------- */
const epley = (w, r) => r <= 1 ? w : w * (1 + r / 30);
function knownExercises() {
  const c = {};
  S.workouts.forEach(w => w.exercises.forEach(e => c[e.name] = (c[e.name] || 0) + 1));
  S.plan.forEach(p => p.exercises.forEach(e => c[e.name] = c[e.name] || 0));
  return Object.keys(c).sort((a, b) => c[b] - c[a] || a.localeCompare(b));
}
function lastSets(name) {
  for (let i = S.workouts.length - 1; i >= 0; i--) {
    const e = S.workouts[i].exercises.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (e) return e.sets;
  }
  return null;
}
const setTxt = s => `${n1(kgD(s.w))}×${s.r}`;
const waterTotal = d => sum(S.water[d] || []);
const proteinTotal = d => sum((S.protein[d] || []).map(e => e.g));
function weeksList(n) { const ws = weekStart(today()); return Array.from({ length: n }, (_, i) => addDays(ws, -7 * (n - 1 - i))); }

/* ---------- charts (inline SVG) ---------- */
function lineChart(series, { yfmt = v => n1(v), h = 180 } = {}) {
  const all = series.flatMap(s => s.pts);
  if (!all.length) return '<div class="empty">No data yet</div>';
  const W = 340, H = h, L = 40, R = 12, T = 12, B = 24;
  let x0 = Math.min(...all.map(p => p.t)), x1 = Math.max(...all.map(p => p.t));
  let y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const padY = (y1 - y0) * .15; y0 -= padY; y1 += padY;
  if (x0 === x1) { x0 -= 864e5; x1 += 864e5; }
  const X = t => L + (t - x0) / (x1 - x0) * (W - L - R);
  const Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  let g = '';
  for (let i = 0; i < 4; i++) {
    const v = y0 + (y1 - y0) * i / 3, y = Y(v);
    g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 3}" text-anchor="end">${esc(yfmt(v))}</text>`;
  }
  for (let i = 0; i < 3; i++) {
    const t = x0 + (x1 - x0) * i / 2, d = new Date(t);
    g += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}">${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text>`;
  }
  const lines = series.map(s => {
    if (!s.pts.length) return '';
    const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
    const path = s.pts.length > 1 ? `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2.2}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>` : '';
    const dots = s.dots === false ? '' : s.pts.map(p => `<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${s.pts.length > 40 ? 1.8 : 3.2}" fill="${s.color}"><title>${esc(p.label || yfmt(p.y))}</title></circle>`).join('');
    return path + dots;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}${lines}</svg>`;
}

function barChart(items, { goal = null, color = 'var(--accent)', yfmt = v => n1(v, 0), h = 170 } = {}) {
  if (!items.length) return '<div class="empty">No data yet</div>';
  const W = 340, H = h, L = 40, R = 8, T = 12, B = 24;
  let ymax = Math.max(...items.map(i => i.v), goal || 0, 1) * 1.12;
  const bw = (W - L - R) / items.length;
  const Y = v => T + (1 - v / ymax) * (H - T - B);
  let g = '';
  for (let i = 0; i <= 3; i++) {
    const v = ymax * i / 3 / 1.0, y = Y(v);
    g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 3}" text-anchor="end">${esc(yfmt(v))}</text>`;
  }
  const step = Math.ceil(items.length / 6);
  const bars = items.map((it, i) => {
    const x = L + i * bw + bw * .14, w = bw * .72, y = Y(it.v);
    const hit = goal != null && it.v >= goal;
    const lab = i % step === 0 || i === items.length - 1 ? `<text x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${esc(it.label)}</text>` : '';
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0, H - B - y).toFixed(1)}" rx="3" fill="${color}" opacity="${goal != null && !hit ? .45 : 1}"><title>${esc(it.title || yfmt(it.v))}</title></rect>${lab}`;
  }).join('');
  const gl = goal != null ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${Y(goal)}" y2="${Y(goal)}"/>` : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}${bars}${gl}</svg>`;
}

/* ---------- view pieces ---------- */
const head = (title, sub = '', right = '') => `<div class="head"><div><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>${right}</div>`;
const gearBtn = `<button class="iconbtn" data-act="settings" aria-label="Settings"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/></svg></button>`;
const backBtn = (act = 'back') => `<button class="iconbtn" data-act="${act}" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>`;
const meter = (pct, color) => `<div class="meter"><div style="width:${Math.min(100, pct * 100).toFixed(1)}%;background:${color}"></div></div>`;
const stat = (k, v, s = '', cls = '') => `<div class="stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
const chips = (opts, cur, act) => `<div class="chips">${opts.map(([v, l]) => `<button class="chip ${String(cur) === String(v) ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
const delta = (v, unit, goodDown = false) => {
  if (!Number.isFinite(v)) return '–';
  const cls = Math.abs(v) < 0.05 ? '' : ((v < 0) === goodDown ? 'up' : 'down');
  return `<span class="${cls}">${v > 0 ? '+' : ''}${n1(v)} ${unit}</span>`;
};

/* ======================= TODAY ======================= */
function workoutSummary(w) {
  return `<div class="card"><div class="row between"><h3>${esc(w.name)}</h3><button class="link bad" data-act="delworkout" data-v="${w.id}">Delete</button></div>
    ${w.exercises.map(e => `<div class="ex"><span>${esc(e.name)}</span><span class="meta">${e.sets.map(setTxt).join(', ')}</span></div>`).join('')}</div>`;
}
function planCard(di, withBtn, date) {
  const p = S.plan[di];
  return `<div class="card"><div class="row between"><h3>${esc(p.name)}</h3><span class="muted small">${p.exercises.length} exercises</span></div>
    ${p.exercises.map(e => {
      const l = lastSets(e.name);
      return `<div class="ex"><span>${esc(e.name)}<div class="hint">${e.sets} × ${esc(e.reps)}</div></span><span class="meta">${l ? 'Last<br>' + esc(setTxt(l[0])) : '<br>New'}</span></div>`;
    }).join('')}
    ${withBtn ? `<button class="btn" style="margin-top:12px" data-act="start" data-di="${di}" data-date="${date}">Start workout</button>` : ''}</div>`;
}
function viewToday() {
  const t = today(), ws = weekStart(t), sel = ui.selDate;
  const planned = S.plan.map((p, i) => ({ i, date: addDays(ws, i), p, rest: !p.exercises.length }));
  const doneOn = d => S.workouts.some(w => w.date === d);
  const nPlanned = planned.filter(x => !x.rest).length;
  const nDone = planned.filter(x => !x.rest && doneOn(x.date)).length;
  const strip = planned.map(({ i, date, p, rest }) => {
    const done = doneOn(date), missed = !done && !rest && date < t;
    const lbl = done ? '✓' : rest ? '–' : p.name.slice(0, 5);
    return `<button class="day ${date === sel ? 'sel' : ''} ${date === t ? 'today' : ''} ${done ? 'done' : ''} ${missed ? 'missed' : ''} ${rest && !done ? 'rest' : ''}" data-act="selday" data-v="${date}"><span>${DAYS[i]}</span><b>${parseD(date).getDate()}</b><i>${esc(lbl)}</i></button>`;
  }).join('');

  const logged = S.workouts.filter(w => w.date === sel);
  const di = dayIdx(sel), rest = !S.plan[di].exercises.length;
  let detail = '';
  const selLabel = sel === t ? 'Today' : fmtDate(sel, { weekday: 'long', month: 'short', day: 'numeric' });
  detail += `<h2>${esc(selLabel)}${sel === t ? ' · ' + DAYS_FULL[di] : ''}</h2>`;
  if (logged.length) detail += logged.map(workoutSummary).join('');
  else if (rest) detail += `<div class="card"><h3>Rest day</h3><p class="muted" style="margin:6px 0 12px">Recover, hydrate, hit your protein.</p><button class="btn ghost" data-act="start" data-di="-1" data-date="${sel}">Log a workout anyway</button></div>`;
  else detail += planCard(di, true, sel);
  if (logged.length) detail += `<button class="btn ghost" data-act="start" data-di="-1" data-date="${sel}">Log another workout</button>`;

  const missed = planned.filter(x => !x.rest && x.date < t && !doneOn(x.date));
  const upcoming = planned.filter(x => !x.rest && x.date > t && !doneOn(x.date));
  let week = '';
  if (missed.length) {
    week += `<h2>Missed this week</h2>` + missed.map(x => `<div class="card tight row between"><div><b>${DAYS[x.i]} · ${esc(x.p.name)}</b><div class="hint">${esc(x.p.exercises.map(e => e.name).join(', '))}</div></div><button class="btn ghost sm inline" data-act="start" data-di="${x.i}" data-date="${t}">Do today</button></div>`).join('');
  }
  week += `<h2>Rest of the week</h2>`;
  week += upcoming.length ? upcoming.map(x => `<button class="card tight" style="display:block;width:100%;text-align:left" data-act="selday" data-v="${x.date}"><div class="row between"><b>${DAYS_FULL[x.i]} · ${esc(x.p.name)}</b><span class="muted small">${x.p.exercises.length} exercises</span></div><div class="hint">${esc(x.p.exercises.map(e => e.name).join(' · '))}</div></button>`).join('')
    : `<div class="card tight muted">Nothing left on the schedule this week.</div>`;

  const lw = S.weights.length ? S.weights[S.weights.length - 1] : null;
  const wt = waterTotal(t), pr = proteinTotal(t);
  const tiles = `<div class="tiles">
    <button class="tile" data-act="gofuel"><div class="k">Water</div><div class="v num">${n1(mlD(wt), 0)}<small> / ${n1(mlD(S.settings.waterGoalMl), 0)}</small></div>${meter(wt / S.settings.waterGoalMl, 'var(--water)')}</button>
    <button class="tile" data-act="gofuel"><div class="k">Protein</div><div class="v num">${n1(pr, 0)}<small> / ${S.settings.proteinGoal}g</small></div>${meter(pr / S.settings.proteinGoal, 'var(--protein)')}</button>
    <button class="tile" data-act="tab" data-v="body"><div class="k">Weight</div><div class="v num">${lw ? n1(kgD(lw.kg)) : '–'}<small> ${wU()}</small></div></button></div>`;

  const draft = S.draft ? `<div class="card row between" style="border:1px solid var(--accent)"><div><b>Workout in progress</b><div class="hint">${esc(S.draft.name)} · ${fmtDate(S.draft.date)}</div></div><button class="btn inline sm" data-act="resume">Resume</button></div>` : '';

  return head('Today', `${fmtDate(t, { weekday: 'long', month: 'long', day: 'numeric' })} · ${nDone} of ${nPlanned} sessions done`, gearBtn)
    + draft + `<div class="strip">${strip}</div>` + tiles + detail + week
    + `<button class="btn ghost" style="margin-top:14px" data-act="plan">Edit weekly plan</button>`;
}

/* ======================= WORKOUT LOGGING ======================= */
function startWorkout(di, date) {
  const p = di >= 0 ? S.plan[di] : { name: 'Workout', exercises: [] };
  const exercises = p.exercises.map(e => {
    const last = lastSets(e.name);
    const sets = Array.from({ length: Number(e.sets) || 3 }, (_, i) => {
      const s = last ? (last[i] || last[last.length - 1]) : null;
      return { w: s ? String(n1(kgD(s.w))) : '', r: s ? String(s.r) : '', done: false };
    });
    return { name: e.name, target: `${e.sets} × ${e.reps}`, sets };
  });
  S.draft = { date, name: p.name, exercises };
  save(); ui.sub = 'workout'; render(true);
}
function viewWorkout() {
  const d = S.draft;
  const cards = d.exercises.map((ex, ei) => {
    const last = lastSets(ex.name);
    return `<div class="card"><div class="row between"><h3>${esc(ex.name)}</h3><button class="x-btn" data-act="rmex" data-e="${ei}" aria-label="Remove exercise">×</button></div>
      <div class="hint">${ex.target ? esc(ex.target) + ' · ' : ''}${last ? 'Last: ' + esc(last.map(setTxt).join(', ')) : 'No history yet'}</div>
      ${ex.sets.map((s, si) => `<div class="setrow ${s.done ? 'done' : ''}"><span class="sn">${si + 1}</span>
        <input inputmode="decimal" placeholder="${wU()}" value="${esc(s.w)}" data-inp="wset" data-e="${ei}" data-s="${si}" data-f="w" aria-label="Weight">
        <span class="x">×</span>
        <input inputmode="numeric" placeholder="reps" value="${esc(s.r)}" data-inp="wset" data-e="${ei}" data-s="${si}" data-f="r" aria-label="Reps">
        <label class="ck"><input type="checkbox" ${s.done ? 'checked' : ''} data-chg="wdone" data-e="${ei}" data-s="${si}" aria-label="Set done"><span></span></label></div>`).join('')}
      <div class="row" style="margin-top:10px"><button class="btn ghost sm inline" data-act="addset" data-e="${ei}">+ Add set</button>${ex.sets.length > 1 ? `<button class="link" data-act="rmset" data-e="${ei}" style="margin-left:auto">Remove last set</button>` : ''}</div></div>`;
  }).join('');
  return head(d.name, 'Tick each set as you finish it', backBtn())
    + `<div class="card"><label class="f">Date</label><input type="date" value="${d.date}" max="${today()}" data-chg="wdate"></div>`
    + cards
    + `<div class="card"><label class="f">Add exercise</label><div class="row"><input id="newEx" list="exlist" placeholder="e.g. Dips" autocomplete="off"><button class="btn sm inline" data-act="addex">Add</button></div><datalist id="exlist">${knownExercises().map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>`
    + `<div class="sticky"><button class="btn danger" style="width:auto;padding:13px 16px;background:var(--bg)" data-act="discard">Discard</button><button class="btn" data-act="finish">Finish workout</button></div>`;
}

/* ======================= LIFTING PROGRESS ======================= */
function viewLift() {
  const names = knownExercises().filter(n => S.workouts.some(w => w.exercises.some(e => e.name === n)));
  if (!names.length) {
    return head('Lifting', 'Progress over time') + `<div class="card empty">Finish your first workout and your strength progress will show up here.</div>
      <button class="btn" data-act="tab" data-v="today">Go to today's workout</button>`;
  }
  if (!ui.liftEx || !names.includes(ui.liftEx)) ui.liftEx = names[0];
  const ex = ui.liftEx, m = ui.liftMetric;
  const byDate = {};
  S.workouts.forEach(w => w.exercises.filter(e => e.name === ex).forEach(e => {
    const o = byDate[w.date] || (byDate[w.date] = { top: 0, e1: 0, vol: 0 });
    e.sets.forEach(s => { o.top = Math.max(o.top, s.w); o.e1 = Math.max(o.e1, epley(s.w, s.r)); o.vol += s.w * s.r; });
  }));
  const dates = Object.keys(byDate).sort();
  const val = o => m === 'vol' ? kgD(o.vol) : kgD(m === 'top' ? o.top : o.e1);
  const pts = dates.map(d => ({ t: parseD(d).getTime(), y: val(byDate[d]), label: `${fmtDate(d)}: ${n1(val(byDate[d]), 0)} ${wU()}` }));
  let bestW = 0, bestR = 0, bestE = 0;
  S.workouts.forEach(w => w.exercises.filter(e => e.name === ex).forEach(e => e.sets.forEach(s => {
    if (s.w > bestW || (s.w === bestW && s.r > bestR)) { bestW = s.w; bestR = s.r; }
    bestE = Math.max(bestE, epley(s.w, s.r));
  })));
  const first = pts[0]?.y, lastv = pts[pts.length - 1]?.y;
  const unitLbl = m === 'vol' ? `${wU()} total volume` : m === 'top' ? `top set weight (${wU()})` : `estimated 1-rep max (${wU()})`;

  const wk = weeksList(8).map(ws => ({
    label: fmtDate(ws, { month: 'numeric', day: 'numeric' }),
    v: S.workouts.filter(w => w.date >= ws && w.date < addDays(ws, 7)).length
  }));
  const hist = S.workouts.slice(-12).reverse().map(w => `<details class="card"><summary class="row between"><div><b>${esc(w.name)}</b><div class="hint">${fmtDate(w.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${w.exercises.length} exercises</div></div><span class="muted">›</span></summary>
    <div style="margin-top:8px">${w.exercises.map(e => `<div class="ex"><span>${esc(e.name)}</span><span class="meta">${e.sets.map(setTxt).join(', ')}</span></div>`).join('')}</div>
    <button class="link bad" style="margin-top:8px" data-act="delworkout" data-v="${w.id}">Delete workout</button></details>`).join('');

  return head('Lifting', 'Progress over time')
    + `<select data-chg="liftex" aria-label="Exercise">${names.map(n => `<option ${n === ex ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`
    + `<div style="height:10px"></div>` + chips([['e1rm', 'Est. 1RM'], ['top', 'Top weight'], ['vol', 'Volume']], m, 'liftmetric')
    + `<div class="stats">${stat('Best set', `${n1(kgD(bestW))}×${bestR}`, wU())}${stat('Est. 1RM', n1(kgD(bestE), 0), wU())}${stat('Change', delta(lastv - first, m === 'vol' ? '' : wU()), `${dates.length} session${dates.length === 1 ? '' : 's'}`)}</div>`
    + `<div class="card">${lineChart([{ pts, color: 'var(--accent)' }], { yfmt: v => n1(v, 0) })}<div class="hint" style="text-align:center">${esc(unitLbl)}</div></div>`
    + `<h2>Workouts per week</h2><div class="card">${barChart(wk, { yfmt: v => n1(v, 0), h: 140 })}</div>`
    + `<h2>History</h2>${hist}`;
}

/* ======================= CARDIO ======================= */
const CARDIO_TYPES = ['Run', 'Walk', 'Bike', 'Row', 'Swim', 'Elliptical', 'Stair', 'Other'];
function viewCardio() {
  const t = today(), ws = weekStart(t);
  const types = ['All', ...CARDIO_TYPES.filter(x => S.cardio.some(c => c.type === x))];
  if (!types.includes(ui.cardioType)) ui.cardioType = 'All';
  const list = S.cardio.filter(c => ui.cardioType === 'All' || c.type === ui.cardioType);
  const thisWeek = S.cardio.filter(c => c.date >= ws);
  const wkMin = sum(thisWeek.map(c => c.min)), wkKm = sum(thisWeek.map(c => c.km || 0));

  const m = ui.cardioMetric;
  let chartHtml, note = '';
  if (m === 'pace') {
    const pts = list.filter(c => c.km > 0).map(c => ({ t: parseD(c.date).getTime(), y: c.min / kmD(c.km), label: `${fmtDate(c.date)} ${c.type}: ${fmtPace(c.min / kmD(c.km))} /${dU()}` }));
    chartHtml = lineChart([{ pts, color: 'var(--cardio)' }], { yfmt: fmtPace });
    note = `Pace per ${dU()} (lower is faster)${ui.cardioType === 'All' ? ' — pick one activity for a cleaner comparison' : ''}`;
  } else {
    const items = weeksList(10).map(w0 => {
      const es = list.filter(c => c.date >= w0 && c.date < addDays(w0, 7));
      const v = m === 'minutes' ? sum(es.map(c => c.min)) : kmD(sum(es.map(c => c.km || 0)));
      return { label: fmtDate(w0, { month: 'numeric', day: 'numeric' }), v, title: `Week of ${fmtDate(w0)}: ${n1(v, 0)}` };
    });
    chartHtml = barChart(items, { color: 'var(--cardio)', yfmt: v => n1(v, m === 'minutes' ? 0 : 1) });
    note = m === 'minutes' ? 'Minutes per week' : `${dU()} per week`;
  }
  const recent = S.cardio.slice(-15).reverse().map(c => `<div class="list-item"><div><b>${esc(c.type)}</b> · ${n1(c.min, 0)} min${c.km ? ` · ${n1(kmD(c.km), 2)} ${dU()}` : ''}${c.km ? `<div class="hint">${fmtPace(c.min / kmD(c.km))} /${dU()}${c.notes ? ' · ' + esc(c.notes) : ''}</div>` : (c.notes ? `<div class="hint">${esc(c.notes)}</div>` : '')}</div>
    <div class="row"><span class="muted small">${fmtDate(c.date)}</span><button class="x-btn" data-act="delcardio" data-v="${c.id}" aria-label="Delete">×</button></div></div>`).join('');

  return head('Cardio', 'Log sessions and watch progress')
    + `<div class="card"><div class="fields">
        <div><label class="f">Activity</label><select id="cType">${CARDIO_TYPES.map(x => `<option ${x === (S._lastCardio || 'Run') ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div><label class="f">Date</label><input type="date" id="cDate" value="${t}" max="${t}"></div>
        <div><label class="f">Minutes</label><input id="cMin" inputmode="decimal" placeholder="30"></div>
        <div><label class="f">Distance (${dU()}, optional)</label><input id="cDist" inputmode="decimal" placeholder="3.1"></div>
        <div class="span2"><label class="f">Notes (optional)</label><input id="cNotes" placeholder="Felt strong, hills…"></div>
      </div><button class="btn" style="margin-top:12px" data-act="addcardio">Log cardio</button></div>`
    + `<div class="stats">${stat('This week', `${thisWeek.length}`, 'sessions')}${stat('Time', n1(wkMin, 0), 'minutes')}${stat('Distance', n1(kmD(wkKm)), dU())}</div>`
    + chips(types.map(x => [x, x]), ui.cardioType, 'ctype')
    + chips([['minutes', 'Minutes'], ['distance', 'Distance'], ['pace', 'Pace']], m, 'cmetric')
    + `<div class="card">${chartHtml}<div class="hint" style="text-align:center">${esc(note)}</div></div>`
    + (recent ? `<h2>Recent</h2><div class="card">${recent}</div>` : '');
}

/* ======================= BODY WEIGHT ======================= */
function viewBody() {
  const t = today(), W = S.weights;
  const cut = ui.bodyRange ? addDays(t, -ui.bodyRange) : '0000-00-00';
  const sh = W.filter(x => x.date >= cut);
  const pts = sh.map(x => ({ t: parseD(x.date).getTime(), y: kgD(x.kg), label: `${fmtDate(x.date)}: ${n1(kgD(x.kg))} ${wU()}` }));
  const avg = W.map(x => {
    const win = W.filter(y => y.date <= x.date && y.date > addDays(x.date, -7));
    return { date: x.date, kg: sum(win.map(y => y.kg)) / win.length };
  }).filter(x => x.date >= cut).map(x => ({ t: parseD(x.date).getTime(), y: kgD(x.kg), label: `7-day avg: ${n1(kgD(x.kg))}` }));
  const latest = W[W.length - 1];
  const since = days => { if (!latest) return NaN; const ref = [...W].reverse().find(x => x.date <= addDays(latest.date, -days)); return ref ? kgD(latest.kg - ref.kg) : NaN; };
  const vals = sh.map(x => kgD(x.kg));
  const list = [...W].reverse().slice(0, 12).map(x => `<div class="list-item"><span>${fmtDate(x.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span><div class="row"><b class="num">${n1(kgD(x.kg))} ${wU()}</b><button class="x-btn" data-act="delweight" data-v="${x.id}" aria-label="Delete">×</button></div></div>`).join('');
  return head('Weight', 'Track your trend')
    + `<div class="card"><div class="fields"><div><label class="f">Weight (${wU()})</label><input id="wIn" inputmode="decimal" placeholder="${latest ? n1(kgD(latest.kg)) : '180'}"></div><div><label class="f">Date</label><input type="date" id="wDate" value="${t}" max="${t}"></div></div><button class="btn" style="margin-top:12px" data-act="addweight">Save weight</button></div>`
    + `<div class="stats">${stat('Current', latest ? n1(kgD(latest.kg)) : '–', wU())}${stat('vs 7 days', delta(since(7), wU(), true), '')}${stat('vs 30 days', delta(since(30), wU(), true), '')}</div>`
    + chips([[30, '30d'], [90, '90d'], [365, '1y'], [0, 'All']], ui.bodyRange, 'brange')
    + `<div class="card">${lineChart([{ pts, color: 'var(--body)', w: 1.6 }, { pts: avg, color: 'var(--accent)', dots: false, w: 2.6 }].filter(s => s.pts.length), { yfmt: v => n1(v, 0) })}
       <div class="legend"><span><i style="background:var(--body)"></i>Daily</span><span><i style="background:var(--accent)"></i>7-day average</span>${vals.length ? `<span style="margin-left:auto">Low ${n1(Math.min(...vals))} · High ${n1(Math.max(...vals))}</span>` : ''}</div></div>`
    + (list ? `<h2>Entries</h2><div class="card">${list}</div>` : '');
}

/* ======================= FUEL (water + protein) ======================= */
function streak(totalFn, goal) {
  let d = today(), n = 0;
  if (totalFn(d) < goal) d = addDays(d, -1);
  while (totalFn(d) >= goal && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}
function fuelChart(totalFn, goal, color, conv) {
  const n = ui.fuelRange, end = ui.fuelDate;
  const items = Array.from({ length: n }, (_, i) => {
    const d = addDays(end, -(n - 1 - i)), v = conv(totalFn(d));
    return { label: n <= 14 ? DAYS[dayIdx(d)][0] + parseD(d).getDate() : fmtDate(d, { month: 'numeric', day: 'numeric' }), v, title: `${fmtDate(d)}: ${n1(v, 0)}` };
  });
  const vals = items.map(i => i.v), g = conv(goal);
  const hit = vals.filter(v => v >= g).length;
  return { svg: barChart(items, { goal: g, color }), avg: sum(vals) / vals.length, hit, n };
}
function viewFuel() {
  const d = ui.fuelDate, t = today();
  const wt = waterTotal(d), wg = S.settings.waterGoalMl, pt = proteinTotal(d), pg = S.settings.proteinGoal;
  const wq = imp() ? [8, 16, 24] : [250, 500, 750];
  const pq = [10, 20, 30, 40];
  const wc = fuelChart(waterTotal, wg, 'var(--water)', mlD), pc = fuelChart(proteinTotal, pg, 'var(--protein)', x => x);
  const pEntries = (S.protein[d] || []).map((e, i) => `<div class="list-item"><span>${esc(e.label || 'Protein')}</span><div class="row"><b class="num">${n1(e.g, 0)} g</b><button class="x-btn" data-act="delprotein" data-i="${i}" aria-label="Delete">×</button></div></div>`).join('');

  return head('Fuel', d === t ? 'Water and protein today' : fmtDate(d, { weekday: 'long', month: 'short', day: 'numeric' }))
    + `<div class="row" style="margin-bottom:10px"><input type="date" value="${d}" max="${t}" data-chg="fueldate" style="flex:1"><button class="btn ghost sm inline" data-act="fueltoday">Today</button></div>`
    + chips([[7, '7 days'], [14, '14 days'], [30, '30 days']], ui.fuelRange, 'frange')

    // water
    + `<div class="card"><div class="row between"><h3 style="color:var(--water)">Water</h3><span class="muted small">Goal ${n1(mlD(wg), 0)} ${vU()}</span></div>
        <div class="big num" style="margin-top:8px">${n1(mlD(wt), 0)}<small> ${vU()}</small></div>${meter(wt / wg, 'var(--water)')}
        <div class="row" style="margin-top:12px;flex-wrap:wrap">${wq.map(q => `<button class="btn ghost sm inline" data-act="addwater" data-v="${q}">+${q} ${vU()}</button>`).join('')}</div>
        <div class="row" style="margin-top:8px"><input id="wCustom" inputmode="decimal" placeholder="Custom ${vU()}"><button class="btn ghost sm inline" data-act="addwater">Add</button>${(S.water[d] || []).length ? `<button class="link" data-act="undowater" style="margin-left:4px">Undo</button>` : ''}</div>
        <div style="margin-top:14px">${wc.svg}</div>
        <div class="stats" style="margin:10px 0 0">${stat('Average', n1(wc.avg, 0), vU() + '/day')}${stat('Goal hit', `${wc.hit}/${wc.n}`, 'days')}${stat('Streak', streak(waterTotal, wg), 'days')}</div></div>`

    // protein
    + `<div class="card"><div class="row between"><h3 style="color:var(--protein)">Protein</h3><span class="muted small">Goal ${pg} g</span></div>
        <div class="big num" style="margin-top:8px">${n1(pt, 0)}<small> g</small></div>${meter(pt / pg, 'var(--protein)')}
        <div class="row" style="margin-top:12px;flex-wrap:wrap">${pq.map(q => `<button class="btn ghost sm inline" data-act="addprotein" data-v="${q}">+${q} g</button>`).join('')}</div>
        <div class="row" style="margin-top:8px"><input id="pCustom" inputmode="decimal" placeholder="Grams"><input id="pLabel" placeholder="What? (optional)"><button class="btn ghost sm inline" data-act="addprotein">Add</button></div>
        ${pEntries ? `<div style="margin-top:10px">${pEntries}</div>` : ''}
        <div style="margin-top:14px">${pc.svg}</div>
        <div class="stats" style="margin:10px 0 0">${stat('Average', n1(pc.avg, 0), 'g/day')}${stat('Goal hit', `${pc.hit}/${pc.n}`, 'days')}${stat('Streak', streak(proteinTotal, pg), 'days')}</div></div>`

    + `<div class="card"><h3>Goals</h3><div class="fields" style="margin-top:8px"><div><label class="f">Water (${vU()})</label><input id="gWater" inputmode="decimal" value="${n1(mlD(wg), 0)}"></div><div><label class="f">Protein (g)</label><input id="gProtein" inputmode="decimal" value="${pg}"></div></div><button class="btn ghost" style="margin-top:10px" data-act="savegoals">Save goals</button></div>`;
}

/* ======================= PLAN EDITOR ======================= */
function viewPlan() {
  return head('Weekly plan', 'Name each day and list its exercises. Leave empty for a rest day.', backBtn())
    + S.plan.map((p, di) => `<div class="card"><label class="f">${DAYS_FULL[di]}</label><input value="${esc(p.name)}" data-inp="pname" data-d="${di}" placeholder="Day name (e.g. Push)">
      ${p.exercises.map((e, ei) => `<div class="planrow"><input value="${esc(e.name)}" data-inp="pex" data-d="${di}" data-e="${ei}" data-f="name" placeholder="Exercise"><input value="${esc(e.sets)}" inputmode="numeric" data-inp="pex" data-d="${di}" data-e="${ei}" data-f="sets" placeholder="Sets" aria-label="Sets"><input value="${esc(e.reps)}" data-inp="pex" data-d="${di}" data-e="${ei}" data-f="reps" placeholder="Reps" aria-label="Reps"><button class="x-btn" data-act="plandelex" data-d="${di}" data-e="${ei}" aria-label="Remove">×</button></div>`).join('')}
      <div class="row" style="margin-top:10px"><input id="pnew${di}" list="exlist" placeholder="Add exercise" autocomplete="off"><button class="btn ghost sm inline" data-act="planaddex" data-d="${di}">Add</button></div></div>`).join('')
    + `<datalist id="exlist">${knownExercises().map(n => `<option value="${esc(n)}">`).join('')}</datalist>`
    + `<button class="btn" data-act="back">Done</button>`;
}

/* ======================= SETTINGS ======================= */
function viewSettings() {
  return head('Settings', '', backBtn())
    + `<div class="card"><h3>Units</h3><p class="muted small" style="margin:4px 0 10px">Your data is converted, nothing is lost when you switch.</p>
        ${chips([['imperial', 'lb · oz · mi'], ['metric', 'kg · ml · km']], S.settings.units, 'units')}</div>`
    + `<div class="card"><h3>Backup</h3><p class="muted small" style="margin:4px 0 10px">Data is stored only on this device. Export a backup now and then, especially before clearing browser data or switching phones.</p>
        <div class="stack"><button class="btn ghost" data-act="export">Export backup file</button><button class="btn ghost" data-act="copyexport">Copy backup to clipboard</button>
        <label class="btn ghost" style="cursor:pointer">Import backup file<input type="file" accept="application/json,.json" data-chg="import" style="display:none"></label></div></div>`
    + `<div class="card"><h3>Reset</h3><p class="muted small" style="margin:4px 0 10px">Deletes all logged data on this device.</p><button class="btn danger" data-act="reset">Erase everything</button></div>`;
}

/* ======================= render + events ======================= */
function render(top = false) {
  const box = $('#app'), y = box.scrollTop;
  let html;
  if (ui.sub === 'workout' && S.draft) html = viewWorkout();
  else if (ui.sub === 'plan') html = viewPlan();
  else if (ui.sub === 'settings') html = viewSettings();
  else { ui.sub = null; html = { today: viewToday, lift: viewLift, cardio: viewCardio, body: viewBody, fuel: viewFuel }[ui.tab](); }
  document.body.dataset.sub = ui.sub || '';
  box.innerHTML = html;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', !ui.sub && b.dataset.v === ui.tab));
  box.scrollTop = top ? 0 : y;
}
const num = id => parseFloat(String($(id)?.value ?? '').replace(',', '.'));

const A = {
  tab(el) { ui.tab = el.dataset.v; ui.sub = null; render(true); },
  gofuel() { ui.tab = 'fuel'; ui.fuelDate = today(); render(true); },
  settings() { ui.sub = 'settings'; render(true); },
  plan() { ui.sub = 'plan'; render(true); },
  back() { ui.sub = null; render(true); },
  selday(el) { ui.selDate = el.dataset.v; ui.tab = 'today'; render(); },

  /* workouts */
  start(el) {
    if (S.draft && !confirm('You have a workout in progress. Replace it?')) return;
    startWorkout(Number(el.dataset.di), el.dataset.date);
  },
  resume() { ui.sub = 'workout'; render(true); },
  addset(el) {
    const ex = S.draft.exercises[+el.dataset.e], l = ex.sets[ex.sets.length - 1];
    ex.sets.push({ w: l ? l.w : '', r: l ? l.r : '', done: false }); save(); render();
  },
  rmset(el) { const ex = S.draft.exercises[+el.dataset.e]; if (ex.sets.length > 1) ex.sets.pop(); save(); render(); },
  rmex(el) { if (!confirm('Remove this exercise from the workout?')) return; S.draft.exercises.splice(+el.dataset.e, 1); save(); render(); },
  addex() {
    const name = $('#newEx').value.trim(); if (!name) return;
    const last = lastSets(name);
    const sets = last ? last.map(s => ({ w: String(n1(kgD(s.w))), r: String(s.r), done: false })) : [{ w: '', r: '', done: false }, { w: '', r: '', done: false }, { w: '', r: '', done: false }];
    S.draft.exercises.push({ name, target: '', sets }); save(); render();
  },
  discard() { if (!confirm('Discard this workout?')) return; S.draft = null; save(); ui.sub = null; render(true); },
  finish() {
    const d = S.draft, exs = [];
    d.exercises.forEach(ex => {
      const sets = ex.sets.filter(s => s.done && parseFloat(s.r) > 0)
        .map(s => ({ w: kgS(parseFloat(String(s.w).replace(',', '.')) || 0), r: Math.round(parseFloat(s.r)) }));
      if (sets.length) exs.push({ name: ex.name, sets });
    });
    if (!exs.length) return toast('Tick off at least one completed set');
    S.workouts.push({ id: uid(), date: d.date, name: d.name, exercises: exs });
    S.workouts.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    S.draft = null; save(); ui.sub = null; ui.tab = 'today'; ui.selDate = d.date; render(true); toast('Workout saved 💪');
  },
  delworkout(el) { if (!confirm('Delete this workout?')) return; S.workouts = S.workouts.filter(w => w.id !== el.dataset.v); save(); render(); },
  liftmetric(el) { ui.liftMetric = el.dataset.v; render(); },

  /* plan editor */
  plandelex(el) { S.plan[+el.dataset.d].exercises.splice(+el.dataset.e, 1); save(); render(); },
  planaddex(el) {
    const d = +el.dataset.d, inp = $('#pnew' + d), name = inp.value.trim(); if (!name) return;
    S.plan[d].exercises.push({ name, sets: 3, reps: '8-12' });
    if (/^rest$/i.test(S.plan[d].name)) S.plan[d].name = 'Workout';
    save(); render();
  },

  /* cardio */
  addcardio() {
    const min = num('#cMin'); if (!(min > 0)) return toast('Enter the minutes');
    const dist = num('#cDist'), type = $('#cType').value;
    S._lastCardio = type;
    S.cardio.push({ id: uid(), date: $('#cDate').value || today(), type, min, km: dist > 0 ? kmS(dist) : 0, notes: $('#cNotes').value.trim() });
    S.cardio.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    save(); render(); toast('Cardio logged');
  },
  delcardio(el) { if (!confirm('Delete this entry?')) return; S.cardio = S.cardio.filter(c => c.id !== el.dataset.v); save(); render(); },
  ctype(el) { ui.cardioType = el.dataset.v; render(); },
  cmetric(el) { ui.cardioMetric = el.dataset.v; render(); },

  /* weight */
  addweight() {
    const v = num('#wIn'); if (!(v > 0)) return toast('Enter your weight');
    const date = $('#wDate').value || today();
    S.weights = S.weights.filter(w => w.date !== date);
    S.weights.push({ id: uid(), date, kg: kgS(v) });
    S.weights.sort((a, b) => a.date < b.date ? -1 : 1);
    save(); render(); toast('Weight saved');
  },
  delweight(el) { S.weights = S.weights.filter(w => w.id !== el.dataset.v); save(); render(); },
  brange(el) { ui.bodyRange = Number(el.dataset.v); render(); },

  /* fuel */
  addwater(el) {
    let v = el.dataset.v ? Number(el.dataset.v) : num('#wCustom');
    if (!(v > 0)) return toast('Enter an amount');
    (S.water[ui.fuelDate] ||= []).push(mlS(v)); save(); render();
  },
  undowater() { const a = S.water[ui.fuelDate]; if (a) a.pop(); save(); render(); },
  addprotein(el) {
    const g = el.dataset.v ? Number(el.dataset.v) : num('#pCustom');
    if (!(g > 0)) return toast('Enter grams');
    const label = el.dataset.v ? '' : ($('#pLabel').value.trim());
    (S.protein[ui.fuelDate] ||= []).push({ g, label }); save(); render();
  },
  delprotein(el) { S.protein[ui.fuelDate].splice(+el.dataset.i, 1); save(); render(); },
  frange(el) { ui.fuelRange = Number(el.dataset.v); render(); },
  fueltoday() { ui.fuelDate = today(); render(); },
  savegoals() {
    const w = num('#gWater'), p = num('#gProtein');
    if (w > 0) S.settings.waterGoalMl = mlS(w);
    if (p > 0) S.settings.proteinGoal = p;
    save(); render(); toast('Goals saved');
  },

  /* settings */
  units(el) { S.settings.units = el.dataset.v; save(); render(); },
  export() {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `gym-backup-${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  copyexport() { navigator.clipboard?.writeText(JSON.stringify(S)).then(() => toast('Backup copied'), () => toast('Copy failed')); },
  reset() {
    if (!confirm('Erase ALL data on this device? This cannot be undone.')) return;
    S = defaults(); save(); ui.sub = null; ui.tab = 'today'; render(true); toast('All data erased');
  }
};
const C = {
  wdone(el) {
    const s = S.draft.exercises[+el.dataset.e].sets[+el.dataset.s]; s.done = el.checked; save();
    el.closest('.setrow').classList.toggle('done', el.checked);
  },
  wdate(el) { if (el.value) { S.draft.date = el.value; save(); } },
  liftex(el) { ui.liftEx = el.value; render(); },
  fueldate(el) { if (el.value) { ui.fuelDate = el.value; render(); } },
  import(el) {
    const f = el.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const j = JSON.parse(r.result);
        if (!j || !Array.isArray(j.workouts) || !j.settings) throw new Error('bad file');
        if (!confirm('Replace everything on this device with the backup?')) return;
        const d = defaults(); S = { ...d, ...j, settings: { ...d.settings, ...j.settings } };
        save(); ui.sub = null; render(true); toast('Backup restored');
      } catch (e) { toast('That is not a valid backup file'); }
    };
    r.readAsText(f);
  }
};
const I = {
  wset(el) { const s = S.draft.exercises[+el.dataset.e].sets[+el.dataset.s]; s[el.dataset.f] = el.value; save(); },
  pname(el) { S.plan[+el.dataset.d].name = el.value; save(); },
  pex(el) {
    const e = S.plan[+el.dataset.d].exercises[+el.dataset.e], f = el.dataset.f;
    e[f] = f === 'sets' ? (parseInt(el.value) || 0) : el.value; save();
  }
};

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (t && A[t.dataset.act]) A[t.dataset.act](t, e);
});
document.addEventListener('change', e => {
  const t = e.target.closest('[data-chg]');
  if (t && C[t.dataset.chg]) C[t.dataset.chg](t, e);
});
document.addEventListener('input', e => {
  const t = e.target.closest('[data-inp]');
  if (t && I[t.dataset.inp]) I[t.dataset.inp](t, e);
});

// Resume an unfinished workout automatically after a refresh / app switch.
if (S.draft) ui.selDate = today();
render(true);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => { });
}
