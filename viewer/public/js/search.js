// Search over structures and landmarks by Serbian, Latin or English name. No DOM.
import { fold, displayName } from './names.js';

// items: [{id, kind: 'structure'|'landmark', en, la, side, layer, bone?}]
export function buildIndex(items, names) {
  return items.map(it => {
    const d = displayName(it, names);
    const n = names.get(it.en);
    return { item: it, display: d,
             keys: [n ? fold(n.sr) : '', n ? fold(n.alt) : '', fold(it.la), fold(it.en)].filter(Boolean) };
  });
}

function score(key, q) {
  if (key === q) return 0;
  if (key.startsWith(q)) return 1;
  if (key.includes(' ' + q)) return 2;
  if (key.includes(q)) return 3;
  return -1;
}

export function search(index, query, limit = 30) {
  const q = fold(query);
  if (q.length < 2) return [];
  const hits = [];
  for (const e of index) {
    let best = -1;
    for (const k of e.keys) {
      const s = score(k, q);
      if (s >= 0 && (best < 0 || s < best)) best = s;
    }
    if (best >= 0) hits.push({ e, best });
  }
  hits.sort((a, b) => a.best - b.best
    || (a.e.item.kind === b.e.item.kind ? 0 : a.e.item.kind === 'structure' ? -1 : 1)
    || a.e.display.primary.length - b.e.display.primary.length
    || a.e.display.primary.localeCompare(b.e.display.primary)
    || a.e.item.id.localeCompare(b.e.item.id));
  return hits.slice(0, limit).map(h => h.e);
}
