// Quiz logic: pools, questions, scoring, missed-item memory. No DOM, no Three.js.
import { displayName } from './names.js';

export const REGIONS = [
  { key: 'lobanja', label: 'Lobanja', groups: ['Cranium', 'Extracranial bones of head', 'Auditory ossicles'] },
  { key: 'kicma', label: 'Kičma', groups: ['Vertebral column'] },
  { key: 'grudni', label: 'Grudni koš', groups: ['Thoracic skeleton'] },
  { key: 'ruka', label: 'Ruka', groups: ['Bones of upper limb'] },
  { key: 'noga', label: 'Noga', groups: ['Bones of lower limb'] },
];
const NOT_BONES = ['Teeth', 'Laryngeal cartilages', 'Nasal cartilages', 'Costal cartilages'];

export function regionOf(structure) {
  for (const r of REGIONS) if (structure.groups.some(g => r.groups.includes(g))) return r.key;
  return null;
}

export function isBone(structure) {
  return structure.layer === 'skelet' && !structure.groups.some(g => NOT_BONES.includes(g));
}

// scope: {type: 'all'} | {type: 'region', region} | {type: 'bone', bone: structureId}
// Returns quiz items: {id, kind, en, la, side, bone?}
export function buildPool(structures, landmarks, scope) {
  if (scope.type === 'bone') {
    return landmarks.filter(l => l.bone === scope.bone).map(l => ({ ...l, kind: 'landmark' }));
  }
  return structures.filter(s => isBone(s) && (scope.type === 'all' || regionOf(s) === scope.region))
    .map(s => ({ ...s, kind: 'structure' }));
}

// The text a question or answer shows for an item, in the chosen language.
// lang 'sr' falls back to Latin when no Serbian name exists.
export function label(item, names, lang) {
  const d = displayName(item, names);
  if (lang === 'sr' && d.hasSr) return d.primary;
  return item.la || item.en;
}

// Items usable for a language: Serbian questions skip terms without a confirmed or derived Serbian name.
export function usable(pool, names, lang) {
  if (lang !== 'sr') return pool;
  return pool.filter(it => { const n = names.get(it.en); return n && n.status !== 'unconfirmed'; });
}

export class Missed {
  constructor(storage, key = 'anatomija3d.missed') {
    this.storage = storage; this.key = key;
    try { this.counts = JSON.parse(storage.getItem(key) || '{}'); } catch { this.counts = {}; }
  }
  record(term, correct) {
    if (correct) {
      if (this.counts[term]) { this.counts[term] -= 1; if (this.counts[term] <= 0) delete this.counts[term]; }
    } else this.counts[term] = Math.min((this.counts[term] || 0) + 1, 5);
    try { this.storage.setItem(this.key, JSON.stringify(this.counts)); } catch { /* storage full or blocked */ }
  }
  has(term) { return !!this.counts[term]; }
  size() { return Object.keys(this.counts).length; }
}

// A term is the English name: left and right bones share one term, and one answer.
export function termOf(item) { return item.kind === 'landmark' ? `${item.bone.replace(/_[lr]$/, '')}|${item.en}` : item.en; }

function pickWeighted(items, weights, rng) {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rng() * total;
  for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i]; }
  return items[items.length - 1];
}

function shuffle(a, rng) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// opts: {mode: 'find'|'name', lang: 'la'|'sr'|'mix', onlyMissed: bool, avoid: term|null}
// Returns null when nothing can be asked, else
// {item, mode, lang, prompt, choices: [{text, correct}] (name mode only)}
export function nextQuestion(pool, names, missed, opts, rng = Math.random) {
  const lang = opts.lang === 'mix' ? (rng() < 0.5 ? 'la' : 'sr') : opts.lang;
  let cands = usable(pool, names, lang);
  if (opts.onlyMissed) cands = cands.filter(it => missed.has(termOf(it)));
  if (cands.length > 1 && opts.avoid) cands = cands.filter(it => termOf(it) !== opts.avoid);
  if (!cands.length) return null;
  const item = pickWeighted(cands, cands.map(it => missed.has(termOf(it)) ? 3 : 1), rng);
  const q = { item, mode: opts.mode, lang, prompt: label(item, names, lang) };
  if (opts.mode === 'name') {
    const right = label(item, names, lang);
    const wrong = [];
    // wrong answers come from the same body region first, so they are plausible
    const all = shuffle(usable(pool, names, lang), rng);
    const near = item.kind === 'structure' ? all.filter(it => regionOf(it) === regionOf(item)) : all;
    for (const it of [...near, ...all]) {
      const t = label(it, names, lang);
      if (t !== right && !wrong.includes(t)) wrong.push(t);
      if (wrong.length === 3) break;
    }
    q.choices = shuffle([{ text: right, correct: true }, ...wrong.map(t => ({ text: t, correct: false }))], rng);
  }
  return q;
}

// In find mode the clicked item is right when it is the same term (either side counts).
export function isCorrectClick(question, clicked) {
  return !!clicked && clicked.kind === question.item.kind && termOf(clicked) === termOf(question.item);
}
