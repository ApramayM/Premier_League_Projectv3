import type { Metadata, Viewport } from 'next';
import { Lato, Source_Serif_4 } from 'next/font/google';
import './globals.css';

// Self-hosted by next/font at build time: no request to Google from visitors, and a size-adjusted
// local fallback so text doesn't jump when the web font arrives.
const lato = Lato({ subsets: ['latin'], weight: ['400', '700'], style: ['normal'], variable: '--font-lato', display: 'swap' });
const serif = Source_Serif_4({ subsets: ['latin'], weight: ['600'], style: ['normal', 'italic'], variable: '--font-serif', display: 'swap' });

const ORIGIN = process.env.APP_ORIGIN || 'https://premierleagueprojectv3.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(ORIGIN),
  applicationName: 'FoBet',
  title: 'FoBet · faux bets on real football',
  description: 'Start with $1,000 of virtual money, back Premier League results, and climb the table against your friends.',
  icons: { icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }, { url: '/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: '/apple-touch-icon.png' },
  openGraph: {
    title: 'FoBet · faux bets on real football',
    description: 'Start with $1,000 of play money. Back results. Beat your mates.',
    type: 'website',
    siteName: 'FoBet',
    images: [{ url: '/og.jpg', width: 1200, height: 630, alt: 'FoBet — faux bets on real football' }],
  },
  twitter: { card: 'summary_large_image', title: 'FoBet · faux bets on real football', description: 'Start with $1,000 of play money. Back results. Beat your mates.', images: ['/og.jpg'] },
  appleWebApp: { title: 'FoBet', statusBarStyle: 'black-translucent' },
};

// Runs before first paint so the right theme never flashes. Follows the device's light/dark setting
// unless the player picked one in the footer (stored as 'light' or 'dark'; anything else means auto).
const THEME_SCRIPT = `(function(){try{var C={light:'#5e1426',dark:'#1a0a0f'};var m=matchMedia('(prefers-color-scheme: dark)');function pref(){var p=localStorage.getItem('theme');return p==='light'||p==='dark'?p:'auto';}function apply(){var p=pref(),t=p==='auto'?(m.matches?'dark':'light'):p;document.documentElement.dataset.theme=t;var e=document.querySelector('meta[name=theme-color]');if(e)e.content=C[t];}window.__fobetTheme=function(p){localStorage.setItem('theme',p);apply();};apply();m.addEventListener('change',apply);document.addEventListener('DOMContentLoaded',apply);}catch(e){}})();`;

export const viewport: Viewport = { themeColor: '#5e1426', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${lato.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
