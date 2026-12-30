// Items to look at side by side. Kept only in this browser.
const KEY = 'zb_compare'; export const COMPARE_MAX = 3;
export function compareList(): string[] { try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).filter((x) => typeof x === 'string').slice(0, COMPARE_MAX); } catch { return []; } }
export function setCompare(l: string[]) { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, COMPARE_MAX))); } catch { /* private mode */ } window.dispatchEvent(new Event('zb-compare')); }
