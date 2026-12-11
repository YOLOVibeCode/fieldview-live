import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';

import './globals.css';
import '@/styles/v2/tokens.css'; // v2 Design Tokens
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { PublicLegalFooter } from '@/components/PublicLegalFooter';
import { TrakletWidget } from '@/components/TrakletWidget';
import { VersionDisplay } from '@/components/VersionDisplay';
import { VisitorCounter } from '@/components/VisitorCounter';

import { EnvChrome } from '../lib/env-chrome/EnvChrome';
import { badgeFor, type AppEnv } from '../lib/env-chrome/chrome';
import { resolveServerEnv } from '../lib/env-chrome/resolve';
import { SEO_DESCRIPTION, SEO_TITLE, SITE_NAME, SITE_URL } from '../lib/seo';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export function generateMetadata(): Metadata {
  const env: AppEnv = resolveServerEnv();
  const badge = badgeFor(env);
  const prefix = badge ? `[${badge.short}] ` : '';
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      template: `${prefix}%s | ${SITE_NAME}`,
      default: `${prefix}${SEO_TITLE}`,
    },
    description: SEO_DESCRIPTION,
    // Share-card title and text are set per page (home, schools, guide) so a
    // shared link never shows another page's title.
    openGraph: { type: 'website', siteName: SITE_NAME },
    twitter: { card: 'summary' },
    // Only production is open to search engines; UAT, dev and local are not.
    ...(env === 'production' ? {} : { robots: { index: false, follow: false } }),
    manifest: '/manifest.json',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'default',
      title: SITE_NAME,
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const env: AppEnv = resolveServerEnv();
  return (
    <html lang="en" className={inter.variable}>
      <body className={`${inter.className} min-h-screen`}>
        <EnvChrome env={env} />
        <div className="flex min-h-screen flex-col">
          {children}
          <PublicLegalFooter />
        </div>
        <TrakletWidget />
        <FeedbackWidget />
        <VersionDisplay />
        <VisitorCounter />
      </body>
    </html>
  );
}
