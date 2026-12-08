import type { MetadataRoute } from 'next'

/** The login entry preserves the existing installed web app and PWA experience. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Retivox',
    short_name: 'Retivox',
    description: 'Retail operations, inventory, and sales for every store.',
    start_url: '/login',
    scope: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#0f766e',
    icons: [
      { src: '/icon-72.png', sizes: '72x72', type: 'image/png', purpose: 'any' },
      { src: '/icon-96.png', sizes: '96x96', type: 'image/png', purpose: 'any' },
      { src: '/icon-128.png', sizes: '128x128', type: 'image/png', purpose: 'any' },
      { src: '/icon-144.png', sizes: '144x144', type: 'image/png', purpose: 'any' },
      { src: '/icon-152.png', sizes: '152x152', type: 'image/png', purpose: 'any' },
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-384.png', sizes: '384x384', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
