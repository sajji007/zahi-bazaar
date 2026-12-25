'use client';
// One setting with the right kind of box: rupees, percent, days, yes/no, a list … The person never sees the stored form of a value.
import { useState } from 'react';
import { api } from '@/lib/api';
import { Toggle, type useSave } from './admin';

export type Setting = { key: string; section: string; label_en: string; label_ur: string | null; help_en: string; value_type: string; constraints: { options?: string[]; min?: number; max?: number; maxLength?: number };
  value: unknown; default_value: unknown; requires_reauth: boolean; requires_app_build: boolean; override_count: number };
const UNIT: Record<string, string> = { money: 'Rs', percent_bps: '%', duration_minutes: 'minute', duration_hours: 'ghante', duration_days: 'din' };
const WORD: Record<string, string> = { ur: 'Urdu', en: 'English', pending: 'Dukaan ke qubool karne tak', confirmed: 'Tayyari shuru hone tak', daily: 'Rozana', weekly: 'Har hafte', manual: 'Khud', none: 'Koi nahi', api: 'Khudkar', zahi: 'Zahi Bazaar ka', shop: 'Dukaan ka', configured_provider: 'SMS company' };
const num = (t: string) => t === 'integer' || t in UNIT;
const show = (s: Setting, v: unknown): string => v === null || v === undefined ? '' : ['money', 'percent_bps'].includes(s.value_type) ? String(Number(v) / 100) : s.value_type === 'json' ? JSON.stringify(v) : String(v);
/** What was typed → what is stored. Throws a sentence the person can read. */
export function parse(s: Setting, t: string): unknown {
  const v = t.trim(); if (!v) return s.value_type === 'integer' || s.value_type.startsWith('duration') ? (() => { throw new Error('Yahan aik number likhein'); })() : null;
  if (num(s.value_type)) { const n = Number(v.replace(/,/g, '')); if (!Number.isFinite(n) || n < 0) throw new Error('Yahan sirf number likhein'); return ['money', 'percent_bps'].includes(s.value_type) ? Math.round(n * 100) : Math.round(n); }
  // a WhatsApp number is enough; the link is made from it
  if (s.key === 'support_whatsapp') { const d = v.replace(/[^\d]/g, ''); if (!/^https?:/.test(v)) { if (d.length < 10) throw new Error('Poora number likhein, jaise 03001234567'); return `https://wa.me/${d.replace(/^0/, '92')}`; } }
  if (s.value_type === 'json') { try { return JSON.parse(v); } catch { throw new Error('Is setting ka likhne ka tareeqa theek nahi'); } }
  return v;
}
const shown = (s: Setting, v: unknown) => v === null || v === undefined || v === '' ? 'khali' : typeof v === 'boolean' ? (v ? 'On' : 'Off') : s.value_type === 'enum' ? WORD[String(v)] ?? String(v) : `${s.value_type === 'money' ? 'Rs ' : ''}${show(s, v)}${s.value_type !== 'money' && UNIT[s.value_type] ? ` ${UNIT[s.value_type]}` : ''}`;

export function SettingField({ s, name, help, save, onSaved, full, ph }: { ph?: string; s: Setting; name?: string; help?: string; save: ReturnType<typeof useSave>; onSaved: () => void; full?: boolean }) {
  const start = s.key === 'support_whatsapp' ? show(s, s.value).replace(/^https:\/\/wa\.me\/92/, '0') : show(s, s.value);
  const [t, setT] = useState(start), [bad, setBad] = useState<string | null>(null), label = name ?? s.label_en;
  const [hist, setHist] = useState<{ old_value: unknown; new_value: unknown; changed_at: string }[] | null>(null);
  const put = (value: unknown) => save.run(() => api(`/admin/settings/${s.key}`, { method: 'PUT', body: { value, reason: 'Settings page' } }), `${label}: mehfooz`, onSaved);
  const go = () => { try { setBad(null); put(parse(s, t)); } catch (e) { setBad((e as Error).message); } };
  const id = `s-${s.key}`, unit = UNIT[s.value_type];
  return <form className="setrow" onSubmit={(e) => { e.preventDefault(); go(); }}>
    <div><label htmlFor={id}>{label}</label>{full && s.label_ur && <span dir="rtl" className="swur">{s.label_ur}</span>}<small>{help ?? s.help_en}</small>
      {full && <small className="sethints">Asal: {shown(s, s.default_value)}{s.requires_app_build && ' · Nayi app banane par lagega'}{s.override_count > 0 && ` · ${s.override_count} jagah alag set hai`} · <button type="button" onClick={() => save.run(() => api(`/admin/settings/${s.key}/reset`, { method: 'POST', body: { reason: 'Settings page' } }), `${label}: asal halat par`, onSaved)}>Asal par wapas</button> · <button type="button" onClick={async () => setHist(hist ? null : (await api<{ history: never[] }>(`/admin/settings/${s.key}/history`)).history)}>Pehle kya tha</button></small>}
      {hist && <small>{hist.length ? hist.slice(0, 5).map((h, i) => <span key={i} style={{ display: 'block' }}>{new Date(h.changed_at).toLocaleString('en-PK')}: {shown(s, h.old_value)} se {shown(s, h.new_value)}</span>) : 'Abhi tak nahi badla'}</small>}
      {bad && <small className="warn" role="alert">{bad}</small>}</div>
    <div className="setbox">{s.value_type === 'boolean' ? <Toggle on={s.value === true} label={label} disabled={save.busy} onClick={() => put(s.value !== true)} />
      : s.value_type === 'enum' ? <select id={id} value={t} disabled={save.busy || (s.constraints.options?.length ?? 0) < 2} onChange={(e) => { setT(e.target.value); put(e.target.value); }}>{!s.constraints.options?.includes(t) && <option value={t}>—</option>}{s.constraints.options?.map((o) => <option key={o} value={o}>{WORD[o] ?? o}</option>)}</select>
      : <>{unit === 'Rs' && <span>Rs</span>}{s.value_type === 'json' || (s.constraints.maxLength ?? 0) > 200 ? <textarea id={id} value={t} onChange={(e) => setT(e.target.value)} /> : <input id={id} value={t} inputMode={num(s.value_type) ? 'decimal' : s.value_type === 'phone' || s.key === 'support_whatsapp' ? 'tel' : undefined} className={num(s.value_type) ? 'short' : ''} placeholder={ph ?? (num(s.value_type) ? 'koi had nahi' : '')} onChange={(e) => setT(e.target.value)} />}{unit && unit !== 'Rs' && <span>{unit}</span>}
        {t !== start && <button className="btn sm" disabled={save.busy}>Save</button>}</>}</div></form>;
}
