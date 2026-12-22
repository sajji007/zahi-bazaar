import type { Card } from '@/components/ui';
const KEY = 'zb_recent';
/** The last items this visitor opened. Kept only in this browser. */
export function recentlyViewed(): Card[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Card[]; } catch { return []; } }
export function rememberViewed(c: Card) { try { localStorage.setItem(KEY, JSON.stringify([c, ...recentlyViewed().filter((x) => x.id !== c.id)].slice(0, 12))); } catch { /* private mode */ } }
