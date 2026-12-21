// Shop opening hours in Pakistan time (UTC+5, no daylight saving).
export interface Hours { opens_at?: string | null; closes_at?: string | null; closed_days?: number[] | null; is_closed_now?: boolean | null }
export interface OpenState { open: boolean; reason: 'open' | 'closed_now' | 'day_off' | 'before' | 'after'; opensText: string | null }

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
export function clock12(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function openState(s: Hours, now = new Date()): OpenState {
  const pk = new Date(now.getTime() + 5 * 3600_000);
  const day = pk.getUTCDay();
  const minute = pk.getUTCHours() * 60 + pk.getUTCMinutes();
  const off = (s.closed_days ?? []).map(Number);
  const opens = s.opens_at ? String(s.opens_at).slice(0, 5) : null;
  const closes = s.closes_at ? String(s.closes_at).slice(0, 5) : null;
  const nextOpenDay = () => { for (let i = 1; i <= 7; i++) { const d = (day + i) % 7; if (!off.includes(d)) return i === 1 ? 'tomorrow' : DAY[d]; } return null; };
  if (s.is_closed_now) return { open: false, reason: 'closed_now', opensText: null };
  if (off.includes(day)) { const d = nextOpenDay(); return { open: false, reason: 'day_off', opensText: d ? `${d}${opens ? ` at ${clock12(opens)}` : ''}` : null }; }
  if (!opens || !closes) return { open: true, reason: 'open', opensText: null };
  const o = mins(opens), c = mins(closes);
  const inside = o <= c ? minute >= o && minute < c : minute >= o || minute < c; // closes after midnight
  if (inside) return { open: true, reason: 'open', opensText: null };
  if (o <= c && minute < o) return { open: false, reason: 'before', opensText: `today at ${clock12(opens)}` };
  const d = nextOpenDay();
  return { open: false, reason: 'after', opensText: d ? `${d} at ${clock12(opens)}` : null };
}
