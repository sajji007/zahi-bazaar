'use client';
import { useEffect, useState } from 'react';
import { pushState, turnOff, turnOn, type PushState } from '@/lib/push';
import { useLocalMode } from '@/lib/demo';
import { adminApp } from '@/lib/inapp';
import { Icon } from './icons';
import { Msg, useAction } from './ui';

/** Turn notifications on for this phone. `quiet`: shown only while they are off (order page); otherwise it also says that they are on. */
export function PushCard({ ur, shop, quiet }: { ur: boolean; shop?: boolean; quiet?: boolean }) {
  const [st, setSt] = useState<PushState | null>(null), act = useAction(), local = useLocalMode();
  useEffect(() => { pushState().then(setSt).catch(() => setSt('unsupported')); }, []);
  if (adminApp() || local || !st || (quiet && st !== 'off')) return null;
  const say = st === 'on' ? [ur ? 'اس فون پر اطلاعات آن ہیں' : 'Notifications are on for this phone', shop ? (ur ? 'نیا آرڈر آتے ہی فون بجے گا۔' : 'Your phone rings as soon as an order comes.') : (ur ? 'آرڈر کی ہر خبر یہیں آئے گی۔' : 'Every step of your order comes here.')]
    : st === 'denied' ? [ur ? 'اطلاعات بند ہیں' : 'Notifications are blocked', ur ? 'براؤزر کی سیٹنگز میں اس ویب سائٹ کو اطلاعات کی اجازت دیں۔' : 'Allow notifications for this website in your browser settings.']
    : st === 'install' ? [ur ? 'آئی فون پر اطلاعات' : 'Notifications on iPhone', ur ? 'شیئر کا بٹن دبائیں، Add to Home Screen چنیں، پھر وہاں سے کھولیں۔' : 'Tap Share, choose Add to Home Screen, then open Zahi Bazaar from there.']
    : st === 'unsupported' ? [ur ? 'یہ براؤزر اطلاعات نہیں دکھا سکتا' : 'This browser cannot show notifications', ur ? 'کروم میں کھولیں۔' : 'Open Zahi Bazaar in Chrome.']
    : [shop ? (ur ? 'نئے آرڈر پر فون بجے' : 'Ring my phone for new orders') : (ur ? 'آرڈر کی خبر فون پر' : 'Order news on this phone'), shop ? (ur ? 'ویب سائٹ بند ہو تب بھی۔' : 'Even when this website is closed.') : (ur ? 'سامان نکلے یا پہنچے، فوراً پتا چلے۔' : 'Know at once when it leaves the shop and when it arrives.')];
  return <div className={`card pushcard${st === 'on' ? ' on' : ''}`}><span className="pushic"><Icon name="bell" size={24} /></span><span><b>{say[0]}</b><small>{say[1]}</small><Msg error={act.error} /></span>
    {st === 'off' && <button type="button" className="btn" disabled={act.busy} onClick={() => act.run(turnOn).then((s) => { if (s) setSt(s); })}>{ur ? 'آن کریں' : 'Turn on'}</button>}
    {st === 'on' && <button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => act.run(turnOff).then(() => setSt('off'))}>{ur ? 'بند کریں' : 'Turn off'}</button>}</div>;
}
