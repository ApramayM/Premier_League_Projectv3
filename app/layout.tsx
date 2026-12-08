import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Touchline · Premier League picks with play money',
  description: 'Start with $1,000 of virtual money, back Premier League results, and climb the table against your friends.',
  icons: { icon: '/favicon.svg' },
  openGraph: {
    title: 'Touchline · Premier League picks',
    description: 'Start with $1,000 of play money. Back results. Beat your mates.',
    type: 'website',
  },
};

export const viewport: Viewport = { themeColor: '#0f2b27', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
