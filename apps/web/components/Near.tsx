'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
/** Its content is only asked for when the reader gets near it. */
export function Near({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [on, setOn] = useState(false);
  useEffect(() => { if (on || !box.current) return; if (typeof IntersectionObserver === 'undefined') { setOn(true); return; }
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setOn(true); }, { rootMargin: '700px' }); o.observe(box.current); return () => o.disconnect(); }, [on]);
  return on ? <>{children}</> : <div ref={box} style={{ minHeight: 320 }} aria-hidden />;
}
