import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { buildRootMetadata } from '@/lib/seo/metadata';
import { getSiteUrl } from '@/lib/seo/site-url';
import './globals.css';

export const metadata: Metadata = buildRootMetadata();

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Keep in sync with --color-brand.
  themeColor: '#173026',
};

/**
 * Fonts are self-hosted under /fonts (see globals.css @font-face).
 * Avoid next/font/google — Next 16 Turbopack builds flake when Google returns
 * extensionless /l/font?kit=… URLs (vercel/next.js#99114).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  const siteUrl = getSiteUrl();

  return (
    <html lang="ru">
      <body className="font-sans antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-4 focus:rounded-[var(--radius-sm)] focus:bg-surface focus:px-3 focus:py-2 focus:text-foreground"
        >
          Перейти к содержимому
        </a>
        <div data-site-url={siteUrl}>{children}</div>
      </body>
    </html>
  );
}
