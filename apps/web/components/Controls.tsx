'use client';
// The switches and amounts that belong to one admin page, right there on that page. The same ones stand under On/Off switches and Settings.
import { api } from '@/lib/api';
import { nameOf, offText, type Flag } from '@/lib/switches';
import { Toggle, useSave } from './admin';
import { Icon } from './icons';
import { SettingField, type Setting } from './SettingField';
import { useApi } from './ui';

export function Controls({ flags = [], settings = [], onChange, open }: { flags?: string[]; settings?: [key: string, name: string, help: string][]; onChange?: () => void; open?: boolean }) {
  const f = useApi<{ features: Flag[] }>(flags.length ? '/admin/features' : null), s = useApi<{ settings: Setting[] }>(settings.length ? '/admin/settings' : null), save = useSave();
  const list = flags.map((k) => f.data?.features.find((x) => x.key === k)).filter((x): x is Flag => !!x);
  if (!list.length && !s.data) return null;      // staff without the right to change these
  const again = () => { f.reload(); s.reload(); onChange?.(); };
  return <details className="swgroup" open={open}><summary className="ctlhead"><Icon name="switch" size={22} /> <b>Is page ke On/Off aur raqam</b></summary>{save.dialog}<div className="swlist">
    {list.map((x) => <div key={x.key} className={`sw${x.enabled ? '' : ' off'}`}><div className="swrow"><div><b>{nameOf(x)}</b><small>{x.enabled ? `Off karein to: ${offText(x)}` : offText(x)}</small></div>
      <Toggle on={x.enabled} label={nameOf(x)} disabled={save.busy} onClick={() => save.run(() => api(`/admin/features/${x.key}`, { method: 'PUT', body: { enabled: !x.enabled } }), `${nameOf(x)}: ${x.enabled ? 'Off' : 'On'}`, again)} /></div></div>)}
    {settings.map(([k, n, h]) => { const v = s.data?.settings.find((x) => x.key === k); return v && <SettingField key={k + JSON.stringify(v.value)} s={v} name={n} help={h} save={save} onSaved={again} />; })}</div></details>;
}
