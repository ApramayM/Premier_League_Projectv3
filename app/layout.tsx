import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FoBet · faux bets on real football',
  description: 'Start with $1,000 of virtual money, back Premier League results, and climb the table against your friends.',
  icons: { icon: '/favicon.svg' },
  openGraph: {
    title: 'FoBet · faux bets on real football',
    description: 'Start with $1,000 of play money. Back results. Beat your mates.',
    type: 'website',
  },
};

const THEMES = { pitch: '#0f2b27', floodlight: '#0a0e16', programme: '#5e1426', terrace: '#111111' } as const;
const THEME_SCRIPT = `(function(){try{var T=${JSON.stringify(THEMES)};var q=new URLSearchParams(location.search).get('theme');if(q&&T[q])localStorage.setItem('theme',q);var t=localStorage.getItem('theme');if(!t||!T[t])t='pitch';if(t!=='pitch')document.documentElement.dataset.theme=t;var c=function(){var m=document.querySelector('meta[name=theme-color]');if(m)m.content=T[t];};c();document.addEventListener('DOMContentLoaded',c);}catch(e){}})();`;

export const viewport: Viewport = { themeColor: '#0f2b27', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Runs before first paint so a chosen theme never flashes. ?theme=name previews and remembers one; ?theme=pitch resets. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
