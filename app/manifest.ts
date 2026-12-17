import type { MetadataRoute } from 'next';

// Lets "Add to Home Screen" install FoBet with its own name, icon and colours.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'FoBet — faux bets on real football',
    short_name: 'FoBet',
    description: 'Start with $1,000 of play money. Back Premier League results. Beat your mates.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f2eadb',
    theme_color: '#5e1426',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
