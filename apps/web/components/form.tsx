'use client';
// Small building blocks for the staff and seller screens: labelled boxes, tabs and rupee amounts.
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';

/** Rupees typed by a person → paisa for the server. Empty or wrong text gives undefined, never 0. */
export const toPaisa = (v: string): number | undefined => { const n = Number(v.replace(/,/g, '').trim()); return v.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined; };
export const day = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }) : '—');
export const when = (d: string | null | undefined) => (d ? new Date(d).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }) : '—');

export function F({ label, w = 180, children }: { label: ReactNode; w?: number | string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div style={{ width: w, maxWidth: '100%' }}><label htmlFor={id} style={{ margin: '0 0 4px' }}>{label}</label>{cloneElement(children, { id })}</div>;
}
export function Tabs({ items, on, pick }: { items: [key: string, label: string, count?: number][]; on: string; pick: (k: string) => void }) {
  return <div className="tabs" role="tablist">{items.map(([k, l, n]) => <button key={k} role="tab" aria-selected={on === k} className={on === k ? 'on' : ''} onClick={() => pick(k)}>{l}{n ? ` (${n})` : ''}</button>)}</div>;
}
/** A table that scrolls inside its own box on a phone. */
export const Scroll = ({ children }: { children: ReactNode }) => <div style={{ overflowX: 'auto' }}>{children}</div>;
export const None = ({ children }: { children: ReactNode }) => <p className="muted">{children}</p>;
