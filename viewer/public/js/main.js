// Wiring: data loading, layer panel, selection, info panel, search, quiz, toolbar.
import { Scene3D, webglAvailable } from './scene.js';
import { parseCsv, Names, displayName, sideText } from './names.js';
import { buildIndex, search } from './search.js';
import { correctionLinks } from './feedback.js';
import { REGIONS, buildPool, nextQuestion, Missed, isCorrectClick, termOf } from './quiz.js';

const LAYERS = [
  { key: 'skelet', label: 'Skelet', color: '#e3d9bd' },
  { key: 'zglobovi', label: 'Zglobovi i ligamenti', color: '#ccdbe6' },
  { key: 'misici', label: 'Mišići', color: '#b03833' },
  { key: 'krvni', label: 'Krvni sudovi', color: '#c71f29' },
  { key: 'nervi', label: 'Nervni sistem i čula', color: '#edcc4d' },
  { key: 'organi', label: 'Unutrašnji organi', color: '#cc8c80' },
  { key: 'limfni', label: 'Limfni sistem', color: '#73b373' },
];
const LAYER_LABEL = Object.fromEntries(LAYERS.map(l => [l.key, l.label]));
const STATUS_TEXT = { confirmed: 'potvrđen', derived: 'izveden', unconfirmed: 'nije potvrđen' };
const COLOR = { select: '#ffb341', ok: '#4fcf7a', bad: '#ff5a6b' };

const $ = (s) => document.querySelector(s);
const NARROW = window.matchMedia('(max-width: 820px)');
const COARSE = window.matchMedia('(pointer: coarse)');
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const state = {
  mode: 'explore', on: new Set(), layerState: {}, multi: true, pins: true, labels: true, fascia: false,
  selected: null, isolated: null, hidden: new Set(),
  quiz: { scope: 'all', mode: 'find', lang: 'la', onlyMissed: false, q: null, answered: false, right: 0, total: 0,
          last: null, feedback: '', reveal: null },
};
let structures = [], landmarks = [], names = new Names([]), scene, index = [], missed;
const byId = new Map(), lmById = new Map(), lmByBone = new Map();

// ---- helpers ---------------------------------------------------------------
function fatal(msg) { const f = $('#fatal'); f.textContent = msg; f.hidden = false; }
function nameHtml(d) { return esc(d.primary) + (d.status === 'unconfirmed' ? '<span class="q" title="Srpski naziv nije potvrđen">?</span>' : ''); }
function isFascia(s) { return s.layer === 'misici' && /fascia/i.test(s.en); }
function selectedBoneId() {
  const s = state.selected;
  if (!s) return null;
  return s.kind === 'landmark' ? lmById.get(s.id).bone : s.id;
}

function isVisible(id, layer) {
  if (!state.on.has(layer)) return false;
  if (state.isolated) return id === state.isolated;
  if (state.hidden.has(id)) return false;
  const s = byId.get(id);
  if (s && !state.fascia && isFascia(s)) return false;
  return true;
}
function refreshVisibility() { scene.applyVisibility(isVisible); refreshPins(); }

// ---- layers ----------------------------------------------------------------
function renderLayers() {
  $('#layer-list').innerHTML = LAYERS.map(l => {
    const st = state.layerState[l.key];
    const note = st === 'loading' ? '<span class="state">učitavanje…</span>'
      : st === 'error' ? '<span class="state err">nije dostupno</span>' : '';
    return `<li><label><input type="checkbox" data-layer="${l.key}" ${state.on.has(l.key) ? 'checked' : ''}>
      <span class="dot" style="background:${l.color}"></span>${esc(l.label)}${note}</label></li>`;
  }).join('');
}

async function setLayer(key, on) {
  if (!on) { state.on.delete(key); renderLayers(); refreshVisibility(); return; }
  if (!state.multi) state.on.clear();
  state.on.add(key);
  if (state.layerState[key] !== 'ready') state.layerState[key] = 'loading';
  renderLayers();
  try {
    await scene.loadLayer(key);
    state.layerState[key] = 'ready';
  } catch (e) {
    console.error('Layer failed to load:', key, e);
    state.layerState[key] = 'error';
    state.on.delete(key);
  }
  renderLayers();
  refreshVisibility();
}

// ---- selection ---------------------------------------------------------------
function refreshPins() {
  if (state.mode === 'quiz') return refreshQuizPins();
  const bone = selectedBoneId();
  const list = bone && state.pins && lmByBone.has(bone) && isVisible(bone, byId.get(bone).layer) ? lmByBone.get(bone) : [];
  scene.setPins(list, state.selected && state.selected.kind === 'landmark' ? state.selected.id : null, pinRadius(bone));
}
function pinRadius(bone) {
  const r = Math.min(0.0055, Math.max(0.0012, (scene.sizeOf(bone) || 0.3) * 0.008));
  return COARSE.matches ? r * 1.5 : r;      // larger targets for fingers
}

// fly: 'none' keeps the camera where it is; 'frame' zooms to the structure. Landmarks always fly.
function select(sel, { fly = 'none' } = {}) {
  state.selected = sel;
  const bone = selectedBoneId();
  scene.setHighlight(bone ? [{ id: bone, color: COLOR.select }] : []);
  refreshPins();
  renderInfo();
  if (!sel) return;
  if (sel.kind === 'landmark') scene.flyToPoint(lmById.get(sel.id).pos, bone);
  else if (fly === 'frame') scene.flyToStructure(sel.id, 1.5);
}

function showAll() {
  state.isolated = null; state.hidden.clear();
  refreshVisibility(); renderInfo();
}

// ---- info panel --------------------------------------------------------------
function landmarkListHtml(bone, activeId) {
  const list = lmByBone.get(bone) || [];
  if (!list.length) return '';
  const rows = list.map(l => {
    const d = displayName(l, names);
    return `<li data-lm="${l.id}" class="${l.id === activeId ? 'active' : ''}">${nameHtml(d)}${d.secondary ? `<small>${esc(d.secondary)}</small>` : ''}</li>`;
  }).join('');
  return `<h3>Obeležja (${list.length})</h3><ul class="lm-list">${rows}</ul>`;
}

// Small "suggest a correction" link shown next to every name's status.
function fixHtml(d, rec) {
  const where = rec.bone ? `${displayName(byId.get(rec.bone), names).primary} (obeležje)` : LAYER_LABEL[rec.layer];
  const { issue, form } = correctionLinks(rec, d, where);
  const text = d.hasSr ? 'predloži ispravku' : 'predloži naziv';
  if (!form) return `<a class="fix" href="${esc(issue)}" target="_blank" rel="noopener">${text}</a>`;
  return `<a class="fix" href="${esc(form)}" target="_blank" rel="noopener">${text}</a>`
    + ` <a class="fix alt" href="${esc(issue)}" target="_blank" rel="noopener" title="Predlog preko GitHub-a">(GitHub)</a>`;
}

function statusHtml(d, rec) {
  if (d.hasSr) {
    return `<p class="meta">Srpski naziv: ${STATUS_TEXT[d.status] || d.status}${d.alt ? ` · Takođe: ${esc(d.alt)}` : ''} · ${fixHtml(d, rec)}</p>`;
  }
  return `<p class="meta">Srpski naziv još nije unet. · ${fixHtml(d, rec)}</p>`;
}

// Phone layout: the info panel is a bottom sheet with a handle that collapses it.
const HANDLE = '<button class="sheet-handle" data-do="sheet">prikaži / sakrij</button>';
function syncSheet() {
  const show = state.mode === 'quiz' || !!state.selected || !!state.isolated || state.hidden.size > 0;
  document.body.classList.toggle('has-info', show);
  if (!show) document.body.classList.remove('info-collapsed');
  $('#info').insertAdjacentHTML('afterbegin', HANDLE);
}

function renderInfo() {
  if (state.mode === 'quiz') return renderQuiz();
  const el = $('#info');
  const sel = state.selected;
  if (!sel) {
    el.innerHTML = `<p class="placeholder">Klikni na kost ili drugu strukturu da vidiš naziv.</p>
      <p class="placeholder">Kada izabereš kost, na njoj se pojavljuju obeležja (narandžaste tačke). Klikni na tačku ili na naziv u listi.</p>
      ${state.isolated || state.hidden.size ? '<div class="actions"><button data-do="showall">Prikaži sve</button></div>' : ''}`;
    return syncSheet();
  }
  const boneId = selectedBoneId();
  const bone = byId.get(boneId);
  const bd = displayName(bone, names);
  let head;
  if (sel.kind === 'landmark') {
    const l = lmById.get(sel.id);
    const d = displayName(l, names);
    head = `<span class="chip">Obeležje</span>${bone.side !== 'm' ? `<span class="chip">${sideText(bone.side)}</span>` : ''}
      <p class="name">${nameHtml(d)}</p>${d.secondary ? `<p class="latin">${esc(d.secondary)}</p>` : ''}
      ${statusHtml(d, l)}
      <p class="meta">Na kosti: <span class="link" data-do="bone">${esc(bd.primary)}</span></p>`;
  } else {
    head = `<span class="chip">${esc(LAYER_LABEL[bone.layer])}</span>${bone.side !== 'm' ? `<span class="chip">${sideText(bone.side)}</span>` : ''}
      <p class="name">${nameHtml(bd)}</p>${bd.secondary ? `<p class="latin">${esc(bd.secondary)}</p>` : ''}
      ${statusHtml(bd, bone)}`;
  }
  el.innerHTML = `<div class="head">${head}</div>
    <div class="actions">
      <button data-do="isolate">${state.isolated === boneId ? 'Prikaži sve' : 'Izdvoj'}</button>
      <button data-do="hide">Sakrij</button>
      <button data-do="frame">Približi</button>
    </div>
    ${landmarkListHtml(boneId, sel.kind === 'landmark' ? sel.id : null)}`;
  syncSheet();
  const active = el.querySelector('.lm-list .active');
  if (active && !NARROW.matches) active.scrollIntoView({ block: 'nearest' });
  if (NARROW.matches) el.scrollTop = 0;
}

function onInfoClick(e) {
  const lm = e.target.closest('[data-lm]');
  if (lm && state.mode === 'explore') return select({ kind: 'landmark', id: lm.dataset.lm });
  const act = e.target.closest('[data-do]');
  if (!act) return;
  const bone = selectedBoneId();
  switch (act.dataset.do) {
    case 'sheet': return document.body.classList.toggle('info-collapsed');
    case 'showall': return showAll();
    case 'bone': return select({ kind: 'structure', id: bone }, { fly: 'frame' });
    case 'frame': return scene.flyToStructure(bone, 1.2);
    case 'hide': state.hidden.add(bone); select(null); return refreshVisibility();
    case 'isolate':
      if (state.isolated === bone) return showAll();
      state.isolated = bone; refreshVisibility(); renderInfo(); return scene.flyToStructure(bone, 1.2);
  }
}

// ---- overlay labels ----------------------------------------------------------
const labelEls = new Map();
let pinLabelEl;
function updateOverlay() {
  // bone name tags make sense only while the bones are not covered by muscles
  const show = state.labels && state.mode === 'explore' && !state.isolated && state.on.has('skelet') && !state.on.has('misici');
  const axisX = show ? scene.project([0, 1, 0]).x : 0;
  for (const [id, el] of labelEls) {
    const m = scene.meshes.get(id);
    let vis = show && m && m.visible;
    if (vis) {
      if (!labelPos.has(id)) labelPos.set(id, scene.centerOf(id).toArray());
      const p = scene.project(labelPos.get(id));
      vis = p.inFront;
      if (vis) {
        el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
        el.classList.toggle('left', p.x < axisX);      // labels fan out away from the body axis
      }
    }
    el.hidden = !vis;
  }
  // label of the selected (or revealed) landmark
  const lmId = state.mode === 'quiz' ? state.quiz.reveal
    : (state.selected && state.selected.kind === 'landmark' ? state.selected.id : null);
  if (lmId) {
    const l = lmById.get(lmId);
    const p = scene.project(l.pos);
    pinLabelEl.textContent = displayName(l, names).primary;
    pinLabelEl.style.left = p.x + 'px'; pinLabelEl.style.top = p.y + 'px';
    pinLabelEl.hidden = !p.inFront;
  } else pinLabelEl.hidden = true;
}

// Main bones that get a floating name tag (English keys from the model set).
const LABELLED = new Set(['Frontal bone', 'Parietal bone', 'Temporal bone', 'Occipital bone', 'Mandible', 'Maxilla',
  'Zygomatic bone', 'Clavicle', 'Scapula', 'Body of sternum', 'Humerus', 'Radius', 'Ulna', 'Hip bone', 'Sacrum',
  'Femur', 'Patella', 'Tibia', 'Fibula', 'Calcaneus']);
const labelPos = new Map();

function buildLabels() {
  const host = $('#labels');
  for (const s of structures) {
    if (s.layer !== 'skelet' || !LABELLED.has(s.en)) continue;
    const el = document.createElement('div');
    el.className = 'lbl'; el.hidden = true;
    el.textContent = displayName(s, names).primary;
    el.addEventListener('click', () => select({ kind: 'structure', id: s.id }));
    host.appendChild(el);
    labelEls.set(s.id, el);
  }
  pinLabelEl = document.createElement('div');
  pinLabelEl.className = 'lbl pin'; pinLabelEl.hidden = true;
  host.appendChild(pinLabelEl);
}

// ---- canvas input ------------------------------------------------------------
function bindCanvas() {
  const c = $('#view');
  let down = null;
  c.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, b: e.button }; });
  c.addEventListener('pointerup', (e) => {
    if (!down || down.b !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down = null; return; }
    down = null;
    const hit = scene.pick(e.clientX, e.clientY);
    if (state.mode === 'quiz') return quizClick(hit);
    if (!hit) return select(null);
    select(hit.kind === 'pin' ? { kind: 'landmark', id: hit.id } : { kind: 'structure', id: hit.id });
  });
  c.addEventListener('dblclick', (e) => {
    if (state.mode !== 'explore') return;
    const hit = scene.pick(e.clientX, e.clientY);
    if (hit && hit.kind === 'structure') select({ kind: 'structure', id: hit.id }, { fly: 'frame' });
  });
  const tip = $('#tooltip');
  c.addEventListener('pointermove', (e) => {
    if (e.buttons || state.mode === 'quiz') { tip.hidden = true; return; }
    const pin = scene.pickPin(e.clientX, e.clientY);
    if (!pin) { tip.hidden = true; c.style.cursor = ''; return; }
    const r = c.getBoundingClientRect();
    tip.textContent = displayName(lmById.get(pin.id), names).primary;
    tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 10) + 'px';
    tip.hidden = false; c.style.cursor = 'pointer';
  });
  c.addEventListener('pointerleave', () => { tip.hidden = true; });
}

// ---- search ------------------------------------------------------------------
let results = [];
function renderResults() {
  const ul = $('#results');
  const q = $('#search').value;
  if (q.trim().length < 2) { ul.hidden = true; return; }
  results = search(index, q, 30);
  ul.innerHTML = results.length ? results.map((e, i) => {
    const it = e.item;
    const side = it.side !== 'm' ? ` (${it.side === 'l' ? 'levo' : 'desno'})` : '';
    const where = it.kind === 'landmark' ? ` · ${esc(displayName(byId.get(it.bone), names).primary)}` : ` · ${esc(LAYER_LABEL[it.layer])}`;
    return `<li data-i="${i}" class="${i === 0 ? 'active' : ''}">${esc(e.display.primary)}${side}
      <small>${esc(e.display.secondary || '')}${where}</small></li>`;
  }).join('') : '<li class="empty">Nema rezultata</li>';
  ul.hidden = false;
}

async function chooseResult(e) {
  $('#results').hidden = true; $('#search').value = ''; $('#search').blur();
  if (state.mode !== 'explore') setMode('explore');
  const it = e.item;
  const s = it.kind === 'landmark' ? byId.get(it.bone) : it;
  if (!state.on.has(s.layer) || state.layerState[s.layer] !== 'ready') await setLayer(s.layer, true);
  if (state.layerState[s.layer] !== 'ready') return;
  if (isFascia(s) && !state.fascia) { state.fascia = true; $('#opt-fascia').checked = true; }
  state.isolated = null; state.hidden.delete(s.id);
  refreshVisibility();
  select({ kind: it.kind, id: it.id }, { fly: 'frame' });
}

function bindSearch() {
  const inp = $('#search');
  inp.addEventListener('input', renderResults);
  inp.addEventListener('focus', renderResults);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && results.length && !$('#results').hidden) chooseResult(results[0]);
    if (e.key === 'Escape') { inp.value = ''; $('#results').hidden = true; inp.blur(); }
  });
  $('#results').addEventListener('mousedown', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) { e.preventDefault(); chooseResult(results[+li.dataset.i]); }
  });
  inp.addEventListener('blur', () => setTimeout(() => { $('#results').hidden = true; }, 150));
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inp.focus(); inp.select(); }
    if (e.key === 'Enter' && state.mode === 'quiz' && state.quiz.answered && document.activeElement !== inp) nextQuizQuestion();
  });
}

// ---- quiz --------------------------------------------------------------------
function quizScope() {
  const v = state.quiz.scope;
  if (v.startsWith('region:')) return { type: 'region', region: v.slice(7) };
  if (v.startsWith('bone:')) return { type: 'bone', bone: v.slice(5) };
  return { type: 'all' };
}

function boneScopeOptions() {
  const seen = new Map();
  for (const bone of lmByBone.keys()) {
    const s = byId.get(bone);
    if (!seen.has(s.en) || s.side === 'r') seen.set(s.en, s);
  }
  return [...seen.values()].map(s => ({ id: s.id, text: displayName(s, names).primary, n: lmByBone.get(s.id).length }))
    .sort((a, b) => a.text.localeCompare(b.text, 'sr'));
}

function refreshQuizPins() {
  const q = state.quiz.q, scope = quizScope();
  if (scope.type !== 'bone' || !q) return scene.setPins([]);
  const all = lmByBone.get(scope.bone) || [];
  const r = pinRadius(scope.bone);
  if (q.mode === 'name') return scene.setPins([q.item], q.item.id, r);
  scene.setPins(all, state.quiz.reveal, r);
}

function renderQuiz() {
  const z = state.quiz;
  const seg = (name, opts) => `<div class="seg">${opts.map(([v, t]) =>
    `<button data-set="${name}" data-val="${v}" class="${z[name] === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const scopeOpts = [`<option value="all">Kosti: ceo skelet</option>`]
    .concat(REGIONS.map(r => `<option value="region:${r.key}">Kosti: ${esc(r.label)}</option>`))
    .concat(boneScopeOptions().map(b => `<option value="bone:${b.id}">Obeležja: ${esc(b.text)} (${b.n})</option>`))
    .join('').replace(`value="${z.scope}"`, `value="${z.scope}" selected`);
  let body;
  if (!z.q) {
    body = `<div class="question"><div class="what">${z.onlyMissed ? 'Nema zapamćenih grešaka za ovaj izbor.' : 'Nema pitanja za ovaj izbor.'}</div>
      ${z.lang === 'sr' ? '<p class="meta">Za pitanja na srpskom potrebni su uneti srpski nazivi.</p>' : ''}</div>`;
  } else if (z.q.mode === 'find') {
    body = `<div class="question"><div class="ask">Pronađi na modelu</div><div class="what">${esc(z.q.prompt)}</div></div>
      ${z.answered ? '' : `<p class="meta">Klikni na ${z.q.item.kind === 'landmark' ? 'tačku na kosti' : 'kost'}. Model možeš da okrećeš.</p>`}`;
  } else {
    body = `<div class="question"><div class="ask">Šta je označeno?</div><div class="what">Izaberi naziv</div></div>
      <div class="choices">${z.q.choices.map((c, i) => `<button data-choice="${i}" ${z.answered ? 'disabled' : ''}
        class="${z.answered && c.correct ? 'right' : ''} ${z.answered && z.picked === i && !c.correct ? 'wrong' : ''}">${esc(c.text)}</button>`).join('')}</div>`;
  }
  // On a phone the settings fold away so the question and answers stay in view.
  const open = !NARROW.matches || z.settingsOpen || !z.q;
  $('#info').innerHTML = `
    <details class="qset" ${open ? 'open' : ''}><summary>Podešavanja kviza</summary>
    <label class="field"><span>Šta se pita</span><select id="quiz-scope">${scopeOpts}</select></label>
    <div class="field"><span>Vrsta pitanja</span>${seg('mode', [['find', 'Pronađi'], ['name', 'Imenuj']])}</div>
    <div class="field"><span>Jezik naziva</span>${seg('lang', [['la', 'Latinski'], ['sr', 'Srpski'], ['mix', 'Mešano']])}</div>
    </details>
    ${body}
    <div class="feedback ${z.feedbackClass || ''}">${z.feedback}</div>
    <div class="actions">
      <button class="primary" data-quiz="next">${z.answered || !z.q ? 'Sledeće pitanje' : 'Preskoči'}</button>
      <button data-quiz="missed" class="toggle ${z.onlyMissed ? 'on' : ''}">Ponovi greške (${missed.size()})</button>
    </div>
    <p class="score">Tačno: ${z.right} od ${z.total}</p>`;
  $('#info .qset').addEventListener('toggle', (e) => { z.settingsOpen = e.target.open; });
  syncSheet();
}

async function nextQuizQuestion() {
  const z = state.quiz;
  const scope = quizScope();
  if (!state.on.has('skelet') || state.on.size !== 1 || state.layerState.skelet !== 'ready') {
    state.on.clear();
    await setLayer('skelet', true);
  }
  const pool = buildPool(structures, landmarks, scope);
  z.q = nextQuestion(pool, names, missed, { mode: z.mode, lang: z.lang, onlyMissed: z.onlyMissed, avoid: z.last });
  z.answered = false; z.feedback = ''; z.feedbackClass = ''; z.reveal = null; z.picked = null;
  state.selected = null; state.hidden.clear();
  const prevIso = state.isolated;
  state.isolated = scope.type === 'bone' ? scope.bone : null;
  scene.applyVisibility(isVisible);
  scene.setHighlight([]);
  if (z.q) {
    z.last = termOf(z.q.item);
    if (z.q.mode === 'name') {
      if (z.q.item.kind === 'structure') { scene.setHighlight([{ id: z.q.item.id, color: COLOR.select }]); scene.flyToStructure(z.q.item.id, 2.4); }
      else scene.flyToPoint(z.q.item.pos, scope.bone);
    } else if (scope.type === 'bone' && prevIso !== scope.bone) scene.flyToStructure(scope.bone, 1.15);
    else if (scope.type !== 'bone' && prevIso) scene.reset();
  }
  refreshQuizPins();
  renderQuiz();
}

function answerText(item) {
  const d = displayName(item, names);
  return `<b>${esc(d.primary)}</b>${d.secondary ? ` <i>(${esc(d.secondary)})</i>` : ''}`;
}

function finishQuestion(correct, clickedId) {
  const z = state.quiz, item = z.q.item;
  z.answered = true; z.total += 1; if (correct) z.right += 1;
  missed.record(termOf(item), correct);
  z.feedbackClass = correct ? 'ok' : 'bad';
  z.feedback = `<b>${correct ? 'Tačno!' : 'Netačno.'}</b> ${correct ? '' : 'Tačan odgovor: '}${answerText(item)}`;
  if (item.kind === 'structure') {
    const marks = [];
    if (correct) marks.push({ id: clickedId || item.id, color: COLOR.ok });
    else {
      if (clickedId) marks.push({ id: clickedId, color: COLOR.bad });
      marks.push({ id: item.id, color: COLOR.select });
      if (z.q.mode === 'find') scene.flyToStructure(item.id, 2.4);
    }
    scene.setHighlight(marks);
  } else {
    z.reveal = item.id;
    if (!correct && z.q.mode === 'find') scene.flyToPoint(item.pos, item.bone);
    refreshQuizPins();
  }
  renderQuiz();
}

function quizClick(hit) {
  const z = state.quiz;
  if (!z.q || z.answered || z.q.mode !== 'find' || !hit) return;
  const wantPin = z.q.item.kind === 'landmark';
  if (wantPin !== (hit.kind === 'pin')) return;
  const clicked = wantPin ? { ...lmById.get(hit.id), kind: 'landmark' } : { ...byId.get(hit.id), kind: 'structure' };
  finishQuestion(isCorrectClick(z.q, clicked), wantPin ? null : hit.id);
}

function onQuizClick(e) {
  if (state.mode !== 'quiz') return;
  const z = state.quiz;
  const set = e.target.closest('[data-set]');
  if (set) { z[set.dataset.set] = set.dataset.val; return nextQuizQuestion(); }
  const ch = e.target.closest('[data-choice]');
  if (ch && z.q && !z.answered) { z.picked = +ch.dataset.choice; return finishQuestion(z.q.choices[z.picked].correct, null); }
  const act = e.target.closest('[data-quiz]');
  if (!act) return;
  if (act.dataset.quiz === 'missed') z.onlyMissed = !z.onlyMissed;
  nextQuizQuestion();
}

function setMode(mode) {
  state.mode = mode;
  $('#tab-explore').classList.toggle('active', mode === 'explore');
  $('#tab-quiz').classList.toggle('active', mode === 'quiz');
  $('#hint').hidden = mode === 'quiz';
  state.selected = null; state.isolated = null; state.hidden.clear();
  state.quiz.reveal = null;
  scene.setHighlight([]);
  if (mode === 'quiz') { state.quiz.right = 0; state.quiz.total = 0; scene.reset(); nextQuizQuestion(); }
  else { refreshVisibility(); renderInfo(); renderLayers(); }
}

// ---- boot ----------------------------------------------------------------------
async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

async function boot() {
  if (!webglAvailable()) return fatal('Ovaj pregledač ne podržava 3D prikaz (WebGL). Otvori program u novijem pregledaču Chrome, Edge ili Firefox.');
  try {
    [structures, landmarks] = await Promise.all([getJson('./data/structures.json'), getJson('./data/landmarks.json')]);
  } catch (e) {
    console.error(e);
    return fatal('Podaci o modelu nisu pronađeni. Proveri da li je program pokrenut preko datoteke Pokreni.bat.');
  }
  try {
    const r = await fetch('./data/names-sr.csv');
    if (r.ok) names = new Names(parseCsv(await r.text()));
  } catch (e) { console.warn('names-sr.csv not loaded', e); }

  for (const s of structures) byId.set(s.id, s);
  for (const l of landmarks) {
    if (!byId.has(l.bone)) { console.warn('landmark without bone', l.id); continue; }
    lmById.set(l.id, l);
    if (!lmByBone.has(l.bone)) lmByBone.set(l.bone, []);
    lmByBone.get(l.bone).push(l);
  }
  for (const list of lmByBone.values()) list.sort((a, b) => (a.la || a.en).localeCompare(b.la || b.en));
  index = buildIndex([...structures.map(s => ({ ...s, kind: 'structure' })),
                      ...[...lmById.values()].map(l => ({ ...l, kind: 'landmark' }))], names);
  missed = new Missed(window.localStorage);

  scene = new Scene3D($('#view'));
  scene.onFrame = updateOverlay;
  buildLabels();
  bindCanvas();
  bindSearch();
  $('#info').addEventListener('click', (e) => { onInfoClick(e); onQuizClick(e); });
  $('#info').addEventListener('change', (e) => {
    if (e.target.id === 'quiz-scope') { state.quiz.scope = e.target.value; nextQuizQuestion(); }
  });
  $('#layer-list').addEventListener('change', (e) => {
    const k = e.target.dataset.layer;
    if (k) setLayer(k, e.target.checked);
  });
  $('#opt-multi').addEventListener('change', (e) => {
    state.multi = e.target.checked;
    if (!state.multi && state.on.size > 1) { const first = LAYERS.find(l => state.on.has(l.key)).key; state.on = new Set([first]); renderLayers(); refreshVisibility(); }
  });
  $('#opt-pins').addEventListener('change', (e) => { state.pins = e.target.checked; refreshPins(); });
  $('#opt-fascia').addEventListener('change', (e) => { state.fascia = e.target.checked; refreshVisibility(); });
  $('#tab-explore').addEventListener('click', () => setMode('explore'));
  $('#tab-quiz').addEventListener('click', () => setMode('quiz'));
  $('#btn-about').addEventListener('click', () => $('#about').showModal());
  $('#btn-about2').addEventListener('click', () => { document.body.classList.remove('layers-open'); $('#about').showModal(); });
  $('#btn-layers').addEventListener('click', () => document.body.classList.toggle('layers-open'));
  $('#scrim').addEventListener('click', () => document.body.classList.remove('layers-open'));
  document.querySelector('footer').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.view) return scene.setView(b.dataset.view);
    if (b.dataset.act === 'reset') return scene.reset();
    if (b.dataset.act === 'showall') return showAll();
    if (b.dataset.act === 'labels') { state.labels = !state.labels; b.classList.toggle('on', state.labels); scene.dirty = true; }
  });
  renderInfo();
  await setLayer('skelet', true);
  window.__anatomija = { state, scene, byId, lmById };   // for manual testing in the browser console
}

boot();
