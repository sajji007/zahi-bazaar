'use client';
// Instant feedback for every button: a thin loading line at the top while the server is answering, and the button
// that started a save shows a small spinner and ignores a second tap until the answer comes.
import { useEffect, useState } from 'react';
import { notePress } from '@/lib/api';

export function BusyBar() {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const on = (e: Event) => {
      const n = (e as CustomEvent<number>).detail;
      if (n > 0) { if (!t) t = setTimeout(() => setBusy(true), 120); }
      else { if (t) { clearTimeout(t); t = null; } setBusy(false); }
    };
    const press = (e: Event) => {
      const el = (e.target as HTMLElement | null)?.closest('button, .btn, [role="button"]') as HTMLElement | null;
      if (el) notePress(el);
    };
    window.addEventListener('zb-busy', on);
    document.addEventListener('click', press, true);
    return () => { window.removeEventListener('zb-busy', on); document.removeEventListener('click', press, true); if (t) clearTimeout(t); };
  }, []);
  return <div className={'busybar' + (busy ? ' on' : '')} role="progressbar" aria-hidden={!busy} aria-label="Loading" />;
}
