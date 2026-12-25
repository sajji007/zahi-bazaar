'use client';
import Link from '@/components/Link';
import { useParams } from 'next/navigation';
import { Icon } from '@/components/icons';
import { Checked, CouponRow, DealBox, FollowButton, useMine, type Coupon, type Deal } from '@/components/Offers';
import { mediaUrl } from '@/lib/api';
import { pick, useI18n } from '@/lib/i18n';
import { useFlagOn } from '@/lib/flags';
import { Grid, Msg, useApi, type Card } from '@/components/ui';

type S = { store: { name: string; name_ur: string | null; description: string | null; description_ur: string | null; logo_key: string | null;
  banner_key: string | null; photo_keys?: string[]; notice?: string | null; is_verified: boolean; is_official: boolean; show_badge: boolean; theme: { primary?: string; colors?: { primary?: string } } | null; city_name: string;
  pickup_enabled: boolean; pickup_address: string | null; rating_avg: number; open?: { open: boolean; opensText?: string | null } }; products: Card[]; follow: { followers: number } | null; coupons?: Coupon[]; deals?: Deal[] };

export default function StorePage() {
  const { slug } = useParams<{ slug: string }>();
  const { locale, t } = useI18n();
  const chat = useFlagOn('chat');
  const pickupOn = useFlagOn('store_pickup');
  const { data, error } = useApi<S>(`/stores/${slug}`);
  const mine = useMine(`store=${encodeURIComponent(slug)}`);
  if (error) return <Msg error={error} />;
  if (!data) return <p className="muted">{t('loading')}</p>;
  const s = data.store;
  return (
    <div className="stack">
      <div className={`card storehead${s.banner_key ? ' pic' : ''}`}><span className="band" aria-hidden style={{ background: s.theme?.primary ?? s.theme?.colors?.primary ?? '#2F5BFF' }}>{s.banner_key && /* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl(s.banner_key)} alt="" />}</span>
        <span className="shoplogo">{s.logo_key && !s.logo_key.startsWith('/')
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={mediaUrl(s.logo_key)} alt="" /> : s.name.replace(/^Demo\s+/i, '').slice(0, 1).toUpperCase()}</span>
        <div>
          <h1 style={{ margin: 0 }}>{pick(locale, s.name, s.name_ur)} {s.is_official && s.show_badge && <span className="badge orange">{t('officialStore')}</span>} <Checked on={s.is_verified} /></h1>
          {s.open && <div><span className={`badge ${s.open.open ? 'green' : 'red'}`}>{s.open.open ? (locale === 'ur' ? 'کھلی ہے' : 'Open now') : (locale === 'ur' ? 'ابھی بند ہے' : 'Closed now')}</span> {!s.open.open && s.open.opensText && <small className="muted">{s.open.opensText}</small>}</div>}
          <div className="muted">{s.city_name}{pickupOn && s.pickup_enabled && s.pickup_address ? ` · Pickup: ${s.pickup_address}` : ''}</div>
          <FollowButton slug={slug} follow={data.follow} mine={mine} />
          {chat && <Link className="btn ghost sm askshop" href={`/chat?shop=${encodeURIComponent(slug)}`}><Icon name="chat" size={18} /> {locale === 'ur' ? 'دکان سے پوچھیں' : 'Ask the shop'}</Link>}
          {s.description && <p>{pick(locale, s.description, s.description_ur)}</p>}
        </div>
      </div>
      {s.notice && <p className="shopnotice" dir="auto"><Icon name="bell" size={20} />{s.notice}</p>}
      {(s.photo_keys?.length ?? 0) > 0 && <div className="shoppics" tabIndex={0} role="group" aria-label={locale === 'ur' ? 'دکان کی تصویریں' : 'Pictures of the shop'}>{s.photo_keys!.map((k) => /* eslint-disable-next-line @next/next/no-img-element */ <a key={k} href={mediaUrl(k)} target="_blank" rel="noreferrer"><img src={mediaUrl(k)} alt="" loading="lazy" /></a>)}</div>}
      <CouponRow coupons={data.coupons} back={`/store/${slug}`} mine={mine} />
      {data.deals?.map((d) => <DealBox key={d.id} d={d} />)}
      <Grid items={data.products} />
    </div>
  );
}
