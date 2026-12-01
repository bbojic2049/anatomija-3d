// Run from the viewer folder: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, fold, Names, displayName, sideText } from '../public/js/names.js';
import { buildIndex, search } from '../public/js/search.js';
import { correctionLinks } from '../public/js/feedback.js';
import { buildPool, nextQuestion, Missed, isCorrectClick, termOf, regionOf, isBone, label } from '../public/js/quiz.js';

const names = new Names([
  { english: 'Frontal bone', serbian: 'čeona kost', alt: '', status: 'confirmed' },
  { english: 'Humerus', serbian: 'ramena kost', alt: 'ramenica', status: 'confirmed' },
  { english: 'Femur', serbian: 'butna kost', alt: '', status: 'confirmed' },
  { english: 'Ulna', serbian: 'lakatna kost', alt: 'laktica', status: 'unconfirmed' },
]);
const S = [
  { id: 'frontal_bone', en: 'Frontal bone', la: 'Os frontale', side: 'm', layer: 'skelet', groups: ['Bones of cranium', 'Cranium'] },
  { id: 'humerus_l', en: 'Humerus', la: 'Humerus', side: 'l', layer: 'skelet', groups: ['Bones of upper limb'] },
  { id: 'humerus_r', en: 'Humerus', la: 'Humerus', side: 'r', layer: 'skelet', groups: ['Bones of upper limb'] },
  { id: 'ulna_l', en: 'Ulna', la: 'Ulna', side: 'l', layer: 'skelet', groups: ['Bones of upper limb'] },
  { id: 'radius_l', en: 'Radius', la: 'Radius', side: 'l', layer: 'skelet', groups: ['Bones of upper limb'] },
  { id: 'femur_l', en: 'Femur', la: 'Os femoris', side: 'l', layer: 'skelet', groups: ['Bones of lower limb'] },
  { id: 'upper_canine_l', en: 'Upper canine', la: 'Dens caninus', side: 'l', layer: 'skelet', groups: ['Teeth'] },
  { id: 'biceps_l', en: 'Biceps brachii muscle', la: 'Musculus biceps brachii', side: 'l', layer: 'misici', groups: [] },
];
const L = [
  { id: 'humerus_l__greater_tubercle', bone: 'humerus_l', en: 'Greater tubercle', la: 'Tuberculum majus', side: 'l' },
  { id: 'humerus_l__lesser_tubercle', bone: 'humerus_l', en: 'Lesser tubercle', la: 'Tuberculum minus', side: 'l' },
  { id: 'humerus_r__greater_tubercle', bone: 'humerus_r', en: 'Greater tubercle', la: 'Tuberculum majus', side: 'r' },
];
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

test('parseCsv handles BOM, quotes, commas and CRLF', () => {
  const rows = parseCsv('﻿english,serbian\r\n"Head, of rib","glava ""rebra"""\r\nUlna,lakatna kost\r\n');
  assert.deepEqual(rows, [{ english: 'Head, of rib', serbian: 'glava "rebra"' }, { english: 'Ulna', serbian: 'lakatna kost' }]);
});

test('fold removes diacritics and case', () => {
  assert.equal(fold('  Čeona   KOST '), 'ceona kost');
  assert.equal(fold('Žbica i lišnjača'), 'zbica i lisnjaca');
  assert.equal(fold('leđa'), 'ledja');
});

test('displayName: Serbian first with Latin below, Latin alone when no Serbian', () => {
  assert.deepEqual(displayName(S[5], names), { primary: 'Butna kost', secondary: 'Os femoris', alt: '', status: 'confirmed', hasSr: true });
  const d = displayName(S[4], names);
  assert.equal(d.primary, 'Radius'); assert.equal(d.secondary, ''); assert.equal(d.hasSr, false);
});

test('sideText', () => {
  assert.equal(sideText('l'), 'leva strana'); assert.equal(sideText('r'), 'desna strana'); assert.equal(sideText('m'), '');
});

test('search finds by Serbian without diacritics, by Latin, and ranks prefix first', () => {
  const idx = buildIndex([...S.map(s => ({ ...s, kind: 'structure' })), ...L.map(l => ({ ...l, kind: 'landmark' }))], names);
  assert.equal(search(idx, 'ceona')[0].item.id, 'frontal_bone');
  assert.equal(search(idx, 'os fem')[0].item.id, 'femur_l');
  assert.equal(search(idx, 'ramenica')[0].item.en, 'Humerus');
  const t = search(idx, 'tuberculum');
  assert.equal(t.length, 3);
  assert.deepEqual(search(idx, 'x'), []);
  assert.deepEqual(search(idx, 'zzzz'), []);
});

test('regionOf and isBone', () => {
  assert.equal(regionOf(S[0]), 'lobanja'); assert.equal(regionOf(S[1]), 'ruka'); assert.equal(regionOf(S[5]), 'noga');
  assert.equal(isBone(S[6]), false); assert.equal(isBone(S[7]), false); assert.equal(isBone(S[1]), true);
});

test('buildPool by scope', () => {
  assert.equal(buildPool(S, L, { type: 'all' }).length, 6);
  assert.deepEqual(buildPool(S, L, { type: 'region', region: 'noga' }).map(i => i.id), ['femur_l']);
  assert.deepEqual(buildPool(S, L, { type: 'bone', bone: 'humerus_l' }).map(i => i.kind), ['landmark', 'landmark']);
});

test('label falls back to Latin when no Serbian', () => {
  assert.equal(label(S[5], names, 'sr'), 'Butna kost');
  assert.equal(label(S[4], names, 'sr'), 'Radius');
  assert.equal(label(S[5], names, 'la'), 'Os femoris');
});

test('Serbian questions skip terms without a usable Serbian name', () => {
  const pool = buildPool(S, L, { type: 'region', region: 'ruka' });
  const missed = new Missed(mem());
  for (let i = 0; i < 20; i++) {
    const q = nextQuestion(pool, names, missed, { mode: 'find', lang: 'sr' }, Math.random);
    assert.equal(q.item.en, 'Humerus');     // Ulna is unconfirmed, Radius has no Serbian name
  }
});

test('name mode gives 4 distinct choices with exactly one correct', () => {
  const pool = buildPool(S, L, { type: 'all' });
  const q = nextQuestion(pool, names, new Missed(mem()), { mode: 'name', lang: 'la' }, Math.random);
  assert.equal(q.choices.length, 4);
  assert.equal(new Set(q.choices.map(c => c.text)).size, 4);
  assert.equal(q.choices.filter(c => c.correct).length, 1);
  assert.equal(q.choices.find(c => c.correct).text, q.item.la);
});

test('wrong choices come from the same region first', () => {
  const extra = ['Scapula', 'Clavicle', 'Carpal'].map((en, i) => ({ id: `x${i}`, en, la: en, side: 'l', layer: 'skelet', groups: ['Bones of upper limb'] }));
  const pool = buildPool([...S, ...extra], L, { type: 'all' });
  for (let i = 0; i < 20; i++) {
    const q = nextQuestion(pool, names, new Missed(mem()), { mode: 'name', lang: 'la', avoid: 'Frontal bone' });
    if (q.item.en === 'Femur') continue;                       // lower limb has no neighbours in this fixture
    const wrong = q.choices.filter(c => !c.correct).map(c => c.text);
    assert.ok(!wrong.includes('Os femoris') && !wrong.includes('Os frontale'), `${q.item.en}: ${wrong}`);
  }
});

test('either side counts as a correct click; another bone does not', () => {
  const pool = buildPool(S, L, { type: 'all' });
  const q = { item: pool.find(i => i.id === 'humerus_l'), mode: 'find' };
  assert.equal(isCorrectClick(q, pool.find(i => i.id === 'humerus_r')), true);
  assert.equal(isCorrectClick(q, pool.find(i => i.id === 'femur_l')), false);
  assert.equal(isCorrectClick(q, null), false);
});

test('Missed remembers wrong answers, forgets after a right one, and persists', () => {
  const store = mem();
  const m = new Missed(store);
  m.record('Humerus', false);
  assert.equal(m.has('Humerus'), true); assert.equal(m.size(), 1);
  assert.equal(new Missed(store).has('Humerus'), true);
  m.record('Humerus', true);
  assert.equal(m.has('Humerus'), false);
  m.record('Femur', true);
  assert.equal(m.size(), 0);
});

test('onlyMissed asks only missed terms and returns null when there are none', () => {
  const pool = buildPool(S, L, { type: 'all' });
  const m = new Missed(mem());
  assert.equal(nextQuestion(pool, names, m, { mode: 'find', lang: 'la', onlyMissed: true }), null);
  m.record(termOf(pool.find(i => i.id === 'femur_l')), false);
  const q = nextQuestion(pool, names, m, { mode: 'find', lang: 'la', onlyMissed: true });
  assert.equal(q.item.en, 'Femur');
});

test('avoid prevents the same term twice in a row', () => {
  const pool = buildPool(S, L, { type: 'region', region: 'noga' }).concat(buildPool(S, L, { type: 'region', region: 'lobanja' }));
  for (let i = 0; i < 10; i++) {
    const q = nextQuestion(pool, names, new Missed(mem()), { mode: 'find', lang: 'la', avoid: 'Femur' });
    assert.equal(q.item.en, 'Frontal bone');
  }
});

test('correction link pre-fills the issue form with the term only', () => {
  const rec = { en: 'Femur', la: 'Os femoris' };
  const { issue, form } = correctionLinks(rec, displayName(rec, names), 'Skelet');
  const u = new URL(issue);
  assert.equal(u.origin + u.pathname, 'https://github.com/bbojic2049/anatomija-3d/issues/new');
  assert.equal(u.searchParams.get('template'), 'ispravka-naziva.yml');
  assert.equal(u.searchParams.get('title'), 'Ispravka naziva: Os femoris');
  assert.equal(u.searchParams.get('latin'), 'Os femoris (Femur)');
  assert.equal(u.searchParams.get('trenutni'), 'Butna kost');
  assert.equal(u.searchParams.get('gde'), 'Skelet');
  assert.deepEqual([...u.searchParams.keys()].sort(), ['gde', 'latin', 'template', 'title', 'trenutni']);
  assert.equal(form, '');
});

test('correction link: no Serbian name yet, and an optional form with pre-fill fields', () => {
  const rec = { en: 'Radius', la: 'Radius' };
  const cfg = { issueUrl: 'https://example.test/issues/new', issueTemplate: 't.yml',
                formUrl: 'https://forms.example.test/r/abc?x=1', formFields: { latin: 'r1', current: null, where: 'r3' } };
  const { issue, form } = correctionLinks(rec, displayName(rec, names), 'Skelet', cfg);
  assert.equal(new URL(issue).searchParams.get('trenutni'), '(nema srpskog naziva)');
  const f = new URL(form);
  assert.equal(f.searchParams.get('x'), '1');
  assert.equal(f.searchParams.get('r1'), 'Radius (Radius)');
  assert.equal(f.searchParams.get('r3'), 'Skelet');
  assert.equal([...f.searchParams.keys()].length, 3);
});
