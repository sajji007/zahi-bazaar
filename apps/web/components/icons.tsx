// Line icons drawn for Zahi Bazaar (24×24, follow the text colour).
const P: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8M10 20v-5.5h4V20',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  cart: 'M3 4h2.4l2.3 11h10.2l2.1-8H6.3M9 20.2a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8M17 20.2a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8',
  box: 'M4 7.5 12 3.5l8 4v9l-8 4-8-4zM4 7.5l8 4 8-4M12 11.5v9',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c.8-3.8 3.7-5.7 7.5-5.7s6.7 1.9 7.5 5.7',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M15.3 15.3 20.5 20.5',
  pin: 'M12 21c4.5-4.7 6.7-8.2 6.7-11A6.7 6.7 0 0 0 5.3 10c0 2.8 2.2 6.3 6.7 11M12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6',
  truck: 'M3 6.5h11v10H3zM14 10h3.8L21 13.3v3.2h-7M7 19a1.7 1.7 0 1 0 0-3.4A1.7 1.7 0 0 0 7 19M17.3 19a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4',
  shop: 'M4 10v10h16V10M3 9.5 5 4h14l2 5.5a2.5 2.5 0 0 1-4.5 1 2.7 2.7 0 0 1-4.5 0 2.7 2.7 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5-1M9.5 20v-5.5h5V20',
  cash: 'M3 6.5h18v11H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6 9.5v0M18 14.5v0',
  bolt: 'M13 3 5 13.5h6L10.5 21 19 10h-6z', star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z', tag: 'M4 4h7.5L20 12.5 12.5 20 4 11.5zM8 8v0', back: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', phone: 'M5 4h4l1.5 5-2.3 1.5a12 12 0 0 0 5.3 5.3L15 13.5l5 1.5v4a1.5 1.5 0 0 1-1.6 1.5A15.5 15.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4',
  heart: 'M12 20S4 15 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 15 12 20 12 20',
  chat: 'M4 19.5l1.2-3.9A8 8 0 1 1 8.3 18.5z', help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 16.5v0',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 13h8.4L17 7', check: 'M5 12.5l4.5 4.5L19 7.5', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', out: 'M14 4H5v16h9M10 12h10M17 8.5l3.5 3.5-3.5 3.5',
};
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg className={`icon i-${name}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[name] ?? ''} /></svg>;
}
