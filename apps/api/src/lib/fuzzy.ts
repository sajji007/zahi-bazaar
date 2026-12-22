// Forgiving product search for the pilot: common Roman Urdu words and small spelling mistakes.
// Plain code (no database extension), so it behaves the same on Supabase, the shop server and the demo.

/** Roman Urdu word → the English word shops usually type in a title. */
const WORDS: Record<string, string> = {
  cheeni: 'sugar', chini: 'sugar', cheni: 'sugar', chawal: 'rice', chaawal: 'rice', aata: 'flour', atta: 'flour', ata: 'flour',
  doodh: 'milk', dudh: 'milk', chai: 'tea', patti: 'tea', tail: 'oil', namak: 'salt', anda: 'egg', anday: 'eggs', ande: 'eggs',
  pani: 'water', paani: 'water', sabun: 'soap', saabun: 'soap', gosht: 'meat', murghi: 'chicken', sabzi: 'vegetable', phal: 'fruit',
  kapre: 'clothes', kapray: 'clothes', kapra: 'cloth', joote: 'shoes', jootay: 'shoes', joota: 'shoe', chappal: 'slipper',
  mobail: 'mobile', chargar: 'charger', batti: 'bulb', pankha: 'fan', kitab: 'book', kitaab: 'book', kaapi: 'notebook', copy: 'notebook',
  bartan: 'pan', khilona: 'toy', khilone: 'toys', ghari: 'watch', dawai: 'medicine', roti: 'bread',
};

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Edit distance (a swapped pair counts as one), stopping early once it is above `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      cur[j] = d;
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}

/** The nearest search text that uses words found in `texts` (titles, aliases), or null when nothing is close. */
export function correctQuery(q: string, texts: string[]): string | null {
  const asked = words(q);
  if (!asked.length || asked.length > 6) return null;
  const known = new Set(texts.flatMap(words));
  const out: string[] = [];
  for (const w of asked) {
    if (known.has(w)) { out.push(w); continue; }
    const translated = WORDS[w];
    if (translated && [...known].some((k) => k.startsWith(translated))) { out.push(translated); continue; }
    const max = w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0;
    let best: string | null = null, bestD = max + 1;
    if (max) for (const k of known) {
      if (k.length < 3) continue;
      const d = distance(w, k, max);
      if (d < bestD) { best = k; bestD = d; if (d === 1) break; }
    }
    if (!best) return null;
    out.push(best);
  }
  const fixed = out.join(' ');
  return fixed === asked.join(' ') ? null : fixed;
}
