// Name handling: CSV parsing, diacritic folding, display names. No DOM, no Three.js.

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  if (!rows.length) return [];
  const head = rows[0];
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// Lower case, no diacritics, single spaces. "Čeona  kost" -> "ceona kost", "đ" -> "dj".
export function fold(s) {
  return (s || '').toLowerCase().replace(/đ/g, 'dj')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

export class Names {
  constructor(rows) {
    this.byEn = new Map();
    for (const r of rows) {
      if (r.serbian) this.byEn.set(fold(r.english), { sr: r.serbian, alt: r.alt || '', status: r.status || 'unconfirmed' });
    }
  }
  get(en) { return this.byEn.get(fold(en)) || null; }
}

function capital(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

// What to show for a structure or landmark record {en, la}.
// primary: Serbian when known, otherwise Latin (or English as a last resort).
// secondary: Latin, shown below, only when the primary line is Serbian.
export function displayName(rec, names) {
  const n = names.get(rec.en);
  const latin = rec.la || rec.en;
  if (n) return { primary: capital(n.sr), secondary: latin, alt: n.alt, status: n.status, hasSr: true };
  return { primary: latin, secondary: '', alt: '', status: 'none', hasSr: false };
}

export function sideText(side) {
  return side === 'l' ? 'leva strana' : side === 'r' ? 'desna strana' : '';
}
