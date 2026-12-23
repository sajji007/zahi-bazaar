import type { Metadata, Viewport } from 'next';
import './globals.css';
import './shop.css';
import './market.css';
import './bazaar.css';
import { THEME_SCRIPT } from '@/lib/theme-script';
import { Shell } from '@/components/Shell';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bazaar.zahi.pk'),
  title: { default: 'Zahi Bazaar — Shop Local. Shop Pakistan.', template: '%s | Zahi Bazaar' },
  description: 'Zahi Bazaar (زاہی بازار) — local and nationwide shopping with cash on delivery. A product of Zahi Tech.',
  applicationName: 'Zahi Bazaar',
  manifest: '/site.webmanifest',
  icons: {
    icon: [{ url: '/brand/favicon.ico' }, { url: '/brand/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/brand/favicon-16x16.png', sizes: '16x16', type: 'image/png' }],
    apple: '/brand/apple-touch-icon.png',
  },
  openGraph: { siteName: 'Zahi Bazaar', type: 'website', images: ['/brand/icon-512.png'] },
};
export const viewport: Viewport = { themeColor: '#10254C', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body><Shell>{children}</Shell></body>
    </html>
  );
}
